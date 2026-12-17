# RFC: Browser-backed visual evidence API

Status: Proposed / review requested (2026-12-17).
Scope: producer-side research follow-up to Batch 010.4, Batch 012 and the existing screenshot policy. No implementation, release or priority change approved.

## Motivation

A Rails PR before/after workflow needs actual rendered screenshots of removed/added table fields and icons, including high-DPI captures, measured element bounds and non-destructive red outlines. The current workaround launches Chrome and builds a separate screenshot/annotation pipeline. This is a concrete use case for a reusable Specdrive evidence interface rather than duplicating browser integration in an AI skill.

The browserless Capybara driver correctly cannot produce rendered pixels or physical layout geometry. This is not a limitation of the entire evidence architecture. Existing implementation and research:
- [README](../../README.md): browserless limitations, explicit real-browser selection, video evidence.
- [Screenshot policy](../screenshot-policy.md): target design, not an implemented general API.
- [Playwright recorder](../../lib/domstride/documentation/playwright-recorder.cjs): explicit guided checkpoint PNG capture; currently dependent on active recording.
- [Recorder tests](../../test/playwright_recorder_test.cjs): mocked screenshot/recording lifecycle coverage.
- [Focus geometry](../../examples/petstore/focus-geometry.cjs): example-level transform helper, not a general geometry producer.
- [Masked capture](../../examples/walkthrough/nextjs/tests/capture_masked.cjs): reference-only Playwright capture with measured bounds and required masks.
- [Product separation](../product-separation.md), [Protocol](../protocol.md), [Browser video](../browser-video.md): producer/consumer boundary and existing evidence contracts.

No stable general Ruby screenshot API or cross-driver geometry parity is established by these references.

## Proposed design

Keep Specdrive browserless-first. Add an explicitly selected, opt-in visual evidence producer interface over an already running real browser. The application/test runner owns the browser, authentication, fixtures and lifecycle. The independent Viewer consumes artifacts without requiring the testing engine. An external skill may orchestrate the runs and consume their outputs but should not need to reimplement browser-specific coordinate transforms or capture plumbing.

Separate four responsibilities:
1. Capture: original viewport or element PNG, optional checkpoints and final capture, independent of video.
2. Geometry: measured target bounds with coordinate space, viewport, actual image size, scroll, crop origin and effective pixel scaling; associate with the same capture and document generation. Never invent bounds from browserless DOM.
3. Comparison: pair independently captured baseline/candidate artifacts with scenario, revision, fixture and rendering metadata. No automatic replay of mutations, no implicit browser switch, no requirement to run both revisions in the same process.
4. Presentation: optional annotated copies with thin red outlines for removed targets in Before and added targets in After (PR review policy); retain existing green active-target semantics in replay. Keep clean originals immutable. Annotation rendering can be a consumer/standalone artifact operation; do not couple it to driver execution.

## Candidate interface (illustrative only)

```ruby
# Explicitly use an already configured browser-backed Capybara session.
evidence = Specdrive::Evidence.for(page, directory: "tmp/visual-evidence")
capture = evidence.capture(
  id: "absence-table",
  targets: { clock_time: "[data-testid='clock-time']" },
  scope: :viewport
)
```

The browser configuration, not this illustrative call, sets requested DPR (1/2/3) before navigation. Capture returns actual dimensions and effective scale, not merely the requested DPR. API names, packaging, result/error types and protocol fields are open for review. A JS adapter should expose equivalent concepts while using the existing Playwright page. Investigate Selenium/Cuprite adapters based on supported public APIs; do not claim parity before testing.

Capabilities must be explicit per adapter: rendered screenshot, measured geometry, viewport/element capture, DPR configuration/verification and masking. Browserless capture of rendered pixels returns a typed unsupported result/error; logical snapshots remain a separate artifact type. Unsupported or failed evidence is reported distinctly from a failed business assertion; a workflow requiring visual evidence must fail its evidence gate if capture is missing. No fake images, no silent downgrade, no implicit installation/browser startup.

## Geometry and artifact requirements

- Support viewport and element crop coordinate conversion using measured origin and actual X/Y scaling; do not assume requested DPR equals PNG scaling. Define clipping and rounding; offscreen, detached, missing and ambiguous targets have explicit status. Initially reject unsupported frames/transforms rather than approximating; extend only with calibrated tests.
- Capture bounds and pixels under a bounded stable-state contract (e.g. explicit test checkpoint, measured viewport and target stability). No arbitrary sleep or promise of atomic browser layout; reject detected changes. Record actual metadata and capture errors.
- Pair Before/After by explicit scenario/checkpoint ID and target IDs; absent target on the opposite side can be intentional, but missing requested evidence must not be silently accepted. Match viewport, requested/effective DPR, browser/fonts, locale, time, fixture data and other meaningful conditions or flag incompatibility.
- Preserve original PNGs and checksums; presentation overlays in separate files/metadata with visible labels outside app content. Optional pixel diff is not a prerequisite; semantic targets are explicit, not inferred from pixel differences.
- Use a versioned additive artifact schema or sidecar if existing Protocol v1 cannot express the evidence safely; do not rewrite historical artifacts or force a protocol bump without review. The independent Viewer/CLI must work from artifacts alone.

## Safety and performance

Opt-in and local/private by default. No automatic screenshot publication to GitHub or external services. Use synthetic fixtures for reference and CI; real application capture requires explicit data/privacy review. Where masking is required, resolve and validate masks before producing retained image bytes and fail closed on missing/ambiguous masks. “Clean” means no presentation outline, not unredacted. Avoid sensitive selector/URL/DOM values in metadata, enforce output-directory boundaries, bounded artifact sizes/counts and no silent overwrite. No added browser startup, runtime dependency, geometry queries or screenshot overhead in normal fast-mode execution.

## Evaluation plan and acceptance gates

1. Inventory current recorder, example helpers, protocol and independent Viewer; identify reusable functions versus example-specific logic. Compare an explicit separate adapter with a general Capybara integration; document capabilities and dependency boundaries.
2. Build an isolated synthetic Rails table fixture with two revisions: Start/End columns removed, Clock time and comment icons added. Demonstrate explicit browser-backed runs at DPR 1, 2 and 3 with identical controlled fixtures. Validate decoded PNG dimensions and pixel-aligned boxes for both viewport and cropped element (including scroll and clipping); preserve byte-identical originals after annotation. Confirm screenshot-only capture works without video.
3. Validate Playwright first, then at least one supported Ruby browser driver (Selenium or Cuprite) using public APIs. Exercise missing/ambiguous/stale targets, unsupported browserless mode, layout mutation, masks, mismatched comparison metadata, output path/overwrite rules, and failure reporting. Keep adapter-specific limitations visible.
4. Demonstrate artifact-only rendering and a thin pr-before-after skill consumer using the synthetic fixture; no duplicated Chrome/geometry logic in the skill. Real application use is a separately authorized acceptance gate; no company-specific identifiers or artifacts in this public RFC or CI.
5. Compare normal browserless Fast Mode against an unchanged baseline; require no additional runtime dependency or capture calls when disabled. Review packaging, protocol compatibility, privacy and reproducibility before approving implementation or promotion.

## Open decisions

- Does the public API belong in a Ruby optional adapter, a separate producer package, or both Ruby/JS adapters over a shared artifact contract?
- Can existing recorder screenshot capture be extracted from the guided video lifecycle without regressions?
- Which supported real-browser adapter can guarantee high-DPI viewport and element capture with defensible geometry?
- Should overlays be implemented in the artifact-only consumer or a small standalone library shared by CLI and Viewer?
- Should the first delivery be screenshot/geometry only, with comparison pairing and annotations in a later phase?
- How should an explicit visual-evidence-required gate integrate with RSpec/Minitest without reclassifying business test results?

## Roadmap disposition

Proposed backlog item under existing visual evidence / Living Documentation work; no new batch number assigned. Preserve Batch 011 persistent-worker memory investigation (#39) and current release gates as higher priority. Review this RFC before implementation; do not interpret the proposal as authorization for new dependencies, production adoption, merging or publication.

## Integration candidate

See [visual evidence preview](../visual-evidence.md) and [consolidation batch](batch-core-and-visual-evidence.md). The first implementation is a source-checkout Playwright viewport adapter with explicit synthetic-only captures, versioned sidecars and offline SVG comparison. The full Ruby API, element crop, stable packaging and general publication are not implemented. Related work: [#82](https://github.com/sergii/specdrive/issues/82), [#78](https://github.com/sergii/specdrive/issues/78), [#84](https://github.com/sergii/specdrive/issues/84), and [Batch 012](batch-012-living-documentation.md).
