require "minitest/autorun"
require "domstride/capybara"
require "tmpdir"

class SnapshotScreenshotTest < Minitest::Test
  def test_png_is_real_detached_dom_evidence
    skip "Explicit Chromium executable required" unless ENV["SPECDRIVE_SCREENSHOT_CHROME"] && File.executable?(ENV["SPECDRIVE_SCREENSHOT_CHROME"])
    skip "Snapshot requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    html = <<~HTML
      <snapshot-probe><p id="message">actual snapshot</p></snapshot-probe>
      <script>
        window.constructorCount = 0;
        customElements.define("snapshot-probe", class extends HTMLElement {
          constructor() { super(); window.constructorCount++; }
        });
      </script>
    HTML
    app = ->(_) { [200, {"content-type"=>"text/html"}, [html]] }
    driver = Specdrive::CapybaraAdapter::Driver.new(app, screenshot_profile: "snapshot-chromium")
    driver.visit("/")
    Dir.mktmpdir do |dir|
      path = File.join(dir,"snapshot.png")
      before = driver.evaluate_script("window.constructorCount")
      assert_equal 1, before
      driver.save_screenshot(path)
      assert_equal before, driver.evaluate_script("window.constructorCount")
      assert_equal "\x89PNG\r\n\x1a\n".b, File.binread(path,8)
      assert_operator File.size(path), :>, 100
      assert_equal "detached-dom-snapshot", JSON.parse(File.read("#{path}.snapshot.json")).fetch("kind")
      assert_equal "actual snapshot", driver.find_css("#message").first.visible_text
    end
  ensure
    driver&.quit
  end
end
