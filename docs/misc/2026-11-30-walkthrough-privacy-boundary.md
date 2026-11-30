# Walkthrough privacy and evidence boundary

2026-11-30. Follow-up to A6 integration. Scope: synthetic local preview only. Browser execution isolation, integrity, privacy and authenticity are different properties.

## Findings from current implementation

| Surface | Observed behavior | Risk / decision |
|---|---|---|
| Next.js reference capture | Full viewport PNG and selected DOM text/live input values | Real inputs and visible text may contain PII/secrets. Capture only reviewed synthetic scenarios. |
| Pet Store converter | Reads completed allowlisted DOM output or original PNG | Sanitization is not data redaction; screenshots retain pixels. |
| Ruby/Node bundle writers | Preserve caller metadata extensions and supplied media bytes | Raw bundles are private local evidence, not automatically shareable. |
| Strict loader | Verifies raw JSON, local file bounds and SHA-256 | Integrity is not confidentiality, redaction or authenticated provenance. |
| Standalone local player | Embeds entire loaded manifest and raw asset content | Hidden attributes, unsupported nodes, metadata and pixel content can be extracted from the file even if not rendered. |
| Browser restricted DOM | Copies allowed nodes, removes script/URL attributes, hides unsupported input values | Reduces execution risk; does not remove original bytes from the exported file. |
| Publisher | Explicit synthetic approval; previously embedded all loaded metadata | P1 projects only known metadata fields before generating every output. Raw media and known text remain. |
| CI artifacts | Synthetic evidence uploaded with finite retention | Never treat CI logs, raw captures or artifacts as safe places for actual secrets. |

## Privacy roadmap

- P0: document trust boundaries and distinguish original evidence, local playback and publication.
- P1: minimize publication metadata using an explicit nested allowlist. Keep the original manifest and local player unchanged. Remove unknown extensions and restrict optional viewport_basis to captured/reconstruction. Preserve known semantic steps, provenance, targets and exact evidence hashes. Verify with unique synthetic canaries across all nesting levels and all publication files.
- P2: pre-serialization DOM evidence transformation, using a real HTML parser rather than regex. Explicit capture allowlists, sensitive node/subtree exclusion and form-value policy. Verify actual output bytes, not only rendered appearance. Derived evidence must be labeled and hashed separately; do not imply original captured DOM is unchanged.
- P3: screenshot privacy boundary. Prefer masking before capture using application/test-specific selectors; verify synthetic pixel canaries and fail closed if required masks cannot be resolved. No automatic PII detection guarantee. Decide whether unreviewed screenshots should be excluded rather than transformed.
- P4: bind explicit human review to the exact candidate publication bytes and policy. Reject stale approval on changed content. Separate source and derived evidence hashes, review decision and provenance. No signature or authenticated approval claim without implementation.
- P5: end-to-end negative privacy corpus and release decision, including capture/bundle/HTML/MDX/inventory and failure paths. Only then evaluate broader sharing; production use remains blocked pending explicit policy and security review.

P1 is metadata minimization, not a general redactor. Known titles, descriptions, IDs, source fields, DOM text and raw HTML, and all PNG bytes can still carry secrets. Do not use real production evidence. No capture change, wire format change, new dependency, automatic deployment or stable release. Local player intentionally retains its original fidelity and metadata. This stage does not modify existing bundles or delete prior CI artifacts.

## P2 first implementation: opt-in derived bundle

P1 passed all nine applicable workflows on 0611b59 ([contract CI](https://github.com/sergii/specdrive/actions/runs/46320141873)). P2 adds the source-checkout preparation command using parse5 7.3.0, separately installed from the zero-dependency Viewer runtime:

    npm install --prefix /tmp/walkthrough-privacy --ignore-scripts --no-save parse5@7.3.0
    NODE_PATH=/tmp/walkthrough-privacy/node_modules node examples/walkthrough/prepare_dom.cjs BUNDLE NEW_BUNDLE [EXACT_TEXT_ALLOWLIST_JSON]
    node viewer/walkthrough/publish.cjs --reviewed-synthetic NEW_BUNDLE NEW_PUBLICATION

The optional allowlist is a JSON array of exact decoded text-node strings explicitly reviewed by the operator. Default: redact non-whitespace text; redact all supported input values; remove password/unsupported inputs, hidden/aria-hidden/private/style-bearing subtrees, unsupported nodes, comments and all original attributes except the restricted input type. Only the surviving intended marker is rewritten to a fixed marker. Missing target is omitted; ambiguous surviving targets fail. No regex HTML parsing. Derived DOM has its own byte count/hash and declared source hash/policy. Publication preserves only the bounded derivation declaration; it is not authenticated proof that the tool actually ran. Original bundle remains untouched; screenshot bytes pass through unchanged and still require independent review. Metadata fields can still carry private text. Original synthetic publisher remains available and does not require preparation. No production redaction promise, no CSS/visual fidelity claim, no automatic PII classification, no final dependency lock for the optional parser yet. P2 byte-level canary CI pending; capture-time controls and screenshot masking remain next work.

## P3 first implementation: capture-time masking

P2 passed all ten applicable workflows, including [DOM privacy CI](https://github.com/sergii/specdrive/actions/runs/46320746184). P3 adds a reference-only Playwright helper requiring 1–32 explicitly supplied locators. Each must resolve exactly once, be visible and have a positive bounding box entirely within an explicit viewport before screenshot. Capture returns only masked PNG bytes (CSS pixel scale, fixed opaque mask color); no unmasked screenshot is written by this helper. The actual Next.js synthetic reference includes a marked private area at every checkpoint; it is masked in PNG and excluded from the DOM capture. Independent playback checks decode each PNG, test the mask center and search for the synthetic canary color; dedicated browser tests check exact masked/public pixel counts and rejected missing/ambiguous/hidden/offscreen masks. The optional capture_privacy policy label is a bounded declaration, not authenticated proof. No original unmasked hash exists. This is scoped to stable synthetic pages: preflight and capture are not atomic; dynamic movement, overlays, CSS overflow, shadow DOM/frames, unmarked private regions, other capture mechanisms and failure diagnostics need separate review. No general PII recognition, production guarantee or Ruby/Selenium integration. P3 CI pending; P4 review binding next.

## P4 first implementation: exact-byte review

P3 passed all ten applicable workflows on de7541a ([Next.js CI](https://github.com/sergii/specdrive/actions/runs/46321960618)). P4 adds explicit local review without introducing a runtime dependency:

    node viewer/walkthrough/review.cjs prepare BUNDLE NEW_CANDIDATE
    node viewer/walkthrough/review.cjs inspect CANDIDATE
    # Independently review all candidate files and retain the displayed digest externally.
    node viewer/walkthrough/review.cjs finalize CANDIDATE NEW_DIRECTORY REVIEWED_SHA256
    node viewer/walkthrough/review.cjs verify DIRECTORY REVIEWED_SHA256

The equivalent commands are available under viewer walkthrough review and walkthrough-preview review. The candidate has six fixed files and publication.json review state requires-exact-byte-review. The digest is SHA-256 of UTF-8 compact JSON for a versioned review record with policy synthetic-exact-byte-v1 and a lexicographically ordered inventory of all six exact file names, sizes and SHA-256 hashes (including publication.json). The finalize operation requires the previously reviewed digest, verifies the candidate's own inventory, rejects extra/missing/symlink files, reads bounded regular files once into memory (64 MiB aggregate) and copies the exact verified bytes without rerendering. It adds a separate deterministic approval.json receipt; the six reviewed files remain unchanged. Verify requires an independently retained digest and validates the receipt and all files. A digest recalculated after an edit is not the previous approval. The receipt is not a signature, authenticated identity or proof that a human actually inspected content. The intended trust boundary is completed local directories with no concurrent modification, not hostile filesystem or concurrent writers. The legacy --reviewed-synthetic path stays available for existing synthetic CI, but is not an exact-byte reviewed candidate. No public hosting, new wire version or production approval. Seven review tests plus installed npm CLI coverage added, CI pending. P5 will exercise capture-to-publication privacy and rejection paths.

## P5 first implementation: actual capture-to-publication pipeline

P4 passed all ten applicable workflows on 7caa8d4 ([contract CI](https://github.com/sergii/specdrive/actions/runs/46337701986), [distribution CI](https://github.com/sergii/specdrive/actions/runs/46337702201)). P5 adds a dedicated integration check to the actual Next.js reference job, using its four masked screenshots and four captured DOM checkpoints. The producer includes an explicit synthetic metadata extension canary. The integration check verifies original input evidence and hashes, prepares a derived bundle with an explicit list of public reference UI text, validates new DOM hashes and unchanged PNG bytes, checks removal of the original search input value, projects publication metadata, verifies synthetic canaries are absent from candidate and final files, rejects stale digest after a one-byte inventory edit, finalizes the original exact reviewed bytes, and independently decodes final embedded PNGs and plays the derived DOM steps offline in Chromium. It replaces the flag-only documentation export in this CI job. The original reference artifact is still a separately uploaded synthetic development artifact, not a privacy-reviewed release. Only the finalized documentation directory is uploaded as the documentation artifact, not the intermediate candidate or derived work directory. CI approval is automated synthetic verification, not independent human review. No general PII guarantee, production approval, mandatory privacy policy for arbitrary producers, runtime parser dependency, or registry release. Optional parser dependencies remain separately installed. P5 CI pending; review final evidence and remaining production blockers before integration.
