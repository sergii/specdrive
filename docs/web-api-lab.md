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

## EXP-01 observed results

Run 46213546680 (3e2814d): Chromium 12/12, jsdom 31 6/12, Happy DOM
4/12, jsdom 26 3/12. The two jsdom versions expose attachInternals but
all four tested form methods are undefined. Happy DOM lacks attachInternals
in this probe. Happy DOM accepts observer registration but delivers no
resize callbacks during the bounded probe. jsdom 31 passes the five
synthetic computed-style visibility fixtures. None proves real Fizzy
visibility parity. Raw evidence: artifact 15291230448.

## EXP-02 combined observer profile

Explicit opt-in `observer_profile: "logical-visible-manual-resize"`
combines existing logical intersection delivery with existing explicit
content-box resize notifications. No default changes, no automatic
geometry or resize callbacks, and no silent JavaScript error handling.
An unchanged DOM style mutation must not invent dimensions. The
combined-profile test exercises initial intersection, absence of automatic
resize, explicit resize, repeated dimensions and disconnect. The existing
profiles retain their prior behavior. This is experimental test-controlled
behavior, not browser ResizeObserver parity. Fizzy has not yet been
switched to this profile; it still requires a separate diagnostic run.

## EXP-02 application experiment

Core run 46213921740 at d2f0c73 passed 104 tests and 558 assertions
with no failures/errors/skips. The experiment-only workflow runs the
same pinned Fizzy revision and four groups (eight original cases),
using the same browser baseline, helper setup, test digests and
strict case/assertion-count comparison. It sets only the candidate
observer profile to logical-visible-manual-resize. The ordinary
Fizzy workflow defaults to logical-visible and is unchanged.
No manual resize events are injected into upstream tests. Registration
does not imply resize delivery or layout parity. A failed candidate
remains a failed job. Raw results identify the selected profile.

The isolated workflow runs only on the experimental PR branch and
relevant changes. It does not require ci:full or run release benchmarks.
Results are pending. No engine or CSA PR merge.

## EXP-02 application result

Run 46214068339 removed the ResizeObserver ReferenceError from the
reported navigation and lightbox errors. Navigation now reports
setFormValue missing; lightbox reports setFormValue/setValidity missing.
Create card still fails with two visible Add a card matches, and join
account still passes with matching assertions. The strict suite remains
1/8. This is blocker isolation, not an improvement in passed case count.

## EXP-03 FACE proxy prototype

This is deliberately isolated under examples/web_api_lab, NOT the
runtime worker. It maps a scalar submission value to a native hidden
input, and uses a separate unnamed native text input for constraint
validation. This provides real FormData entries and native invalid-form
blocking rather than no-op methods. The original jsdom internals object
gets scoped methods and validity state. The same twelve contracts run
on Chromium and both patched jsdom versions: owner, validity, required
message, invalid event, scalar/null serialization and order, shared
names, requestSubmit and button activation, disabled control, removal,
external owner and native validation. All three must pass before
considering worker integration.

Known limitations: proxy nodes are observable in DOM, selectors, form.elements
and mutation observers; this can affect Turbo morph and ordering.
No full FACE lifecycle (reset/restore, disabled/associated callbacks),
custom states, File/FormData-valued controls, focus/UI validation,
shadow form ownership, full readonly semantics or exact event retargeting.
Non-string and distinct restore-state inputs explicitly fail. This is a
controlled prototype, not a universal browser implementation. Do not use
it to bypass failing real-app assertions. If proxy behavior changes
application semantics, prefer a narrow engine-level adapter or explicit
real-browser execution. No production defaults or Fizzy harness changes.

## EXP-03 observed results and worker experiment

Run 46215154188 passed all 36 prototype/reference contracts. Native
engines retain the original capability matrix. Core, Studio and XPath
integration passed. Artifact 15291900408 holds both reports.

The prototype is now shared with the worker only under the experimental
form_profile: "face-proxy" (SPECDRIVE_FORM_PROFILE), default off.
The laboratory probes the same module. A worker smoke test verifies
invalid submission, valid serialization and document replacement.
The experiment-only Fizzy workflow adds this profile on top of the
already tested combined observer configuration. No ordinary Fizzy
workflow or upstream test changes. Actual application parity remains
unverified. The proxy model remains experimental: observable added
nodes, retained record references until document disposal, incomplete
FACE lifecycle and validation UI. No production readiness claim.
