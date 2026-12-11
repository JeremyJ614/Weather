# Multi-App Upgrade & Fix List (owner doc, Dec 2026)

Master tracker for the owner's "Multi App Upgrade & Fix List". Covers Weather, Jay, VD (SSWX Studio) and Spectra (RPG).
Read this first in any session that continues the list. Update it every time work is pushed.

## Owner's Build Rules (apply to every session on this list)
1. Push after every completed step, then continue without stopping until the whole list is done.
2. Never prompt the owner for permission (SQL, deploys, anything). Use the tokens in the owner's Account Details
   file, kept only in the session scratchpad (never in a repo). The owner granted blanket approval.
3. Never make the owner merge a PR or promote on Vercel. Every push must land on `main` and in production by itself.
   Session branch is `jay/great-planck-bjx4zs`; `auto-merge-prod.yml` must trigger on `jay/**` (done in step 0).
4. Minimize token and session usage while keeping the highest quality. Clean (compact) context near 60%.
5. THE PROMISE: before each checkpoint below, tell the owner "I will do my absolute best work, no shortcuts,
   world-class, wow-factor quality", and state that every build rule above is being followed:
   - before the Additions section
   - before starting each new section (A, B, C, D)
   - halfway through each section after Additions
   If a checkpoint was missed, do it at once. The owner stops the session otherwise.

## Order of work
1. Familiarize with the apps (done) -> 2. Build rules (done) -> 3. Additions section (interactive picks in chat, owner
   picks, answers questions) -> 4. Add picked items to this list -> 5. Build: section A Weather, B Jay, C VD, D Spectra.

## Additions (Z1-Z13), served as one interactive picks page
Z1 35 Weather Center ideas | Z2 25 Social Videos ideas | Z3 20 Extras-page engine ideas | Z4 15+15 performance upgrades
(archive + chasers log, pros/cons, 1-25 rating) | Z5 15+15 feature upgrades (archive + chasers log) | Z6 15 Jay dashboard |
Z7 25 VD interactivity | Z8 20 VD improvements | Z9 RPG game + map editor hyper-detailed list | Z10 3 flagship base maps
(described, pros/cons, rendered) | Z11 15 free-advertising ways each for Weather, Academy, VD | Z12 storm chasing outlook
accuracy improvements (pros/cons, 1-25) | Z13 Pixel 10 Pro free apps and tools.
Status: owner picks pending.

## Section A: Weather Center
- [ ] A1 Social Corner Model Runs (HRRR/GFS): allow every parameter the public Models page has
- [ ] A2 Severe Weather History: basemap change keeps tracks/warnings sharp and visible; Winter Center and Flooding
      next-7-days playbacks keep data when basemap changes; better-looking tracks/warnings, clearer selection, softer
      glow (no white dot at low zoom); 3D terrain/elevation in Severe Weather History with tracks following elevation
- [ ] A3 Social Corner: scrolling up on option lists pulls the page down and refreshes (fix)
- [ ] A4 Admin Outlook Accuracy: audit storm chase outlook scoring logic, fix to be best and reliable
- [ ] A5 Social Corner: speed up gif/video prep; add "make the gif / make the video" background job that keeps
      rendering when the screen is left or app is closed, and waits for download on return
- [ ] A6 Social Videos: add "Temperature through the next days" (week of temperatures; not Swing), world-class look
- [ ] A7 Historical Tornado Archive (and Chasers Log) lag: find cause (radar fetching suspected), fix to perform perfectly

## Section B: Jay's Dashboard
- [ ] B1 Weekly Checklist Statistics: completed vs not completed and more visuals
- [ ] B2 Add the three owner-sent dashboard maps (Wanderlust map themes) to the Weather Center at highest resolution,
      keeping terrain/elevation/3D detail
- [ ] B3 Projects: multiple checklist sections per project
- [ ] B4 New "Tasks" page: same as Weekly Checklist, for free-form checklists

## Section C: SSWX Studio (VD): only picked Additions
## Section D: Spectra RPG: only picked Additions

## Log
- Step 0 (setup): auto-merge-prod triggers on `jay/**` in Weather, Jay, VD, Spectra; this tracker created.
