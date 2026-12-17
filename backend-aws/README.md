# backend-aws

AWS SAM stack: Cognito (organiser login) + HTTP API (JWT-protected) + Lambda (TypeScript) + DynamoDB.

## Routes (all need `Authorization: Bearer <Cognito ID or access token>`)

| Method | Path | Body | Reply |
|---|---|---|---|
| POST | `/marriages` | `{ brideName, groomName, date: "YYYY-MM-DD", venue?, title? }` | `201 { marriage }` |
| GET | `/marriages` | — | `200 { marriages: [...] }` (soonest date first) |

Errors: `{ error: { code, message, details? } }` — `details` maps field → problem (for form errors).

## Data (single table)

| Item | PK | SK |
|---|---|---|
| Marriage | `USER#<cognito sub>` | `MARRIAGE#<uuid>` |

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
