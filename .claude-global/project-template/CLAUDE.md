# <App name> — Working Agreement

Global rules: `~/.claude/CLAUDE.md` (installed every session). Skill: `production-quality-build`.

Start every session: read `docs/BUILD_PLAN.md` (phases, status, next), `docs/DECISIONS.md` (owner's choices),
`docs/BUG_LOG.md`. Pick up the first unchecked task.

After each phase/step: `npm run check` (typecheck, lint, test) + `npm run build`, Playwright check at 412x915,
820x1180, 1440x900 (zero console errors, no horizontal overflow), tick it in BUILD_PLAN.md, log bugs in
BUG_LOG.md, commit, push. auto-merge-prod.yml ships the push to `main`; Vercel deploys `main` to production.

Project rules
1. Mobile-first PWA. Smooth on mid-tier phones.
2. Secrets are server-only env vars; never commit keys; never `NEXT_PUBLIC_` a secret.
3. No placeholders, mock data or dead buttons. Unbuilt pages show an honest notice.
4. Row Level Security on every table. Outside data validated with Zod.
5. UI uses the tokens in the design system file; no hard-coded colors in components.
6. Animate transform/opacity only; honor reduced motion.
