require "minitest/autorun"
require "domstride"

class MediaTest < Minitest::Test
  def test_static_media_queries_before_scripts
    skip "Static media profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Domstride::Session.open(media_profile: "static-desktop") do |page|
      page.mount_html(<<~HTML)
        <p id="result"></p><script>
          const mq = matchMedia("(min-width: 640px)");
          const listener = () => {};
          mq.addEventListener("change", listener);
          mq.removeEventListener("change", listener);
          mq.addListener(listener);
          mq.removeListener(listener);
          document.getElementById("result").textContent = [
            mq.matches,
            matchMedia("(max-width: 639px)").matches,
            matchMedia("(prefers-reduced-motion: reduce)").matches,
            matchMedia("(prefers-color-scheme: dark)").matches
          ].join(",");
        </script>
      HTML
      assert_equal "true,false,true,false", page.text("#result")
      assert_equal "(height: 1000px)", page.evaluate_script('matchMedia("(height: 1000px)").media')
      assert_equal true, page.evaluate_script('matchMedia("(height: 1000px)").matches')
      assert_equal true, page.evaluate_script('matchMedia("(display-mode: browser)").matches')
      assert_equal false, page.evaluate_script('matchMedia("(display-mode: standalone)").matches')
      assert_match(/UNSUPPORTED_MEDIA_QUERY/, assert_raises(Domstride::JavaScriptError) {
        page.evaluate_script('matchMedia("(display-mode: fullscreen)").matches')
      }.message)
      assert_match(/UNSUPPORTED_MEDIA_QUERY/, assert_raises(Domstride::JavaScriptError) {
        page.evaluate_script('matchMedia("(unknown-feature: foo)").matches')
      }.message)
    end
  end

  def test_explicit_non_touch_desktop_capability_before_scripts
    skip "Static media profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Specdrive::Session.open(media_profile: "static-desktop-non-touch") do |page|
      page.mount_html(<<~HTML)
        <output id="result"></output><script>
          document.getElementById("result").textContent = [
            "ontouchstart" in window, navigator.maxTouchPoints > 0,
            matchMedia("(display-mode: browser)").matches
          ].join(",");
        </script>
      HTML
      assert_equal "false,false,true", page.text("#result")
    end
  end

  def test_invalid_profile
    assert_raises(ArgumentError) { Domstride::Session.new(media_profile: "invalid") }
  end
end
