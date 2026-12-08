# Ladybird and multi-browser execution research

Status: proposed, 2026-12-08. No change to supported Capybara engines or runtime contract.

Specdrive's DOM workers (jsdom and Happy DOM) optimize functional tests and do not provide a real layout engine. Ladybird is an independent full browser in alpha, with WebDriver but no native Playwright or Chromium CDP integration. It is a complementary real-browser target, not a drop-in replacement for a DOM worker.

## Approach

1. Use the existing Selenium/Capybara driver on a local W3C endpoint, rather than implementing a second driver or forcing Playwright.
2. Run identical real CRM feature examples in [TestBench](https://github.com/sergii/testbench/tree/research/ladybird-browser) with Chrome control and Ladybird candidate. Require correct browser identity, test IDs, seed, versions and outcomes. Explicitly test login, cookies, navigation, forms, JS/importmap, Turbo/Stimulus, async requests, upload and reset. Separate geometry and screenshots from DOM-only capabilities.
3. If viable, explore a runner/adapter boundary with explicit target and capability declarations, normalized test event stream and engine-specific artifact provenance. Preserve screenshot policy: DOM-only targets cannot claim visual evidence. No automatic fallback or retry that silently converts a browser failure into success.
4. Validate cold start, per-test and total time, memory/CPU of the full browser process tree, repeated-run failures and cleanup. Compare same workloads and runner class; distinguish boot cost from steady state, no performance claims before all compatibility gates pass.
5. Keep Ladybird opt-in, isolated with synthetic fixtures, no secrets and a pinned binary. Do not expose WebDriver externally. No default changes or release blocking.

## Decision gate

Only consider implementation once the Ruby WebDriver handshake and Capybara cleanup pass on Linux x64 and macOS arm64, and the CRM compatibility report exists. Record unsupported cases separately from actual failures. Review how evidence integrates with the existing protocol and reporting docs. The browser is not a security sandbox.

References: [Ladybird alpha](https://ladybird.org/posts/alpha/), [November updates](https://ladybird.org/newsletter/2026-11-30/), [WebDriver experiment](https://screenshotone.com/blog/ladybird-browser/). No local execution result yet.
