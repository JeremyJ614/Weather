# Project quality checklist (every phase)
- [ ] Typecheck, lint, unit tests, production build pass
- [ ] No placeholders, mock data, dead buttons, TODOs standing in for features
- [ ] Inputs validated server-side; RLS on new tables; no secrets client-side
- [ ] Loading, empty, error and success states designed
- [ ] Accessible: labels, focus-visible, contrast AA, keyboard reachable, reduced motion
- [ ] Performance: no request waterfalls, heavy libs lazy-loaded, images sized
- [ ] Pushed; auto-merge-prod green; Vercel production deploy READY; production URL loads clean
- [ ] BUILD_PLAN.md ticked, BUG_LOG.md updated
