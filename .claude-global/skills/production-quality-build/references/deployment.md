# Deployment verification
1. Commit with a clear message; push the session branch (retry network errors with backoff).
2. Confirm `.github/workflows/auto-merge-prod.yml` ran green and `main` contains the commit:
   `gh api repos/{owner}/{repo}/actions/runs?branch=<branch>&per_page=3 --jq '.workflow_runs[]|{name,conclusion}'`.
   If it failed on a conflict: `git fetch origin main && git merge origin/main`, fix, push again.
3. Confirm Vercel built `main` as production (Vercel MCP `list_deployments` or
   `curl https://api.vercel.com/v6/deployments?projectId=...&target=production&limit=1`). If a push landed only as a
   preview, promote it (`vercel promote <url> --yes`) and fix the project's production branch to `main`.
4. Load the production URL once; check status and console.
