# Project template

Start every new app from this folder (in a session it lives at `~/.claude/project-template/`):

1. Copy it into the new repo: `cp -r ~/.claude/project-template/. <repo>/` (keep `.claude-global/` too so the
   setup script can install the global rules in sessions that only attach this repo:
   `cp -r <any-repo>/.claude-global <repo>/`).
2. GitHub: enable auto-merge + delete branch on merge
   `gh api -X PATCH repos/<owner>/<repo> -F allow_auto_merge=true -F delete_branch_on_merge=true`.
3. Push once; auto-merge-prod creates/updates `main`. Make `main` the default branch.
4. Vercel: import the repo, set Production Branch = `main`, add env vars (verify — never assume).
5. Fill in CLAUDE.md, docs/BUILD_PLAN.md and docs/DECISIONS.md.
