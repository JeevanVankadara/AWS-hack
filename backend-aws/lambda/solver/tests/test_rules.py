"""Small cases, one rule at a time."""

import json
import math
from pathlib import Path

from data import crowd, family, person, relation

from explain import explain
from solver import NEAR, TABLE, neighbours, solve


def table(seats, pid):
    return TABLE[seats[pid]["table"]]


def test_hall_has_40_tables():
    assert len(TABLE) == 40
    assert sum(t["shape"] == "round" for t in TABLE.values()) == 30


def test_neighbours_are_the_same_as_in_the_rule_checker():
    """lib/rules.ts measures the stored layout, with its own scale; both must agree on every pair."""
    layout = json.loads((Path(__file__).parents[3] / "hall/hall-layout.json").read_text())
    at = {t["tableId"]: (t["x"], t["y"]) for t in layout["tables"]}
    assert NEAR == {a: {b for b in at if math.dist(at[a], at[b]) < 130} for a in at}


def test_dislike_is_never_at_the_same_or_a_neighbouring_table():
    seats = solve([family("A"), family("B")], crowd("A", 4) + crowd("B", 4), [relation("A", "B", "dislike")])
    assert not neighbours(seats["A-00"]["table"], seats["B-00"]["table"])


def test_together_shares_a_table_when_it_fits():
    seats = solve([family("A"), family("B")], crowd("A", 4) + crowd("B", 4), [relation("A", "B", "together")])
    assert seats["A-00"]["table"] == seats["B-00"]["table"]


def test_together_sits_next_to_each_other_when_one_table_is_too_small():
    seats = solve([family("A"), family("B")], crowd("A", 8) + crowd("B", 8), [relation("A", "B", "together")])
    assert seats["A-00"]["table"] != seats["B-00"]["table"]
    assert neighbours(seats["A-00"]["table"], seats["B-00"]["table"])


def test_elder_is_kept_warm_and_a_wheelchair_has_no_door_rule():
    people = [person("e", "A", elder=True), *crowd("A", 3), person("w", "B", wheelchair=True), *crowd("B", 2)]
    seats = solve([family("A"), family("B")], people, [])
    assert table(seats, "e")["warmth"] >= 3
    assert table(seats, "w")["row"] == "A"  # the front row, not near a door


def test_the_front_rows_fill_first_and_families_share_tables():
    families = [family(f"F{i}", side="bride") for i in range(6)]
    people = [p for f in families for p in crowd(f["familyId"], 5)]  # 30 people: three full tables
    seats = solve(families, people, [])
    used = {s["table"] for s in seats.values()}
    assert len(used) == 3
    assert all(TABLE[t]["row"] == "A" for t in used)


def test_shared_tables_keep_to_one_side():
    families = [family("B1", side="bride"), family("B2", side="bride"), family("G1", side="groom"), family("G2", side="groom")]
    people = [p for f in families for p in crowd(f["familyId"], 5)]
    seats = solve(families, people, [])
    assert seats["B1-00"]["table"] == seats["B2-00"]["table"]
    assert seats["G1-00"]["table"] == seats["G2-00"]["table"]


def test_enemies_are_kept_apart_but_still_in_the_front_row():
    families = [family("A"), family("B"), family("C"), family("D")]
    people = [p for f in families for p in crowd(f["familyId"], 5)]
    seats = solve(families, people, [relation("A", "B", "dislike")])
    assert not neighbours(seats["A-00"]["table"], seats["B-00"]["table"])
    assert all(table(seats, pid)["row"] == "A" for pid in seats)


def test_wheelchair_takes_two_seats():
    people = [person(f"w{i}", "A", wheelchair=True) for i in range(5)]
    seats = solve([family("A")], people, [])
    assert len({s["table"] for s in seats.values()}) == 1
    assert sorted(s["seat"] for s in seats.values()) == [1, 3, 5, 7, 9]


def test_close_families_come_first_in_front_of_the_stage():
    families = [family(f"F{i}") for i in range(8)] + [family("C1", close=True), family("C2", close=True)]
    people = [p for f in families for p in crowd(f["familyId"], 9)]  # 90 people: row A cannot hold them all
    seats = solve(families, people, [])
    for c in ("C1", "C2"):
        assert table(seats, f"{c}-00")["row"] == "A"
        assert table(seats, f"{c}-00")["facesStage"]


def test_families_not_coming_get_no_seats():
    seats = solve([family("A"), family("B", rsvp="no")], crowd("A", 2) + crowd("B", 2), [])
    assert set(seats) == {"A-00", "A-01"}
    assert solve([family("B", rsvp="no")], crowd("B", 2), []) == {}


def test_big_family_is_split_evenly_over_neighbouring_tables():
    seats = solve([family("A")], crowd("A", 14), [])
    used = [s["table"] for s in seats.values()]
    assert len(used) == 14 and len(set(used)) == 2
    assert min(used.count(t) for t in set(used)) >= 5
    assert neighbours(*set(used))


def test_very_big_family_gets_three_tables():
    seats = solve([family("A")], crowd("A", 25), [])
    assert len(seats) == 25 and len({s["table"] for s in seats.values()}) == 3


def test_adjust_moves_nobody_when_a_family_is_added():
    families, people = [family("A"), family("B")], crowd("A", 6) + crowd("B", 6)
    before = solve(families, people, [])
    families, people = [*families, family("C", close=True)], people + crowd("C", 5)
    after = solve(families, people, [], before, "adjust")
    assert explain(families, people, [], after, before, "adjust")["movedIds"] == []
    assert "C-00" in after


def test_adjust_still_separates_a_new_dislike():
    families, people = [family("A"), family("B")], crowd("A", 4) + crowd("B", 4)
    before = solve(families, people, [relation("A", "B", "together")])
    after = solve(families, people, [relation("A", "B", "dislike")], before, "adjust")
    assert before["A-00"]["table"] == before["B-00"]["table"]
    assert not neighbours(after["A-00"]["table"], after["B-00"]["table"])
    moved = explain(families, people, [], after, before, "adjust")["movedIds"]
    assert len(moved) == 4  # only one of the two families


def test_explains_in_plain_words():
    families = [family("A"), family("B"), family("C")]
    people = [person("e", "A", elder=True), *crowd("A", 2), *crowd("B", 3), *crowd("C", 3)]
    relations = [relation("A", "B", "dislike"), relation("A", "C", "together")]
    plan = explain(families, people, relations, solve(families, people, relations))
    assert plan["reasons"]["A"] == [
        "Elder kept at a warm table",
        "Seated in the front rows, filled first",
        "Kept away from the B family",
        "Seated at the same table as the C family",
    ]
    assert plan["problems"] == [] and plan["confidence"] == 98
