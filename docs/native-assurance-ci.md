# Native Continuous Software Assurance - SpecDrive preview

Pet Store PR #5 and TestBench PR #30 establish the eight-domain convention.
This adaptation is for a Ruby gem and JavaScript worker, not a Rails app.
No CSA engine, new gem dependency, external reusable workflow or CLI is added.

This first phase exposes eight native domain names. Three existing
workflow display names change; workflow file paths, job IDs, conditions,
commands, matrix, artifacts and permissions remain identical. The five
new workflows are lightweight checks or an explicit N/A. Existing
29 workflows remain available. They are not forced into one matrix:
the execution tiers in [CI policy](ci-policy.md) remain authoritative.

| Domain | Primary workflow / scope |
| --- | --- |
| 01 RA | Feature and specification inventory (partial) |
| 02 AA | isolated-viewer.yml: independently packaged Viewer boundary, absence of Runner/runtime files and consumer contract |
| 03 CA | Ruby/gemspec and CJS/MJS syntax; no lint or SAST claim |
| 04 SV | ci.yml: required Node/jsdom tests, examples, gem build and conditional experimental compatibility/benchmarks |
| 05 SA | Gem and npm dependency manifests (partial); no committed root lockfiles |
| 06 DA | product-readiness.yml: integration checks and installed gem smoke outside checkout |
| 07 OA | Skipped, no deployed operational target |
| 08 DCA | README relative links (partial) |

The 02 and 06 domains retain full-integration gating, so they skip on
ordinary draft PRs. No additional full/release jobs are triggered by the
new checks. A skipped workflow is not evidence of assurance. The existing
ci:full and ci:release tiers remain necessary for integration/release evidence.

## Existing workflow inventory by primary purpose

| Primary concern | Existing workflow files (additional to the three above) |
| --- | --- |
| BV / behavioral and consumer contracts | bdd, capybara (mixed benchmark), compatibility, cable, fizzy-functional, rails-reference, real-apps, locator-compatibility, xpath-e2e |
| IV / implementation and integration | browser-capture, recording, playwright-reporter, studio-protocol |
| QV / performance and experimental compatibility | bundle-cache, combined, parallel, profile, query-prefetch, settling, upstream, xpath-lab |
| AA / architecture exploration | herb-lab, herb-rails, herb-viewer |
| DA / independent consumer packaging | independent-consumer, developer-preview |

Classification is by primary purpose and is provisional for mixed
research workflows. The existing tests of recording, normalization,
documentation and replay are tests of product behavior; they are not
automatically documentation assurance or verification-of-verification.
No PV or VV coverage is asserted solely because a test engine is tested.
Benchmarks without a product budget are observations, not product SLOs.

## Migration limitations

Workflow display names are part of the user interface, and the
existing concurrency expressions reference github.workflow. The new
names create new concurrency groups; older in-flight runs may need
manual cancellation. External automation referring to old display names
must use workflow file paths instead. No required status check is
configured on main as observed before this PR. Repository settings,
release workflow triggers, benchmark inputs and lockfile policy are
unchanged. Do not compare timing across changed runner context without
controlled measurements. No release or publication is implied.

Future work: move mixed job scopes only after reviewing full/release
evidence and dependencies between steps. Do not introduce duplicate
browser or benchmark jobs merely to populate categories.
