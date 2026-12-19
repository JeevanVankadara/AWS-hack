"""Solver Lambda: reads one marriage, makes a seating plan and saves it as a draft.

Started in the background by POST /marriages/{marriageId}/plans with {marriageId, runId, mode}.
The PLANRUN item tells the website whether it is still running, done or failed.
"""

import logging
import os
from datetime import datetime, timezone

import boto3
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError

from explain import explain
from solver import solve

log = logging.getLogger()
log.setLevel(logging.INFO)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def handler(event, _context=None, table=None):
    table = table or boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
    marriage_id, run_id = event["marriageId"], event["runId"]
    try:
        version = make_plan(table, marriage_id, event["mode"])
    except Exception:
        log.exception("Seating failed for marriage %s, run %s", marriage_id, run_id)
        finish(table, marriage_id, run_id, "failed")
        return
    finish(table, marriage_id, run_id, "done", version)


def make_plan(table, marriage_id, mode):
    read_at = now()  # changes made while solving count as newer than the plan
    families, people, relations, plans = read_marriage(table, marriage_id)
    approved = [p for p in plans if p["status"] == "approved"]
    base = (approved or plans or [None])[-1]
    previous = base and {pid: {"table": s["table"], "seat": int(s["seat"])} for pid, s in base["seats"].items()}
    mode = mode if previous else "fresh"

    seats = solve(families, people, relations, previous, mode)
    if not seats:
        raise ValueError("nobody to seat")
    plan = explain(families, people, relations, seats, previous, mode)
    plan |= {"entity": "Plan", "marriageId": marriage_id, "status": "draft", "mode": mode, "createdAt": read_at}

    # A new draft replaces the last draft, never an approved plan.
    version = int(approved[-1]["version"]) + 1 if approved else 1
    while True:
        item = {"PK": f"MARRIAGE#{marriage_id}", "SK": f"PLAN#{version:06d}", "version": version, **plan}
        try:
            table.put_item(Item=item, ConditionExpression=Attr("PK").not_exists() | Attr("status").eq("draft"))
            return version
        except ClientError as err:
            if err.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise
            version += 1  # that draft was approved while we were solving


def read_marriage(table, marriage_id):
    items, start = [], {}
    while True:
        page = table.query(KeyConditionExpression=Key("PK").eq(f"MARRIAGE#{marriage_id}"), ConsistentRead=True, **start)
        items += page["Items"]
        if "LastEvaluatedKey" not in page:
            break
        start = {"ExclusiveStartKey": page["LastEvaluatedKey"]}

    def of(entity):
        return [i for i in items if i.get("entity") == entity]

    families = [
        # Older items may have no rsvp (counts as coming), side or close.
        {"familyId": f["familyId"], "name": f["name"], "side": f.get("side"), "rsvp": f.get("rsvp") or "yes", "close": bool(f.get("close"))}
        for f in of("Family")
    ]
    people = [
        {"personId": p["personId"], "familyId": p["familyId"], "name": p["name"], "elder": bool(p.get("elder")), "wheelchair": bool(p.get("wheelchair"))}
        for p in of("Person")
    ]
    relations = [{"a": r["familyA"], "b": r["familyB"], "type": r["type"]} for r in of("Relation")]
    return families, people, relations, sorted(of("Plan"), key=lambda p: p["SK"])


def finish(table, marriage_id, run_id, status, version=None):
    """Marks the run, unless a newer run has taken over."""
    try:
        table.update_item(
            Key={"PK": f"MARRIAGE#{marriage_id}", "SK": "PLANRUN"},
            UpdateExpression="SET #s = :s, finishedAt = :t, version = :v",
            ConditionExpression="runId = :r",
            ExpressionAttributeNames={"#s": "status"},
            ExpressionAttributeValues={":s": status, ":t": now(), ":v": version, ":r": run_id},
        )
    except ClientError as err:
        if err.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise
