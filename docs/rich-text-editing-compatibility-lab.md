# Rich Text Editing Compatibility Lab

Status: diagnostic experiment, not a compatibility claim.

## Known observations
- Campfire CI #50: Chrome 30/30, SpecDrive 28/30; forms regression 5/5.
- Both failures occur in the original pick_mention helper at Tab, before message editing.
- Lexxy 0.9.24 falls back to a temporary marker if Range geometry is unreliable.
- SpecDrive empty-layout deliberately returns zero rectangles; marker mutation and selection effects need measurement, not assumed causation.

## Experiment
Run the same fixture through real Chrome, jsdom 26 and jsdom 31. Compare native keyboard and input event sequences, DOM and selection before/after the marker algorithm, caret text prefix, and the next typed character. Run both the native decision and forced-marker arms. Keep the full original Campfire suite and existing result gate unchanged. The diagnostic script emits structural traces for synthetic fixture text only and writes JSON into the existing CI artifact.

## Decision gates
1. Verify every arm executes successfully; a failed probe is not parity.
2. Compare Chrome forced marker with JSDOM forced marker, and Chrome native decision with JSDOM native decision.
3. Distinguish missing layout, selection divergence, event sequencing and application state before changing the core.
4. If the fixture does not reproduce the defect, instrument actual Lexxy lifecycle in the pinned application and run the two unchanged original tests in isolation.
5. Evaluate Happy DOM separately; focus-aware editing currently supports Node/jsdom, so switching engines cannot be claimed as a fix.
6. Any logical geometry model must be explicitly bounded, opt-in and tested against Chrome. Do not fabricate selection, menu readiness or successful key handling.

No application-specific driver logic, test rewrites or Chromium fallback in the candidate.

## Run 46721337804 findings
- Chrome synthetic fixture was blocked by Puma loading the upstream configuration before database setup (missing memberships table); this is not a browser editing failure.
- Both JSDOM versions preserved text and caret prefix with native-decision and forced-marker arms; the next key produced Hey @Jas!. This does not prove Lexxy compatibility.
- Original suite: Chrome 30/30 (221 assertions), SpecDrive 28/30 (212 assertions, two Timeout::Error exceptions at pick_mention's Tab).
- Follow-up: run the synthetic fixture outside the upstream working directory after database setup; run the two unchanged original mention tests separately with passive DOM/event traces in each engine, keeping the existing full-suite gate unchanged. Diagnostic traces can perturb timing and must not be used as proof of parity.
