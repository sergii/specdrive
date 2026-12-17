require "minitest/autorun"
require "domstride/capybara"

class DocumentPreloadTest < Minitest::Test
  def test_registered_fixture_runs_before_document_scripts_until_removed
    skip "Document preload requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    app = ->(_) { [200, {"content-type"=>"text/html"}, ['<output id="result"></output><script>document.getElementById("result").textContent = String(window.fixture || "absent")</script>']] }
    driver = Specdrive::CapybaraAdapter::Driver.new(app, document_preload_profile: "push-fixture-cdp", reuse_worker: false)
    browser = driver.browser
    identifier = browser.execute_cdp("Page.addScriptToEvaluateOnNewDocument", source: 'window.fixture = "ready"; Object.defineProperty(Notification, "permission", {get: () => "granted"}); navigator.serviceWorker.getRegistration = async () => ({fixture: true})').fetch("identifier")
    driver.visit("/")
    assert_equal "ready", driver.find_css("#result").first.visible_text
    assert_equal "granted", driver.evaluate_script("Notification.permission")
    driver.visit("/next")
    assert_equal "ready", driver.find_css("#result").first.visible_text
    assert_raises(Capybara::NotSupportedByDriverError) { browser.execute_cdp("Runtime.evaluate", expression: "1") }
    driver.reset!
    driver.visit("/after-reset")
    assert_equal "ready", driver.find_css("#result").first.visible_text
    driver.reset!
    browser.execute_cdp("Page.removeScriptToEvaluateOnNewDocument", identifier: identifier)
    assert_raises(Capybara::NotSupportedByDriverError) { browser.execute_cdp("Page.removeScriptToEvaluateOnNewDocument", identifier: identifier) }
    driver.visit("/another")
    assert_equal "absent", driver.find_css("#result").first.visible_text
    assert_equal false, driver.evaluate_script('"serviceWorker" in navigator')
  ensure
    driver&.quit
  end
end
