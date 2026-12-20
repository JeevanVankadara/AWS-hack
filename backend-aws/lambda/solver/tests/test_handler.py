import json
from decimal import Decimal

from botocore.exceptions import ClientError
from conftest import HALL_FILE

import handler as h

PK = "MARRIAGE#m1"


def hall_items():
    """The hall as `npm run seed:hall` stores it: one META item and one item per table, numbers as Decimal."""
    layout = json.loads(HALL_FILE.read_text(), parse_float=Decimal, parse_int=Decimal)
    tables = layout.pop("tables")
    meta = {"PK": h.HALL_PK, "SK": "META", "entity": "HallMeta", **layout}
    return [meta] + [{"PK": h.HALL_PK, "SK": f"TABLE#{t['tableId']}", "entity": "HallTable", **t} for t in tables]


class FakeTable:
    """Just enough of a DynamoDB table, in memory. Marriage items are keyed by SK; the hall is kept apart."""

    def __init__(self, items):
        self.items = {i["SK"]: i for i in items}
        self.hall = hall_items()

    def query(self, KeyConditionExpression, **_):
        pk = KeyConditionExpression.get_expression()["values"][1]
        return {"Items": self.hall if pk == h.HALL_PK else list(self.items.values())}

    def put_item(self, Item, ConditionExpression):
        old = self.items.get(Item["SK"])
        if old and old["status"] != "draft":
            raise ClientError({"Error": {"Code": "ConditionalCheckFailedException"}}, "PutItem")
        self.items[Item["SK"]] = Item

    def update_item(self, Key, ExpressionAttributeValues, **_):
        run, v = self.items[Key["SK"]], ExpressionAttributeValues
        if run["runId"] != v[":r"]:
            raise ClientError({"Error": {"Code": "ConditionalCheckFailedException"}}, "UpdateItem")
        run |= {"status": v[":s"], "version": v[":v"]}


def wedding(*extra):
    return FakeTable([
        {"PK": PK, "SK": "META", "entity": "Marriage"},
        {"PK": PK, "SK": "PLANRUN", "entity": "PlanRun", "runId": "r1", "status": "running"},
        {"PK": PK, "SK": "FAMILY#f1", "entity": "Family", "familyId": "f1", "name": "Sharma"},  # an old item: no rsvp
        {"PK": PK, "SK": "PERSON#f1#p1", "entity": "Person", "familyId": "f1", "personId": "p1", "name": "Ravi"},
        *extra,
    ])


def approved(version):
    return {"PK": PK, "SK": f"PLAN#{version:06d}", "entity": "Plan", "version": version, "status": "approved", "seats": {"p1": {"table": "T20", "seat": 4}}}


def run(table, mode="adjust", run_id="r1", check=lambda marriage_id, seats: None):
    h.handler({"marriageId": "m1", "runId": run_id, "mode": mode}, table=table, check=check)


def test_saves_a_draft_and_finishes_the_run():
    table = wedding()
    run(table)
    plan = table.items["PLAN#000001"]
    assert plan["status"] == "draft" and plan["version"] == 1 and plan["mode"] == "fresh"
    assert list(plan["seats"]) == ["p1"]
    assert table.items["PLANRUN"]["status"] == "done" and table.items["PLANRUN"]["version"] == 1


def test_adjust_starts_from_the_approved_plan():
    table = wedding(approved(3))
    run(table)
    assert table.items["PLAN#000004"]["seats"] == {"p1": {"table": "T20", "seat": 4}}
    assert table.items["PLAN#000004"]["movedIds"] == []


def test_never_overwrites_a_plan_approved_while_solving(monkeypatch):
    table = wedding()
    real = h.solve

    def slow(*args):
        table.items["PLAN#000001"] = approved(1)
        return real(*args)

    monkeypatch.setattr(h, "solve", slow)
    run(table)
    assert table.items["PLAN#000001"]["status"] == "approved"
    assert table.items["PLAN#000002"]["status"] == "draft"


def test_marks_the_run_failed_when_nobody_is_coming():
    table = wedding()
    table.items["FAMILY#f1"]["rsvp"] = "no"
    run(table)
    assert table.items["PLANRUN"]["status"] == "failed"
    assert not any(sk.startswith("PLAN#") for sk in table.items)


def test_an_old_run_does_not_touch_a_newer_one():
    table = wedding()
    run(table, run_id="old")
    assert table.items["PLANRUN"]["status"] == "running"


def test_saves_the_rule_checker_report_with_the_plan():
    table, asked = wedding(), []

    def check(marriage_id, seats):
        asked.append((marriage_id, seats))
        return {"score": 100, "valid": True}

    run(table, check=check)
    plan = table.items["PLAN#000001"]
    assert asked == [("m1", plan["seats"])]
    assert plan["check"] == {"score": 100, "valid": True}


def test_a_failing_rule_checker_does_not_stop_the_plan(monkeypatch):
    monkeypatch.setenv("CHECK_FUNCTION", "missing")

    class Broken:
        def invoke(self, **_):
            raise RuntimeError("no such function")

    monkeypatch.setattr(h.boto3, "client", lambda _name: Broken())
    table = wedding()
    run(table, check=h.check_plan)
    assert table.items["PLANRUN"]["status"] == "done"
    assert "check" not in table.items["PLAN#000001"]


def test_fails_when_the_hall_is_not_stored():
    table = wedding()
    table.hall = []
    run(table)
    assert table.items["PLANRUN"]["status"] == "failed"
