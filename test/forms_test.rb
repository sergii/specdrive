require "minitest/autorun"
require "domstride/capybara"
require "tempfile"
require "rack"

class FormsTest < Minitest::Test
  def with_page(html, app: nil)
    page = Capybara::Session.new(:domstride, app || ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    yield page
  ensure
    page&.driver&.quit
  end

  def test_select_and_multiselect_events
    with_page(<<~HTML) do |page|
      <select id="single"><option value="a">A</option><option id="b" value="b">B</option><option id="blocked" disabled>C</option></select>
      <select id="multi" multiple><option id="x" value="x">X</option><option id="y" value="y">Y</option></select>
      <output id="changes"></output>
      <script>document.addEventListener("change", e => document.querySelector("#changes").textContent += e.target.id + ";");</script>
    HTML
      page.find(:css, "#b").select_option
      page.find(:css, "#b").select_option
      assert_equal "b", page.find(:css, "#single").value
      assert_raises(Capybara::NotSupportedByDriverError) { page.find(:css, "#b").unselect_option }
      assert_raises(Domstride::Error) { page.find(:css, "#blocked").select_option }
      page.find(:css, "#x").select_option
      page.find(:css, "#y").select_option
      assert_equal %w[x y], page.find(:css, "#multi").value
      page.find(:css, "#x").unselect_option
      refute page.find(:css, "#x").selected?
      assert page.find(:css, "#y").selected?
      assert_equal ["y"], page.find(:css, "#multi").value
      assert_equal "single;multi;multi;multi;", page.find(:css, "#changes").text
    end
  end

  def test_keyboard_editing_and_cancelled_event
    with_page(<<~HTML) do |page|
      <input id="field"><output id="events"></output>
      <script>
        const field = document.querySelector("#field");
        field.addEventListener("keydown", e => {
          if (e.key === "x") e.preventDefault();
          document.querySelector("#events").textContent += e.key + ";";
        });
      </script>
    HTML
      field = page.find(:css, "#field")
      field.send_keys("abx", :left, "Z", :end, :backspace)
      assert_equal "aZ", field.value
      assert_equal "a;b;x;ArrowLeft;Z;End;Backspace;", page.find(:css, "#events").text
      assert_raises(Capybara::NotSupportedByDriverError) { field.send_keys([:control, "a"]) }
    end
  end

  def test_focus_aware_element_enter_submits_form_and_honors_cancel
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_enter_test) { |app| Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware") }
    html = <<~HTML
      <form id="form"><input id="password" type="password"><button id="submit">Save</button></form>
      <output id="result"></output><script>
        const field = document.getElementById("password");
        document.getElementById("form").addEventListener("submit", event => {
          event.preventDefault();
          document.getElementById("result").textContent = event.submitter.id + ":" + field.value;
        });
        field.addEventListener("keydown", event => { if (field.value === "cancel") event.preventDefault(); });
      </script>
    HTML
    page = Capybara::Session.new(:specdrive_enter_test, ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    field = page.find(:css, "#password")
    field.set("secret")
    field.send_keys(:enter)
    assert_equal "submit:secret", page.find(:css, "#result").text
    field.set("cancel")
    field.send_keys(:enter)
    assert_equal "submit:secret", page.find(:css, "#result").text
  ensure
    page&.driver&.quit
  end

  def test_tab_waits_for_editor_frame_handlers_without_faking_consumption
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_tab_frame_test) { |app| Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware") }
    html = <<~HTML
      <div id="editor" contenteditable="true">text</div><output id="result"></output>
    HTML
    page = Capybara::Session.new(:specdrive_tab_frame_test, ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    editor = page.find(:css, "#editor")
    editor.click
    page.execute_script <<~JS
      requestAnimationFrame(() => document.getElementById("editor").addEventListener("keydown", event => {
        if (event.key === "Tab") {
          event.preventDefault();
          document.getElementById("result").textContent = "handled";
        }
      }, {once:true}));
    JS
    editor.send_keys(:tab)
    assert_equal "handled", page.find(:css, "#result").text
    assert_raises(Capybara::NotSupportedByDriverError) { editor.send_keys(:tab) }
  ensure
    page&.driver&.quit
  end

  def test_editor_checkpoint_waits_for_real_input_request_and_tab_handler
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_editor_request_test) do |app|
      Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware", editor_checkpoint: "rack-requests")
    end
    html = <<~HTML
      <div id="editor" contenteditable="true"></div><output id="result"></output>
      <script>
        const editor = document.getElementById("editor");
        editor.addEventListener("input", () => {
          if (editor.textContent !== "@") return;
          fetch("/suggestions").then(response => response.text()).then(text => {
            const box = document.createElement("ul"); box.setAttribute("role","listbox");
            const item = document.createElement("li"); item.setAttribute("role","option");
            item.textContent = text; box.append(item); document.body.append(box);
            editor.addEventListener("keydown", event => {
              if (event.key === "Tab" && event.code === "Tab") {
                event.preventDefault();
                document.getElementById("result").textContent = editor.textContent + ":" + item.textContent;
              }
            }, {once:false});
          });
        });
      </script>
    HTML
    app = lambda do |env|
      if env["PATH_INFO"] == "/suggestions"
        sleep 0.1
        [200, {"content-type"=>"text/plain"}, ["real option"]]
      else
        [200, {"content-type"=>"text/html"}, [html]]
      end
    end
    page = Capybara::Session.new(:specdrive_editor_request_test, app)
    page.visit("/")
    editor = page.find(:css, "#editor")
    editor.send_keys("@a", :tab)
    assert_equal "@a:real option", page.find(:css, "#result").text
    assert_equal "real option", page.find(:css, '[role="option"]').text
  ensure
    page&.driver&.quit
  end

  def test_editor_tab_waits_for_rendered_listbox_to_finish_initializing
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_editor_listbox_test) do |app|
      Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware", editor_checkpoint: "rack-requests")
    end
    html = <<~HTML
      <section><div id="editor" contenteditable="true"></div><ul role="listbox" id="menu"><li role="option" id="item">Suggestion</li></ul></section>
      <output id="result"></output>
      <script>
        const editor = document.getElementById("editor");
        const item = document.getElementById("item");
        let presses = 0;
        editor.addEventListener("keydown", event => {
          if (event.key === "Tab") document.getElementById("result").textContent = String(++presses);
        });
        window.initializeMenu = () => setTimeout(() => {
          item.setAttribute("aria-selected", "");
          requestAnimationFrame(() => {
            editor.addEventListener("keydown", event => {
              if (event.key === "Tab") event.preventDefault();
            }, {once:true});
          });
        }, 100);
      </script>
    HTML
    page = Capybara::Session.new(:specdrive_editor_listbox_test, ->(_) { [200, {"content-type"=>"text/html"}, [html]] })
    page.visit("/")
    editor = page.find(:css, "#editor")
    editor.click
    page.execute_script("window.initializeMenu();")
    editor.send_keys(:tab)
    assert_equal "1", page.find(:css, "#result").text
    assert_raises(Capybara::NotSupportedByDriverError) { editor.send_keys(:tab) }
    assert_equal "2", page.find(:css, "#result").text
  ensure
    page&.driver&.quit
  end

  def test_editor_tab_does_not_wait_indefinitely_for_unselected_listbox
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_editor_unselected_listbox_test) do |app|
      Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware", editor_checkpoint: "rack-requests")
    end
    html = <<~HTML
      <section><div id="editor" contenteditable="true"></div><ul role="listbox"><li role="option">Unselected</li></ul></section>
      <output id="result"></output>
      <script>
        const editor = document.getElementById("editor");
        let presses = 0;
        editor.addEventListener("keydown", event => {
          if (event.key === "Tab") document.getElementById("result").textContent = String(++presses);
        });
      </script>
    HTML
    page = Capybara::Session.new(:specdrive_editor_unselected_listbox_test, ->(_) { [200, {"content-type"=>"text/html"}, [html]] })
    page.visit("/")
    editor = page.find(:css, "#editor")
    editor.click
    start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    error = assert_raises(Capybara::NotSupportedByDriverError) { editor.send_keys(:tab) }
    assert_match "UNSUPPORTED_EDITOR_DEFAULT_KEY: Tab", error.message
    assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - start, :<, 3
    assert_equal "1", page.find(:css, "#result").text
    assert_nil page.find(:css, '[role="option"]')["aria-selected"]
  ensure
    page&.driver&.quit
  end

  def test_focus_aware_editor_typing_and_cancelable_keyboard_actions
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_editing_test) { |app| Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware") }
    html = <<~HTML
      <div id="editor" contenteditable="true" tabindex="0"></div><output id="events"></output>
      <script>
        const editor = document.getElementById("editor"), events = document.getElementById("events");
        editor.addEventListener("keydown", e => {
          if (["Enter","Tab","ArrowUp"].includes(e.key)) {
            events.textContent += e.key + ":" + e.ctrlKey + ":" + e.keyCode + ":" + e.which + ";";
            e.preventDefault();
          }
        });
        editor.addEventListener("beforeinput", e => { if (e.data === "x") e.preventDefault(); });
      </script>
    HTML
    page = Capybara::Session.new(:specdrive_editing_test, ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    editor = page.find(:css, "#editor")
    editor.send_keys("abx", :up, :tab, [:control, :enter])
    assert_equal "ab", editor.text
    assert_equal "ArrowUp:false:38:38;Tab:false:9:9;Enter:true:13:13;", page.find(:css, "#events").text
    assert_equal "editor", page.evaluate_script("document.activeElement.id")
    assert_raises(Capybara::NotSupportedByDriverError) { editor.send_keys([:control, "a"]) }
    assert_raises(Capybara::NotSupportedByDriverError) { editor.send_keys(:backspace) }
  ensure
    page&.driver&.quit
  end

  def test_empty_editor_arrow_up_dispatches_without_inventing_selection_movement
    skip "Focus-aware profile requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Capybara.register_driver(:specdrive_empty_editing_test) { |app| Specdrive::CapybaraAdapter::Driver.new(app, interaction_profile: "focus-aware") }
    html = <<~HTML
      <div id="editor" contenteditable="true"><p><br></p></div><output id="events"></output>
      <script>
        document.getElementById("editor").addEventListener("keydown", e => {
          document.getElementById("events").textContent = e.key;
        });
      </script>
    HTML
    page = Capybara::Session.new(:specdrive_empty_editing_test, ->(_) { [200, {"content-type" => "text/html"}, [html]] })
    page.visit("/")
    editor = page.find(:css, "#editor")
    editor.send_keys(:up)
    assert_equal "ArrowUp", page.find(:css, "#events").text
    assert_equal "", editor.text
    editor.send_keys("a")
    assert_raises(Capybara::NotSupportedByDriverError) { editor.send_keys(:up) }
  ensure
    page&.driver&.quit
  end

  def test_synthetic_clipboard_transfers_only_explicit_string_payloads
    skip "Synthetic clipboard requires Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    Specdrive::Session.open(clipboard_profile: "synthetic-text") do |page|
      page.mount_html(<<~HTML)
        <div id="editor" contenteditable="true"></div><output id="result"></output>
        <script>
          document.getElementById("editor").addEventListener("paste", event => {
            const data = event.clipboardData;
            document.getElementById("result").textContent = JSON.stringify([
              data.getData("text/plain"), data.getData("text/html"), data.types,
              data.files.length, data.items[0].kind, event.isTrusted
            ]);
            event.preventDefault();
          });
        </script>
      HTML
      assert_equal false, page.evaluate_script(<<~JS)
        (() => {
          const data = new DataTransfer();
          data.setData("Text", "Hello");
          data.setData("text/html", "<b>Hello</b>");
          const event = new ClipboardEvent("paste", {bubbles:true,cancelable:true,clipboardData:data});
          return document.getElementById("editor").dispatchEvent(event);
        })()
      JS
      assert_equal ["Hello", "<b>Hello</b>", ["text/plain", "text/html"], 0, "string", false],
        JSON.parse(page.text("#result"))
      assert_equal "", page.text("#editor")
      assert_equal ["", ["text/html"], "", 0, true], page.evaluate_script(<<~JS)
        (() => {
          const data = new DataTransfer();
          data.setData("text/plain", "A");
          data.setData("text/html", "B");
          data.clearData("text");
          const remaining = [data.getData("text/plain"), data.types];
          data.clearData();
          return [...remaining, data.getData("text/html"), data.types.length,
            new ClipboardEvent("paste").clipboardData === null];
        })()
      JS
    end
    assert_raises(ArgumentError) { Specdrive::Session.new(clipboard_profile: "unknown") }
  end

  def test_binary_multipart_fetch_from_attached_file
    skip "File inputs require Node/jsdom" if ENV["DOMSTRIDE_ENGINE"] == "happy-dom" || ENV["DOMSTRIDE_RUNTIME"] == "bun"
    contents = [0, 255, 128, 65, 10].pack("C*")
    received = []
    html = <<~HTML
      <form id="form"><input name="description" value="Receipt"><input id="file" name="receipt" type="file"></form>
      <button id="upload">Upload</button><output id="result">Pending</output>
      <script>
        document.querySelector("#upload").onclick = async () => {
          const response = await fetch("/upload", {method: "POST", body: new FormData(document.querySelector("#form"))});
          document.querySelector("#result").textContent = await response.text();
        };
      </script>
    HTML
    app = lambda do |env|
      if env["PATH_INFO"] == "/"
        [200, {"content-type" => "text/html"}, [html]]
      else
        params = Rack::Request.new(env).POST
        file = params.fetch("receipt")
        received << [params.fetch("description"), file.fetch(:filename), file.fetch(:tempfile).read.b]
        file.fetch(:tempfile).close!
        [200, {"content-type" => "text/plain"}, ["Saved"]]
      end
    end
    Tempfile.create(["receipt", ".bin"]) do |file|
      file.binmode
      file.write(contents)
      file.flush
      with_page(html, app: app) do |page|
        page.find(:css, "#file").set(file.path)
        assert_equal File.basename(file.path), page.evaluate_script('document.querySelector("#file").files[0].name')
        page.find(:css, "#upload").click
        assert page.has_css?("#result", exact_text: "Saved")
        assert_equal [["Receipt", File.basename(file.path), contents]], received
      end
    end
  end
end
