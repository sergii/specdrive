require "minitest/autorun"
require "domstride"

class LogicalDOMTest < Minitest::Test
  def with_page(&block)
    skip "Logical DOM profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Domstride::Session.open(dom_profile: "logical", &block)
  end

  def test_visibility_distinguishes_box_and_optional_css_properties
    with_page do |page|
      page.mount_html(<<~HTML)
        <div id="shown">Visible</div>
        <div style="display:none"><span id="nested">Hidden</span></div>
        <div id="contents" style="display:contents"><span>Child</span></div>
        <div id="opacity" style="opacity:0">Transparent</div>
        <div id="visibility" style="visibility:hidden">Invisible</div>
      HTML
      assert_equal [true, false, false, true, false, true, false, false], page.evaluate_script(<<~JS)
        [
          document.getElementById("shown").checkVisibility(),
          document.getElementById("nested").checkVisibility(),
          document.getElementById("contents").checkVisibility(),
          document.getElementById("opacity").checkVisibility(),
          document.getElementById("opacity").checkVisibility({opacityProperty:true}),
          document.getElementById("visibility").checkVisibility(),
          document.getElementById("visibility").checkVisibility({visibilityProperty:true}),
          document.createElement("div").checkVisibility()
        ]
      JS
      assert_match(/UNSUPPORTED_CONTENT_VISIBILITY_AUTO/, assert_raises(Domstride::JavaScriptError) {
        page.evaluate_script('document.body.checkVisibility({contentVisibilityAuto:true})')
      }.message)
    end
  end

  def test_dialog_lifecycle_and_close_event
    with_page do |page|
      page.mount_html('<dialog id="dialog">Example</dialog><p id="events">0</p>')
      page.execute_script(<<~JS)
        const dialog = document.getElementById("dialog");
        dialog.addEventListener("close", () => document.getElementById("events").textContent = "1");
        dialog.showModal();
      JS
      assert_equal true, page.evaluate_script('document.getElementById("dialog").open')
      assert_match(/already open/, assert_raises(Domstride::JavaScriptError) {
        page.execute_script('document.getElementById("dialog").show()')
      }.message)
      page.execute_script('document.getElementById("dialog").close("saved")')
      assert_equal false, page.evaluate_script('document.getElementById("dialog").open')
      assert_equal "saved", page.evaluate_script('document.getElementById("dialog").returnValue')
      assert page.wait_for_text("#events", "1")
      page.execute_script('document.getElementById("dialog").close("ignored")')
      assert_equal "saved", page.evaluate_script('document.getElementById("dialog").returnValue')
    end
  end

  def test_scroll_offsets_and_events_without_layout
    with_page do |page|
      page.mount_html('<p id="scroll">Pending</p>')
      page.execute_script(<<~JS)
        window.addEventListener("scroll", () => document.getElementById("scroll").textContent = String(scrollY));
        scrollTo(10, 120);
        scrollBy({top:30,left:-20});
      JS
      assert_equal [0,150,0,150], page.evaluate_script('[scrollX,scrollY,pageXOffset,pageYOffset]')
      assert page.wait_for_text("#scroll", "150")
      page.execute_script('scrollTo({top:0,behavior:"instant"})')
      assert_equal 0, page.evaluate_script('scrollY')
      assert_match(/UNSUPPORTED_SMOOTH_SCROLL/, assert_raises(Domstride::JavaScriptError) {
        page.execute_script('scrollTo({top:100,behavior:"smooth"})')
      }.message)
      page.mount_html("<p>New page</p>")
      assert_equal 0, page.evaluate_script('scrollY')
    end
  end

  def test_invalid_profile
    assert_raises(ArgumentError) { Domstride::Session.new(dom_profile: "unknown") }
  end
  def test_element_scroll_state_is_explicit_and_per_element
    skip "Logical DOM profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Domstride::Session.open(dom_profile: "logical-element-scroll") do |page|
      page.mount_html(<<~HTML)
        <div id="first"><span>First</span></div><div id="second">Second</div><output id="events">Pending</output>
        <script>
          const first = document.getElementById("first"), second = document.getElementById("second");
          first.addEventListener("scroll", event => {
            document.getElementById("events").textContent = [first.scrollLeft,first.scrollTop,event.bubbles,event.cancelable].join(":");
          });
        </script>
      HTML
      page.execute_script(<<~JS)
        first.scrollTo({left:10,top:120,behavior:"instant"});
        first.scrollBy({left:-20,top:30});
        second.scrollTop = 7;
        first.scrollLeft = 4;
      JS
      assert_equal [4,150,0,7,0,0], page.evaluate_script("[first.scrollLeft,first.scrollTop,second.scrollLeft,second.scrollTop,scrollX,scrollY]")
      assert page.wait_for_text("#events", "4:150:false:false")
      page.execute_script('first.scrollTo({top:0}); first.scrollBy(2,3)')
      assert_equal [6,3], page.evaluate_script("[first.scrollLeft,first.scrollTop]")
      assert_equal 0, page.evaluate_script("document.createElement('div').scrollTop")
      assert_match(/UNSUPPORTED_SMOOTH_SCROLL/, assert_raises(Domstride::JavaScriptError) {
        page.execute_script('first.scrollTo({top:100,behavior:"smooth"})')
      }.message)
      page.execute_script('second.style.direction = "rtl"')
      assert_match(/UNSUPPORTED_ELEMENT_SCROLL_DIRECTION/, assert_raises(Domstride::JavaScriptError) {
        page.execute_script('second.scrollLeft = 10')
      }.message)
      page.mount_html('<div id="first">New</div>')
      assert_equal 0, page.evaluate_script("document.getElementById('first').scrollTop")
    end
  end

  def test_standards_root_and_window_share_scroll_state_with_or_without_rack_bridge
    skip "Logical DOM profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Domstride::Session.open(dom_profile: "logical-element-scroll") do |page|
      [false, true].each do |bridge|
        page.mount_html('<!doctype html><html><body><div id="container"></div><output id="events">Pending</output></body></html>', bridge: bridge)
        page.execute_script(<<~JS)
          window.addEventListener("scroll", () => document.getElementById("events").textContent = String(scrollY));
          window.scrollTo(10, 120);
          document.documentElement.scrollTop = 140;
          document.documentElement.scrollBy({left:5,top:10,behavior:"instant"});
          document.getElementById("container").scrollTop = 9;
        JS
        assert_equal [15,150,15,150,9], page.evaluate_script("[scrollX,scrollY,document.documentElement.scrollLeft,document.documentElement.scrollTop,document.getElementById('container').scrollTop]")
        assert page.wait_for_text("#events", "150")
        page.execute_script("document.documentElement.scrollTo({top:0}); window.scrollBy(2,3)")
        assert_equal [17,3,17,3], page.evaluate_script("[scrollX,scrollY,document.documentElement.scrollLeft,document.documentElement.scrollTop]")
      end
      page.mount_html('<!doctype html><html><body></body></html>')
      assert_equal [0,0], page.evaluate_script("[scrollY,document.documentElement.scrollTop]")
    end
  end

  def test_quirks_root_scroll_is_explicitly_unsupported
    skip "Logical DOM profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    Domstride::Session.open(dom_profile: "logical-element-scroll") do |page|
      page.mount_html('<html><body>Quirks</body></html>')
      assert_equal "BackCompat", page.evaluate_script("document.compatMode")
      assert_match(/UNSUPPORTED_QUIRKS_ROOT_SCROLL/, assert_raises(Domstride::JavaScriptError) {
        page.execute_script("document.body.scrollTop = 10")
      }.message)
    end
  end

  def test_opt_in_empty_range_geometry_preserves_selection_without_claiming_layout
    skip "Range geometry profile requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    %w[jsdom jsdom31].each do |engine|
      Domstride::Session.open(engine: engine, range_geometry: "empty-layout") do |page|
        page.mount_html('<!doctype html><div id="editor" contenteditable="true" tabindex="0">Hello world</div>')
        assert_equal ["Hello", false, true, 0, 0, 0, 0, 0, nil, 0], page.evaluate_script(<<~JS)
          (() => {
            const editor = document.querySelector("#editor");
            editor.focus();
            const range = document.createRange();
            range.setStart(editor.firstChild, 0);
            range.setEnd(editor.firstChild, 5);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            const rect = range.getBoundingClientRect(), list = range.getClientRects();
            return [selection.toString(), range.collapsed, rect instanceof DOMRect,
                    rect.x, rect.y, rect.width, rect.height, list.length, list.item(0),
                    Array.from(list).length];
          })()
        JS
        assert_equal [true,0,0], page.evaluate_script(<<~JS)
          (() => {
            const range = window.getSelection().getRangeAt(0);
            range.collapse(true);
            return [range.collapsed,range.getClientRects().length,range.getBoundingClientRect().width];
          })()
        JS
        assert_equal true, page.evaluate_script(<<~JS)
          (() => {
            const node = document.querySelector("#editor").firstChild;
            const invalid = [{}, Object.create(Range.prototype)];
            if (typeof StaticRange === "function") {
              invalid.push(new StaticRange({
                startContainer: node, startOffset: 0,
                endContainer: node, endOffset: 1
              }));
            }
            return ["getBoundingClientRect", "getClientRects"].every(name =>
              invalid.every(receiver => {
                try { Range.prototype[name].call(receiver); return false; }
                catch(error) { return error instanceof TypeError; }
              })
            );
          })()
        JS
      end
    end
  end

  def test_range_geometry_is_off_by_default
    assert_equal "off", Domstride::Configuration.resolve(env: {})[:range_geometry]
    assert_raises(ArgumentError) { Domstride::Session.new(range_geometry: "unknown") }
  end

end
