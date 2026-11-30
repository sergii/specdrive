# Consolidation and release readiness — 2026-11-30

Scope: inventory and evidence-based sequencing after walkthrough PR #64, not a stable release or blanket approval of experimental branches.

## Integrated walkthrough

PR #64 merged at 1e90a7a15a08aab09b72c4f3bd4d0cefadace7d8. Tested head 33dc6d6: 25 successful workflows, 7 skipped, one failing Fizzy discovery workflow. All eight walkthrough workflows passed, including local npm distribution after fixture-order correction and real Ruby/Next.js references. Cuprite locator retry passed. Prior PR #63 [Fizzy baseline](https://github.com/sergii/specdrive/actions/runs/46479553310) and [candidate](https://github.com/sergii/specdrive/actions/runs/46480829642) show identical failures: create_card ambiguous Add a card; navigation ResizeObserver missing; lightbox ResizeObserver missing and ElementInternals.setValidity unavailable. Join account passed. This is an accepted pre-existing limitation for viewer integration only. No suppressed tests or stable release claim. The new select/submit values are accepted by current Ruby/Node/schema; old readers may reject them. W0-W9 remain scoped research, not full production fidelity. Defer cosmetic additions.

## Open PR inventory after #64

| PR | Decision | Gate |
|---|---|---|
| #43 | First engineering task, diagnostic only | Rebase/reconstruct minimal diff on current main; repeat matched 10k and verify guards and Fast Mode. No automatic GC. |
| #46 | Compatibility research | Recover matrix evidence; reconcile with #21/#29 and current Fizzy errors; avoid stale runtime changes. |
| #50 | Release provenance | Reconcile with current main; verify native provenance and notices. |
| #51 | Stacked on #50 | Review measured esbuild candidate results and native findings, then decide dependency change separately. |
| #44 | CI classification | Review existing workflow set and avoid duplicated assurance jobs. |
| #33 | Deferred opt-in experiment | Revisit only after core memory and compatibility gates. |

At inspection #33/#43/#44/#46/#50 were not mergeable against main; #51 was mergeable against its stacked base, not necessarily current main. Do not blindly merge stale branches. All but #50 are drafts. No PR closures in this inventory.

## Batch 011: 10k matched GC evidence

[TestBench #31](https://github.com/sergii/testbench/pull/31) merged; [CI 46210087320](https://github.com/sergii/testbench/actions/runs/46210087320) succeeded, [raw artifact](https://github.com/sergii/testbench/actions/runs/46210087320/artifacts/15292971673). Both 10,000-case arms used the experimental SpecDrive #43 pin 04b4db4 and matching workload, not current main. One ordered sample per arm on one runner; not a statistically rigorous performance comparison.

| Metric | Natural | Forced diagnostic |
|---|---:|---:|
| Wall seconds | 2563.17 | 2755.40 |
| Examples/s | 3.9014 | 3.6292 |
| Final Node RSS KiB | 1886156 | 275196 |
| Peak Node RSS KiB | 2434620 | 576464 |

Forced arm final RSS 85.4% lower, peak RSS 76.3% lower, wall time 7.5% higher. Post-GC heapUsed first-quarter median 43869560 bytes and last-quarter median 45305748 bytes; external and arrayBuffer medians constant (4506259 / 756863 bytes). Tracked handles, pending requests, active fetches and error listeners zero at sampled checkpoints. This supports substantial GC-reclaimable memory in this workload; does not prove absence of retention/leaks elsewhere or justify default forced GC.

Next: preserve #39; review #43 diff and port only diagnostic capability to current main, then rerun unchanged matching workload with exact revision, same runner, fresh workers, raw samples and final DB checks. Decide bounded policy only after evidence. No worker recycling or GC default change now.

## Issue triage

Open issue search returned #2, #4, #6, #8, #16, #21, #23, #24, #29, #39 (10). #39 remains highest priority. #21 and #29 retain explicitly open research scope. #16 overlaps compatibility/performance; reconcile before closure. #2/#4/#6/#8 are historical Pet Store blockers; #23/#24 multipart/Pathname regressions from TestBench. Verify exact regression tests and current behavior before closing any; current inventory alone does not establish closure.

## Sequence

1. Finish #64 (merged); freeze viewer cosmetic work.
2. Evidence-based consolidation; triage remaining PR/issues without dropping historical evidence.
3. Batch 011 memory, then real-app compatibility including Fizzy and TestBench.
4. Complete one end-to-end executable Living Documentation business scenario with generic normalization, provenance and safe publication, reusing walkthrough foundations.
5. Release readiness: security, dependency reproducibility, package/versioning and explicit maintainer approval. Stable public protocol remains HOLD; privacy P0-P5 work is scoped to synthetic reviewed evidence.
6. Universal execution E1-E7 only after core stability; no additional language SDKs, rewrite or repo split now.
