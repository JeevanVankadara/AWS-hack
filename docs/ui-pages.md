# Wedding Seating App — Page Descriptions (for UI generation)

Frontend: **Next.js (App Router)**. This document describes what each page contains and how it behaves.
It deliberately says nothing about theme, colours or visual style — choose those freely.

---

## 1. What the app does (context)

An organiser plans the seating for an Indian wedding (a "marriage") in one fixed banquet hall.
Families are invited through a link. The first person from a family to open its link becomes that
family's **head** and enters the family's members. The organiser then generates a seating plan that
respects rules (elders kept away from cold window tables, wheelchair users near doors, families who
dislike each other kept apart, close relatives near the stage).

### Roles (checked on the server; the UI only hides/shows things)

| Role | Who | Can do |
|---|---|---|
| Organiser | Person who created the marriage | Everything: families, invite links, relations, seating plan |
| Family head | First person to join through a family's link | Edit their own family: RSVP and members |
| Member | Anyone who joins through the same link later | View only (their family, later their seat) |

One account works for every marriage. A person can be organiser in one marriage and head/member in another.

### Login
Amazon Cognito, **email + password only** (phone may be stored as an unverified contact field).
Sign up → email verification code → log in.

---

## 2. Global layout

- **Top bar** (signed-in pages): app name (links to My Marriages), and a user menu with the signed-in email and **Log out**.
- **Inside a marriage**: a second-level header showing the marriage title (e.g. "Priya & Arjun"), the date, and the user's role as a small badge (Organiser / Family head / Member).
- Organiser marriage pages use **tabs or a side navigation**: Overview · Families · Relations · Seating.
- **Mobile-first for guest pages** (join link, family form, my seat) — families open the link from WhatsApp on a phone. Organiser pages must work on a phone too but are mainly used on a laptop.
- Every data page needs three states: **loading** (skeletons), **empty** (a short sentence + the main action), **error** (message + Retry).
- Form errors come back from the API per field; show them under the matching field. Show all errors at once, not one at a time.
- Destructive actions (delete a member, remove a relation, Fresh plan) need a confirmation dialog.
- Success feedback uses a small toast ("Link copied", "Member saved").

---

## 3. Route map

| Route | Page | Who |
|---|---|---|
| `/` | Landing | Public |
| `/signup` | Sign up | Public |
| `/verify` | Verify email | Public |
| `/login` | Log in | Public |
| `/forgot-password` | Reset password | Public |
| `/join/[code]` | Join a family | Public → signed in |
| `/marriages` | My Marriages | Signed in |
| `/marriages/new` | Create marriage | Signed in (organiser account) |
| `/marriages/[id]` | Overview (organiser) / redirect for others | Signed in |
| `/marriages/[id]/families` | Families list | Organiser |
| `/marriages/[id]/families/[familyId]` | Family detail | Organiser, or that family's head/members |
| `/marriages/[id]/relations` | Relations | Organiser |
| `/marriages/[id]/seating` | Floor plan & seating | Organiser (members see their seat later) |
| `/marriages/[id]/my-seat` | My seat (future) | Head / member |

---

## 4. Public pages

### 4.1 Landing — `/`
- Short headline explaining the product in one sentence ("Seat every family at the right table").
- Three small points: invite families with one link · families enter their own details · one click builds a seating plan that respects elders, wheelchairs and family tensions.
- Buttons: **Log in**, **Sign up**.
- If already signed in, redirect to `/marriages`.

### 4.2 Sign up — `/signup`
- Fields: Full name, Email, Phone (optional, labelled "optional, not verified"), Password, Confirm password.
- Password rules shown under the field as a checklist that ticks off live (length, number, upper/lower case, symbol — match the Cognito policy).
- Button: **Create account**. Link: "Already have an account? Log in".
- On success go to `/verify?email=…`.
- If the page was reached from a join link, carry `?next=/join/<code>` through sign up, verify and login.

### 4.3 Verify email — `/verify`
- Text: "We sent a 6-digit code to <email>".
- One input for the 6-digit code (or six boxes), **Verify** button, **Resend code** link (disabled with a countdown after use).
- On success: go to `/login` with the email prefilled and a note "Email verified, please log in".

### 4.4 Log in — `/login`
- Fields: Email, Password. **Log in** button. Links: "Forgot password?", "Create an account".
- If the account is not verified yet, send the user to `/verify`.
- After login go to `next` if present, otherwise `/marriages`.

### 4.5 Forgot password — `/forgot-password`
- Step 1: email → **Send code**.
- Step 2: code + new password + confirm → **Reset password** → back to login.

### 4.6 Join a family — `/join/[code]`
This is the page families open from the WhatsApp link.
- **Not signed in**: show the marriage title and the family name the link belongs to (if available), then two buttons: **Sign up** and **I already have an account** (both keep `next=/join/<code>`).
- **Signed in**: a single confirmation card: "Join the **Sharma family** for **Priya & Arjun's wedding**?" with a **Join** button.
- **Result states** after joining:
  - Became head: "You are the head of the Sharma family. Please add your family members." → button **Add family members** (goes to the family page).
  - Joined as member: "You have joined the Sharma family. Your family head will manage the details." → button **View family**.
  - Already joined: "You're already part of this family" → **Open**.
  - Invalid / expired code: "This link is not valid. Ask the organiser for a new one."

---

## 5. Signed-in pages

### 5.1 My Marriages — `/marriages`
- Page title "My Marriages".
- **Create new marriage** button (top right) — shown only for organiser accounts.
- A grid/list of marriage cards. Each card: title, bride & groom names, date (and "in N days" / "past"), role badge, and for organiser cards a small summary line ("12 of 40 families joined").
- Clicking a card opens the marriage (organiser → Overview; head → their family page; member → their family page).
- Optional filter chips: All · Organising · Invited.
- Empty state: organiser — "No marriages yet" + **Create your first marriage**; guest — "You haven't joined any marriage. Open the link your family sent you."

### 5.2 Create marriage — `/marriages/new`
- Single form card:
  - Bride's name (required, max 80)
  - Groom's name (required, max 80)
  - Title (optional, max 120; placeholder shows the default "Bride & Groom")
  - Date (required, date picker)
- Info note: "All marriages use the main hall: 40 tables, 400 seats."
- Buttons: **Create marriage**, **Cancel**.
- On success go to the new marriage's Overview with a toast.

---

## 6. Organiser pages (inside a marriage)

### 6.1 Overview — `/marriages/[id]`
- **Summary tiles** in a row:
  - Families joined: `x / total`
  - People coming (sum over families with RSVP yes)
  - Elders
  - Wheelchair users
  - Seats needed vs 400 (wheelchair users count as 2 seats) — show a warning if over capacity: "You need N more seats."
- **Seating status card**: "No plan yet" / "Draft plan ready — review it" / "Approved plan (v3)" + **Open seating** button. Show "N families changed since the last plan" when families edited their details after the last plan.
- **Families needing attention**: short list of families not joined yet (with Copy link) and families that changed.
- Quick actions: **Add family**, **Manage relations**, **Open seating**.

### 6.2 Families — `/marriages/[id]/families`
- Header row: search box (by family name), filters (Side: All/Bride/Groom · Status: Joined/Not joined · RSVP: Yes/No), **Add family** button.
- **Add family** opens a dialog: Family name (required), Side (Bride / Groom / Not set). On save, show the family's invite link right away with **Copy link** and **Share on WhatsApp** buttons.
- **Families table** (cards on mobile). Columns:
  - Family name
  - Side
  - Status: Not joined / Joined (show head's name when joined)
  - RSVP: Coming / Not coming
  - People, Elders, Wheelchairs (counts)
  - Close family (yes/no toggle — organiser only, never shown to heads; tooltip: "Close relatives are seated nearer the stage")
  - Actions: Copy invite link · Share on WhatsApp · Open · Edit (name, side)
- Totals row at the bottom.
- Empty state: "No families yet. Add a family to get its invite link."

### 6.3 Family detail — `/marriages/[id]/families/[familyId]`
Same page is used by the organiser and by the family itself; what is editable depends on role.
- **Header**: family name, side, RSVP, head's name (or "Not joined yet"), invite link with Copy/Share (organiser only).
- **Organiser-only section**: Close family toggle; list of relations involving this family (with a link to the Relations page).
- **Members list**: one row per person — name, Elder badge, Wheelchair badge, "Has account" indicator, and (for the head and organiser) Edit / Remove. The head's own row is marked "Head" and cannot be removed.
- Members (non-head) see the same list read-only, with the note "Only your family head can change these details."

### 6.4 Relations — `/marriages/[id]/relations`
Private to the organiser (state this on the page: "Only you can see this. Families are never told.").
- **Add relation** form (inline or dialog):
  - Family A (searchable dropdown)
  - Relation: **Keep apart** (dislike) / **Seat together**
  - Family B (searchable dropdown, cannot equal A)
  - Private note (optional, max 200 chars, with a counter)
  - Saving a pair that already has a relation replaces it — warn: "This replaces the existing relation between these families."
- **Relations list** split into two groups: *Keep apart* and *Seat together*. Each row: Family A ↔ Family B, note, Edit, Remove.
- Helper text: "Keep apart: never at the same table and placed far apart. Seat together: same table if possible, otherwise neighbouring tables."
- Empty state: "No relations yet."

### 6.5 Seating / Floor plan — `/marriages/[id]/seating`
The main screen. Layout: **large floor-plan canvas** in the centre, **side panel** on the right (bottom sheet on mobile), **action bar** on top.

**The hall (fixed, same for every marriage — from `GET /hall`):**
- **Stage** across the top wall.
- **Windows / open breeze** along the left and right walls (these make the outer tables cold).
- **Three doors** on the bottom wall: left, centre, right.
- **40 tables in 7 rows (A–G)** from the stage downward:
  - A: 6 round · B: 5 rectangle · C: 6 round · D: 6 round · E: 5 rectangle · F: 6 round · G: 6 round
  - 30 round + 10 rectangle, every table seats 10 (400 seats).
- Tables numbered **T01–T40** row by row, left to right.
- Round table seats 1–10 clockwise starting from the seat facing the stage. Rectangle seats 1–5 on the stage side (left→right), 6–10 on the back side (right→left). Seat code format: **T14-S06**.
- **Warmth**: a gradient from the window walls (coldest, level 0) to the centre (warmest, level 4). Provide a toggle to overlay warmth levels on the tables.

**Canvas behaviour:**
- Pan and zoom; **Fit to screen** button.
- Each table shows its number and fill (`7/10`). Seats drawn as small markers around the table; filled seats show a family indicator, empty seats are hollow.
- Each family gets a distinct marker so a split family is easy to spot.
- Icons on seats for elder and wheelchair (a wheelchair takes 2 seat spaces).
- Hover a seat: person name, family, seat code. Click a table: opens it in the side panel.
- Legend: stage, window walls, doors, warmth levels, elder icon, wheelchair icon.
- Toggles: show warmth · highlight a family (dropdown) · show rule problems only.

**Side panel tabs:**
- **Table**: table number, row, warmth level, distance to nearest door, list of people seated (name, family, seat code, badges), free seats.
- **Family**: pick a family → highlights all its tables on the map; shows where each member sits.
- **Why this table?**: for the selected family, plain-language reasons from the solver ("Elder kept at a warm table", "Near the centre door for wheelchair access", "Kept away from the Reddy family").
- **Problems**: list of rules the plan could not fully meet (e.g. "Elder at a cold table — no warm seats left"), each clickable to jump to the table.

**Action bar:**
- Plan status: No plan / Draft vX / Approved vX, plus a **confidence score** for the plan.
- **Regenerate** button with two modes:
  - **Adjust** (default): moves as few people as possible.
  - **Fresh plan**: confirmation "This may move many people. Continue?"
- While generating: progress state ("Checking families… Building plan… Verifying…"); the canvas is not editable.
- After generating: a result banner "**N people moved**" with **Approve** and **Undo**. A draft is never published automatically; members only see approved plans.
- Compare toggle: show moved people highlighted versus the previous approved plan.
- **Capacity warning** banner when people exceed seats: "You need N more seats."
- Export: **Download seating list** (table → names) and **Print floor plan**.

Before any plan exists: show the empty hall with all tables hollow, and a centred call to action "Generate the first plan" (disabled with a reason if no family has joined yet).

---

## 7. Family head pages

### 7.1 Family details form — `/marriages/[id]/families/[familyId]` (head view)
Opened right after joining as head. Built as a short **step-by-step form**:

**Step 1 — Coming?**
- "Will your family attend?" **Yes / No**. If No, save and show a thank-you message; the other steps are skipped.

**Step 2 — How many people?**
- A number stepper: "How many people in your family are coming (including you)?"

**Step 3 — One card per member**
- Cards titled Member 1, Member 2, … Member 1 is prefilled with the head (signed-in person) and marked "You".
- Each card: Name, **Elder?** Yes/No, **Uses a wheelchair?** Yes/No.
- **Disclaimer** shown above the cards (always visible, not hidden in a tooltip):
  "We ask about elders only to keep them away from cold window tables and seat them with family. Wheelchair users are seated near the doors with extra space."
- Increasing the count adds cards; decreasing asks which member to remove.

**Step 4 — Review**
- Summary list of members with badges; **Save** button.

After saving, the page becomes the normal **family view** (6.3) with Edit buttons, plus a note: "You can change these details any time before the wedding. The organiser will see that your family changed."

The head never sees: close-family flag, relations, other families.

### 7.2 Member view
Same family page, read-only (see 6.3). Message: "Your family head manages these details."

---

## 8. My seat (future) — `/marriages/[id]/my-seat`
- Shown only after the organiser approves a plan; before that: "Seating will appear here once the organiser finalises it."
- Big seat card: **Table T14 · Seat 6**, row, which door is closest ("Enter by the centre door").
- A simplified floor plan with only the stage, doors and the user's table highlighted; family members' tables marked too.
- List of the family's members and their seat codes.

---

## 9. Optional: 3D view (only if time allows)
- On the Seating page add a **2D / 3D** toggle.
- 3D shows the same hall: stage, window walls, doors, tables and chairs, people as simple figures coloured by family.
- Orbit, zoom, and a few preset cameras: **Top view**, **From the stage**, **From the entrance**.
- Clicking a table in 3D opens the same side panel as in 2D.
- For **My seat**, an optional "walk-through" camera from the user's closest door to their table.
- 2D remains the default and the only view needed for the core flow.

---

## 10. Appendix — API the pages call

Base URL: API Gateway (`/myFamily` API). All routes except `/join` lookups need the Cognito ID token in `Authorization`.

| Page | Method & path | Notes |
|---|---|---|
| My Marriages | `GET /marriages` | Marriages the user belongs to, with role |
| Create marriage | `POST /marriages` | `{ brideName, groomName, title?, date: "YYYY-MM-DD" }`; organiser accounts only |
| Marriage header / overview | `GET /marriages/{marriageId}` | |
| Families list | `GET /marriages/{marriageId}/families` | Organiser |
| Add family | `POST /marriages/{marriageId}/families` | `{ name, side? }` → includes `joinCode` |
| Family detail | `GET /marriages/{marriageId}/families/{familyId}` | Returns family + `head` + `people[]`; `close` only for organiser |
| Edit family / RSVP / close flag | `PUT /marriages/{marriageId}/families/{familyId}` | `name`, `side` (`bride`/`groom`/null), `rsvp` (`yes`/`no`), `close` (organiser only) |
| Join link | `POST /join/{code}` | Makes the user head (first) or member |
| Add member | `POST /marriages/{id}/families/{familyId}/people` | `{ name, elder, wheelchair }` |
| Edit member | `PUT /marriages/{id}/families/{familyId}/people/{personId}` | Partial update |
| Remove member | `DELETE /marriages/{id}/families/{familyId}/people/{personId}` | |
| Relations list | `GET /marriages/{marriageId}/relations` | Organiser |
| Add / replace relation | `PUT /marriages/{id}/relations/{familyId}/{otherFamilyId}` | `{ type: "dislike" \| "together", note? }` |
| Remove relation | `DELETE /marriages/{id}/relations/{familyId}/{otherFamilyId}` | |
| Floor plan | `GET /hall` | Tables T01–T40 with positions, seats, warmth |
| Seating plan / my seat | `GET /marriages/{id}/plans` | Organiser: approved plan, draft and solver `run`. Families: approved plan with only their own seats |
| Regenerate | `POST /marriages/{id}/plans` | `{ mode: "adjust" \| "fresh" }`. Works in the background: ask `GET` until `run.status` is not `running` |
| Approve | `POST /marriages/{id}/plans/{version}/approve` | `{ createdAt }` of the draft on screen |
| Undo | `DELETE /marriages/{id}/plans/{version}` | Drafts only |

**Shapes returned:**
- Family: `familyId, name, side, rsvp, joined, joinCode, close? , createdAt, updatedAt`
- Person: `personId, name, elder, wheelchair, hasAccount, createdAt, updatedAt`
