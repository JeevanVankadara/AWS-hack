# backend-aws

AWS SAM stack: Cognito (organiser login) + HTTP API (JWT-protected) + Lambda (TypeScript) + DynamoDB.

## Who is who

| Role | How you get it | Can do |
|---|---|---|
| Organiser | Profile `userType: organiser` (set by an admin) | Create marriages and families, add relations, mark close families, see everything |
| Head | First person to join a family through its link | Edit that family: people, elders, wheelchairs |
| Member | Anyone else who joins through the link | View the marriage and their family's seats in the approved plan |

## Routes (all need `Authorization: Bearer <Cognito access or ID token>`)

| Method | Path | Who | Body | Reply |
|---|---|---|---|---|
| POST | `/marriages` | Organiser account | `{ brideName, groomName, date: "YYYY-MM-DD", title? }` | `201 { marriage }` |
| GET | `/marriages` | Anyone | — | `200 { marriages: [...] }` (each with `role`, soonest first) |
| GET | `/marriages/{marriageId}` | In the marriage | — | `200 { marriage, myFamily }` (`myFamily` is the caller's own family; `null` for the organiser) |
| POST | `/marriages/{marriageId}/families` | Organiser | `{ name, side? }` | `201 { family }` (includes `joinCode`) |
| GET | `/marriages/{marriageId}/families` | Organiser | — | `200 { families: [...], summary }` with head, people and `close`. Filters: `?rsvp=yes\|no`, `?joined=true\|false` |
| GET | `/marriages/{marriageId}/families/{familyId}` | Head or organiser | — | `200 { family }` |
| PUT | `/marriages/{marriageId}/families/{familyId}` | Head or organiser | any of `{ name, side, rsvp }`; organiser also `close` | `200 { family }` |
| POST | `/join/{code}` | Anyone | `{ name }` | `201` (`200` if already joined) `{ marriageId, family, role }` |
| POST | `/marriages/{marriageId}/families/{familyId}/people` | Head or organiser | `{ name, elder?, wheelchair? }` | `201 { person }` |
| PUT | `/marriages/{marriageId}/families/{familyId}/people/{personId}` | Head or organiser | any of `{ name, elder, wheelchair }` | `200 { person }` |
| DELETE | `/marriages/{marriageId}/families/{familyId}/people/{personId}` | Head or organiser | — | `204` (not for people with an account) |
| GET | `/marriages/{marriageId}/relations` | Organiser | — | `200 { relations: [...] }` with both family names. Filters: `?type=dislike\|together`, `?familyId=<id>` |
| PUT | `/marriages/{marriageId}/relations/{familyId}/{otherFamilyId}` | Organiser | `{ type: "dislike" \| "together", note? }` | `201` new, `200` replaced: `{ relation }` |
| DELETE | `/marriages/{marriageId}/relations/{familyId}/{otherFamilyId}` | Organiser | — | `204` |
| GET | `/marriages/{marriageId}/plans` | In the marriage | — | `200 { plans, run }`: the latest approved plan and the draft after it. Families get only the approved plan with their own seats, without reasons or problems; `run` is for the organiser |
| POST | `/marriages/{marriageId}/plans` | Organiser | `{ mode: "adjust" \| "fresh" }` | `202 { run }`: the solver works in the background (`409` while one is running) |
| POST | `/marriages/{marriageId}/plans/{version}/approve` | Organiser | `{ createdAt }` of the draft | `200 { plan }` (`409` if that draft has been replaced) |
| DELETE | `/marriages/{marriageId}/plans/{version}` | Organiser | — | `204` (`409` for an approved plan) |
| GET | `/hall` | Anyone | — | `200 { hall }`: stage, windows, doors, rows and 40 tables with their seats (`404` until the hall is stored) |

Each `marriage` has `marriageId, title, brideName, groomName, date, status, role, createdAt, updatedAt`.
There is one venue, so marriages have no venue field.

`status` is worked out from `date` using today's date in India. It is never stored, so it cannot go out of date:

| `status` | When |
|---|---|
| `Completed` | date is before today |
| `Ongoing` | date is today |
| `Going to happen` | date is after today |

A family's `side` is `"bride"`, `"groom"` or `null` (not set). Send `null` to clear it.

A family's `rsvp` is `"yes"` (coming) or `"no"`. New families start at `"yes"`; the head or organiser changes it.
`joined` is `true` once someone has joined through the family's link (the head).
`GET .../families?joined=true&rsvp=yes` lists families that have joined and are coming; `summary` counts them and their people.

A relation joins two families and is entered and seen only by the organiser; family heads never see it.

| `type` | What the solver does |
|---|---|
| `dislike` | Never at the same table, and as far apart as possible |
| `together` | Same table if possible, otherwise tables next to each other |

A pair has at most one relation: the order of the two ids in the path does not matter, and a second `PUT` replaces the type.
`note` is an optional private reminder (up to 200 characters); leaving it out of a `PUT` removes it.

`close: true` marks a close family of the bride or groom, seated nearer the stage. It starts as `false`, only the organiser can change it, and only the organiser sees it.

Errors: `{ error: { code, message, details? } }` — `details` maps field → problem (for form errors).
`401` not signed in, `403` wrong role, `404` not found (also when you are not in the marriage), `409` conflict.

## Data (single table, each fact stored once)

| Item | PK | SK | GSI1PK / GSI1SK |
|---|---|---|---|
| Marriage | `MARRIAGE#<id>` | `META` | |
| Membership | `MARRIAGE#<id>` | `MEMBER#<userId>` | `USER#<userId>` / `MARRIAGE#<id>` |
| Family | `MARRIAGE#<id>` | `FAMILY#<familyId>` | `JOIN#<code>` / `FAMILY` |
| Person (a seat) | `MARRIAGE#<id>` | `PERSON#<familyId>#<personId>` | |
| Relation | `MARRIAGE#<id>` | `REL#<familyA>#<familyB>` (ids sorted, so one item per pair) | |
| Seating plan | `MARRIAGE#<id>` | `PLAN#<version>` (6 digits) | |
| Solver run (latest) | `MARRIAGE#<id>` | `PLANRUN` | |
| Profile | `USER#<userId>` | `PROFILE` | |
| Hall | `HALL#main` | `META` | |
| Hall table | `HALL#main` | `TABLE#<tableId>` | |

Everything for one marriage shares one partition key, so one query reads the whole marriage.
GSI1 is shared: it finds "my marriages" and the family behind a join code.

## The seating solver

`lambda/solver` is a Python Lambda using Google OR-Tools CP-SAT. `POST .../plans` starts it in the background,
because it can need longer than the 30 seconds API Gateway waits; it saves a draft and marks the run `done` or `failed`.
The same data always gives the same plan. Rules and method: [`docs/cp-sat-seating.md`](../docs/cp-sat-seating.md).

It reads the hall from DynamoDB (`HALL#main`), the same data as the rule checker, so run `npm run seed:hall` first.
Every new plan is then scored by the rule checker Lambda, and the report is saved with the plan as `check`.

## The hall

There is one hall, used by every marriage. It is stored as data, not a picture, so the app can draw it, colour it and know which seat was tapped.
The source is [`hall/hall-layout.json`](hall/hall-layout.json): 40 tables (30 round, 10 rectangle) of 10 seats in rows A-G, row A nearest the stage.

- Tables are `T01`-`T40`, numbered row by row from the stage, left to right.
- Seats are `T14-S06` (table 14, seat 6). Round tables count clockwise from the seat facing the stage; rectangles count 1-5 along the stage side, then 6-10 back along the far side.
- `warmth` runs from 0 (coldest, next to the window walls) to 4 (warmest, the middle of the hall).
- `x` and `y` are layout units: draw with an SVG `viewBox="0 0 width height"`.

After changing the file, store it again (this replaces the stored hall):

```bash
cd lambda/api
AWS_PROFILE=shaadi AWS_REGION=ap-south-1 npm run seed:hall -- --table <TableName output>
```

The script checks the file first (unique ids, seat numbers, seats = capacity, warmth 0-4) and stops if anything is wrong.

## Rule checker (`shaadi-seating-check-plan`)

Scores a seating plan that already exists and says which rules and relations hold. It never moves anyone.
It has no HTTP route yet: invoke it directly. It will be connected after the solver later.

Event: `{ "marriageId": "...", "seats": { "<personId>": { "table": "T14", "seat": 6 } } }` (the solver's `seats` output; a wheelchair user also uses the next seat).

Reply: `score` (0-100), `valid` (no hard rule broken), `relationScore` (0-100), `summary`, `relations` (each pair: `held` / `partly` / `broken` / `not-seated`) and `violations` (`rule`, `kind`, `code`, `message`, `penalty`, families, people, tables).
Rules follow [`docs/cp-sat-seating.md`](../docs/cp-sat-seating.md) §2; the code is `lambda/api/src/lib/rules.ts`.

```bash
aws lambda invoke --function-name shaadi-seating-check-plan --cli-binary-format raw-in-base64-out \
  --payload file://event.json out.json --profile shaadi --region ap-south-1
```

## Local checks

```bash
cd lambda/api
npm install
npm run check        # tsc + vitest

cd ../solver         # the seating solver
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt boto3 pytest
.venv/bin/python -m pytest
```

## Deploy (needs AWS SAM CLI: `brew install aws-sam-cli`)

```bash
sam validate --lint
sam build
sam deploy           # region ap-south-1, shows changeset before applying
```

Copy the stack Outputs into `frontend/.env.local`:

```
VITE_API_URL=<ApiUrl>
VITE_COGNITO_USER_POOL_ID=<UserPoolId>
VITE_COGNITO_CLIENT_ID=<UserPoolClientId>
VITE_AWS_REGION=<Region>
```

Cognito's built-in email sender allows ~50 emails/day — enough for the hackathon.
