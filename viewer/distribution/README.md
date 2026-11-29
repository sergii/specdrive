# Local walkthrough preview

Experimental consumer only. Not a registry release or final product name. Requires Node.js 22+ to build/export and a browser to view. No Ruby, Rails, test runner, npm runtime dependencies, install hooks or network requests. Uses the existing walkthrough v1 experimental contract and the same player as the full Viewer.

From a checkout: node viewer/distribution/build.cjs NEW_DIRECTORY.
Pack locally with npm pack NEW_DIRECTORY --ignore-scripts --offline.
Install the resulting local tarball into an existing npm project using npm install --offline --ignore-scripts /absolute/path/to/tarball.
Use node_modules/.bin/walkthrough-preview build BUNDLE NEW_HTML or publish --reviewed-synthetic BUNDLE NEW_DIRECTORY.

The private package flag prevents ordinary npm publish. Do not publish or reserve the temporary name. Report, Replay and other Viewer modules remain in the existing independent Ruby preview. This experiment does not decide the final distribution architecture. Use only reviewed synthetic evidence; no automated redaction or deployment. SHA-256 inventory is integrity metadata, not a signature.
