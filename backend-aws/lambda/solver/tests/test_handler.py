from botocore.exceptions import ClientError

import handler as h

PK = "MARRIAGE#m1"


class FakeTable:
    """Just enough of a DynamoDB table, in memory."""

    def __init__(self, items):
        self.items = {i["SK"]: i for i in items}

    def query(self, **_):
        return {"Items": list(self.items.values())}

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


def run(table, mode="adjust", run_id="r1"):
    h.handler({"marriageId": "m1", "runId": run_id, "mode": mode}, table=table)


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
