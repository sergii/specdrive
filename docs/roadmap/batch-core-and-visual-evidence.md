# Integrated Core and Visual Evidence consolidation batch (2026-12-17)

Status: review candidate; do not merge or release until same-revision gates pass. Main base 52364878. Single integration branch built from the latest Campfire/Writebook/Fizzy experiment (#77, e8285c1), retaining its history, with explicit GC diagnostic #67 reconciled into the worker (including snapshot command), security candidate #50/#51, CSA review #44, RFC #87 and synthetic visual evidence preview. Older PRs remain open until replacement coverage is verified. No default forced GC or browser fallback.

| Area | Candidate / evidence | Remaining acceptance gate |
| --- | --- | --- |
| Memory #39, #43, #66, #67 | Explicit Node-only diagnostic; prior matched 10k on 27060ba reduced sampled peak RSS 73.9%, wall +5.6%. | Combined core tests, inspect guard interactions with new profiles; no leak or default-policy conclusion; repeat matched workload on final pin before production GC decision. |
| Compatibility #68-77, #16, #72 | Stacked original test experiments; Writebook 6/29, selected Fizzy 8/24, Campfire 30/221 on patched upstream configuration in both arms. | Full current candidate CI, restore full Writebook and Campfire matrix, verify Fizzy subset; review experimental profiles and exact upstream modifications, no stock parity claim. |
| Release #50/#51 | Candidate esbuild 0.28.2 lock and provenance workflow staged; candidate registry binary scan unavailable; separate rebuild has remaining/new findings. | Same-revision installed gem, runtime, all release/security gates and maintainer decision. Candidate pin is not a security clearance. |
| Assurance #44 | Existing workflow names classified and lightweight domain checks staged. | Review current workflow inventory/external name dependencies and full CI tiers. |
| Visual #87 / #82 | Live Playwright capture independent of video, high-DPI viewport geometry, offline Before/After and original evidence integrity. | Dedicated real-browser CI, Ruby driver/crop/PNG overlay and privacy gates. |
| Living Docs #78/#80/#81 / Batch 012 | Shared evidence contract direction, source-checkout preview with Markdown output. | Complete one end-to-end Rails/Cucumber scenario and independent Viewer consumption before expanding publishing. |
| Selection #29/#84 / Batch 013/014 | Explicit scenario and target IDs; retain semantic trace/source mapping as future producer metadata. | Runtime-first graph spike, evidence-qualified selection recall, no automatic test selection claim. |
| Manual QA #79 / browser lab #83/#85/#86 | Keep as separate research behind capability contract. | No new browser/runtime/extension/Viewer dependencies in this batch. |

## Local preflight

Node 22.16.0, Chromium 144.0.7559.96, Python Playwright bundled Node API 1.57 beta (not repository pin), synthetic setContent due to container HTTP restriction: three visual evidence tests passed including DPR 1/2/3, pixel mask, clipping, stability and integrity. Exact tested module/test blobs are 59b86dd4fb51c10396b7d4add1b44da52bcb8ebc and 7b882fe770ba7191f22e3da63d3b391301de2ed0. Local GitHub checkout/network and complete Ruby/Node dependencies unavailable; no full combined core/Rails/installed-gem tests executed locally. CI must confirm against pinned Playwright and actual loopback HTTP. The previous branch CI results are not evidence of the combined revision.

## Disposition

Do not close original PRs/issues automatically. Review #33 Happy DOM importmap separately; #70 Discourse is still blocked. Verify historical #2/#4/#6/#8/#23/#24 regressions before closing. No additional language SDK, stable protocol promotion, public release, production artifact publication or new product split. Do not weaken existing checks to manufacture green status. This candidate intentionally consolidates implementation already available and establishes a bounded visual slice; unresolved research remains documented, not marked complete.
