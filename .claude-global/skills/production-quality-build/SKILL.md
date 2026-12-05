---
name: production-quality-build
description: The owner's standard for building, reviewing and shipping any app feature or phase. Use when starting a phase, building a feature, doing a fix-it list step, or before pushing UI or backend work.
---

# Production-quality build

Run these in order. Open a reference file only when you reach its step.

1. **Inspect** — read the project's CLAUDE.md/AGENTS.md, build plan and status file; find the files you will touch
   with grep/glob. Note conventions (tokens, data validation, state libraries).
2. **Architecture review** — `references/architecture.md`. Decide the smallest reliable design before coding.
3. **Build** — complete, real implementation. No mock data, placeholders or dead controls.
4. **Security** — `references/security.md` for anything touching auth, data, secrets, uploads or payments.
5. **Test** — `references/testing.md`. Typecheck, lint, unit tests, production build; output capped.
6. **Visual quality** — `references/visual-quality.md`. Screenshot phone/tablet/desktop, fix, re-shoot.
7. **Ship** — `references/deployment.md`. Push, confirm auto-merge to `main`, confirm the Vercel production deploy.
8. **Record** — tick the step in the build plan, log any bug fixed, update the handoff file. Report in ≤3 bullets.
