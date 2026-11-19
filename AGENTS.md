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

## Architecture rules (Norte Clinical Sync)

- All clinical data lives in normalized Lovable Cloud tables with per-user RLS (`auth.uid() = user_id`) plus the `enforce_fk_ownership` trigger; never add a table without both — they are the only isolation between owners.
- Screens read one shared React Query cache (`useApp()` from `src/lib/db/use-app.ts`, key `["workspace"]`) and write through `src/lib/db/workspace.ts` helpers, then invalidate it; this keeps every module consistent without per-page fetching.
- Pharmacology engines stay pure and browser-safe (`src/lib/pharma/*` inherited, `src/lib/engine/*` new); `src/lib/db/adapter.ts` converts rows to the legacy `AppData` shape so inherited engines and their tests keep working.
- Imports are idempotent via `(user_id, source_system, legacy_id)` unique indexes; importers never overwrite rows that are newer or edited locally, and never auto-seed demo/fictitious data.
- Interaction severity comes only from stored rules; 3+-substance interactions exist only as explicit rules, never as sums of pairs; opposing effects are never presented as neutralization.
- AI calls run only in `createServerFn` handlers (`src/lib/ai/*.functions.ts`) via the Lovable AI Gateway; every AI-extracted value is re-checked against the source text before display and nothing is saved without user confirmation.
- tsconfig omits `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` and `noPropertyAccessFromIndexSignature` to match the inherited codebase the engines were written against.
- Import child tables that have no `legacy_id` column must be listed in `src/lib/migration/tables.ts`; `src/test/import-tables.test.ts` checks the list against the generated schema because requesting a missing column aborts the import.
- Each imported substance or rule is all-or-nothing: if its children fail, the parent row is deleted so a re-import retries it completely.
- Theme tokens in `src/styles.css` are dark on `:root` (light is opt-in via `.light` on <html>) and Recharts defaults are re-themed there; components must use tokens so both stay consistent.
- Account patient identity is resolved from clinical profile settings; all clinical screens use the shared scoped workspace, never a route patient selector. Unlinked history requires explicit attribution consent; archived identities and other legacy links fail closed to prevent mixed histories.
