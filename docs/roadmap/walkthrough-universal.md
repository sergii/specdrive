# Walkthrough, artifacts and universal execution roadmap

Updated 2026-11-29. Consolidates discussion roadmaps P0-P9 and the seven-point universal architecture plan. This is a parallel research stream, not a replacement for the repository-wide engineering priorities or existing Batch 011/012/014 work. See [research and decisions](../misc/2026-11-29-interactive-walkthrough-findings.md).

Status labels: verified = observed scoped evidence; existing = implementation available with limitations; planned = not completed. Do not infer production readiness from a green PoC.

## W - Walkthrough / presentation

| ID | Status | Scope / acceptance |
|---|---|---|
| W0 | Verified | Pet Store dual-mode PoC, same four checkpoints, two successful CI jobs and manual maintainer playback; see research log |
| W1 | Verified | Contextual floating tooltip, configurable hotspot style, viewport-aware placement, both renderers; test navigation, bounds and reduced motion |
| W2 | Verified (scoped) | Guided cursor, typing, click and scroll animations; recorded or clearly derived, preserve exact state and skip/restart behavior |
| W3 | Verified (scoped) | Smooth transitions, DOM state changes, zoom/pan; full snapshots first, incremental diff only if beneficial |
| W4 | Verified (scoped; polish deferred) | W4.1 preview presets; W4.2 independent viewer/application viewports and four host/variant combinations; orientation, keyboard and accessibility review; theme experiments as separate opt-in |
| W5 | Paired capture/build and size verified; further comparison deferred | Same-state visual comparison, size, capture/build/playback overhead and speed across DOM, screenshot and optional video; raw samples and limitations |
| W6 | Foundation and shared tooltip/fade verified (scoped) | Universal standalone player and embed contract, independent desktop/mobile application variant selector, no Ruby runtime to view; consolidate shared UI, candidate Web Component |
| W7 | Independent package CLI verified | Integrate with existing independent Viewer without changing report/replay semantics or forcing runner dependencies |
| W8 | Local synthetic publication and hosted embed verified (scoped) | Publish static HTML, Markdown/MDX and iframe embeds with one guide and desktop/mobile application toggle independent of reader device; privacy review, synthetic fixtures, provenance and freshness |
| W9 | Private Node-only local distribution candidate verified | Evaluate independent npm/static distribution, versioning and repository/package boundaries, no automatic publication |

## A - Artifact protocol

| ID | Status | Scope / acceptance |
|---|---|---|
| A0 | Existing | Existing artifact protocol v1, compatibility inventory, independent Node writer and Playwright reporter |
| A1 | Experimental metadata, bounded asset integrity and Ruby/Node interoperability verified | Walkthrough contract: semantic step identity, application viewport/variant, target anchors/geometry, variant-specific actions and media, provenance, timing/derivation, optional missing evidence; additive compatibility |
| A2 | Ruby/Minitest reference verified; other frameworks deferred | Ruby walkthrough producer with Capybara/Minitest, RSpec, Cucumber and Turnip; reuse existing evidence infrastructure |
| A3 | Next.js/Playwright reference verified | Next.js reference + Playwright producer; same independent player, no Ruby runner |
| A4 | Shared Ruby/Node compatibility and both real references verified | Cross-language fixtures, validation and identical consumer semantics; negative and unknown-field cases |
| A5 | Planned | Additional producers (Python/PHP/Rust/mobile) when justified |
| A6 | A6.1–A6.4 verified; A6.5 protocol distribution implemented, CI pending | Versioned schema, validators, fixtures and independent compatibility distribution |

## E - Universal SpecDrive execution engine

| ID | Status | Scope / acceptance |
|---|---|---|
| E0 | Existing | Ruby/Rails browserless engine, known browser parity limits |
| E1 | Planned | Extract reusable JS worker boundary and verify independently; reconcile with existing Core Extraction & Packaging work |
| E2 | Planned | Formalize execution protocol, lifecycle, errors, capabilities and version negotiation, independent of artifact protocol |
| E3 | Planned | JS/TS client directly exercising worker without Ruby |
| E4 | Planned | HTTP transport for non-Rack backends, explicit origin/cookie/security behavior |
| E5 | Planned | Real reference compatibility matrix (Next.js, Django, Laravel etc.), no automatic browser parity claim |
| E6 | Planned | Thin language SDKs only on evidence of demand |
| E7 | Planned | Independent registry and CLI packaging after reproducibility/security/compatibility review |

## Sequencing and decisions

W1-W5 in Pet Store first; A1 evolves alongside W6, followed by A2 and W7. A3-A4 prove independent producers before distribution decisions W9/A6. E1-E7 are independent from Viewer success and follow existing engine readiness priorities; no need to universalize execution before supporting other test producers. W8 publication is gated on safe data and provenance. No five SDKs, Rust/WASM rewrite, TypeScript rewrite, new SaaS, final brand or repo split now. Prefer additive modules and reuse existing contracts. Do not create duplicate engine tasks.

Previous mapping: P0-P5 map W0-W5; P6 maps A1/W6; P7 maps W7; P8 maps A3-A4; P9 maps W9/E7 and future product decisions. Seven-point plan: finish Pet Store = W0-W5; universal player = W6-W7; Next.js reference = A3; cross-language artifact protocol = A1-A4/A6; core extraction = E1-E3; HTTP = E4-E5; independent packaging = W9/A6/E7.

## Progress log

- 2026-11-29: W0 verified in Pet Store PR #6, CI #10; W1 selected as next presentation task. Keep separate from current engine memory work.

- 2026-11-29: W1 first run failed during HTML generation due to ERB partial path resolution; builders now pass explicit template directory. W2 first slice added derived cursor/ripple, snapshot-based search typing in DOM, cancellation, skip and reduced-motion checks. Animated scrolling remains open. [Pet Store CI #24](https://github.com/sergii/petstore/actions/runs/46265861229) queued at review, not verified. No product/repo split or release.

- 2026-11-29: W2 guided DOM scrolling implemented; screenshot mode deliberately does not synthesize unseen pixels. CI #24 and #28 screenshot paths passed; DOM capture/build passed but tooltip check failed after resize. CI #28 diagnostics showed a hidden tooltip after resize; stale-offset shrink-to-fit was the working explanation. No preserved local reproduction supports precise before/after dimensions. Explicit responsive width and reset-before-measurement added with stale-position regression checks in both modes. [CI #31](https://github.com/sergii/petstore/actions/runs/46267427153) queued at review. W1/W2 acceptance and W3 remain gated on full verification.

- 2026-11-29: [Pet Store CI #32](https://github.com/sergii/petstore/actions/runs/46267472792) passed both renderer jobs at 596f3a2. W1 verified and W2 scoped cursor/ripple, synthetic search typing, cancellation, reduced motion and DOM scroll verified. Screenshot ZIP 358009 bytes; DOM ZIP 9027 bytes. W3 shared 240 ms incoming-frame fade implemented and browser checks added; verification pending, DOM diff and zoom/pan still open. No product split or release.

- 2026-11-29: [Pet Store CI #37](https://github.com/sergii/petstore/actions/runs/46267743342) passed both renderer jobs at 440184d. Incoming-frame fade verified; screenshot ZIP 358374 bytes, DOM ZIP 9234 bytes. [Stacked Pet Store PR #7](https://github.com/sergii/petstore/pull/7) adds scoped keyed listing-grid FLIP reflow using measured geometry, not arbitrary DOM morphing or recorded motion. Kept separate to preserve the original CI. [CI #38](https://github.com/sergii/petstore/actions/runs/46268123357) queued at review. Smart zoom/pan, general transition policy and W4 remain open. No merge/release.

- 2026-11-29: [Pet Store CI #38](https://github.com/sergii/petstore/actions/runs/46268123357) passed both jobs at 01ad74e. Scoped keyed listing-grid reflow verified; screenshot ZIP 358386 bytes, DOM ZIP 10237 bytes. W3.3 optional anchor-preserving focus implemented on PR #7: DOM fitting scale up to 1.8x, screenshot point scale 1.5x, reset and reduced-motion contract. CI pending; automatic focus, smart pan and transition policies remain open. No merge/release.

- 2026-11-29: [Pet Store CI #44](https://github.com/sergii/petstore/actions/runs/46268793491) passed both renderer jobs at 9996913. W3.3 smart focus verified; screenshot ZIP 359193 bytes, DOM ZIP 11048 bytes. W3.4 optional follow-target camera implemented on PR #7: bounded incoming-frame scale/translation, moving anchor alignment, preference persistence, reduced motion and reset. Independent browser checks added; CI pending. Not a continuous physical trajectory across snapshots. W3.5 transition policies and W4 remain open. No merge/release.

- 2026-11-29: [Pet Store CI #50](https://github.com/sergii/petstore/actions/runs/46269358547) passed both jobs at 5b621cf. W3.4 follow camera verified; screenshot ZIP 360082 bytes, DOM ZIP 11922 bytes. [Stacked PR #8](https://github.com/sergii/petstore/pull/8) centralizes renderer-aware action/transition selection and animation timing, with 160-case policy matrix in both browser contracts. W3.5 awaits full CI, after which W4 adaptive viewport is next. No product/repo split, release or merge.

- 2026-11-29: [Pet Store CI #52](https://github.com/sergii/petstore/actions/runs/46269688007) passed both jobs at 61808f7; W3.5 policy matrix and all prior motion checks verified. W3 scoped complete. Screenshot ZIP 360512 bytes, DOM ZIP 12345 bytes. [Stacked PR #9](https://github.com/sergii/petstore/pull/9) adds W4 adaptive viewport presets, native DOM reflow vs aspect-preserving screenshot fit, actual dimensions, narrow-host controls and full scenario checks in four preview sizes. CI pending; real devices, wider accessibility/theme review remain open. No merge/release.

- 2026-11-29: Maintainer proposed independent reader-device and demonstrated-application viewports. Added W4.2 four-combination acceptance matrix plus A1/W6/W8 variant requirements. Existing W4.1 width-capped preview is insufficient for mobile host / desktop application; use logical viewport plus presentation fit. Responsive reflow is conditional, and divergent mobile workflows require independent verified variants. See research log. No implementation claim.

- 2026-11-29: [Pet Store CI #53](https://github.com/sergii/petstore/actions/runs/46270013993) passed both jobs at 9a534ec. W4.1 verified. Screenshot ZIP 361244 bytes; DOM ZIP 13027 bytes. Maintainer requested minimal mobile/desktop investment now; W4.2 implements fitted logical viewport and anchor projection for four host/application combinations, with camera controls disabled in fitted DOM mode. Defer UI polish and variant-specific workflows to W6/W8/A1. W5 adds same-runner alternating paired capture/build benchmark with one warmup and three measured samples per renderer, raw JSON, HTML and directory bytes; playback/fidelity/video comparison remains open. Changes in Pet Store PR #9, CI pending. No merges/releases.

- 2026-11-29: [Pet Store CI #58](https://github.com/sergii/petstore/actions/runs/46273408729) passed 3/3 jobs; W4.2 four-combination check and W5 paired benchmark verified. Three measured samples per mode: capture medians screenshot 2.150155 s / DOM 1.538020 s; build 0.110804 s / 0.261652 s; standalone HTML 277534 / 45732 bytes; directory 467804 / 53727 bytes; ZIP 361485 / 13297 bytes. [Raw benchmark](https://github.com/sergii/petstore/actions/runs/46273408729/artifacts/15315640282). One scenario only; playback/fidelity/video deferred. [SpecDrive PR #53](https://github.com/sergii/specdrive/pull/53) introduces experimental A1 manifest, schema, metadata validation, synthetic metadata fixture, 19 Node tests and independent CI; asset verification/sanitization/player not yet implemented. W6 next; no merge/release.

- 2026-11-29: [Walkthrough artifact contract CI](https://github.com/sergii/specdrive/actions/runs/46274768665) at 4245ec3 passed 19/19 tests, including duplicate semantic identity, missing evidence, unknown additive fields, unsafe paths and wrong anchors. This verifies the metadata validator, not actual asset bytes or HTML safety; existing general CI still in progress at review. W6 next: bounded asset loader, safe standalone player and reusable fixture; preserve compatibility and do not copy Pet Store-specific actions into the generic contract.

- 2026-11-29: A1 contract, independent Studio protocol and general CI all passed at 4245ec3. [PR #54](https://github.com/sergii/specdrive/pull/54) adds W6 offline standalone builder, bounded local asset integrity loader, restricted inert DOM/PNG playback, semantic variant switching and missing-evidence presentation. Node unit and Chromium smoke checks added, CI pending. Original CSS, animation parity, full Viewer packaging and production publication remain open. No merge/release.

- 2026-11-29: W6.1 first CI at 51ac2dd passed 19 metadata + 6 asset/builder tests and three other relevant workflows, but Chromium automation used eval forbidden by the player's CSP. Polling via page.evaluate fixed the test without relaxing CSP. [CI](https://github.com/sergii/specdrive/actions/runs/46285684628) passed at b6fbfc7, verifying offline PNG/DOM playback, semantic variants, missing evidence, narrow host and no external requests. W6.2 adds common contextual tooltips and guided 240 ms fade with direct navigation/reduced-motion bypass; browser checks sample actual opacity. CI pending; original CSS and advanced effects deferred. No merge/release.

- 2026-11-29: [W6.2 CI](https://github.com/sergii/specdrive/actions/runs/46285807617) passed; shared tooltip/fade, reduced motion and offline playback verified. [A2 PR #55](https://github.com/sergii/specdrive/pull/55) introduces a standard-library Ruby bundle writer, a reference-specific converter and two-job end-to-end CI using pinned public Pet Store commit 963d09d. CI runs the original scenario, converts completed screenshot or sanitized DOM evidence, validates assets, builds independent HTML and verifies four checkpoints in Chromium. Source capture vs reconstruction viewport is explicit. No generic framework adapter, CSS fidelity or production publishing claim; CI pending. Next W7 integration after A2 reference acceptance. No merge/release.

- 2026-11-29: A2 [Ruby reference CI](https://github.com/sergii/specdrive/actions/runs/46286522649) passed both renderer jobs; ZIP sizes 359454 and 10774 bytes. W7 [isolated package CI](https://github.com/sergii/specdrive/actions/runs/46297150537) passed; experimental walkthrough CLI available in the preview package (PR #56). A3 [PR #57](https://github.com/sergii/specdrive/pull/57) implements independent Node writer, Next.js client reference, actual Playwright test and paired PNG/DOM artifact variants with shared semantic steps; CI pending. Direct dependency pins only, lockfile pending. No merge or release.

- 2026-11-29: [A3 Next.js reference CI](https://github.com/sergii/specdrive/actions/runs/46297400345) passed at 7c56968; both evidence variants and four semantic steps verified in the independent player. ZIP 97048 bytes. [A4 PR #58](https://github.com/sergii/specdrive/pull/58) adds Ruby metadata validation, matching destination symlink handling and 23 shared contract tests for identical synthetic manifest/evidence/HTML, additive fields, invalid metadata and destination preservation. [Cross-language CI](https://github.com/sergii/specdrive/actions/runs/46298313836) pending; real reference regression jobs also running. Exact HTML equality is scoped to the shared fixture. Next W8 publication after compatibility acceptance. No merge or release.

- 2026-11-29: [A4 compatibility CI](https://github.com/sergii/specdrive/actions/runs/46298313836), [Rails reference](https://github.com/sergii/specdrive/actions/runs/46298313774) and [Next.js reference](https://github.com/sergii/specdrive/actions/runs/46298313797) passed all four jobs. W8 draft [PR #59](https://github.com/sergii/specdrive/pull/59) adds local `viewer walkthrough publish --reviewed-synthetic BUNDLE NEW_DIRECTORY`: one player, HTML/Markdown/MDX/iframe snippets, source/hash inventory, explicit review, no overwrite. Unit, isolated package, MDX compile and desktop/mobile host browser checks plus actual synthetic Next.js publication artifact in CI. No hosting, automatic redaction or platform integration; CI pending. W9 distribution evaluation next. No merge/release.

- 2026-11-29: W8 first contract CI failed only narrow host horizontal overflow check; actual Next.js documentation artifact exported successfully (52975 bytes). Fixed width bounds and long-text wrapping without changing the player. [W8 repeat CI](https://github.com/sergii/specdrive/actions/runs/46299270117) passed at c4b47cb, as did Next.js and cross-language regression; Ruby repeat still running at review. [W9 PR #60](https://github.com/sergii/specdrive/pull/60) assembles a private, Node-only local npm walkthrough consumer with explicit allowlist, version inherited from Viewer, offline pack/install checks, no runtime dependencies or install hooks, and CI tarball. Existing full Ruby Viewer remains separate; no registry publish, final name or repo split. W9 CI pending. A6 stable distribution/security review and remaining production fidelity work are separate follow-ups.

- 2026-11-29: [W9 local distribution CI](https://github.com/sergii/specdrive/actions/runs/46299409277) passed at a0853eb. Offline npm pack/install, independent CLI build/publish, byte-identical player outputs, package inventory, existing destination and tampered evidence checks verified. Local tarball 12393 bytes, 12 files; [CI artifact](https://github.com/sergii/specdrive/actions/runs/46299409277/artifacts/15325900191). Scoped W0-W9 research path complete; no stable release or production-readiness claim. Next review stacked PRs and outstanding A6 protocol/distribution hardening, full visual fidelity, privacy, and framework adapters before deciding on merges or public packaging.

- 2026-11-29: Consolidation PR #61 merged into main at dc398fa after all eight applicable workflows passed; prior stacked PRs superseded, branches retained. A6 first slice aligns DOM metadata size bounds to the existing producer/loader limit, adds a three-way structural/Node/Ruby compatibility corpus and documents version evolution. Experimental status retained; dependency lockfile, parser-level JSON edge cases and release gates remain open. No release.

- 2026-11-29: [A6.1/A6.2 compatibility CI](https://github.com/sergii/specdrive/actions/runs/46305257762) passed 23 cross-language, 22 schema parity and 28 raw JSON tests. Artifact contract and local distribution also passed. A6.3 adds historical producer checkouts pinned to A2 fa2426e and A3 7c56968, compares regenerated valid historical bundles to current producer output and checks deliberate rejection of invalid metadata, unsafe numeric extensions and tampering. This is not the original archived artifact corpus or historical runtime reproduction. Historical CI pending. Next A6.4 dependency reproducibility; no merge/release.

- 2026-11-29: A6.3 [historical CI](https://github.com/sergii/specdrive/actions/runs/46305493585) and all nine applicable workflows passed. A6.4 npm-generated Next.js reference lockfile obtained from CI artifact 15327873758, 33010 bytes, lockfileVersion 3, 59 package entries; SHA-256 17d9e4104de1996fcaf41951d4330e72bd96a141f2d3b8650a092ec75faa1440. [Generation and clean install CI](https://github.com/sergii/specdrive/actions/runs/46306787793) passed. Committed exact generated lock and changed reference workflow to npm ci without lock regeneration, with lock/manifest diff guard. Committed-lock CI pending. Node/browser/system environment not fully pinned. Next A6.5 independent protocol distribution; no merge/release.

- 2026-11-30: A6.4 [committed-lock CI](https://github.com/sergii/specdrive/actions/runs/46307005889) and all nine applicable workflows passed. A6.5 adds an independently built protocol directory with canonical schema, Node/Ruby parsers/validators, metadata fixture, nine portable conformance vectors, implementation guide and SHA-256 inventory. No Viewer or runner, no registry release; isolated package CI pending. Next A6.6 release-gate review.
