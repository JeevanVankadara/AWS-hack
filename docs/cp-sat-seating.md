# Seating solver: rules, CP-SAT and how the code uses it

> **Status (2026-12-19).** CP-SAT is **not in the code yet**. The plan that works today comes from a
> **greedy, score-based solver** in TypeScript ([`Frontend/src/lib/solver.ts`](../Frontend/src/lib/solver.ts)),
> run in the browser. The design is to move seating to a **Python Lambda using Google OR-Tools CP-SAT**,
> started by Regenerate through API Gateway and Step Functions (see [`docs/ui-pages.md`](ui-pages.md), the
> row "Regenerate / approve / undo / my seat: *not built yet*").
> This document covers three things:
> 1. The seating rules (what any solver must do).
> 2. The solver in the code today, and where it falls short of the rules.
> 3. CP-SAT, and how each rule becomes a CP-SAT constraint or objective term.

---

## 1. The problem in one paragraph

One fixed banquet hall has **40 tables of 10 seats each (400 seats)**: 30 round and 10 rectangle tables in
7 rows (A–G). Row A is nearest the stage. Windows run along the left and right walls, and three doors are on
the back wall. Families RSVP and give a card per member, saying whether that member is an elder and whether
they use a wheelchair. The organiser can also mark pairs of families as *dislike* or *together*, and mark a
family as *close* to the bride or groom. The solver puts every person who is coming at a table and a seat so
the rules below hold, and it explains each choice ("Why this table?").

### Hall data the solver uses (`Frontend/src/lib/hall.ts`)

| Field | Meaning |
|---|---|
| `id` | `T01`…`T40` |
| `row`, `rowIndex` | `A`…`G`, `0`…`6`. A lower `rowIndex` is nearer the stage |
| `shape` | `round` (rows A, C, D, F, G: 6 each) or `rect` (rows B, E: 5 each) |
| `x`, `y` | Position in hall units (1000 × 800) |
| `warmth` | `0` (coldest, by the window walls) to `4` (warmest, the centre). Warmth `≤ 1` counts as **cold** |
| `doorId`, `doorDistance` | Nearest door (`left`/`centre`/`right`) and the distance to it in metres |
| `NEIGHBOUR_DISTANCE` | `190` hall units. Two tables closer than this are **neighbours** |

The server copy of the layout is [`backend-aws/hall/hall-layout.json`](../backend-aws/hall/hall-layout.json),
stored once in DynamoDB as `HALL#main / META`.

---

## 2. The rules

**Hard** rules must always hold. **Soft** rules are preferences: breaking one costs penalty points and lowers
the plan's confidence score.

| # | Rule | Kind |
|---|---|---|
| R1 | Only families with `rsvp = "yes"` are seated | Hard |
| R2 | A table holds at most 10 **seat units**. A wheelchair user takes **2 units**, side by side | Hard |
| R3 | Several families may share a table (for example 2 + 3 + 5) | Allowed |
| R4 | A family of 10 seat units or fewer sits at **one** table | Hard (today it is a penalty; see §3.3) |
| R5 | A family of more than 10 units is split across **neighbouring** tables, about 60 / 40 | Hard + soft |
| R6 | Two families marked **dislike** never share a table | Hard |
| R7 | Two families marked **dislike** sit as **far apart** as possible (never at neighbouring tables, if avoidable) | Soft |
| R8 | Families marked **together** share a table if they fit, or else sit at neighbouring tables | Soft |
| R9 | An **elder** always has at least one member of their own family at the same table | Hard |
| R10 | Elders are kept off **cold** (window) tables. If there is no other choice, they are seated there and the confidence score drops | Soft (strong) |
| R11 | **Wheelchair** users are seated near a door. For an elder in a wheelchair, **warmth matters more** than the door | Soft |
| R12 | **Close** families sit nearer the stage (low `rowIndex`) | Soft |
| R13 | Bride's side prefers the left half of the hall, groom's side the right | Soft (small) |
| R14 | **Adjust** mode moves as few people as possible from the previous plan. **Fresh** mode ignores the previous plan | Soft (very strong in Adjust) |
| R15 | Rectangle tables are never joined | Hard (for now) |
| R16 | If more people come than there are seats, the plan still comes out and lists who could not be seated | Output |

Set aside for now: custom tags (Veg, Kids, VIP levels), joining rectangles, and over-capacity suggestions
("add 1 round table").

---

## 3. The solver in the code today (greedy)

**Where:** [`Frontend/src/lib/solver.ts`](../Frontend/src/lib/solver.ts), `solveSeating(input)`. It is called
from [`Frontend/src/lib/store.ts`](../Frontend/src/lib/store.ts) when the organiser presses Regenerate, and
tested in [`Frontend/src/test/solver.test.ts`](../Frontend/src/test/solver.test.ts).

### 3.1 Input and output

```ts
solveSeating({ families, people, relations, previous?, mode: "adjust" | "fresh" })
  → { seats: { [personId]: { table, seat } },     // seat 1..10
      reasons: { [familyId]: string[] },           // "Why this table?"
      problems: Problem[],                          // elder-cold, wheelchair-far, apart, together, split, unseated
      confidence: number,                           // 35..98
      movedIds: string[] }                          // people whose seat changed vs previous
```

### 3.2 How it works

1. **Filter:** keep families with `rsvp === "yes"` and their people. Build `dislike` and `together` maps.
2. **Order the families** by priority: has a wheelchair user (+8), has an elder (+4), close (+2), has a
   dislike (+1). Ties go to the bigger family first, then by name. Hard-to-place families go first.
3. **For each family**, place its members (wheelchair users first, then elders, then the rest):
   - Score **every** table that still has room, using `score(table, family, remainingPeople, whole)`.
   - Pick the highest-scoring table and seat as many of the remaining members there as fit. A wheelchair
     user needs 2 free seats side by side. In Adjust mode a person gets back their old seat number if it
     is free.
   - Repeat with anyone left over. This is how a family gets split.
   - If no table has a free seat, the rest of the family is recorded as **unseated**.
4. **Explain:** build `reasons` per family, and `problems` for every soft rule that was broken.
5. **Confidence** = `98 − Σ weight(problem)`, clamped to `[35, 98]`. Weights: apart 10, unseated 6,
   wheelchair-far 5, elder-cold 4, together 3, split 2.

### 3.3 The scoring function (the "soft rules" today)

| Term | Score | Rule |
|---|---|---|
| Group has a wheelchair user | `−12 × doorDistance` | R11 |
| Group has an elder | `+16 × warmth` | R10 |
| Close family | `−10 × rowIndex`. Not close: `+1.5 × rowIndex` | R12 |
| A disliked family is already at this table | `−5000` | R6 (as a penalty) |
| Nearest disliked family's table | `+45 × min(dist, 500)/500`, and `−80` if neighbouring | R7 |
| *Together* family | `+60` at the same table (only if the whole family fits), else `−dist/8` | R8 |
| Bride / groom side | `∓6 × x/width` | R13 |
| Adjust mode, table used before | `+600` | R14 |
| Family already started at another table | `−dist(first table)/3` | R5 |
| Whole remaining group fits | `+80` | R4 |
| Table already partly used | `+4` (fills tables instead of spreading) | — |

### 3.4 Limits of the greedy approach

The greedy solver is fast, simple and good enough for a demo. It **decides one family at a time and never
goes back**, so:

- **Order dependence.** An early family can take the last warm table that a later elder needed more. The
  plan is not the best one possible, only a reasonable one.
- **Hard rules are penalties, not guarantees.** R6 (dislike) is `−5000`. If a dislike family's only
  remaining space is at that table, they end up there anyway.
- **R9 (elder with a family member) is not enforced.** Elders are placed first, so they usually sit with
  their family, but a table with only one free seat can take the elder alone.
- **R4 / R5 split rule.** A family of 10 or fewer is still split if no single table has room. A family of
  more than 10 is not split about 60 / 40: the first table is filled as far as it goes.
- **No proof of quality.** There is no lower bound, so the code cannot say "this is the best plan" or "no
  plan without an elder at a cold table exists".

CP-SAT fixes all of these. It looks at all families and tables at once, treats hard rules as constraints that
can never be broken, and returns the plan with the **lowest total penalty**. It also reports whether that plan
is **proven optimal**.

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

## 5. The CP-SAT model for our hall

### 5.1 Two stages

1. **CP-SAT: which table** each family and person goes to. This is the hard part.
2. **Seat numbering inside each table:** a simple deterministic pass. Families sit next to each other
   round the table, a wheelchair user gets 2 adjacent spaces, and in Adjust mode people keep their old seat
   number when it is free. Because stage 1 already respects the 10-unit capacity, stage 2 always succeeds.

Choosing *tables* instead of *seats* makes the model about 10× smaller and removes a huge amount of symmetry:
seats 3 and 4 at the same table are interchangeable for every rule.

### 5.2 Sets and data

| Symbol | Meaning |
|---|---|
| `F` | Families that are coming |
| `T` | The 40 tables. `CAP = 10` |
| `units(p)` | `2` if wheelchair, else `1` |
| `S ⊆ people` | **Special** people: elders and wheelchair users. These are modelled one by one |
| `ord_f` | Number of ordinary (non-special) members of family `f` |
| `need_f` | Total seat units of `f` = `ord_f + Σ units(p)` over the special members of `f` |
| `NB(t)` | Tables neighbouring `t` (distance `< NEIGHBOUR_DISTANCE`) |
| `D`, `G` | Dislike pairs, together pairs |
| `prev_f` | Tables family `f` used in the previous plan (Adjust mode) |

### 5.3 Decision variables

| Variable | Domain | Meaning |
|---|---|---|
| `x[p,t]` | bool | Special person `p` sits at table `t` |
| `o[f,t]` | int `0..min(ord_f, 10)` | Ordinary members of `f` at `t` |
| `n[f,t]` | int `0..10` | Seat units of `f` at `t` = `o[f,t] + Σ units(p)·x[p,t]` |
| `y[f,t]` | bool | Family `f` uses table `t` (`n[f,t] > 0`) |
| `u_f` | int `0..need_f` | Units of `f` left unseated (slack, R16) |
| `z[a,b,t,t′]` | bool | Dislike pair `(a,b)` sits at neighbouring tables `t`, `t′` (R7) |
| `s[a,b,t]` | bool | Together pair `(a,b)` both sit at `t` (R8) |

Size for a full hall (about 100 families, about 80 special people): about 3,200 `x`, about 12,000
`o`/`n`/`y`, plus some hundreds of `z`/`s`. That is small for CP-SAT: expect a good plan in seconds.

### 5.4 Hard constraints

| Rule | Constraint |
|---|---|
| Link `n`, `y` | `n[f,t] = o[f,t] + Σ_{p∈S_f} units(p)·x[p,t]`; `n[f,t] ≤ 10·y[f,t]`; `n[f,t] ≥ y[f,t]` |
| Everyone seated or counted (R1, R16) | `Σ_t x[p,t] ≤ 1` for each special `p`; `Σ_t n[f,t] + u_f = need_f` |
| Capacity (R2) | `Σ_f n[f,t] ≤ 10` for every table `t` |
| One table for small families (R4) | if `need_f ≤ 10`: `Σ_t y[f,t] ≤ 1` |
| Large families split nearby (R5) | if `need_f > 10`: `Σ_t y[f,t] ≤ ⌈need_f / 10⌉`; for every non-neighbouring pair `t, t′`: `y[f,t] + y[f,t′] ≤ 1`; about 60 / 40: `n[f,t] ≥ ⌊0.4·need_f⌋ · y[f,t]` |
| Dislike never same table (R6) | `y[a,t] + y[b,t] ≤ 1` for every `(a,b) ∈ D`, every `t` |
| Elder has family at the table (R9) | for elder `p` in `f` with `need_f > units(p)`: `n[f,t] − units(p) ≥ 1`, **only if** `x[p,t]` |
| No joined rectangles (R15) | Nothing to add: each table is its own capacity |

The neighbour rule for large families is written for families of 11–20 units (two tables). A family above 20
needs 3 or more tables that cannot all be pairwise neighbours. For those, the pairwise rule becomes a soft
"distance from the family's first table" term.

### 5.5 Objective: minimise total penalty

All weights are integers. Bigger means more important. The order follows the confidence weights already in
the code (apart > unseated > wheelchair > elder-cold > together > split), plus Adjust stability on top.

| Term | Expression | Suggested weight | Rule |
|---|---|---|---|
| Unseated | `u_f` | 100 000 | R16 |
| Adjust: moved units | `n[f,t]` for `t ∉ prev_f` (Adjust mode only) | 5 000 | R14 |
| Dislike at neighbouring tables | `z[a,b,t,t′]` | 2 000 | R7 |
| Elder at a cold table | `x[p,t]·(2 − warmth_t)` when `warmth_t ≤ 1` | 1 500 | R10 |
| Elder warmth (gradient) | `x[p,t]·(4 − warmth_t)` | 150 | R10 |
| Wheelchair far from a door | `x[p,t]·round(10·doorDistance_t)` | 40 (×0.25 if the person is also an elder) | R11 |
| Together not at the same table | `−s[a,b,t]` (reward) | 600 | R8 |
| Close family far from the stage | `n[f,t]·rowIndex_t` (close families) | 60 | R12 |
| Not-close family near the stage | `n[f,t]·(6 − rowIndex_t)` | 5 | R12 |
| Wrong side of the hall | `n[f,t]·round(10·x_t/width)` (bride) or `·(10 − …)` (groom) | 3 | R13 |
| Extra tables used | `Σ_t y[f,t]` | 50 | R4/R5 |

Linking the soft-rule booleans:

```
z[a,b,t,t′] ≥ y[a,t] + y[b,t′] − 1        (t′ ∈ NB(t))     → AddBoolOr([¬y[a,t], ¬y[b,t′], z])
s[a,b,t] ≤ y[a,t],  s[a,b,t] ≤ y[b,t]                       → AddImplication(s, y[a,t]), AddImplication(s, y[b,t])
```

Because `z` is penalised and `s` is rewarded, the solver sets each one to its correct value on its own.

### 5.6 Sketch in Python (for the solver Lambda)

This is a design sketch, not code in the repo. Names follow the API items (`familyId`, `personId`, and so on).

```python
from math import ceil, floor, hypot
from ortools.sat.python import cp_model

CAP, NEIGHBOUR = 10, 190

def solve(tables, families, people, relations, previous=None, mode="fresh", time_limit=20):
    m = cp_model.CpModel()
    T = [t["id"] for t in tables]
    tab = {t["id"]: t for t in tables}
    dist = lambda a, b: hypot(tab[a]["x"] - tab[b]["x"], tab[a]["y"] - tab[b]["y"])
    nb = {t: [u for u in T if u != t and dist(t, u) < NEIGHBOUR] for t in T}

    fams = [f for f in families if f["rsvp"] == "yes"]
    members = {f["familyId"]: [p for p in people if p["familyId"] == f["familyId"]] for f in fams}
    units = lambda p: 2 if p["wheelchair"] else 1
    special = {fid: [p for p in ps if p["elder"] or p["wheelchair"]] for fid, ps in members.items()}

    x, o, n, y, u = {}, {}, {}, {}, {}
    cost = []

    for f in fams:
        fid = f["familyId"]
        ords = sum(1 for p in members[fid] if not (p["elder"] or p["wheelchair"]))
        need = ords + sum(units(p) for p in special[fid])
        u[fid] = m.NewIntVar(0, need, f"u_{fid}")
        for t in T:
            o[fid, t] = m.NewIntVar(0, min(ords, CAP), f"o_{fid}_{t}")
            y[fid, t] = m.NewBoolVar(f"y_{fid}_{t}")
            n[fid, t] = m.NewIntVar(0, CAP, f"n_{fid}_{t}")
            for p in special[fid]:
                x[p["personId"], t] = m.NewBoolVar(f"x_{p['personId']}_{t}")
            m.Add(n[fid, t] == o[fid, t] + sum(units(p) * x[p["personId"], t] for p in special[fid]))
            m.Add(n[fid, t] <= CAP * y[fid, t])
            m.Add(n[fid, t] >= y[fid, t])
        for p in special[fid]:
            m.Add(sum(x[p["personId"], t] for t in T) <= 1)
        m.Add(sum(n[fid, t] for t in T) + u[fid] == need)              # R16 slack
        cost.append(100_000 * u[fid])

        if need <= CAP:                                                 # R4
            m.Add(sum(y[fid, t] for t in T) <= 1)
        elif need <= 2 * CAP:                                           # R5
            m.Add(sum(y[fid, t] for t in T) <= ceil(need / CAP))
            for i, a in enumerate(T):
                for b in T[i + 1:]:
                    if b not in nb[a]:
                        m.Add(y[fid, a] + y[fid, b] <= 1)
            for t in T:
                m.Add(n[fid, t] >= floor(0.4 * need) * y[fid, t])

        for p in special[fid]:                                          # R9, R10, R11
            pid = p["personId"]
            for t in T:
                tb = tab[t]
                if p["elder"] and need > units(p):
                    m.Add(n[fid, t] - units(p) >= 1).OnlyEnforceIf(x[pid, t])
                if p["elder"]:
                    cost.append(150 * (4 - tb["warmth"]) * x[pid, t])
                    if tb["warmth"] <= 1:
                        cost.append(1_500 * (2 - tb["warmth"]) * x[pid, t])
                if p["wheelchair"]:
                    w = 10 if p["elder"] else 40
                    cost.append(w * round(10 * tb["doorDistance"]) * x[pid, t])

        for t in T:                                                     # R12, R13, extra tables
            row = tab[t]["rowIndex"]
            cost.append((60 * row if f["close"] else 5 * (6 - row)) * n[fid, t])
            side = round(10 * tab[t]["x"] / 1000)
            if f["side"] == "bride":
                cost.append(3 * side * n[fid, t])
            elif f["side"] == "groom":
                cost.append(3 * (10 - side) * n[fid, t])
            cost.append(50 * y[fid, t])

    for t in T:                                                         # R2
        m.Add(sum(n[f["familyId"], t] for f in fams) <= CAP)

    for r in relations:                                                 # R6, R7, R8
        a, b = r["a"], r["b"]
        if (a, T[0]) not in y or (b, T[0]) not in y:
            continue
        for t in T:
            if r["type"] == "dislike":
                m.Add(y[a, t] + y[b, t] <= 1)
                for t2 in nb[t]:
                    z = m.NewBoolVar(f"z_{a}_{b}_{t}_{t2}")
                    m.AddBoolOr([y[a, t].Not(), y[b, t2].Not(), z])
                    cost.append(2_000 * z)
            else:
                s = m.NewBoolVar(f"s_{a}_{b}_{t}")
                m.AddImplication(s, y[a, t])
                m.AddImplication(s, y[b, t])
                cost.append(-600 * s)

    if previous and mode == "adjust":                                   # R14
        prev_tables = {}
        for p in people:
            if p["personId"] in previous:
                prev_tables.setdefault(p["familyId"], set()).add(previous[p["personId"]]["table"])
        for (fid, t), var in n.items():
            if fid in prev_tables and t not in prev_tables[fid]:
                cost.append(5_000 * var)
            if fid in prev_tables:
                m.AddHint(y[fid, t], t in prev_tables[fid])           # start from the old plan

    m.Minimize(sum(cost))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit
    solver.parameters.num_workers = 8
    status = solver.Solve(m)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None                                                     # caller falls back to greedy

    table_of = {}                                                        # stage 2 input
    for f in fams:
        fid = f["familyId"]
        for t in T:
            k = solver.Value(n[fid, t])
            if k:
                table_of.setdefault(fid, []).append((t, k))
    return {
        "tables": table_of,
        "special": {pid: t for (pid, t), v in x.items() if solver.Value(v)},
        "optimal": status == cp_model.OPTIMAL,
        "objective": solver.ObjectiveValue(),
        "bound": solver.BestObjectiveBound(),
    }
```

After this, stage 2 gives seat numbers 1–10. The **same explain step** as today
(`reasons`, `problems`, `confidence`, `movedIds`) runs on the result, so the UI does not change.

### 5.7 Solver settings and status

| Setting | Value | Why |
|---|---|---|
| `max_time_in_seconds` | 20 (Fresh), 10 (Adjust) | Regenerate should feel quick, and Lambda time is billed |
| `num_workers` | 8 | Parallel portfolio. Give the Lambda 2–4 GB of memory so it gets more vCPUs |
| `AddHint` | Previous plan (Adjust) or the greedy plan (Fresh) | A good starting point makes the first plan appear almost at once |
| `random_seed` | Fixed | The same input gives the same plan, so Regenerate does not reshuffle for no reason |

| Status | What we do |
|---|---|
| `OPTIMAL` | Use the plan and show "best possible plan" |
| `FEASIBLE` | Use the plan. The gap between `objective` and `bound` tells how close to best it is |
| `INFEASIBLE` | Should not happen because of the slack variables. Log it and fall back to greedy |
| `UNKNOWN` (time ran out before any plan) | Fall back to the greedy solver |

---

## 6. Greedy vs CP-SAT, rule by rule

| Rule | Greedy today (`solver.ts`) | CP-SAT plan |
|---|---|---|
| R2 capacity, wheelchair = 2 | Checks free seats per table (`seatsFor`) | `Σ n[f,t] ≤ 10`, `units(p) = 2` |
| R4 small family at one table | `+80` if the group fits; may still split | Hard: `Σ y ≤ 1` |
| R5 large family 60/40 nearby | Fills the first table, `−dist/3` to stay near | Hard: neighbours only; each part ≥ 40 % |
| R6 dislike never same table | `−5000` penalty | Hard: `y[a,t] + y[b,t] ≤ 1` |
| R7 dislike far apart | `+45` by distance, `−80` if neighbours | `z` penalised for neighbouring tables |
| R8 together | `+60` same table if whole, else `−dist/8` | `s` rewarded |
| R9 elder with family | Not enforced (usually holds because elders are placed first) | Hard: `OnlyEnforceIf(x[p,t])` |
| R10 elder off cold tables | `+16 × warmth` | Strong penalty when cold, plus a warmth gradient |
| R11 wheelchair near a door | `−12 × doorDistance` | Penalty by door distance; reduced for elders so warmth wins |
| R12 close family near the stage | `−10 × rowIndex` | `60 × rowIndex × n[f,t]` |
| R13 bride left / groom right | `∓6 × x/width` | Small penalty per unit |
| R14 Adjust = few moves | `+600` for old tables; old seat number reused | Penalty per moved unit + `AddHint`; stage 2 reuses seat numbers |
| R16 over capacity | Leftover people become `unseated` | Slack `u_f` with a huge penalty |
| Quality | No guarantee, depends on order | Global optimum or a known gap |

---

## 7. How it fits in AWS (planned)

```
Organiser presses Regenerate (Adjust | Fresh)
  → API Gateway  POST /marriages/{id}/plans
  → Step Functions
       1. Load   – one DynamoDB query on PK = MARRIAGE#<id> (families, people, relations)
                   + HALL#main / META (tables)
       2. Solve  – Python Lambda: CP-SAT (stage 1) + seat numbering (stage 2)
       3. Explain – reasons, problems, confidence, movedIds
       4. Save   – new draft plan version; the organiser then Approves or Undoes
  → UI polls the plan and draws it on the hall map
```

- **Packaging:** the `ortools` wheel is large, so ship the solver Lambda as a **container image** (or a Lambda
  layer if it fits the 250 MB unzipped limit). The rest of the API stays in TypeScript.
- **Fallback:** keep the greedy solver. It provides the `AddHint` start and a safe answer if CP-SAT returns
  `UNKNOWN`.
- **Tests:** the cases in [`Frontend/src/test/solver.test.ts`](../Frontend/src/test/solver.test.ts) (40
  tables / 400 seats, dislike never same or neighbouring, together same table, elders not cold, wheelchair
  near doors and taking 2 seats, close family near the stage, non-RSVP not seated, Adjust moves nobody when a
  family is added, hall full reports unseated) should be ported to `pytest` and run against the CP-SAT solver.
  Add tests for the rules greedy cannot promise: R6 under pressure, R9, and R4/R5.

---

## 8. Glossary

| Term | Meaning |
|---|---|
| Seat unit | One chair space. A wheelchair takes 2 |
| Cold table | `warmth ≤ 1`, next to the window walls |
| Neighbouring tables | Table centres closer than 190 hall units |
| Hard constraint | Must hold. CP-SAT never breaks it |
| Soft constraint | Breaking it adds penalty to the objective |
| Slack variable | A variable that absorbs what cannot fit, so the model is never infeasible |
| Optimal / feasible | Proven best plan / a valid plan, not yet proven best |
| Gap | `(objective − bound) / objective`: how far from best the plan could be |
| Adjust / Fresh | Regenerate keeping people where they were / from scratch |
