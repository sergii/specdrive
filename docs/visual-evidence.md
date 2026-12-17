# Experimental live-browser visual evidence

Source-checkout preview, synthetic data only. The Playwright page is supplied by the test. The adapter never starts a browser, changes test assertions, records video or uploads evidence. Browserless Fast Mode is untouched.

Use the local CommonJS module:

```js
const {capture,compare} = require('./lib/domstride/documentation/visual-evidence.cjs');
await capture(page, {
  directory: 'tmp/before',
  synthetic: true,
  provenance: {
    scenario: 'table', checkpoint: 'final', fixture: 'synthetic-v1',
    environment: 'chromium-en', attempt: 'before', revision: baseSha
  },
  targets: {start: '#start', clock: '#clock'},
  requiredMasks: ['#synthetic-private-field']
});
```

The caller creates the parent directory, supplies a fresh child directory, configures Chromium with explicit viewport and DPR 1, 2 or 3 before navigation, runs the actual business assertions, and explicitly captures after readiness. Repeat on the candidate with its full 40-character git SHA and different attempt ID, identical scenario/checkpoint/fixture/environment/viewport/scroll/mask count, and the same target map (absent targets are explicitly recorded). Environment and fixture identifiers are caller declarations, not automatically attested values. Never use sensitive data or secrets; the current masking check is not a guarantee against arbitrary dynamic content.

Compare offline, independently of the browser and runtime:

```sh
node lib/domstride/documentation/visual-evidence-cli.cjs compare tmp/before tmp/after tmp/comparison start clock
```

The capture bundle has capture.png and capture.json. The comparison bundle has byte-identical clean PNG copies, SVG overlays with red outlines, Markdown and comparison.json. Explicit removed/added IDs must be observed as measured in one capture and absent in the other. Missing, ambiguous, hidden or offscreen is not equivalent to absence. There is no automatic pixel-diff inference or PR publishing. SVG rasterization to annotated PNG is not implemented.

The experimental sidecar formats specdrive.visual-evidence v1 and specdrive.visual-comparison v1 are distinct from domstride.case v1. Geometry is viewport pixel space after scroll; partial viewport clipping is recorded, DPR verified against PNG header dimensions, and measured target/mask/viewport state checked before and after capture. This does not prove atomic layout, stable target identity or content between observations. Top-level CSS selectors and viewport capture only; no iframe/shadow-root traversal, element crop, full-page capture, semantic locator mapping or general transform contract. PNG header/length/digest checks are not full image decoding or a publication security boundary. Inputs and parent directories must be trusted. A fresh bundle directory is required; partial writes without a manifest are not complete evidence. No production use or stable wire/API promotion.

## Distinct evidence kinds

- Browserless DOM trace/snapshot: logical interaction state; no physical layout or observed pixels.
- Experimental snapshot-chromium profile: detached inert reconstruction of serialized DOM, not a live browser screenshot; explicit Chrome executable and limitations sidecar. Never use it as before/after proof of browser fidelity.
- Live browser capture: actual rendered pixels on an explicit caller-owned browser page, measured bounds, no fallback.
- Guided recorder: existing video and checkpoint evidence remains independent; future adapter extraction should preserve its lifecycle and recording tests.

## Verification and next gates

`node --test test/visual_evidence_test.cjs` exercises actual Chromium at DPR 1/2/3, scroll/clipping, pixel mask color, unstable capture, missing mask, original PNG integrity, observed changes and tamper rejection. CI uses real loopback HTTP fixture; in a restricted local sandbox SPECDRIVE_TEST_IN_MEMORY=1 selects synthetic setContent and does not certify HTTP/Rails parity. The tests are deliberately not run by the browserless worker by default.

Next: integrate the same sidecar with the existing Petstore/Rails Living Documentation reference, evaluate Ruby Selenium/Cuprite APIs and independent Viewer distribution, calibrate element crop, add stable provenance and privacy-reviewed publication. External skill can use the offline compare CLI once its test-specific browser code supplies two capture bundles; it cannot yet use a general Ruby capture API. See [RFC](roadmap/rfc-browser-backed-visual-evidence.md).
