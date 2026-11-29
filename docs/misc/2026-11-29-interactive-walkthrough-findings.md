# Interactive walkthrough research log

Date: 2026-11-29. Public reference application: Pet Store only. This is a distilled decision/evidence log, not a verbatim conversation transcript. Do not add private product names, screenshots, data or business scenarios to this repository.

## Discovery and hypothesis

The Qlty quickstart (https://docs.qlty.sh/cloud/quickstart) inspired a click-through interactive product demo with pulsing hotspots, screenshots, short media fragments and explanatory steps. It embeds Arcade demos. Instead of manually recording a second product scenario, generate guided demonstrations from already verified tests. One source scenario can produce a technical report, execution replay, static guide, interactive walkthrough and optionally guided video. These are different presentations, not different test truth. A curated guide may omit technical setup and assertions, but must preserve provenance and not invent verified behavior.

## W0: Pet Store experiment

[Pet Store PR #6](https://github.com/sergii/petstore/pull/6) extends the existing filter-listings system test with opening the matching listing and checking its details, preserving previous assertions. Four checkpoints: marketplace, entered search value, filtered result, listing details. Capture is opt-in. Same scenario with Selenium and the pinned legacy-named DOM-only driver. No new production dependency or separate marketing test.

- Screenshot mode: real Chromium PNG checkpoints, normalized target coordinates, standalone HTML player.
- DOM mode: capture logical HTML and explicit target selectors without Chromium; restricted allowlisted markup, trusted local CSS, inert sandboxed iframe, application scripts/network disabled; geometry calculated by the viewing browser. This is reconstruction, never original pixel evidence.
- Both modes: pulsing hotspot, next/back/restart, standalone player; keyboard/fullscreen implemented but not comprehensively tested.
- Initial DOM-only test: 1 run, 4 assertions, 0 failures, 0 errors; 0.805732 s measured by test framework, not an end-to-end benchmark. Initial separate viewer test failed at Chrome startup, not during DOM capture. CI configuration adjusted.
- [CI #10](https://github.com/sergii/petstore/actions/runs/46258739039), head ecc6e348f06f844968b268551f834bf72ee046f5: both jobs successful. Both players verified in Chromium, including hotspot navigation, back/restart and responsive positioning at two widths. DOM viewer also verifies search field state and filtered result.
- Screenshot ZIP [artifact](https://github.com/sergii/petstore/actions/runs/46258739039/artifacts/15309501495): 355254 bytes. DOM ZIP [artifact](https://github.com/sergii/petstore/actions/runs/46258739039/artifacts/15308499413): 6475 bytes. Ratio 54.87x, 98.18% reduction for these particular archives. Artifacts expire; run and commit references preserve provenance. No universal size claim.
- Maintainer manually opened both on macOS and confirmed they work; reported DOM version looked sharper/more attractive and about 70x smaller locally. Screenshots in conversation show different steps, not a controlled same-state comparison. Likely contributors: native HiDPI text rendering, local fonts and emoji, CSS layout rather than raster scaling. Local size measurement not independently verified.
- DOM can potentially support adaptive layout, theme changes, text accessibility, action animation and element-anchored highlights without new screenshots. Current inert preview intentionally limits interaction and accessibility; none of those broader capabilities is certified. Full snapshots before incremental DOM diff. Consider rrweb-like state/delta ideas later, not a dependency decision.
- Preserve screenshot mode for actual visual evidence and debugging, DOM for reconstructed documentation, video for temporal evidence or explicitly labeled guided edits. No substitute for browser pixel fidelity or layout tests. Benchmark capture and presentation separately, same states and comparable packaging; no speedup claim yet.

## Product and naming decisions

Keep two product boundaries, already consistent with [product separation](../product-separation.md): SpecDrive (repository canonical Ruby module Specdrive) executes and captures; independent Viewer consumes artifacts from any producer, including Selenium/Playwright. SpecView is a working name only; SpecViewer, SpecLens and Speclytics were discussed, no final branding decision. Speclytics may later be a management/analytics platform with Viewer capabilities; TMS, historical analysis, hosted service, manual recording/editor/Arcade competitor are not current scope.

Report (test results), Replay (technical execution with timing/assertions), Docs (curated text/media), Walkthrough (guided task), Player (embeddable UI component), Renderer (DOM/screenshot/video), Publisher (static export) are modules or roles, not separate products. Replay answers what happened; walkthrough answers how to do a task. Shared evidence, separate audience and pacing. Guided timing must not be labeled execution time. A guide may contain multiple walkthroughs. Keep product/repository splits flexible until independent adoption requires them.

## Cross-language architecture

The current gem uses Ruby/Capybara/Rack::Test plus a child JavaScript worker (Open3.popen2, JSON Lines stdin/stdout). Node/V8 is primary; Bun/JavaScriptCore experimental. jsdom and Happy DOM implement logical DOM, not browser layout. esbuild and Acorn support asset handling. No direct custom FFI or WASM binding is necessary. Compatible configurations reuse a worker; recording and other settings can disable reuse. Rack bridge is Ruby-specific and avoids a real HTTP server; universal HTTP transport and other language adapters are future work. Do not assume Next.js hydration or arbitrary browser APIs work browserlessly.

Distinguish execution wire protocol (commands/responses, runtime lifecycle) from persistent artifact protocol (results, media, snapshots, provenance). Existing v1 artifact contract and independent Viewer distribution already exist, with independent Node writer and Playwright reporter. Preserve existing wire identifiers and legacy compatibility. The Viewer must not require the engine; current offline report/replay CLI uses Ruby standard libraries and optional docs export Node. Browser player already HTML/JS. TypeScript/Web Components are candidates for future universal player, not a rewrite mandate.

Possible packaging after evidence: RubyGems Ruby adapter, npm JS core/client and Playwright reporter/player, CLI/static distribution via releases; Python/PHP/Rust SDKs only on demand. Registry names and ownership unverified. No Rust/WASM rewrite, SaaS, repo split, registry publish or new brands now. A binary CLI (Rust/Go) is a possible future distribution convenience, not current requirement. Next.js + Playwright reference first validates independent artifact production, separately from browserless execution. Mobile and other frameworks may produce different evidence via the same contract.

## Follow-up

[Consolidated W/A/E roadmap](../roadmap/walkthrough-universal.md) replaces overlapping P0-P9 and seven-point discussion lists for this initiative only. Existing engine engineering priorities, including memory investigation #39, remain intact. W1 contextual floating tooltips in Pet Store is next; then animation, transitions, adaptive viewport and comparison. Keep public work synthetic and explicit about observed vs reconstructed evidence.
