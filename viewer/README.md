# Independent Viewer - internal preview

This is a name-neutral, independently versioned local distribution candidate, not a public package or the final Viewer product name.

Build from checkout: `ruby viewer/build.rb /absolute/new-directory`.

From the resulting directory:
- `bin/viewer --version`
- `bin/viewer report /path/to/suite /path/to/new-report.html`
- `bin/viewer replay /path/to/recording /path/to/new-replay.html`
- `bin/viewer coverage /path/to/mapping.json /path/to/new-coverage.html` (research v1, trusted synthetic mapping only)
- `bin/viewer docs export --synthetic-reference /path/to/guided-run`
- `bin/viewer walkthrough /path/to/bundle /path/to/new-walkthrough.html` (experimental local preview, Node.js required)
- `bin/viewer walkthrough publish --reviewed-synthetic /path/to/bundle /path/to/new-directory`

Report and Replay require Ruby 3.3+ with standard distribution libraries, and a browser to view the standalone HTML. The optional static Markdown/MDX exporter also requires Node.js (no npm dependencies). No engine, Rails, browser driver or test runner is included. It reads completed local evidence; it does not run tests, record evidence or upload anything. Static publication is restricted to explicitly approved trusted synthetic paired runs. No production redaction or untrusted publication guarantee.

See protocol/compatibility-v1.json for supported artifact profiles. manifest.json lists SHA-256 and sizes of packaged files (integrity inventory, not a signature). The Viewer version is separate from the Specdrive gem version and the wire schema version. Existing gem-based report/replay commands remain supported.

Coverage consumes a local mapping, not a live app or Herb dependency. Source/observation anchors are snapshot-local; no event, replay or editor deep links without a verified artifact reference. No cross-run aggregation or total coverage claim. The output is standalone HTML with no script or external resources. The experimental profile is not a published protocol.

Research-only `bin/viewer coverage-bundle MAPPING_JSON NEW_DIRECTORY` verifies optional recording references relative to the input mapping directory, then exports a linked coverage page and one-event Replay documents. A SHA-256 inventory detects mismatches, not maliciously forged provenance. Use trusted synthetic recordings only; HTML snapshots can contain sensitive data. Existing coverage, report and replay commands are unchanged. No automatic capture or upload.

Research-only `bin/viewer gaps MAPPING_JSON OUTPUT_JSON` produces deterministic review hints, not missing-test claims. Findings retain run, source and observation references. Distinguish absent source, observed without a successful click, partially interacted repeated instances and uncertain/unmatched attribution. No LLM, inferred requirements, assertion coverage, cross-run instance identity, automatic test generation or upload.

Research-only `bin/viewer suggestions MAPPING_JSON REQUIREMENTS_JSON OUTPUT_JSON` joins explicit caller-provided requirements to revision-local candidate IDs and the synthetic archive state. A draft requires explicit Given/When/Then and eligible observed interaction evidence without ambiguity in that finding. It preserves supplied wording and returns a JSON draft, not an executable feature or verified requirement. Requirements must have a matching source revision (not local-unversioned). No LLM, new assertions, selectors, automatic test execution or upload.

Research-only `bin/viewer suggestions-html MAPPING_JSON REQUIREMENTS_JSON OUTPUT_HTML` recomputes the same validated suggestions and exports a standalone review page. It distinguishes all three dispositions, shows source/revision and observation references, and displays a proposed Gherkin scenario only for eligible findings. No approval, execution, AI, inferred replay links or external resources. Text is escaped; trusted synthetic artifacts only.

Research-only model handoff: `bin/viewer ai-request MAPPING_JSON REQUIREMENTS_JSON OUTPUT_JSON` exports explicit eligible draft wording and aggregate evidence counts, not raw HTML, file paths, requirement references or recording refs as separate fields. Review the packet before sharing; supplied business wording may still be sensitive. `bin/viewer ai-review MAPPING_JSON REQUIREMENTS_JSON RESPONSE_JSON OUTPUT_JSON` recomputes the request binding and accepts only ordering, review/defer/clarify decisions and bounded unverified questions. Original scenario steps stay immutable. No automatic model invocation, network, approval or execution. Request digest is a mismatch detector, not authentication. CI uses simulated responses.

Research-only expansion: `bin/viewer expansion-request MAPPING_JSON REQUIREMENTS_JSON VARIANTS_JSON OUTPUT_JSON` prepares eligible explicit variants from a caller-authored `specdrive.research.scenario-variants` v1 catalog (same revision; variant ID, parent requirement ID, archive_enabled, reference, title, given/when/then). Parent must be eligible; candidate identity inherited; variant state must have matching evidence. `bin/viewer expansion-review MAPPING_JSON REQUIREMENTS_JSON VARIANTS_JSON RESPONSE_JSON OUTPUT_JSON` accepts a model-selected ordered subset of offered option IDs and restores original steps and local provenance. Same steps in the same state as the parent are excluded; existing-suite/semantic deduplication is not implemented. No model invocation, generated assertions, approval or execution. Inspect text before sharing externally. CI uses simulated selection.

Research-only `bin/viewer dedup MAPPING_JSON REQUIREMENTS_JSON MESSAGES_NDJSON SUITE_REVISION OUTPUT_JSON` and `expansion-dedup MAPPING_JSON REQUIREMENTS_JSON VARIANTS_JSON RESPONSE_JSON MESSAGES_NDJSON SUITE_REVISION OUTPUT_JSON` compare deterministic or selected variant drafts with existing official Cucumber Pickles. No custom feature parser or dependency in Viewer. Exact ordered step type/text only, including compiled Background and outline values; structured arguments and unknown types excluded. Caller declares matching suite revision, not independently verified. Report matching URI, pickle/AST IDs and tags; no proof of execution, hook/context/semantic equivalence or complete suite inventory. No match is not proof of a missing test; do not suppress/delete tests automatically.

Research-only human review: `bin/viewer review-packet DEDUP_JSON OUTPUT_JSON` and `bin/viewer review-record DEDUP_JSON DECISIONS_JSON OUTPUT_JSON`. Regenerate dedup from current trusted local inputs before review; new reports include source input digest, requirement reference and evidence. Decision document format `specdrive.research.human-review-decisions` v1 contains report_sha256, self-declared reviewer, and exactly one decision per review_item_id with decision, reason and matched_pickle_id (null except duplicate_candidate). Choices: accept_for_implementation, reject, defer, duplicate_candidate (must reference an observed match). Record binds exact dedup bytes; changed inputs require regenerated report and new review. No authenticated identity, authorization, signature, auto-generated feature, execution or suppression. CI uses synthetic decisions only.

## Experimental standalone walkthrough (W6 first slice)

From source checkout: `node viewer/walkthrough/build.cjs BUNDLE_DIRECTORY NEW_HTML`. Node standard library only for building, no Ruby/runner or network needed for viewing. Local bundle contains walkthrough.json and assets per experimental A1. Loader checks metadata, local regular files, declared size, SHA-256, bounded PNG header dimensions and UTF-8 DOM size. Use completed canonical local directories without concurrent modification; hashes establish integrity, not authenticity or privacy. HTML is generated with escaped JSON and restrictive CSP. DOM preview reconstructs an allowlisted HTML subset in an inert sandbox with no original CSS, scripts, URL-bearing attributes or external media; it deliberately does not reproduce the original application's visual fidelity. PNG is decoded by the browser, not fully validated by the loader. Both evidence types, explicit missing evidence, semantic variant switching, fallback notice, navigation and fitted anchors are supported. Synthetic fixture includes hostile markup for browser isolation checks. Production redaction, arbitrary untrusted publishing, Pet Store motion parity, full responsive styles and video remain open. W7 includes the consumer in the independent Viewer preview package; the source-checkout command remains available. No new runtime dependencies.

W6.1 browser CI initially failed because Playwright waitForFunction attempted eval under the player's CSP. Polling via the automation channel fixed the test without enabling unsafe-eval; [verification run](https://github.com/sergii/specdrive/actions/runs/46285684628) passed. W6.2 adds renderer-independent contextual tooltips (plain text, collision-aware placement, fallback instructions below the frame) and a 240 ms guided incoming-frame fade. Direct navigation, variant switches and reduced motion are immediate; missing evidence has no animation. New browser checks sample actual opacity and verify both renderer tooltips and reduced motion. No original CSS or application-specific typing/morph/camera logic is transferred yet.

W7 exports via the same standalone builder from the isolated package. The CLI requires Ruby 3.3+ and Node.js; direct `node walkthrough/build.cjs` needs only Node.js. Playback requires only a browser. The preview package excludes producer adapters, fixtures and test dependencies. The compatibility inventory marks this profile experimental. Existing Report, Replay and Docs commands remain unchanged. Package tests check inventory integrity, successful offline build, no overwrite and rejection of tampered evidence. No registry release or publication service.

## Walkthrough documentation publication (W8 preview)

From an isolated Viewer package:

`bin/viewer walkthrough publish --reviewed-synthetic BUNDLE_DIRECTORY NEW_DIRECTORY`

From a source checkout:

`node viewer/walkthrough/publish.cjs --reviewed-synthetic BUNDLE_DIRECTORY NEW_DIRECTORY`

Local export creates index.html, player.html, README.md, guide.mdx, embed.txt and publication.json. All formats link to the same player; application variants are selected inside it. HTML/iframe supports ordinary static hosting; Markdown provides a link and readable instructions (GitHub does not execute interactive HTML in Markdown). MDX contains an iframe and text fallback. Copy the player alongside the served guide or adjust its URL for your documentation platform; platform-specific asset routing, iframe restrictions and deployment configuration are not automated. A generic MDX compilation and loopback HTTP browser check are included; no claim of native Mintlify/Docusaurus integration.

The operator must explicitly review synthetic evidence and metadata before export. The approval switch is not automated privacy validation, authorization or redaction. Embedded payloads retain original supplied evidence and metadata even when markup is restricted at render time. The output inventory records source and SHA-256, not authenticity or freshness verification. Do not publish production data or secrets. No network upload, hosting account, CDN, overwrite or concurrent writer guarantee. Existing Report, Replay and Docs commands unchanged. Node standard library for export, browser for playback; MDX compiler and Playwright are test-only dependencies.

## W9 local distribution experiment

A separate Node-only walkthrough consumer candidate is assembled with `node viewer/distribution/build.cjs NEW_DIRECTORY`. It uses the same loader, player, publisher and experimental protocol as the full Viewer. Pack/install the private local tarball offline; see `viewer/distribution/README.md` in the source checkout. No runtime npm dependencies or Ruby required for this subset. Report, Replay and other existing Viewer commands remain in the Ruby preview. The temporary package name and version are not a registry decision; the package is private and no publication or repository split is authorized. CI tests the installed CLI outside the checkout and inventories every packaged file. Final branding, registry strategy, broader platform compatibility and releases remain open.
