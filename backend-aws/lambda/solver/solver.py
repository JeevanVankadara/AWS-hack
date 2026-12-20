"""Seating solver: decides which table every person sits at, then gives them seat numbers.

See docs/cp-sat-seating.md for the rules (R1-R16). It works in three steps, using CP-SAT (Google OR-Tools):

1. Pack: give everyone a table without breaking a hard rule.
2. Improve: again and again, take a few tables, empty them and seat those families in the best possible
   way, with everyone else staying put. A step is kept only when the plan does not get worse.
3. Number the seats inside each table.

The same input always gives the same plan: input is sorted, random choices use a fixed seed, every solve
uses one thread and is limited by "deterministic time" (work done) instead of seconds.
"""

import json
import math
import random
import time
from pathlib import Path

from ortools.sat.python import cp_model

CAP = 10
# Keep these three equal to NEIGHBOUR_DISTANCE, UNITS_PER_METRE and COLD_MAX in lambda/api/src/lib/rules.ts.
NEIGHBOUR_DISTANCE = 130  # tables whose centres are closer than this (hall units) are neighbours
UNITS_PER_METRE = 22.4  # hall-layout.json units per metre
COLD_MAX = 1  # warmth 0-1 is a cold table (outer round tables and the end rectangles)

# Penalties. The organiser's order of importance (2026-12-20):
#   close families in front > everyone fills the front rows > enemies apart > "together" pairs
#   > elders warm > a shared table holds one side (bride's or groom's).
# Each step is worth less than the smallest move the step above it would cost, so a lower rule only decides
# between plans that are equally good for the rules above it. Wheelchairs have no door rule (they take 2 seats).
W_UNSEATED = 100_000  # per seat unit without a seat
W_SPLIT = 20_000  # a family on more tables than it needs
W_MOVED = 5_000  # Adjust mode: per person moved from the previous plan
W_CLOSE_ROW = 400  # close family: per seat unit and row away from the stage
W_CLOSE_OFF_STAGE = 200  # close family: per seat unit at a table not straight in front of the stage
W_FRONT_ROW = 100  # everyone: per seat unit and row away from the stage, so the front rows fill first
W_OPEN_TABLE = 50  # per table in use, so families share tables and fill them instead of half-filling many
W_APART = 150  # enemies at neighbouring tables (sharing a table is never allowed)
W_TOGETHER_FAR = 100  # "together" families not even at neighbouring tables
W_TOGETHER_OTHER_TABLE = 30  # "together" families at neighbouring tables, not the same one
W_ELDER_COLD = 40  # elder at a cold table, times (2 - warmth)
W_ELDER_WARMTH = 10  # elder, per warmth step below the warmest
W_MIXED_SIDE = 5  # a table shared by bride's-side and groom's-side families

SEED = 7
ROUNDS = 450  # improvement steps
STALL = 150  # stop early after this many steps without a better plan
TABLES_PER_STEP = 6
EFFORT_PER_STEP = 0.05  # deterministic time per step
WALL_LIMIT_SECONDS = 90  # safety net below the Lambda timeout; normally never reached


# The hall comes from DynamoDB (HALL#main, written from backend-aws/hall/hall-layout.json), the same data
# the rule checker (lambda/api/src/lib/rules.ts) reads. use_hall() fills these in place, so modules that
# imported them (explain.py) see the change.
HALL = {"width": 0}
TABLE = {}  # tableId -> {id, row, rowIndex, shape, x, y, warmth, doorId, doorDistance, facesStage}
TABLES = []
NEAR = {}


def use_hall(layout):
    """Loads a hall layout: the dict in hall-layout.json, or the same rebuilt from DynamoDB items.

    Door distance and neighbours are worked out exactly as the rule checker does it.
    """
    rows = {r["label"]: i for i, r in enumerate(layout["rows"])}
    doors = sorted(layout["doors"], key=lambda d: d["x"])
    names = ["left", "centre", "right"] if len(doors) == 3 else [f"door {i + 1}" for i in range(len(doors))]

    def door(t):
        far = [math.hypot(d["x"] + d["width"] / 2 - t["x"], d["y"] - t["y"]) for d in doors]
        i = min(range(len(doors)), key=far.__getitem__)
        return names[i], round(far[i] / UNITS_PER_METRE, 1)

    stage = layout["stage"]
    left, right = float(stage["x"]), float(stage["x"]) + float(stage["width"])
    HALL.clear()
    HALL.update(width=float(layout["width"]))
    TABLE.clear()
    for t in sorted(layout["tables"], key=lambda t: int(t["number"])):
        door_id, door_m = door(t)
        TABLE[t["tableId"]] = {
            "id": t["tableId"],
            "row": t["row"],
            "rowIndex": rows[t["row"]],
            "shape": t["shape"],
            "x": float(t["x"]),
            "y": float(t["y"]),
            "warmth": int(t["warmth"]),
            "doorId": door_id,
            "doorDistance": door_m,
            "facesStage": left <= float(t["x"]) <= right,  # straight in front of the stage, not off to a side
        }
    TABLES[:] = list(TABLE)
    NEAR.clear()
    NEAR.update({a: {b for b in TABLES if neighbours(a, b)} for a in TABLES})


def load_hall_file(path):
    use_hall(json.loads(Path(path).read_text()))


def distance(a, b):
    return math.hypot(TABLE[a]["x"] - TABLE[b]["x"], TABLE[a]["y"] - TABLE[b]["y"])


def neighbours(a, b):
    """The same table or next to each other: centres closer than NEIGHBOUR_DISTANCE, as in lib/rules.ts."""
    return distance(a, b) < NEIGHBOUR_DISTANCE


def close_enough(a, b, parts):
    """May two parts of one family sit at a and b, when it needs this many tables? Two tables must be neighbours."""
    return neighbours(a, b) if parts <= 2 else distance(a, b) < NEIGHBOUR_DISTANCE * (parts - 1)


def units(person):
    """A wheelchair takes two seat spaces."""
    return 2 if person["wheelchair"] else 1


def solve(families, people, relations, previous=None, mode="fresh", rounds=ROUNDS):
    """Returns {personId: {"table": "T01", "seat": 1..10}}. People who do not fit are left out.

    previous (personId -> {table, seat}) is the plan to stay close to; only used when mode is "adjust".
    """
    if not TABLE:
        raise RuntimeError("No hall loaded: call use_hall() first")
    problem = Problem(families, people, relations, previous if mode == "adjust" else None)
    if not problem.families:
        return {}
    deadline = time.monotonic() + WALL_LIMIT_SECONDS
    plan = problem.improve(problem.pack(), rounds, deadline)
    if problem.unseated(plan):
        # Small families sit at one table. Give that up only when someone would otherwise have no seat.
        problem.allow_split = True
        split = problem.improve(plan, rounds, deadline)
        if problem.unseated(split) < problem.unseated(plan):
            plan = split
    return _number_seats(plan, problem)


class Problem:
    """One wedding. A plan here is {personId: table}; people without a seat are missing from it."""

    def __init__(self, families, people, relations, previous):
        coming = sorted((f for f in families if f["rsvp"] == "yes"), key=lambda f: f["familyId"])
        self.members = {f["familyId"]: [] for f in coming}
        for p in sorted(people, key=lambda p: p["personId"]):
            if p["familyId"] in self.members:
                self.members[p["familyId"]].append(p)
        self.families = {f["familyId"]: f for f in coming if self.members[f["familyId"]]}
        self.need = {fid: sum(units(p) for p in self.members[fid]) for fid in self.families}
        self.relations = sorted(
            (r for r in relations if r["a"] in self.families and r["b"] in self.families),
            key=lambda r: (r["a"], r["b"]),
        )
        self.previous = previous or {}
        self.allow_split = False

    # ---- measuring a plan

    def tables_of(self, plan):
        return {fid: {plan[p["personId"]] for p in self.members[fid] if p["personId"] in plan} for fid in self.families}

    def unseated(self, plan):
        return sum(units(p) for fid in self.families for p in self.members[fid] if p["personId"] not in plan)

    def fewest(self, fid):
        return math.ceil(self.need[fid] / CAP)

    def can_split(self, fid):
        return self.allow_split and len(self.members[fid]) >= 4

    def person_cost(self, p, t):
        """How bad table t is for one person (R10-R14)."""
        f, info = self.families[p["familyId"]], TABLE[t]
        c = units(p) * info["rowIndex"] * W_FRONT_ROW
        if f["close"]:
            c += units(p) * (W_CLOSE_ROW * info["rowIndex"] + W_CLOSE_OFF_STAGE * (not info["facesStage"]))
        if p["elder"]:
            c += W_ELDER_WARMTH * (4 - info["warmth"])
            if info["warmth"] <= COLD_MAX:
                c += W_ELDER_COLD * (2 - info["warmth"])
        return c + self.moved_cost(p, t)

    def moved_cost(self, p, t):
        old = self.previous.get(p["personId"])
        return W_MOVED if old and old["table"] != t else 0

    def cost(self, plan):
        """Total penalty of a plan. Lower is better."""
        tables = self.tables_of(plan)
        total = W_UNSEATED * self.unseated(plan)
        for fid in self.families:
            total += sum(self.person_cost(p, plan[p["personId"]]) for p in self.members[fid] if p["personId"] in plan)
            total += W_SPLIT * max(0, len(tables[fid]) - self.fewest(fid))
        for r in self.relations:
            a, b = tables[r["a"]], tables[r["b"]]
            if not a or not b:
                continue
            near = any(u in NEAR[t] for t in a for u in b)
            if r["type"] == "dislike":
                total += W_APART * near
            else:
                total += W_TOGETHER_FAR * (not near) + W_TOGETHER_OTHER_TABLE * (not a & b)
        sides = {}
        for fid, ts in tables.items():
            for t in ts:
                sides.setdefault(t, set()).add(self.families[fid]["side"])
        total += W_MIXED_SIDE * sum({"bride", "groom"} <= s for s in sides.values())
        return total + W_OPEN_TABLE * len(sides)

    # ---- searching

    def pack(self):
        """Step 1: a first plan that breaks no hard rule. Biggest families first, each at the table they fill best."""
        plan, room = {}, dict.fromkeys(TABLES, CAP)
        here = {t: set() for t in TABLES}
        dislikes = {fid: set() for fid in self.families}
        for r in self.relations:
            if r["type"] == "dislike":
                dislikes[r["a"]].add(r["b"])
                dislikes[r["b"]].add(r["a"])

        def seat(fid, parts):
            """parts: {table: people}. Seats them if there is room and no disliked family is there."""
            if any(sum(map(units, ps)) > room[t] or here[t] & dislikes[fid] for t, ps in parts.items()):
                return False
            for t, ps in parts.items():
                here[t].add(fid)
                for p in ps:
                    plan[p["personId"]] = t
                    room[t] -= units(p)
            return True

        # Adjust mode: families stay at their old tables where that is still allowed.
        waiting = []
        for fid in self.families:
            parts = self.old_parts(fid)
            if not parts or not seat(fid, parts):
                waiting.append(fid)

        for fid in sorted(waiting, key=lambda fid: (not self.families[fid]["close"], -self.need[fid], fid)):
            groups = self.even_groups(fid)
            for first in sorted(TABLES, key=lambda t: (TABLE[t]["rowIndex"], room[t], t)):
                tables = [first]
                for group in groups[1:]:
                    size = sum(map(units, group))
                    fits = (t for t in TABLES if t not in tables and room[t] >= size and not here[t] & dislikes[fid])
                    tables += [t for t in fits if all(close_enough(t, u, len(groups)) for u in tables)][:1]
                if len(tables) == len(groups) and seat(fid, dict(zip(tables, groups))):
                    break
        return plan

    def old_parts(self, fid):
        """{table: people} from the previous plan, with new members added. None if it is not usable as it is."""
        parts, new = {}, []
        for p in self.members[fid]:
            old = self.previous.get(p["personId"])
            if old and old["table"] in TABLE:
                parts.setdefault(old["table"], []).append(p)
            else:
                new.append(p)
        if not parts or len(parts) != self.fewest(fid):
            return None
        for p in new:
            min(parts.values(), key=lambda ps: sum(map(units, ps))).append(p)
        smallest = min(sum(map(units, ps)) for ps in parts.values())
        together = all(close_enough(a, b, len(parts)) for a in parts for b in parts)
        return parts if len(parts) == 1 or (together and smallest >= self.smallest_part(fid)) else None

    def even_groups(self, fid):
        """The family in as few groups as possible (one, when it fits at one table), about equally big."""
        groups = [[] for _ in range(self.fewest(fid))]
        for p in sorted(self.members[fid], key=lambda p: -units(p)):
            min(groups, key=lambda g: sum(map(units, g))).append(p)
        return groups

    def smallest_part(self, fid):
        """R5: about 60 / 40 when a family needs two tables."""
        return math.floor(0.8 * self.need[fid] / self.fewest(fid))

    def improve(self, plan, rounds, deadline):
        """Step 2."""
        rng = random.Random(SEED)
        best, stall = self.cost(plan), 0
        for _ in range(rounds):
            if stall >= STALL or time.monotonic() > deadline:
                break
            tables_of = self.tables_of(plan)
            tables = self.pick_tables(rng, tables_of)
            # Only families that sit entirely at these tables can move, plus two that have no seat yet.
            free = {fid for fid, ts in tables_of.items() if ts and ts <= tables}
            waiting = [fid for fid in self.families if any(p["personId"] not in plan for p in self.members[fid])]
            free |= {fid for fid in rng.sample(waiting, min(2, len(waiting))) if tables_of[fid] <= tables}
            found = self.solve_part(plan, free, sorted(tables))
            cost = self.cost(found) if found is not None else math.inf
            stall = 0 if cost < best else stall + 1
            if cost <= best:
                plan, best = found, cost
        return plan

    def pick_tables(self, rng, tables_of):
        """A few tables worth looking at together: neighbours, tables of related families, or any."""
        way = rng.random()
        picked = set()
        if way < 0.35 and self.relations:
            for r in rng.sample(self.relations, min(2, len(self.relations))):
                picked |= tables_of[r["a"]] | tables_of[r["b"]]
        elif way < 0.6:
            around = sorted(NEAR[rng.choice(TABLES)])
            picked |= set(rng.sample(around, min(4, len(around))))
        else:
            fid = rng.choice(list(self.families))
            picked |= tables_of[fid]
        others = [t for t in TABLES if t not in picked]
        rng.shuffle(others)
        while len(picked) < TABLES_PER_STEP:
            picked.add(others.pop())
        # A family split over several tables only moves as a whole.
        for ts in tables_of.values():
            if len(ts) > 1 and ts & picked and len(picked) < TABLES_PER_STEP + 3:
                picked |= ts
        return picked

    def solve_part(self, plan, free, tables):
        """Seats the free families at the given tables in the best way; everyone else stays where they are.

        Returns the new plan, or None when nothing was found.
        """
        m = cp_model.CpModel()
        cost = []
        room = dict.fromkeys(tables, CAP)
        kept = {}
        for fid in self.families:
            if fid not in free:
                for p in self.members[fid]:
                    t = plan.get(p["personId"])
                    if t is None:
                        continue
                    kept[p["personId"]] = t
                    if t in room:
                        room[t] -= units(p)
        kept_tables = self.tables_of(kept)

        y, x = {}, {}  # y[family, table]: used by the family; x[person, table]: only for split families
        load = {t: [] for t in tables}
        for fid in sorted(free):
            group = self.members[fid]
            began = {plan[p["personId"]] for p in group if p["personId"] in plan}
            for t in tables:
                y[fid, t] = m.new_bool_var("")
                m.add_hint(y[fid, t], t in began)
            if self.fewest(fid) == 1 and not self.can_split(fid):  # R4: one table for the whole family
                used = [y[fid, t] for t in tables]
                m.add_at_most_one(used)
                cost.append(W_UNSEATED * self.need[fid] * (1 - sum(used)))
                for t in tables:
                    load[t].append(self.need[fid] * y[fid, t])
                    cost.append(sum(self.person_cost(p, t) for p in group) * y[fid, t])
            else:
                self.add_split_family(m, cost, load, fid, tables, y, x, plan)

        for t in tables:  # R2
            m.add(sum(load[t]) <= room[t])
        for r in self.relations:
            if r["a"] in free or r["b"] in free:
                self.add_relation(m, cost, r, free, kept_tables, tables, y)
        for t in tables:
            self.add_one_side(m, cost, t, free, kept_tables, y)
            if not any(t in ts for ts in kept_tables.values()):  # a table someone stays at is in use anyway
                used = m.new_bool_var("")
                for fid in free:
                    m.add_implication(y[fid, t], used)
                cost.append(W_OPEN_TABLE * used)

        m.minimize(sum(cost))
        solver = cp_model.CpSolver()
        solver.parameters.num_workers = 1
        solver.parameters.random_seed = SEED
        solver.parameters.max_deterministic_time = EFFORT_PER_STEP
        if solver.solve(m) not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            return None

        result = dict(kept)
        for fid in free:
            for p in self.members[fid]:
                pid = p["personId"]
                for t in tables:
                    if solver.value(x[pid, t] if (pid, t) in x else y[fid, t]):
                        result[pid] = t
        return result

    def add_split_family(self, m, cost, load, fid, tables, y, x, plan):
        """R5: a family that may use several tables. One choice per person and table."""
        group, need, fewest = self.members[fid], self.need[fid], self.fewest(fid)
        most = fewest + 1 if self.can_split(fid) else fewest
        for p in group:
            pid = p["personId"]
            for t in tables:
                x[pid, t] = m.new_bool_var("")
                m.add_hint(x[pid, t], plan.get(pid) == t)
                m.add_implication(x[pid, t], y[fid, t])
                cost.append(self.person_cost(p, t) * x[pid, t])
            here = [x[pid, t] for t in tables]
            m.add_at_most_one(here)
            cost.append(W_UNSEATED * units(p) * (1 - sum(here)))

        used = [y[fid, t] for t in tables]
        m.add(sum(used) <= most)
        if most > 1:  # the tables are next to each other
            for i, a in enumerate(tables):
                for b in tables[i + 1 :]:
                    if not close_enough(a, b, most):
                        m.add_at_most_one([y[fid, a], y[fid, b]])
        for t in tables:
            size = sum(units(p) * x[p["personId"], t] for p in group)
            load[t].append(size)
            if self.can_split(fid):  # nobody is left alone
                m.add(sum(x[p["personId"], t] for p in group) >= 2 * y[fid, t])
            else:  # about 60 / 40 when there are two tables
                m.add(size >= self.smallest_part(fid) * y[fid, t])
        # R9 (an elder sits with someone of their family) holds: every part has two people or more.
        if self.can_split(fid):
            extra = m.new_int_var(0, 1, "")
            m.add(extra >= sum(used) - fewest)
            cost.append(W_SPLIT * extra)

    def add_one_side(self, m, cost, t, free, kept_tables, y):
        """A table shared by bride's-side and groom's-side families costs W_MIXED_SIDE."""
        present = []
        for side in ("bride", "groom"):
            if any(t in ts and self.families[fid]["side"] == side for fid, ts in kept_tables.items()):
                present.append(1)
                continue
            here = [y[fid, t] for fid in sorted(free) if self.families[fid]["side"] == side]
            if here:
                v = m.new_bool_var("")
                for h in here:
                    m.add_implication(h, v)
                present.append(v)
        if len(present) == 2 and not all(isinstance(v, int) for v in present):
            mixed = m.new_bool_var("")
            m.add(mixed >= present[0] + present[1] - 1)
            cost.append(W_MIXED_SIDE * mixed)

    def add_relation(self, m, cost, r, free, kept_tables, tables, y):
        """R6-R8. A family that stays put counts as a constant."""
        a, b = r["a"], r["b"]

        def places(fid):
            """Where the family can be: {table: variable, or 1 when it is fixed there}."""
            if fid in free:
                return {t: y[fid, t] for t in tables}
            return dict.fromkeys(kept_tables[fid], 1)

        at_a, at_b = places(a), places(b)
        if not at_a or not at_b:
            return
        if r["type"] == "dislike":
            near = m.new_bool_var("")
            cost.append(W_APART * near)
            for t, here in at_a.items():
                if t in at_b:
                    m.add(here + at_b[t] <= 1)
                for u, there in at_b.items():
                    if u in NEAR[t]:
                        m.add(here + there <= 1 + near)
            return

        # near / same may be true only if some table of a is near / equal to a table of b.
        ways_near, ways_same = [], []
        for t, here in at_a.items():
            around = [there for u, there in at_b.items() if u in NEAR[t]]
            if around:
                way = m.new_bool_var("")
                m.add(way <= here)
                m.add(way <= sum(around))
                ways_near.append(way)
            if t in at_b:
                way = m.new_bool_var("")
                m.add(way <= here)
                m.add(way <= at_b[t])
                ways_same.append(way)
        far, other = m.new_bool_var(""), m.new_bool_var("")
        m.add(sum(ways_near) + far >= 1)
        m.add(sum(ways_same) + other >= 1)
        cost.append(W_TOGETHER_FAR * far)
        cost.append(W_TOGETHER_OTHER_TABLE * other)


def _number_seats(plan, problem):
    """Step 3: seat numbers 1-10. Families sit side by side; a wheelchair takes seats n and n+1."""
    at_table = {t: [] for t in TABLES}
    for fid in problem.families:
        group = sorted(problem.members[fid], key=lambda p: (not p["wheelchair"], not p["elder"], p["personId"]))
        for p in group:
            if p["personId"] in plan:
                at_table[plan[p["personId"]]].append(p)

    seats = {}
    for t, group in at_table.items():
        numbers = _keep_old_numbers(t, group, problem.previous)
        if numbers is None:
            numbers, at = {}, 1
            for p in group:
                numbers[p["personId"]] = at
                at += units(p)
        for pid, seat in numbers.items():
            seats[pid] = {"table": t, "seat": seat}
    return seats


def _keep_old_numbers(table, group, previous):
    """Everyone who was at this table keeps their seat. None if the newcomers do not fit around them."""
    if not any(previous.get(p["personId"], {}).get("table") == table for p in group):
        return None
    taken, numbers, newcomers = set(), {}, []
    for p in group:
        old = previous.get(p["personId"])
        spaces = set(range(old["seat"], old["seat"] + units(p))) if old and old["table"] == table else None
        if spaces and not spaces & taken and max(spaces) <= CAP:
            taken |= spaces
            numbers[p["personId"]] = old["seat"]
        else:
            newcomers.append(p)
    for p in sorted(newcomers, key=lambda p: -units(p)):
        for at in range(1, CAP + 2 - units(p)):
            spaces = set(range(at, at + units(p)))
            if not spaces & taken:
                taken |= spaces
                numbers[p["personId"]] = at
                break
        else:
            return None
    return numbers
