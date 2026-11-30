require "minitest/autorun"
require "specdrive"
require "domstride/capybara"

class ElementInternalsProfileTest < Minitest::Test
  def test_opt_in_form_profile_preserves_invalid_submit_and_form_data
    skip "FACE profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Specdrive::Session.open(form_profile: "face-proxy") do |page|
      page.mount_html(<<~HTML)
        <form id="form"><custom-editor name="editor"></custom-editor><button type="submit">Save</button></form>
        <output id="result">Pending</output>
        <script>
          customElements.define("custom-editor", class extends HTMLElement {
            static formAssociated = true;
            constructor() { super(); this.internals = this.attachInternals(); }
          });
          const editor = document.querySelector("custom-editor");
          editor.internals.setFormValue("hello");
          editor.internals.setValidity({valueMissing: true}, "Required");
          document.getElementById("form").addEventListener("submit", event => {
            event.preventDefault();
            document.getElementById("result").textContent = new FormData(event.target).get("editor");
          });
        </script>
      HTML
      page.click("button")
      assert_equal "Pending", page.text("#result")
      page.execute_script("editor.internals.setValidity({})")
      page.click("button")
      assert_equal "hello", page.text("#result")
      page.mount_html("<p id='reset'>New document</p>")
      assert_equal "New document", page.text("#reset")
    end
  end

  def test_profile_defaults_off
    assert_equal "off", Specdrive::Configuration.resolve(env: {})[:form_profile]
  end
end
