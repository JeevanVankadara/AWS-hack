<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- **Data is a browser-side sample store** (`src/lib/store.ts`, saved in localStorage, seeded by `src/lib/seed.ts`). Why: the real backend is the user's own AWS API (Cognito + API Gateway), which is not connected here; store functions mirror its endpoints so they can be swapped for API calls.
- **Designs are token sets**: each design is a `[data-design="..."]` block in `src/styles.css` (listed in `src/lib/designs.ts`). Why: every page must render in every design, so components use tokens and the `heading` / `surface` / `eyebrow` utilities, never per-design colours.
- **Seating rules live in `src/lib/solver.ts`** with the hall geometry in `src/lib/hall.ts`. Why: they are pure functions covered by `src/test/solver.test.ts`; change a rule and its test together.
- **Signed-in pages read data through `useSession()` / `useMarriage()`** provided by the `marriages` layout routes. Why: the store only exists after the browser loads it, so pages never read it during server rendering.
