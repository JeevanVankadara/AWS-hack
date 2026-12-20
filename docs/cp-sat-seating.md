# Seating solver: rules, CP-SAT and how the code uses it

> **Status (2026-12-19).** Built: [`backend-aws/lambda/solver`](../backend-aws/lambda/solver), a Python Lambda using
> Google OR-Tools CP-SAT. The old greedy solver that ran in the browser is gone. Plans are stored in DynamoDB.
> This document covers the seating rules, what CP-SAT is, and how each rule is handled.

---

## 1. The problem in one paragraph

One fixed banquet hall has **40 tables of 10 seats each (400 seats)**: 30 round and 10 rectangle tables in
7 rows (A–G). Row A is nearest the stage. Windows run along the left and right walls, and three doors are on
the back wall. Families RSVP and give a card per member, saying whether that member is an elder and whether
they use a wheelchair. The organiser can also mark pairs of families as *dislike* or *together*, and mark a
family as *close* to the bride or groom. The solver puts every person who is coming at a table and a seat so
the rules below hold, and it explains each choice ("Why this table?").

### Hall data the solver uses (read from DynamoDB `HALL#main` on every run, the same data the rule checker reads)

| Field | Meaning |
|---|---|
| `id` | `T01`…`T40` |
| `row`, `rowIndex` | `A`…`G`, `0`…`6`. A lower `rowIndex` is nearer the stage |
| `shape` | `round` (rows A, C, D, F, G: 6 each) or `rectangle` (rows B, E: 5 each) |
| `x`, `y` | Position in hall units (680 × 640, 22.4 units per metre) |
| `warmth` | `0` (coldest, by the window walls) to `4` (warmest, the centre). Warmth `≤ 1` counts as **cold** |
| `doorId`, `doorDistance` | Worked out by the solver: nearest door (`left`/`centre`/`right`) and the distance to it in metres, as the rule checker measures it |
| `NEIGHBOUR_DISTANCE` | `130` hall units. Two tables whose centres are closer than this are **neighbours**. The rule checker uses the same value on the same hall |

The source is [`backend-aws/hall/hall-layout.json`](../backend-aws/hall/hall-layout.json), stored once in DynamoDB
(`HALL#main`, by `npm run seed:hall`). The website draws the hall at its own scale, but shows the same warmth and door distances.

After the solver makes a plan it calls the rule checker Lambda (`CHECK_FUNCTION`) and saves its report with the plan
as `check` (score 0-100, valid, violations). If the checker fails, the plan is still saved, without `check`.

---

## 2. The rules

**Hard** rules must always hold. **Soft** rules are preferences: breaking one costs penalty points and lowers
the plan's confidence score.

| # | Rule | Kind |
|---|---|---|
| R1 | Only families with `rsvp = "yes"` are seated | Hard |
| R2 | A table holds at most 10 **seat units**. A wheelchair user takes **2 units**, side by side | Hard |
| R3 | Several families may share a table (for example 2 + 3 + 5) | Allowed |
| R4 | A family of 10 seat units or fewer sits at **one** table | Hard, unless someone would otherwise have no seat |
| R5 | A family of more than 10 units is split across **neighbouring** tables, about 60 / 40 | Hard + soft |
| R6 | Two families marked **dislike** never share a table | Hard |
| R7 | Two families marked **dislike** are not at neighbouring tables either (they need not be at opposite ends) | Soft |
| R8 | Families marked **together** share a table if they fit, or else sit at neighbouring tables | Soft |
| R9 | An **elder** always has at least one member of their own family at the same table | Hard |
| R10 | Elders are kept off **cold** (window) tables. If there is no other choice, they are seated there and the confidence score drops | Soft |
| R11 | *(Removed 2026-12-20: wheelchair users have no door rule. They still take 2 seats.)* | — |
| R12 | **Close** families sit nearest the stage: row A, at the tables straight in front of the stage | Soft (first) |
| R13 | A table shared by several families holds one side: bride's side with bride's side, groom's with groom's | Soft (last) |
| R17 | The **front rows fill first**: families share tables and fill them, and no table is left empty in front of people sitting further back | Soft (second) |
| R14 | **Adjust** mode moves as few people as possible from the previous plan. **Fresh** mode ignores the previous plan | Soft (very strong in Adjust) |
| R15 | Rectangle tables are never joined | Hard (for now) |
| R16 | If more people come than there are seats, the plan still comes out and lists who could not be seated | Output |

**Order of the soft rules** (organiser, 2026-12-20): close families in front (R12) > front rows filled first (R17)
> enemies not at neighbouring tables (R7) > together (R8) > elders warm (R10) > one side per table (R13).

Set aside for now: custom tags (Veg, Kids, VIP levels), joining rectangles, and over-capacity suggestions
("add 1 round table").

---

## 3. How the solver works

1. **Pack.** Biggest families first, each at the table they fill best, without breaking a hard rule. In Adjust mode
   everyone starts at their old table.
2. **Improve** (up to 450 steps; stops after 150 without a better plan). Take 6 tables (neighbours, tables of related
   families, or any), empty them, and let CP-SAT seat those families in the best way while everyone else stays put.
   Keep the result unless it is worse. This is called *large neighbourhood search*.
3. If someone still has no seat, step 2 runs again with small families allowed to split. That is kept only if it seats more people.
4. **Number the seats.** Families sit side by side, a wheelchair user takes two seats, and in Adjust mode people keep
   their old seat number.
5. **Explain** (`explain.py`): reasons, problems, confidence and who moved.

**Why not one big CP-SAT model?** It was tried on the 350-person test wedding. With a fixed amount of work it was slow
to seat everyone, and its fast parallel search gives a different plan every time. Small steps on one thread are
repeatable, so the same data always gives the same plan, and they suit the one CPU a Lambda has.
The plan is very good but **not proven to be the best possible**.

**Result on that wedding** (313 coming, 373 of 400 seats needed), old greedy solver against this one:

| Problem | Greedy | Now |
|---|---|---|
| Elder at a cold table | 13 | about 2 |
| Wheelchair user more than 7 m from a door (at least 20 cannot be avoided) | 31 | about 28 |
| "Together" families not near each other | 10 | about 3 |
| People split from their whole family | 4 | 0 |

---

## 4. What CP-SAT is

**CP-SAT** is the constraint solver in Google's open-source **OR-Tools** (`pip install ortools`, Python module
`ortools.sat.python.cp_model`). You describe:

- **Variables:** booleans and bounded integers (for example "family *f* uses table *t*" or "how many of
  family *f* sit at table *t*").
- **Constraints:** linear (in)equalities, implications, `AddBoolOr`, `AddAllowedAssignments`, and
  constraints that apply only when a boolean is true (`OnlyEnforceIf`).
- **An objective:** a linear expression to minimise or maximise.

The solver then searches for the assignment that satisfies every constraint and gives the best objective.

### How it searches (enough to reason about it)

- **SAT core with lazy clause generation.** Integer constraints are turned into boolean clauses only when
  needed. When the search hits a dead end, it **learns a new clause** that explains why, so it never repeats
  the same mistake. This is why it handles "never at the same table" and capacity rules so well.
- **Propagation.** Every decision immediately narrows the other variables. For example, putting a family of
  8 at `T14` leaves only 2 units at `T14` for everyone else.
- **LP relaxation.** A linear-programming version of the model gives a **lower bound** on the objective, so
  the solver knows how far the current plan is from the best possible one (the *gap*).
- **Portfolio of parallel workers.** With `num_workers = 8`, different strategies (search heuristics, LNS,
  i.e. "destroy part of the plan and rebuild it", feasibility jumps) run at the same time and share what
  they find.
- **Anytime.** Stop it at any time limit and it returns the best plan found so far, with status `FEASIBLE`.
  If it finished the proof, the status is `OPTIMAL`.

### Things CP-SAT needs from us

- **Integer coefficients only.** Distances and weights are scaled and rounded (for example metres × 10).
- **Bounded domains.** Every integer variable has a range (here `0..10`).
- **A model that is always feasible.** If more people come than there are seats, a hard "everyone sits"
  rule makes the model `INFEASIBLE` with no plan at all. So we add **slack variables** ("unseated units")
  with a huge penalty instead (R16).

---

## 5. The model of one step

| Variable | Meaning |
|---|---|
| `y[f,t]` | Family `f` uses table `t`. For a family that fits at one table this is the only variable |
| `x[p,t]` | Person `p` sits at table `t`. Only for families that need more than one table |

| Hard rule | Constraint |
|---|---|
| R2 capacity | Seat units at a table ≤ the free units there |
| R4 | A family of 10 units or fewer uses at most one table |
| R5 | A bigger family uses as few tables as possible, close together, each with at least 40 % (for two tables) |
| R6 | `y[a,t] + y[b,t] ≤ 1` for families who dislike each other |
| R9 | Follows from R4 and R5: every part of a family has at least two people |

The objective adds up penalties (constants at the top of `solver.py`):

| Penalty | Weight | Rule |
|---|---|---|
| Seat unit without a seat | 100 000 | R16 |
| Small family split | 20 000 | R4 |
| Person moved (Adjust) | 5 000 | R14 |
| Close family, per row from the stage and seat unit | 400 | R12 |
| Close family, per seat unit at a table not straight in front of the stage | 200 | R12 |
| Everyone, per row from the stage and seat unit | 100 | R17 |
| Dislike at neighbouring tables | 150 | R7 |
| Together, but not near | 100 | R8 |
| Each table in use | 50 | R17 |
| Elder at a cold table | 40 × (2 − warmth) | R10 |
| Together, but not at the same table | 30 | R8 |
| Elder, per step below the warmest | 10 | R10 |
| Table shared by the bride's and the groom's side | 5 | R13 |

Each weight is smaller than the cheapest move the rule above it would need, so a lower rule only chooses between
plans that are equally good for the rules above it.

---

## 6. How it runs in AWS

```
Organiser presses Regenerate (Adjust | Fresh)
  → POST /marriages/{id}/plans     saves PLANRUN = running, starts the solver Lambda in the background, replies 202
  → solver Lambda                  reads the marriage, solves, explains, saves a draft PLAN#<version>, PLANRUN = done | failed
  → website                        asks GET /marriages/{id}/plans every 2 s until the run is over
Approve makes the draft visible to families; Undo deletes it.
```

- **No Step Functions:** there is one step, so a background call to one Lambda is enough.
- **Packaging:** a normal zip (about 170 MB unpacked). The `Makefile` installs the Linux wheels, so Docker is not needed.
- **Privacy:** families get only their own seats. Reasons and problems name families who dislike each other, so they
  go to the organiser only.
- **Tests:** `lambda/solver/tests`, including the 350-person wedding.

---

## 7. Glossary

| Term | Meaning |
|---|---|
| Seat unit | One chair space. A wheelchair takes 2 |
| Cold table | `warmth ≤ 1`, next to the window walls |
| Neighbouring tables | Table centres closer than 130 hall units |
| Hard constraint | Must hold. CP-SAT never breaks it |
| Soft constraint | Breaking it adds penalty to the objective |
| Slack variable | A variable that absorbs what cannot fit, so the model is never infeasible |
| Optimal / feasible | Proven best plan / a valid plan, not yet proven best |
| Adjust / Fresh | Regenerate keeping people where they were / from scratch |
