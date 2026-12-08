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

## Project architecture

- Keep back-office pages in TanStack route files, account and privileged data operations in `src/lib/*.functions.ts`, and their input rules in `src/lib/*.schemas.ts`; this preserves the server/client trust boundary while keeping forms consistent.
- The `/superadmin` route authenticates with Supabase in the browser, then verifies the signed-in user's `user_roles` row under RLS and server-backed access before opening `/admin`, so privileged navigation fails closed.
- Keep standard Admin mobile sign-in server-side through non-deliverable email aliases; do not depend on Supabase Phone password auth or expose aliases to clients.
- Keep sequential ward-number generation in a browser-safe utility with focused tests, so location forms can persist ward ranges without mixing range logic into the UI.
