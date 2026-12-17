# Writebook and Fizzy compatibility union

## Proven source revisions

- Main: `523648786a02065d00a8cd3648acb0325e70ae2e`.
- Fizzy #68: `d73b32d64b4a3d10cc27ae393a508f6be4a211f4`; eight selected original cases pass in both arms.
- Writebook #75: `ce882b4843ed4dae035d90be452f6f515578ea77`; all six original system tests, 29 assertions each, no failures/errors/skips. [CI job](https://github.com/sergii/specdrive/actions/runs/46505825174/job/142155663947). Selenium 25.3333004s, candidate 17.64151887s (1.436x), single ordered sample with browser restart workaround and candidate async cable adapter; not a stock Selenium benchmark.

## Integration decisions

Use the complete Writebook stack as the base; port exact nonoverlapping Fizzy blobs. Shared FACE module is identical. Retain all source tests; reconcile session configuration, logical DOM, worker dispatch and form helpers. Include both FACE and stylesheet modules in installed runtime cache inventory. Retain distinct opt-in profiles, no default or dependency upgrades. The Fizzy functional workflow is enabled for this branch; its repeated timing workflow is not enabled here. No GC work. 

## Acceptance

Core, runtime reproducibility/installed consumer, Writebook 6/6 and 29/29, Fizzy selected eight cases with original assertion counts. Campfire remains an independently red discovery arm (reference 1/30, candidate 0/30); not evidence of compatibility. Do not merge solely on Writebook or waive the Fizzy gate. This integration does not establish general browser parity or stable release readiness. Reconcile with concurrent release work before merge.
