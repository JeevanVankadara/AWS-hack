"""Crowded halls: no hard rule may break, whatever the pressure."""

import time

from data import crowd, family, wedding_350

from explain import explain
from solver import CAP, Problem, TABLE, neighbours, solve, units


def check_hard_rules(families, people, relations, seats):
    who = {p["personId"]: p for p in people}
    coming = {f["familyId"] for f in families if f["rsvp"] == "yes"}
    tables, taken = {}, set()
    for pid, s in seats.items():
        assert who[pid]["familyId"] in coming
        tables.setdefault(who[pid]["familyId"], set()).add(s["table"])
        for k in range(units(who[pid])):
            place = (s["table"], s["seat"] + k)
            assert place not in taken and 1 <= place[1] <= CAP
            taken.add(place)
    for r in relations:
        if r["type"] == "dislike":
            assert not tables.get(r["a"], set()) & tables.get(r["b"], set())
    for p in people:
        family_size = sum(q["familyId"] == p["familyId"] for q in people)
        if p["personId"] in seats and family_size > 1:
            table = seats[p["personId"]]["table"]
            assert any(
                q["familyId"] == p["familyId"] and q is not p and seats.get(q["personId"], {}).get("table") == table
                for q in people
            ), f"{p['personId']} sits without their family"
    return tables


def test_wedding_of_350():
    families, people, relations = wedding_350()
    began = time.monotonic()
    seats = solve(families, people, relations)
    took = time.monotonic() - began
    tables = check_hard_rules(families, people, relations, seats)

    coming = {f["familyId"] for f in families if f["rsvp"] == "yes"}
    assert len(seats) == sum(p["familyId"] in coming for p in people) == 313
    need = Problem(families, people, relations, None).need
    assert all(neighbours(a, b) for ts in tables.values() if len(ts) == 2 for a in ts for b in ts)
    assert all(len(ts) == -(-need[fid] // CAP) for fid, ts in tables.items())  # as few tables as possible

    kinds = [p["kind"] for p in explain(families, people, relations, seats)["problems"]]
    count = {k: kinds.count(k) for k in set(kinds)}
    print(f"\n{took:.0f} s, problems: {count}")
    # The old greedy solver had 13 cold elders and 10 separated pairs here.
    assert count.get("apart", 0) == 0 and count.get("split", 0) == 0
    assert count.get("elder-cold", 0) <= 5
    assert "wheelchair-far" not in count  # wheelchairs have no door rule
    assert count.get("together", 0) < 10  # close families and full front rows come first

    def average_row(close):
        ids = {f["familyId"] for f in families if f["close"] == close}
        rows = [TABLE[seats[p["personId"]]["table"]]["rowIndex"] for p in people if p["familyId"] in ids and p["personId"] in seats]
        return sum(rows) / len(rows)

    assert average_row(True) < average_row(False)


def test_same_input_gives_the_same_plan():
    families, people, relations = wedding_350()
    first = solve(families, people, relations, rounds=80)
    again = solve(families[::-1], people[::-1], relations[::-1], rounds=80)
    assert first == again


def test_adjust_on_a_full_hall_moves_few_people():
    families, people, relations = wedding_350()
    before = solve(families, people, relations, rounds=80)
    families, people = [*families, family("New")], people + crowd("New", 3)
    after = solve(families, people, relations, before, "adjust")
    check_hard_rules(families, people, relations, after)
    assert len(after) == 316
    assert len(explain(families, people, relations, after, before, "adjust")["movedIds"]) <= 15


def test_too_many_people():
    families = [family(f"F{i:02d}") for i in range(41)]
    people = [p for f in families for p in crowd(f["familyId"], 10)]
    seats = solve(families, people, [], rounds=40)
    check_hard_rules(families, people, [], seats)
    assert len(seats) == 400
    problems = explain(families, people, [], seats)["problems"]
    assert [p["kind"] for p in problems] == ["unseated"]


def test_small_families_split_only_to_give_everyone_a_seat():
    families = [family(f"F{i:02d}") for i in range(44)]
    people = [p for f in families for p in crowd(f["familyId"], 9)]  # 396 people, but 9 + 9 never shares a table
    seats = solve(families, people, [])
    check_hard_rules(families, people, [], seats)
    assert len(seats) > 360
