# Independent Viewer - internal preview

This is a name-neutral, independently versioned local distribution candidate, not a public package or the final Viewer product name.

Build from checkout: `ruby viewer/build.rb /absolute/new-directory`.

From the resulting directory:
- `bin/viewer --version`
- `bin/viewer report /path/to/suite /path/to/new-report.html`
- `bin/viewer replay /path/to/recording /path/to/new-replay.html`
- `bin/viewer coverage /path/to/mapping.json /path/to/new-coverage.html` (research v1, trusted synthetic mapping only)
- `bin/viewer docs export --synthetic-reference /path/to/guided-run`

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
