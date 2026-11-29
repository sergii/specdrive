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

## EXP-03.1 observed results

Core run 46215391578: 106 tests, 562 assertions, zero failures/errors/skips.
Web API lab 46215392025 passed; XPath and Studio passed.
Fizzy run 46215391828: all eight Chrome cases passed, candidate still
1/8. Navigation and lightbox now report element.scrollTo missing,
rather than the earlier ElementInternals methods. Create card still
reports ambiguous Add a card. This is blocker isolation, not full FACE
or app compatibility.

## EXP-03.2 logical element scroll experiment

The pinned Fizzy controller app/javascript/controllers/scroll_to_controller.js
uses target offsetTop/Left/Width/Height and container offsetWidth/Height
to calculate an instant scrollTo on connect. The new experimental
dom_profile "logical-element-scroll" retains all existing logical
behaviors and adds per-element, document-scoped requested offsets,
scroll/scrollTo/scrollBy and direct offset assignment. Scroll events
are non-bubbling and coalesced per element; no event for an unchanged
offset. Detached targets do not scroll; root element scrolling, RTL,
non-horizontal writing modes and smooth behavior are explicitly
unsupported. No upper bounds, no physical layout, no geometry changes
and no automatic intersections or resize notifications. This is a
logical test model, not browser scroll parity. CSS scroll-behavior
animation and physical centering are not verified. Actual Fizzy offsets
may be zero because jsdom lacks layout. Original assertions remain
unchanged; no scroll-dependent behavior is certified.

The isolated experiment activates this profile on top of the previous
observer and FACE profiles. Ordinary Fizzy retains the logical default,
and Session defaults remain unchanged. The worker regression exercises
separate state, events, relative/absolute offsets and document replacement.
Results pending; no merge.

## EXP-03.2 result and standards-root scroll correction

Core run 46215921230: 107 tests, 573 assertions, no failures/errors/skips.
Studio, XPath and capability lab passed. Fizzy run 46215921171 still
1/8: navigation, lightbox and create card now stop at the explicit
UNSUPPORTED_ELEMENT_ROOT_SCROLL restriction. The lightbox stack shows
keepingScrollPosition assigning HTMLHtmlElement.scrollTop. Earlier
ambiguity is not yet resolved; it is masked by the new blocker.

EXP-03.3 unifies standards-mode documentElement offsets with the
logical window scroll state. The new profile's Rack bridge no longer
overwrites the logical window methods with origin-only scrolling.
Older profiles retain existing bridge behavior. Root and window
operations share the same document scroll event path; independent
containers retain separate state. Quirks-mode root/body scrolling is
explicitly unsupported. Tests exercise root/window aliases with and
without Rack bridge and document replacement. Still no physical range,
geometry, animation or layout parity. No upstream assertion changes.
CI pending.

## EXP-03.3 application results

Run 46216501848: 109 tests, 584 assertions, zero failures/errors/skips.
Run 46216501855: Navigation 5/5 (16 assertions), Lightbox 1/1
(2 assertions), Join account 1/1 (4 assertions), matching Chrome.
Create card remains ambiguous (2 visible Add a card matches).
Seven of eight original selected cases now pass; no full app parity.

## EXP-04 CSS asset loading experiment

The pinned Fizzy board renders the same add-card partial both directly
under cards_container and inside the Maybe column. card-columns.css
hides one or the other with nested @media rules inside @layer components.
The existing prepareAssets discovers JavaScript only, not stylesheets.
Test the actual reduced nested selector structure in Chromium over HTTP
and jsdom31 in three configurations: existing asset loader, inline CSS,
and isolated CSS prefetch/inline prototype using the same Rack response
shape. Both desktop (1200px) and mobile (390px) are measured. Save
computed display/visibility chains, sheet counts, viewport and request
counts. Chromium and evidence completeness are strict; candidate
differences are observations, not compatibility success. The prototype
handles one ordinary same-origin stylesheet with no import, special
attributes or redirects. It is not a real Rack integration yet,
does not change the runtime, and does not claim real CSS layout,
responsive parity or support for the full Fizzy stylesheet.

## EXP-04 observed result and EXP-04.1 desktop Rack loading

Run 46217218786: Chromium desktop column/mobile top; existing loader
has zero sheets and both buttons visible at either width. Inline and
prototype CSS each load one sheet and select column in both widths.
The prototype made one CSS request; the existing loader made none.
Native jsdom31 CSS media behavior did not track the changed innerWidth.
Desktop fixture parity only; mobile remains different.

EXP-04.1 adds the explicit stylesheet_profile "desktop-linked"
(SPECDRIVE_STYLESHEET_PROFILE), off by default and restricted to
Node/jsdom31, assets bundle, static-desktop media and Rack. Prefetch
initial linked stylesheets and same-origin CSS imports through the
existing Rack request callback; esbuild bundles nested @import layer
rules. CSS url() resources are not fetched or rendered. Keep link
identity and insert a projected style adjacent to it. The original
link is inert in the browserless worker. No dynamic stylesheet loading,
full Turbo head lifecycle, responsive changes, physical layout or CSP
parity. Native jsdom CSS evaluation is not guaranteed to match the
static matchMedia profile for arbitrary expressions. Reject special
links, cross-origin CSS, redirects, bad MIME, build warnings, and
bounded graph/output overflow. Do not suppress parser/runtime errors.
The reduced Rack fixture verifies import layer, visibility, original
link and actual request sequence; negative MIME/default-off checks.
The experimental Fizzy workflow opts in; ordinary Fizzy is unchanged.
No upstream test changes; no full app claim until CI.

## EXP-04.1 observed result and EXP-04.2 editor-host interaction

Core 46217462153: 112 tests, 594 assertions, no failures/errors/skips.
Fizzy 46217462304: navigation, lightbox and join account pass; create
card advances past Add a card to fill_in_lexxy and now reports
UNSUPPORTED_SET. Thus CSS ambiguity no longer blocks the selected
desktop case. Seven of eight still pass.

Fizzy's exact helper first calls find("lexxy-editor").set(with), then
executes arguments[0].value = ... itself. Lexxy v1.0.4 has a real
value accessor and an editable descendant, not an editable host.
Capybara Selenium 3.40 set_content_editable clicks the target and only
types if the target itself isContentEditable. EXP-04.2 implements a
narrow opt-in click-only path for connected, enabled, registered FACE
hosts with a value accessor and an explicit editable descendant,
excluding editable hosts/inherited editing contexts. It does not call
the value setter, simulate typing, select the descendant, or special
case Lexxy. The existing explicit application setter must still
perform the real update. Arbitrary elements and actual contenteditable
editing remain unsupported. This is a Selenium adapter compatibility
experiment, not a generic rich-text interaction implementation.
Regression checks the click, unchanged value, explicit setter/FormData
and unsupported targets. Exact browser event/focus parity and original
Fizzy result pending. No defaults or upstream test changes.

## EXP-04.2 result and EXP-04.3 read-only diagnostic

Core 46218150129: 113 tests, 599 assertions, zero failures/errors/skips.
Fizzy 46218150103: 7/8 pass, final create-card assertion fails (2
assertions executed, no runtime error). Do not claim actual persistence
or successful rendering. Upstream source confirms separate autosave
PATCH and publish POST forms: auto-save changes schedule a 3000ms
timer; blur/focusout submit the dirty draft. The publish controller
publishes the existing draft. Missing blur/focusout ordering is a
hypothesis, not yet proven.

EXP-04.3 adds opt-in discovery-only diagnostics to both reference and
candidate for the selected create-card test. The original smoke test
file is unchanged and helper is restored. Record field/serialization
booleans after editor helper and before publish click, selected Rails
controller notifications (method/action/status and expected field
presence/matches only), and scoped draft/published card observations
before teardown. No raw descriptions, auth tokens or full request
payloads. Artifacts contain per-phase JSONL and existing logs.
Diagnostic observations may perturb timing and are not benchmarks;
no sleeps, additional submission or persistence mutations.
No runtime changes; existing strict assertion gate remains authoritative.

## EXP-04.3 evidence and EXP-04.4 focus-aware interaction

Run 46219564914: Chrome and candidate serialize the expected title and
description before publish, and both persist the published card with
correct content by teardown. Chrome focuses a DIV after editor set;
candidate retains TEXTAREA. Chrome completes an autosave PATCH before
publish and another immediately after; candidate completes only the
publish at 7509.68ms and a later autosave at 8190.33ms. Candidate's
expected heading is absent. These are request completion timestamps,
not request initiation or transaction ordering. Controller parameter
match booleans were false even on the passing reference despite
correct persistence; they are not reliable evidence of payload
content (filtered parameters). Focus and timing differences are
observed, not yet proven sufficient to explain rendering failure.

EXP-04.4 adds opt-in interaction_profile "focus-aware" (default off),
restricted to Node/jsdom. Driver click on an explicit focusable
control (or its ancestor) uses native focus before DOM activation,
so blur/focusout precede click. Disabled/inert controls are not
activated in this profile. FACE host set can focus a unique explicit
editable descendant before the existing click-only host behavior.
No typing, pointer events, hit testing, synthetic trusted events or
automatic waiting for autosave requests. No app-level click patch.
Focus is logical and may differ from browser hit target or canceled
mousedown behavior. Regression tests cover native focus ordering,
disabled controls, unchanged programmatic click and explicit
editor value/FormData. All four original test groups rerun with
diagnostics still enabled. CI pending; no upstream changes or merge.

## EXP-04.4 evidence and EXP-04.5 empty range geometry

Core 46220908693: 117 tests, 1025 assertions, zero failures/errors/skips.
Fizzy 46220908683: seven cases pass. Create card now focuses the editor
DIV and completes an autosave PATCH before teardown; the database
contains a drafted card with correct title and no description.
The original Lexxy setter fails during a synchronous editor update
with t8.getBoundingClientRect is not a function. No publish request
was made. The focused path in Lexxy 1.0.4 deliberately syncs DOM
selection rather than using SKIP_DOM_SELECTION_TAG. The minified
stack does not identify t8's type; missing Range geometry is a
testable hypothesis, not a verified source mapping.

EXP-04.5 introduces opt-in range_geometry "empty-layout"
(SPECDRIVE_RANGE_GEOMETRY). A layoutless document reports an empty
rect list and a zero-sized DOMRect, explicitly not a measured range
or caret box. The list is iterable and has item(), but is not a
native DOMRectList. Native Range selection/text/receiver validation
are retained; existing native geometry is never overwritten and
partial implementations fail explicitly. No physical scrolling,
hit-testing, popover placement or visual layout claim. This is only
for logical functional tests which do not require geometry.
Regression covers both jsdom engines, selected text, collapsed
range, empty result, native receiver and default-off config.
The isolated Fizzy workflow enables the option, original assertions
and all prior gates remain unchanged. CI pending. If the error
persists, identify the actual receiver; do not add arbitrary geometry
stubs to application objects.

## EXP-04.5a native Range receiver validation

Core 46221356910: 119 tests, 1027 assertions, one error during mount.
Fizzy 46221356941: all four candidate jobs fail before app interaction;
reference Create card remains green. The shim incorrectly assumed
collapsed was an own property of Range.prototype, but it is inherited
from AbstractRange. Use the native Range-only commonAncestorContainer
getter for receiver validation, rejecting StaticRange and forged
receivers. Regression checks both geometry methods and both jsdom
versions. The layout contract and default-off behavior are unchanged.
No Fizzy test changes. Core and Fizzy rerun on this commit; whether
missing Range geometry resolves the original Lexical failure remains
unverified until candidate execution reaches the editor again.

## EXP-04.5a verified and EXP-05 paired benchmark

Commit b054463: Core 46221802112 passes 119 tests / 1033 assertions.
Fizzy 46221802163 passes all eight original selected tests / 24 assertions
in both engines. Create card shows the expected heading and persists one
published card with matching title and description. No original test file
changes; helper restored; Trusted Types inventory is not measured in the
candidate. All six executed workflows passed. This is functional subset
compatibility, not full Fizzy, browser layout or security parity.

The discovery elapsed times (including fresh Rails process startup) are
browser/candidate seconds: join 12.994/5.905; create 14.776/14.630;
navigation 24.135/36.214; lightbox 12.479/7.580. Single samples with
fixed browser-first ordering and create diagnostics are not a benchmark.
EXP-05 runs six paired samples per group on the same job/runner, alternating
browser-first and candidate-first, with fresh test DBs and no create trace.
Each sample retains the exact original test, equal assertion counts and
zero failures/errors/skips. Setup/reset/install are excluded from elapsed
time; Rails startup and test execution are included. Reports median paired
speedup and range per group; no performance threshold or cross-group sum.
No profile defaults changed. Benchmark results pending.
