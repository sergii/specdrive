# Specdrive roadmap

Ordered work, not a commitment to a release date. Keep related changes in one functional batch with tests and documentation.

| Priority | Batch | Scope | Status |
|---|---|---|---|
| 1 | 008 | Interaction recording and DOM replay: target highlight, live control state, before/after, configurable sidebar position | Verified (45914593771) |
| 2 | 007.1 follow-up | Fizzy functional compatibility; investigate direct eval bundler warning and subsequent observed failures | 1/8 original cases verified; resize/editor APIs remain |
| 3 | 009 | Interactive HTML test reports: suite/scenario navigation, automatic test-framework step and assertion mapping, replay timeline | 009.1 verified (45921278517); 009.2 verified (45921849166); 009.3 verified (45922715942); 009.4 verified (45924024922) |
| 4 | 010 | Real-browser video recording and shared report integration | 010.1 verified (45924024922); Protocol v1 / standalone Studio verified (45924668233) |
| 5 | 011 | Performance optimization and benchmarks | Worker reuse integrated (#26); endurance memory investigation [#39](https://github.com/sergii/specdrive/issues/39) is next engineering priority |
| 6 | 012 | [Executable Living Documentation](roadmap/batch-012-living-documentation.md) | Reference implementation; CI pending |
| 7 | 013 | [Rails UI Intelligence: Herb static analysis + runtime evidence](#batch-013-rails-ui-intelligence) | Research acceptance complete ([#42](https://github.com/sergii/specdrive/pull/42)); production integration deferred |
| 8 | 014 | [Locator Compatibility & Semantic Target Identity](roadmap/batch-014-locator-compatibility.md) | Phase 1 and bounded Phase 2.1 integrated (#22, #27); remaining research explicitly open |
| 9 | 007.2 | Webpack and legacy frontend asset compatibility, informed by local experiment | Deferred to last |

Replay viewer must support viewport left / steps right and steps left / viewport right, without changing the current event or before/after selection. Default viewport left. On narrow screens stack panels in selected order. Selected operation and exact corresponding target must be clearly outlined in green. The preview is reconstructed from saved state and does not execute application scripts or repeat actions. Full visual browser fidelity is not promised. Existing recording is opt-in; raw snapshots and replay reports are sensitive. No automatic publishing or upload.

## Resume original roadmap after Playwright reporter

- 010.2a: native Playwright Test reporter verified (45924985700).
- 010.2b: isolated Xvfb/FFmpeg automatic Selenium and Cuprite recording implemented; CI pending. Headless capture remains future.
- 010.3: cue import and one-way seeking verified (45925493199); bidirectional playback highlight and real URL reference verified (45926523887 / 45926523970); X11 capture workflow still unverified. Playwright clock alignment remains future.
- 010.4: smart zoom / element focus protocol, viewer and explicit viewport geometry helper implemented; CI pending. Automatic geometry/timing calibration and higher-quality capture presets remain follow-up.
- 011: performance optimization, local worker reuse experiment, reporting overhead benchmarks.
- 012: [Living Documentation](roadmap/batch-012-living-documentation.md); independent reference, then Studio integration.
- 007.1: finish real-app compatibility; Fizzy blockers remain explicit.
- 013: optional Herb integration research after Living Documentation foundations; does not block compatibility, performance or release readiness.
- 007.2: Webpack/legacy frontend compatibility remains last, as requested.

The product separation decision below supersedes the original single-product plan. Further cross-platform adapters remain backlog.

## BATCH-013: Rails UI Intelligence

Status: scoped research acceptance complete at 6f121de (see [final audit](roadmap/batch-013-final-audit.md)). No production integration or mandatory Herb dependency approved. Historical milestones below describe the original wider research goals; unchecked items are not all delivered. Keep the existing browserless runtime, browser parity and fast execution path independent of static analysis.

Investigate [Herb](https://github.com/marcoroth/herb) ([documentation](https://herb-tools.dev/)) as an optional static HTML/ERB analysis adapter. Combine template AST evidence with Domstride runtime DOM, interaction traces, assertions and executable living documentation. Consider Prism for Ruby expressions and Rails helpers where appropriate; do not execute application code for static discovery.

### Research milestones

- [ ] Evaluate supported Herb versions, Ruby/Rails compatibility, API stability, parser diagnostics, licensing and parsing overhead using public synthetic Petstore templates.
- [ ] Discover forms, fields, buttons, links, labels, test IDs, conditional branches, partials and potential interactions; retain file path, source range, stable candidate identity and confidence. Record unresolved helpers, component boundaries and dynamic/JavaScript-generated DOM separately.
- [ ] Prototype source-to-runtime mapping using explicit stable IDs or other defensible evidence; handle repeated partials, conditional rendering, roles/permissions, Turbo updates and ambiguous matches. Preserve unmatched runtime elements and static candidates.
- [ ] Produce an opt-in UI interaction coverage report: observed, not observed, not rendered in this run, ambiguous/unresolved, and excluded with reason. Separate rendering, interaction and assertion evidence; report the denominator and scope, never treat this as complete functional coverage or automatically label an unobserved candidate a missing test.
- [ ] Explore test suggestions, source links in Studio replay, accessibility diagnostics, and living documentation enrichment with provenance. Keep suggestions distinct from verified outcomes; do not invent steps, assertions or results.
- [ ] Define a versioned adapter-neutral evidence schema, tests and privacy controls (local/private by default; no automatic upload or publication of template source, DOM or sensitive values).

### Acceptance gates for a proof of concept

Use a public/synthetic Rails Petstore fixture with a form, a conditional control, a repeated partial and a dynamically added element. Demonstrate reproducible AST inventory and runtime interaction mapping, including deliberate unmatched/ambiguous cases; show source locations, evidence and honest coverage scope in a small report. Compare fast-mode performance with integration disabled against the existing baseline; no parser dependency, extra UI queries or capture required in normal execution. Document limitations, false positives and go/no-go criteria before proposing production integration. Keep Herb-specific types outside the core protocol where practical.

## Consolidation before core extraction

See [MVP consolidation review](mvp-consolidation.md) and [Petstore performance evidence and native/WASM research](petstore-performance-native-wasm.md). Keep experimental optimizations opt-in. Core Extraction & Packaging follows a reviewed consolidated baseline.

## Core Extraction & Packaging

[Six-phase Core Extraction & Packaging](core-extraction-packaging.md): independent installed consumer verified on 03d8d50 (19/20 workflows, known Fizzy limitation). Final audit hardening CI pending. No merge or release. General publication, redaction, npm distribution and independent third-party Viewer remain follow-ups.

## Specdrive Product Separation & Rebranding

See [product separation and migration](product-separation.md). Phase 1 introduces compatible public names; independent Viewer extraction, package rename and release are separate review gates.

Developer preview preparation: [Specdrive readiness audit](specdrive-preview-readiness.md). PR #20 merged at 92e493f after 22/23 workflows passed (accepted Fizzy limitation); controlled A/B and Selenium/Cuprite video verification passed. Public release security, dependency and publication approvals remain open. Repository renamed to sergii/specdrive.

## Next engineering priority (2026-11-29)

Do not restart Batch 014: #22 and #27 already integrated its core scoped contracts. Wider accessibility semantics, real Turbo replacement/stale handle edge cases, XPath namespaces and richer privacy-reviewed target metadata remain follow-ups, not completed capabilities. Keep #21 open for those items. Batch 013 research acceptance does not establish its broader original goals; keep #29 open for real ambiguous/failed-click/replacement attribution work.

Prioritize [#39 persistent-worker memory investigation](https://github.com/sergii/specdrive/issues/39) under Batch 011 instead of adding new Viewer features. The original 10k TestBench run on 0eb37b1 passed but RSS rose materially. [Specdrive #43](https://github.com/sergii/specdrive/pull/43) is an existing diagnostic-only draft; do not duplicate or merge prematurely. [TestBench #29](https://github.com/sergii/testbench/pull/29) merged after paired 1k diagnostic runs; [TestBench #31](https://github.com/sergii/testbench/pull/31) merged after matched natural/forced GC 10k on experimental pin 04b4db4, not current main. The successful matched run showed materially lower forced-arm RSS with 7.5% higher wall time; see the consolidation review for exact evidence and caveats. Reproduce on current main or a precisely rebased diagnostic candidate before making a policy decision. RSS alone is not evidence of a leak. No automatic GC, worker recycling, default changes or public release without separate measured decision. Keep compatibility and Fast Mode regression gates. After investigation, decide whether to implement a targeted fix or document a bounded behavior/mitigation. No new batch number needed.

## Parallel walkthrough research (2026-11-29)

See [W/A/E roadmap](roadmap/walkthrough-universal.md) and [research log and decisions](misc/2026-11-29-interactive-walkthrough-findings.md). W0-W9 scoped research and A6 experimental protocol distribution verified; PR #64 merged after all eight walkthrough workflows passed. Production fidelity, privacy and stable publication remain gated. This does not supersede the engine memory priority or authorize release/repository separation.

## Consolidation (2026-11-30)

See [current inventory, GC evidence and release gates](misc/2026-11-30-consolidation-release-readiness.md). Freeze cosmetic walkthrough additions and prioritize Batch 011 #39; then real-app compatibility, a complete Living Documentation scenario and release readiness. No public release or default GC change authorized.

## Integrated consolidation candidate (2026-12-17)

See [Core and Visual Evidence batch](roadmap/batch-core-and-visual-evidence.md) and [RFC #87](roadmap/rfc-browser-backed-visual-evidence.md). Candidate reconciles existing memory, real-app compatibility, release/assurance experiments and a bounded screenshot/geometry/Before-After slice. Keep Fast Mode independent; full CI, release gates, general Living Documentation integration and test impact graph remain open. Do not interpret this candidate as completion of research or approval to merge/publish.
