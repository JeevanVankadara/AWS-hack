# backend-aws

AWS SAM stack: Cognito (organiser login) + HTTP API (JWT-protected) + Lambda (TypeScript) + DynamoDB.

## Who is who

| Role | How you get it | Can do |
|---|---|---|
| Organiser | Profile `userType: organiser` (set by an admin) | Create marriages and families, see everything |
| Head | First person to join a family through its link | Edit that family: people, elders, wheelchairs, clashes |
| Member | Anyone else who joins through the link | View the marriage (seating view comes later) |

## Routes (all need `Authorization: Bearer <Cognito access or ID token>`)

| Method | Path | Who | Body | Reply |
|---|---|---|---|---|
| POST | `/marriages` | Organiser account | `{ brideName, groomName, date: "YYYY-MM-DD", title? }` | `201 { marriage }` |
| GET | `/marriages` | Anyone | — | `200 { marriages: [...] }` (each with `role`, soonest first) |
| GET | `/marriages/{marriageId}` | In the marriage | — | `200 { marriage, myFamily }` (`myFamily` is the caller's own family; `null` for the organiser) |
| POST | `/marriages/{marriageId}/families` | Organiser | `{ name, side? }` | `201 { family }` (includes `joinCode`) |
| GET | `/marriages/{marriageId}/families` | Organiser | — | `200 { families: [...], summary }` with head, people, clashes. Filters: `?rsvp=yes\|no`, `?joined=true\|false` |
| GET | `/marriages/{marriageId}/families/{familyId}` | Head or organiser | — | `200 { family }` |
| PUT | `/marriages/{marriageId}/families/{familyId}` | Head or organiser | any of `{ name, side, rsvp }` | `200 { family }` |
| POST | `/join/{code}` | Anyone | `{ name }` | `201` (`200` if already joined) `{ marriageId, family, role }` |
| POST | `/marriages/{marriageId}/families/{familyId}/people` | Head or organiser | `{ name, elder?, wheelchair? }` | `201 { person }` |
| PUT | `/marriages/{marriageId}/families/{familyId}/people/{personId}` | Head or organiser | any of `{ name, elder, wheelchair }` | `200 { person }` |
| DELETE | `/marriages/{marriageId}/families/{familyId}/people/{personId}` | Head or organiser | — | `204` (not for people with an account) |
| POST | `/marriages/{marriageId}/families/{familyId}/clashes` | Head or organiser | `{ otherFamilyId }` | `201 { clash }` |
| DELETE | `/marriages/{marriageId}/families/{familyId}/clashes/{otherFamilyId}` | Head or organiser | — | `204` |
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

A clash is one-way and private: only the family that asked for it (and the organiser) can see it.

Errors: `{ error: { code, message, details? } }` — `details` maps field → problem (for form errors).
`401` not signed in, `403` wrong role, `404` not found (also when you are not in the marriage), `409` conflict.

## Data (single table, each fact stored once)

| Item | PK | SK | GSI1PK / GSI1SK |
|---|---|---|---|
| Marriage | `MARRIAGE#<id>` | `META` | |
| Membership | `MARRIAGE#<id>` | `MEMBER#<userId>` | `USER#<userId>` / `MARRIAGE#<id>` |
| Family | `MARRIAGE#<id>` | `FAMILY#<familyId>` | `JOIN#<code>` / `FAMILY` |
| Person (a seat) | `MARRIAGE#<id>` | `PERSON#<familyId>#<personId>` | |
| Clash | `MARRIAGE#<id>` | `CLASH#<fromFamilyId>#<toFamilyId>` | |
| Profile | `USER#<userId>` | `PROFILE` | |
| Hall | `HALL#main` | `META` | |
| Hall table | `HALL#main` | `TABLE#<tableId>` | |

Everything for one marriage shares one partition key, so one query reads the whole marriage.
GSI1 is shared: it finds "my marriages" and the family behind a join code.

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

## Local checks

```bash
cd lambda/api
npm install
npm run check        # tsc + vitest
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
