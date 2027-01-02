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
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- All data access goes through src/lib/api.ts (query options in src/lib/queries.ts); screens never call Supabase directly — keeps wiring to the external DB in one place.
- Data lives in an external Supabase project (schema `hub`), configured via VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY; do not enable Lovable Cloud — user's explicit choice.
- api.ts serves mock data (src/lib/mock-data.ts) while Supabase is unconfigured or demo mode is on — app usable before DB connection.
- Protected area is the pathless `_app` layout with ssr:false — session lives in browser storage.
- Every change users can notice is published with its entry in src/lib/versoes.ts (newest version first, plain Portuguese, `equipe: true` when farm users don't have the screen); if a screen changes, update its guide in src/lib/guias.ts. When a change is on the same subject as an entry already in the current version, rewrite that entry instead of adding another: one entry per subject.
