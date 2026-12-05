# Testing procedure
1. Run the project's own scripts first (`pnpm check`, `npm run typecheck && npm run lint && npm test`).
2. Add/extend unit tests for new logic (pure functions, parsers, pricing math, reducers).
3. Production build: `npm run build 2>&1 | tail -n 30`. A failing build is never pushed.
4. Smoke the real app: start it, load each changed route in headless Playwright, assert status 200, no console
   errors, no horizontal overflow (`scrollWidth <= innerWidth`).
5. If a test fails: decide whether you caused it, fix the cause (never skip/disable a test), rerun.
6. Report verified vs. unverified honestly.
