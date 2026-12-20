"""Solver Lambda: reads one marriage, makes a seating plan, has the rule checker score it and saves it as a draft.

Started in the background by POST /marriages/{marriageId}/plans with {marriageId, runId, mode}.
The PLANRUN item tells the website whether it is still running, done or failed.
"""

import json
import logging
import os
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError

from explain import explain
from solver import solve, use_hall

log = logging.getLogger()
log.setLevel(logging.INFO)


def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


HALL_PK = "HALL#main"  # the one hall, see lambda/api/src/lib/hall.ts


def handler(event, _context=None, table=None, check=None):
    table = table or boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
    marriage_id, run_id = event["marriageId"], event["runId"]
    try:
        version = make_plan(table, marriage_id, event["mode"], check or check_plan)
    except Exception:
        log.exception("Seating failed for marriage %s, run %s", marriage_id, run_id)
        finish(table, marriage_id, run_id, "failed")
        return
    finish(table, marriage_id, run_id, "done", version)


def make_plan(table, marriage_id, mode, check):
    read_at = now()  # changes made while solving count as newer than the plan
    use_hall(read_hall(table))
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
    report = check(marriage_id, seats)
    if report is not None:
        plan["check"] = report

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


def query_all(table, pk):
    items, start = [], {}
    while True:
        page = table.query(KeyConditionExpression=Key("PK").eq(pk), ConsistentRead=True, **start)
        items += page["Items"]
        if "LastEvaluatedKey" not in page:
            return items
        start = {"ExclusiveStartKey": page["LastEvaluatedKey"]}


def read_hall(table):
    """The hall layout stored in DynamoDB (npm run seed:hall), in the shape of hall-layout.json."""
    items = query_all(table, HALL_PK)
    meta = next((i for i in items if i.get("entity") == "HallMeta"), None)
    tables = [i for i in items if i.get("entity") == "HallTable"]
    if meta is None or not tables:
        raise RuntimeError("The hall layout is not stored yet: run npm run seed:hall in lambda/api")
    return {**meta, "tables": tables}


def check_plan(marriage_id, seats):
    """Runs the rule checker Lambda on the new seats. Its report is saved with the plan.

    A checker problem never stops the plan from being saved: the plan then has no report.
    """
    name = os.environ.get("CHECK_FUNCTION")
    if not name:
        return None
    try:
        res = boto3.client("lambda").invoke(
            FunctionName=name, Payload=json.dumps({"marriageId": marriage_id, "seats": seats}).encode()
        )
        body = res["Payload"].read()
        if res.get("FunctionError"):
            raise RuntimeError(body.decode(errors="replace"))
        return json.loads(body, parse_float=Decimal)
    except Exception:
        log.exception("Rule checker failed for marriage %s", marriage_id)
        return None


def read_marriage(table, marriage_id):
    items = query_all(table, f"MARRIAGE#{marriage_id}")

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
