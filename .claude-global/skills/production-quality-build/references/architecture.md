# Architecture review
- What exists already? Reuse components, utilities, types, tokens and data layers before adding new ones.
- Data: where does it come from, how is it validated (Zod at the boundary), cached (TanStack Query / ISR / route
  cache) and stored (Supabase with RLS on every table)? Server-only secrets stay server-side.
- State: server state in a query cache, client UI state in a small store (Zustand persist) — never mixed.
- Failure modes: slow/failed upstream, empty data, offline, partial data. Each has a designed UI state.
- Performance: avoid waterfalls, ship less JS (server components, dynamic import for heavy maps/charts/3D),
  memoize expensive work, paginate big lists.
- Admin-editable over hardcoded: anything the owner may want to change (prices, copy, colors, lists) lives in data
  with an admin editor, validated on save.
- Migrations: new file per change; never edit an applied migration; keep changes backward compatible.
- Write down any non-obvious decision in the project's decisions/status doc (one line).
