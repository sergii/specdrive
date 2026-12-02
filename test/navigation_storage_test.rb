require "minitest/autorun"
require "domstride"

class NavigationStorageTest < Minitest::Test
  def test_origin_storage_restored_before_scripts_and_cleared_by_reset
    skip "Navigation storage profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Specdrive::Session.open(storage_profile: "session-origin") do |page|
      writer = '<script>localStorage.setItem("draft","saved"); sessionStorage.setItem("session","one")</script>'
      reader = '<output id="result"></output><script>document.getElementById("result").textContent = JSON.stringify([localStorage.getItem("draft"), sessionStorage.getItem("session")])</script>'
      page.mount_html(writer, url: "https://example.test/room/1")
      page.mount_html(reader, url: "https://example.test/room/2")
      assert_equal '["saved","one"]', page.text("#result")
      page.mount_html(reader, url: "https://other.test/")
      assert_equal '[null,null]', page.text("#result")
      page.mount_html(reader, url: "https://example.test/room/1")
      assert_equal '["saved","one"]', page.text("#result")
      page.evaluate_script('localStorage.removeItem("draft")')
      page.mount_html(reader, url: "https://example.test/room/2")
      assert_equal '[null,"one"]', page.text("#result")
      page.reset_document!
      page.mount_html(reader, url: "https://example.test/room/1")
      assert_equal '[null,null]', page.text("#result")
    end
  end

  def test_default_does_not_preserve_storage
    Specdrive::Session.open(storage_profile: "off") do |page|
      page.mount_html('<script>localStorage.setItem("draft","saved")</script>')
      page.mount_html('<output id="result"></output><script>document.getElementById("result").textContent = String(localStorage.getItem("draft"))</script>')
      assert_equal "null", page.text("#result")
    end
  end
end
