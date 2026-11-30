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
  def test_noneditable_face_editor_host_set_clicks_but_does_not_write_value
    skip "FACE profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    html = <<~HTML
      <!doctype html><form><custom-editor id="editor" name="editor"></custom-editor><div id="ordinary">Ordinary</div></form>
      <output id="clicks">0</output>
      <script>
        customElements.define("custom-editor", class extends HTMLElement {
          static formAssociated = true;
          constructor() { super(); this.internals = this.attachInternals(); }
          connectedCallback() {
            this.innerHTML = '<div contenteditable="true">Original</div>';
            this.value = "Original";
            this.addEventListener("click", () => document.getElementById("clicks").textContent = "1");
          }
          get value() { return this.querySelector("div").textContent; }
          set value(value) {
            this.querySelector("div").textContent = value;
            this.internals.setFormValue(value);
          }
        });
      </script>
    HTML
    driver_name = :face_host_contract
    Capybara.register_driver(driver_name) do |app|
      Domstride::CapybaraAdapter::Driver.new(app, form_profile: "face-proxy")
    end
    page = Capybara::Session.new(driver_name, ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    editor = page.find("#editor")
    editor.set("Requested")
    assert_equal "1", page.find("#clicks").text
    assert_equal "Original", page.evaluate_script("document.getElementById('editor').value")
    page.execute_script("arguments[0].value = 'Requested'", editor)
    assert_equal "Requested", page.evaluate_script("new FormData(document.querySelector('form')).get('editor')")
    assert_raises(Capybara::NotSupportedByDriverError) { page.find("#ordinary").set("Unsupported") }
    page.execute_script("arguments[0].setAttribute('contenteditable', 'true')", editor)
    assert_raises(Capybara::NotSupportedByDriverError) { editor.set("Unsupported editing") }
  ensure
    page&.driver&.quit
  end

  def test_focus_aware_activation_blurs_dirty_input_before_click
    skip "Focus profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Specdrive::Session.open(interaction_profile: "focus-aware") do |page|
      page.mount_html(<<~HTML)
        <input id="title"><button id="publish">Publish</button><button id="disabled" disabled>Disabled</button><output id="events"></output>
        <script>
          window.events = [];
          const input = document.querySelector("#title"), button = document.querySelector("#publish");
          for (const name of ["blur","focusout"]) input.addEventListener(name, () => events.push(name));
          for (const name of ["focus","focusin","click"]) button.addEventListener(name, () => events.push(name));
          input.focus();
        </script>
      HTML
      page.execute_script("document.querySelector('#publish').click()")
      assert_equal ["click"], page.evaluate_script("events")
      assert_equal "title", page.evaluate_script("document.activeElement.id")
      page.execute_script("events.length = 0")
      page.click("#disabled")
      assert_equal [], page.evaluate_script("events")
      assert_equal "title", page.evaluate_script("document.activeElement.id")
      page.click("#publish")
      assert_equal ["blur","focusout","focus","focusin","click"], page.evaluate_script("events")
      assert_equal "publish", page.evaluate_script("document.activeElement.id")
    end
  end

  def test_focus_aware_face_host_transfers_focus_without_inventing_text
    skip "Focus profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    html = <<~HTML
      <!doctype html><form><textarea id="title"></textarea><custom-editor id="editor" name="editor"></custom-editor></form>
      <button id="publish">Publish</button>
      <script>
        window.events = [];
        customElements.define("custom-editor", class extends HTMLElement {
          static formAssociated = true;
          constructor() { super(); this.internals = this.attachInternals(); }
          connectedCallback() {
            this.innerHTML = '<div id="content" contenteditable="true" tabindex="0">Original</div>';
            this.value = "Original";
          }
          get value() { return this.querySelector("div").textContent; }
          set value(value) { this.querySelector("div").textContent = value; this.internals.setFormValue(value); }
        });
        document.querySelector("#title").addEventListener("focusout", () => events.push("title autosave"));
        document.querySelector("#editor").addEventListener("focusout", () => events.push("editor autosave"));
        document.querySelector("#publish").addEventListener("click", () => events.push("publish"));
      </script>
    HTML
    Capybara.register_driver(:focus_face_contract) do |app|
      Domstride::CapybaraAdapter::Driver.new(app, form_profile: "face-proxy", dom_profile: "logical", interaction_profile: "focus-aware")
    end
    page = Capybara::Session.new(:focus_face_contract, ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    page.find("#title").set("Title")
    editor = page.find("#editor")
    editor.set("Not typed")
    assert_equal "content", page.evaluate_script("document.activeElement.id")
    assert_equal "Original", page.evaluate_script("document.querySelector('#editor').value")
    page.execute_script("arguments[0].value = 'Description'", editor)
    page.find("#publish").click
    assert_equal ["title autosave","editor autosave","publish"], page.evaluate_script("events")
    assert_equal "Description", page.evaluate_script("new FormData(document.querySelector('form')).get('editor')")
  ensure
    page&.driver&.quit
  end

end
