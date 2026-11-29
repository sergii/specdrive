# Walkthrough consolidation review

Scope: research/PoC PRs #52–60, not production approval or engine roadmap replacement.

## Integration decision

At review, main was edfc6d9dd17b530ecd1d688931c6bc0add467777. W9 head a0853eb was 84 commits ahead and zero behind main; the latest documentation branch 5543b370 was 10 commits ahead of the W9 common ancestor on its own path. PR #53 reported mergeable=false; other stacked PRs reported mergeable=true. Rather than merge the stack one by one, create a consolidation candidate from W9, copy the latest research/roadmap content, reconcile status and documentation, and open one draft PR against main. Keep all prior PRs and branches intact until acceptance. No main update, closure, registry release or repository split in this review.

## Review findings

- A1 status and protocol prose lagged W6/A2/A4/W7; aligned to implemented scoped asset integrity, producer compatibility and experimental consumer profile.
- W8 previously loaded evidence twice (publication metadata and player separately); both outputs now derive from one validated loaded payload. Existing standalone build remains unchanged at the CLI boundary. Regression checks one manifest read.
- Full Ruby Viewer and Node-only walkthrough distribution intentionally share the same player, loader and publisher. Their package builders differ because the full Viewer includes Ruby report/replay and research modules; do not split repositories or duplicate playback implementation. Keep explicit consumer allowlists; packaging parity tests guard the boundary.
- README now includes the publication command and refers to source-only distribution instructions without an installed-package dead link.
- Structural JSON Schema and runtime validators are not identical: byte limits, uniqueness and aggregate bounds are runtime checks. Cross-language corpus is finite, not a formal proof. No schema change or stability claim.

## Gates and deferred work

- Consolidation head must pass all five walkthrough workflows (contract/browser/publication, Ruby reference, Next.js reference, cross-language, local distribution) plus applicable existing engine/Viewer checks. Prior scoped green runs are not evidence for a new combined head.
- Next.js example lacks a committed dependency lockfile. Direct dependency pins and verified historical CI do not guarantee transitive reproducibility. Generate and verify a lockfile before promoting the reference to a release gate; no fabricated lockfile.
- Publication remains explicitly reviewed synthetic only. Embedded raw metadata/evidence may contain sensitive data even if the browser renders restricted DOM; no automatic redaction or authenticated provenance. SHA-256 is integrity, not authenticity.
- Universal DOM player intentionally drops original CSS and advanced Pet Store effects. No arbitrary DOM fidelity, video renderer, complete accessibility or Safari/mobile-device guarantee. Keep those separate from the integration gate.
- A5 additional producers and A6 schema/validator distribution remain separate research; E1–E7 execution engine follow existing engineering priorities.
- Pet Store PRs #6–9 remain independent synthetic reference work. The current A2 workflow pins a specific reference commit, not its moving branch. Do not merge or delete those branches during this consolidation.

Acceptance: review exact combined diff, verify CI on the consolidation head, then choose one integration strategy and only after approval close superseded PRs. No new feature work during consolidation.
