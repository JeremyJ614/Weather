# Global Rules (all projects, all sessions)

Installed into `~/.claude/` at the start of every cloud session by the SSWX environment's setup script, from
`.claude-global/` in any attached repo. Edit `.claude-global/` in a repo to change it.

## Workflow
- Inspect every project before developing: read its CLAUDE.md/AGENTS.md, build plan and status file first.
- Fix lists: push after every completed step, then keep going without stopping. Builds: push after every phase,
  then keep going. Stop only when told to, or when a decision truly cannot be inferred.
- Build production-quality, complete solutions. No placeholders, mock functionality, temporary workarounds,
  hardcoded demo data or dead buttons unless explicitly requested.
- Verify instead of assuming: run the relevant tests, lint, typecheck and production build before pushing.
- Preserve all existing working functionality. Prefer targeted edits over rewrites.
- Use Context7 MCP for current docs before writing Next.js, Vite, Tailwind, Supabase, Stripe or MapLibre code.
- Keep a short handoff/progress file per project (BUILD_STATUS.md / BUILDPLAN.md) so a fresh session can resume.

## Git & deploys (owner never merges or promotes by hand)
- GitHub for version control; Vercel for deploys when the project is connected to Vercel.
- Production branch is `main`. Agent branches (`ccr-*`, `claude/*`, `agent/*`) are merged into `main` automatically by
  `.github/workflows/auto-merge-prod.yml`, which also deletes the merged branch. Never open a PR unless asked.
- If a session is pinned to a non-main branch, push there and let auto-merge-prod ship it to `main`; confirm the
  workflow run succeeded. If it fails on a conflict, merge `origin/main` into the branch and push again.
- New repo: copy `~/.claude/project-template/` in, enable auto-merge + delete-branch-on-merge, set the Vercel
  project's production branch to `main`. Never assume Vercel links, branch names or env vars; verify them.
- Secrets live only in server env vars (Vercel / Supabase). Never commit keys; never `NEXT_PUBLIC_` a secret.

## Design standard (flagship, handcrafted, never a generic AI template)
- Mobile-first, designed for phones intentionally (touch targets ≥44px, safe areas, thumb-reach nav), then tablet,
  laptop and large desktop. Never assume desktop dimensions.
- One bold, cohesive visual identity per app: a token-based design system (color, type, spacing, radii, shadows,
  surfaces, gradients, iconography). Ban default purple-blue gradients, SaaS hero clichés, repetitive card grids,
  cramped unstyled boxes and inconsistent radii.
- Consistent spacing, precise alignment, deliberate whitespace, a real layout grid.
- One icon system with consistent stroke weights. No emoji icons, no mixed libraries.
- Every interactive element has hover, focus-visible, pressed, selected, disabled, loading and success states.
- Layered depth (surfaces, subtle gradients, shadows, translucency, borders) without hurting readability.
- Designed empty states, skeletons, loaders, error screens, confirmations and toasts.
- Motion: smooth page transitions, subtle entrances, hover and press feedback, carefully timed. Animate transform and
  opacity only. Always honor prefers-reduced-motion.
- Charts, maps, weather and stats: visual precision, legible scales, clear legends, meaningful annotations.
- Accessibility, security and performance are part of done.

## Visual verification (required after UI work)
- Launch the app and screenshot it with headless Playwright at phone 412x915, tablet 820x1180, desktop 1440x900.
- Check: misalignment, overflow (no horizontal scroll), spacing, text wrapping, inconsistent components, weak
  contrast, broken responsive layouts, unpolished animation, clutter, page hierarchy, console errors (zero).
- Fix what you find and screenshot again. Never judge visual quality from source code alone.

## TOKEN CONSERVATION
- Never output summaries, recaps, cheerleading or step-by-step narration of what you are about to do. Act first,
  report results in 1-3 bullet lines max.
- Never create unrequested markdown summary files, changelogs or scratch test scripts in the repo.
- Search with grep/rg or glob before reading. Read only the relevant line ranges; never dump large files.
- Targeted surgical edits instead of rewriting whole files.
- Batch shell verification into one command and cap output (e.g. `npm run build 2>&1 | tail -n 30`).
- Delegate broad codebase searches, log analysis and test-output scanning to a Haiku subagent so raw output never
  enters the main context.
- Minimum context per task; don't re-read unchanged files; don't load unrelated project folders.
- Save long reports/logs to files and inspect only the relevant parts.
- Use the most cost-efficient capable model for routine work; reserve high effort for hard architecture, complex
  debugging and security work. Don't switch models mid-task. Don't spawn agents for trivial tasks.
- Use skills for repeatable workflows (`production-quality-build`). Keep CLAUDE.md files concise.
- /compact at ~65% context; /clear for unrelated tasks; /btw for side questions; check /context if usage looks high.
- Report only decisions, completed work, verification results and blockers. Never trade correctness, tests,
  security or functionality for fewer tokens.
