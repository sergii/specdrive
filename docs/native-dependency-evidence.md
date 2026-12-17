# Native dependency evidence and distribution boundary

Reviewed main edfc6d9, npm runtime lock and isolated installed gem audit run 46221999700. SpecDrive ships its own Ruby/JS source and runtime manifest/lock; it does not vendor installed node_modules or Ruby gems. The package inventory gate rejects node_modules. RubyGems and npm install third-party dependencies separately. Do not treat these observations as legal advice or certification.

## Exact-version upstream notice evidence

All four packages with missing separate installed notices have upstream license texts at the reviewed versions. Keep installed-package gaps visible.

| Package | Exact source | Git blob |
| --- | --- | --- |
| esbuild 0.25.12 | [MIT](https://github.com/evanw/esbuild/blob/v0.25.12/LICENSE.md) | 2027e8dcf3787f5aac9fcd835e2b80cb75a39211 |
| saxes 6.0.0 | [ISC and inherited notices](https://github.com/lddubeau/saxes/blob/v6.0.0/LICENSE) | 187f3ba399862022f4e670b2a3a1dbc6d7e6a800 |
| base64 0.2.0 | [BSD-2-Clause text](https://github.com/ruby/base64/blob/v0.2.0/LICENSE.txt) | a009caefea81f259e19d842356cb43ecf1710fff |
| xpath 3.2.0 | [MIT](https://github.com/teamcapybara/xpath/blob/3.2.0/LICENSE) | 0fd24be2e2e3e790e4b806b3a4f6169a610b1484 |

## Native components

Nokogiri 1.19.7 publishes [platform-specific notices](https://github.com/sparklemotion/nokogiri/blob/v1.19.7/LICENSE-DEPENDENCIES.md) and [dependency versions](https://github.com/sparklemotion/nokogiri/blob/v1.19.7/dependencies.yml). Linux native distributions include libxml2 2.13.9, libxslt 1.1.43, libgumbo and zlib 1.3.1. Darwin and Windows native distributions also include LGPL libiconv 1.18; the Ruby source distribution and Java platform have different contents. The upstream file includes additional notice texts. Use actual installed platform and nokogiri -v to distinguish built and loaded libraries; don't infer native security from the RubyGems OSV result.

esbuild 0.25.12 is MIT; its [go.mod](https://github.com/evanw/esbuild/blob/v0.25.12/go.mod) declares golang.org/x/sys at v0.0.0-20220715151400-c0bba94af5f8. The Linux CI now records actual binary SHA256, type and Go build metadata, including compiler/modules where available. These are evidence, not a complete binary SBOM. Verify Go toolchain/stdlib and module notices if redistributing binaries.

## Release boundary

For the initial source gem, continue dependency installation through upstream package managers; do not package caches, native executables or installed dependency trees. A standalone/offline distribution or container image must receive its own platform-specific inventory, notices/source obligations review and native advisory assessment. The current npm/Ruby advisory evidence does not cover every native library or platform. This PR adds Linux x64 evidence only, not a cross-platform certification. Maintainer must review final release contents and approve publication separately.

## Native security screening (2026-11-29)

Observed Linux binary metadata from run 46223473118: Go 1.23.12, linux/amd64, CGO disabled, upstream revision 208f539945b145e7c9d6d844290f81c3fe5af320, clean build metadata. Nokogiri reports compiled and loaded libxml2 2.13.9 and libxslt 1.1.43, zlib 1.3.1 and libgumbo 1.0.0-nokogiri. The Go binary is now screened with pinned govulncheck against the Go vulnerability database; raw results are evidence, not proof of call reachability or exploitability. See https://go.dev/doc/security/vuln/ and https://esbuild.github.io/faq/ for scanner limitations and upstream compatibility policy.

Recent distro libxml2 fixes (https://ubuntu.com/security/notices/USN-8787-1) establish the need to review bundled patches and actual affected code; distro package findings cannot be attributed mechanically to Nokogiri. C library advisory applicability and any Go findings remain open for release review. No claim of zero native vulnerabilities. Do not change native binaries manually or waive findings solely on the trusted-code boundary.
