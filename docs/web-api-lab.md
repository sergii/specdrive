# Web platform capability lab (EXP-01)

Investigate the pinned Fizzy failures without changing SpecDrive runtime,
upstream tests or the native CSA PR. Use installed project dependency
versions (npm resolution recorded as artifact) and Playwright Chromium
as the reference. No new dependencies. The experiment probes unmodified
DOM engines, not the SpecDrive worker, and is not an app compatibility gate.

Twelve contracts cover ResizeObserver construction/lifecycle and real
resize callbacks; form-associated custom elements, validity, invalid
events, FormData and submission; and five CSS visibility cases (plain,
ancestor, media, nesting, layers). CSS visibility deliberately reproduces
the computed-style approximation rather than measuring physical layout.
Media is evaluated with desktop viewport defaults; record actual sizes.
Each probe reports pass, different or error. Candidate differences are
expected observations; missing results or a failing Chromium reference
fail the experiment. Do not claim support based only on method presence.
The lab's workflow is isolated from normal integration/release gating
and runs on relevant PR file changes. No benchmark speed claim.

Next: use native capability results to choose a combined logical
IntersectionObserver/manual ResizeObserver profile and a constrained
form-associated custom-element contract. Investigate the exact CSS
source and computed-style chain of both Fizzy Add a card buttons using
the pinned revision. Do not select an arbitrary first match or silence
JavaScript errors. Preserve the original eight Fizzy cases and equal
assertion-count gate.
