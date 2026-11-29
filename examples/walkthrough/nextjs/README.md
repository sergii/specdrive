# Next.js walkthrough reference (A3)

A small synthetic marketplace exercises a real Next.js client component and Playwright Test on loopback HTTP. It uses the same four semantic checkpoints as the Ruby reference. The Node standard-library writer creates a local walkthrough bundle, validates metadata and records SHA-256 and byte counts. One passed scenario produces two desktop evidence variants: captured PNG and a restricted inert reconstruction of the main element. No Ruby, Rails or SpecDrive execution engine is required by this producer or the standalone player builder.

The test explicitly captures before each action and after the final assertions. The DOM copy includes only the synthetic main subtree, structural elements, search value and explicit marker; no original CSS, scripts, links, forms or external resources. This is not a generic recorder or a claim of pixel equivalence. The independent browser check opens the same consumer as the Rails reference, navigates both variants, verifies the actual reconstructed search/filter/detail state, semantic correspondence and absence of external requests. The workflow uploads only after all checks pass.

Direct dependency versions are pinned (Next.js 16.4.6, React 19.3.1, Playwright Test 1.51.1); a transitive lockfile is still needed for reproducible installation. CI runs the local dev server, not a deployment. No mobile variant, general reporter integration, browserless Next.js execution, or publication claim.

Run from this directory:
```sh
npm install
npx playwright install chromium
mkdir -p /tmp/nextjs-walkthrough
WALKTHROUGH_OUTPUT=/tmp/nextjs-walkthrough/bundle npm test
node ../../../viewer/walkthrough/build.cjs /tmp/nextjs-walkthrough/bundle /tmp/nextjs-walkthrough/index.html
```
Use a new output directory/file each time.
