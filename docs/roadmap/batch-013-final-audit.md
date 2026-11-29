# Batch 013 - Final research acceptance audit

Status: scoped research acceptance complete. PR #42 merged at 6f121de. This is a local research preview, not a release.

## Scope verified before final audit

- #34 consolidated static Herb inventory, runtime attribution, per-checkpoint interaction evidence, isolated Viewer and verified event-only Replay.
- #35 deterministic review hints, #36 explicit requirements, #37 static suggestions report, #38 model handoff, #40 explicit variants, #41 compiled Cucumber step-match candidates, #42 local human review decisions.
- #42 at 69dc004 passed all four focused workflows, including isolated Ruby 3.3.14 and 4.0.10, and the real synthetic Rails/Cucumber evidence-to-review chain (46207131553).
- Compare 11d5562 to 69dc004: 53 changed files, all within Viewer, research fixtures/tests/docs and three research workflows. No lib/, runtime/, adapters/, exe/, protocol/, Gemfile, gemspec or package.json delta.
- Full Batch 013.1-6 baseline #34: 26/27 latest workflows passed, known Fizzy failure only; paired jsdom +1.40%, jsdom31 -0.83%. Subsequent focused CI is not a substitute for final full audit.
- Final CI safety fix: pass the PR head ref via environment and quote it in the benchmark shell, rather than interpolating ref text into a script. No benchmark logic change.

## Final gate

Label ci:release on #42; require final head focused workflows, core regression, isolated consumer and Viewer packaging, lock parity, same-runner A/B and no new failures. Known Fizzy compatibility failure is acceptable only if logs match previously documented ResizeObserver/setValidity and ambiguous Add a card. Record actual final head and results after completion. A/B compares current PR base to head; cumulative Batch 013 runtime unchanged by file comparison, not an independently measured full-batch performance result. No publication or version bump.

## Explicitly not proven

Single synthetic button checkpoint is not full application coverage. Attribution and input digests are not authenticated. Replay links represent single verified events, not a full timeline or browser fidelity. Requirement variants are supplied, model responses and reviewer decisions simulated; no live LLM evaluation, semantic dedup, signed approval, executable test generation, production privacy or general Rails app integration. End review intent at accept_for_implementation; no automated test creation or suppression.

Do not automatically extend this research batch after the final audit.

## Final result (2026-11-29)

Tested head 51d99d0: first full audit 25/26 workflows passed; repeat after marking ready also 25/26. Sole failure in both: known Fizzy navigation/lightbox ResizeObserver, lightbox setValidity, create_card ambiguous Add a card; join_account passed. [First A/B](https://github.com/sergii/specdrive/actions/runs/46209959448): jsdom 0.9933790183, jsdom31 1.0026483043. [Repeat A/B](https://github.com/sergii/specdrive/actions/runs/46211669288): jsdom 1.0016573989, jsdom31 1.0010215724. These compare current PR base to head; no material regression evidenced for this workload, not a general SLA. Package/lock parity passed. [Rails chain](https://github.com/sergii/specdrive/actions/runs/46209959491) and [isolated coverage Viewer](https://github.com/sergii/specdrive/actions/runs/46209959417) passed on final head. Cumulative 55 files, no core/runtime/public protocol/dependency delta. Merge tree equals tested head (zero changed files). Five subsequent push workflows on merge SHA 6f121de also passed: [CI and benchmark](https://github.com/sergii/specdrive/actions/runs/46211675047), [Capybara/Cuprite](https://github.com/sergii/specdrive/actions/runs/46211675063), [rails-jsdom comparison](https://github.com/sergii/specdrive/actions/runs/46211675066), [Rails/browser parity](https://github.com/sergii/specdrive/actions/runs/46211675069), and [profiler/engine comparison](https://github.com/sergii/specdrive/actions/runs/46211675078). This is a focused push matrix, not a new full release audit. [PR #42](https://github.com/sergii/specdrive/pull/42) contains final evidence. No publication or version bump. Wider research gaps in #29 remain open.
