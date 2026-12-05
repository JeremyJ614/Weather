# Visual quality standard
Shoot every changed screen at 412x915, 820x1180 and 1440x900 (deviceScaleFactor 1 for your own checks).
Look for and fix: misalignment · overflow · poor spacing · text wrapping · inconsistent components · weak contrast ·
broken responsive layouts · unpolished animations · clutter · inconsistent hierarchy. Re-shoot after fixing.

Bar to meet
- Distinct identity from the app's tokens; no default purple-blue gradients, no generic SaaS hero, no card-grid sameness.
- Grid-aligned, consistent radii, deliberate whitespace, one icon set with one stroke weight.
- All states: hover, focus-visible, pressed, selected, disabled, loading, success, empty, error, skeleton.
- Motion: 150-300ms ease-out entrances, transform/opacity only, reduced-motion respected.
- Data viz: labeled axes/units, legend, readable scale, annotations where they help, colorblind-safe palettes.
- Touch targets ≥44px; safe-area insets; bottom nav/thumb reach on phones.
