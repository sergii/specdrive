# Standalone browser/DOM comparison; never patches the reference application.
require "json"
require "tmpdir"
require "capybara"
require "selenium-webdriver"
require "domstride/capybara"

output = File.expand_path(ARGV.fetch(0))
html = <<~HTML
  <!doctype html><html><head><meta charset="utf-8"></head><body>
  <div id="editor" contenteditable="true" style="font: 16px sans-serif; margin: 30px; width: 400px; min-height: 30px"></div>
  <script>
    const editor = document.getElementById("editor");
    const trace = [];
    const rectJSON = rect => rect && ({x:rect.x,y:rect.y,width:rect.width,height:rect.height});
    const point = (node, offset) => ({type:node?.nodeType ?? null, offset});
    const snapshot = () => {
      const sel = window.getSelection();
      const range = sel.rangeCount ? sel.getRangeAt(0) : null;
      let prefix = null;
      if (range && editor.contains(range.startContainer)) {
        const before = document.createRange();
        before.selectNodeContents(editor);
        before.setEnd(range.startContainer, range.startOffset);
        prefix = before.toString();
      }
      return {text:editor.textContent, html:editor.innerHTML, focused:document.activeElement===editor,
        anchor:point(sel.anchorNode,sel.anchorOffset), focus:point(sel.focusNode,sel.focusOffset),
        collapsed:sel.isCollapsed, prefix, rangeCount:sel.rangeCount,
        rect:range && typeof range.getBoundingClientRect === "function" ? rectJSON(range.getBoundingClientRect()) : null};
    };
    const record = (kind, info={}) => {
      if (trace.length < 160) trace.push({kind,...info,state:snapshot()});
    };
    for (const kind of ["keydown","beforeinput","input","keyup","selectionchange","focusin","focusout"]) {
      document.addEventListener(kind,event => record(kind,{key:event.key??null,code:event.code??null,
        data:event.data??null,inputType:event.inputType??null,isTrusted:event.isTrusted}),true);
    }
    new MutationObserver(records => record("mutation", {types:records.map(r=>r.type)}))
      .observe(editor,{subtree:true,childList:true,characterData:true});
    window.editingProbe = {
      snapshot, trace,
      marker(force) {
        const before = snapshot();
        const sel = window.getSelection();
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const unreliable = (rect.width===0 && rect.height===0) || (rect.top===0 && rect.left===0);
        const stages = [];
        if (force || unreliable) {
          const marker = document.createElement("span");
          marker.textContent = "\u200b";
          marker.style.display="inline-block";
          marker.style.width="1px";
          marker.style.height="1em";
          range.insertNode(marker);
          stages.push({stage:"insert",state:snapshot()});
          const markerRect = rectJSON(marker.getBoundingClientRect());
          sel.removeAllRanges();
          const next = document.createRange();
          next.setStartAfter(marker);
          next.collapse(true);
          sel.addRange(next);
          stages.push({stage:"select-after",state:snapshot()});
          marker.remove();
          stages.push({stage:"remove",state:snapshot(),markerRect});
        }
        return {force,unreliable,before,stages,after:snapshot()};
      }
    };
  </script></body></html>
HTML
app = ->(_) { [200, {"content-type"=>"text/html"}, [html]] }

Capybara.register_driver(:editing_chrome_lab) do |rack_app|
  options = Selenium::WebDriver::Chrome::Options.new
  %w[--headless=new --no-sandbox --disable-dev-shm-usage].each { |flag| options.add_argument(flag) }
  Capybara::Selenium::Driver.new(rack_app, browser: :chrome, options: options)
end
%w[jsdom jsdom31 happy-dom].each do |engine|
  Capybara.register_driver(:"editing_#{engine}_lab") do |rack_app|
    Specdrive::CapybaraAdapter::Driver.new(rack_app, engine: engine,
      interaction_profile: "focus-aware", range_geometry: "empty-layout")
  end
end

def json_eval(page, expression)
  JSON.parse(page.evaluate_script("JSON.stringify(#{expression})"))
end

results = {}
# Prevent Puma from loading the reference app config/puma.rb for this synthetic Rack fixture.
workspace = Dir.mktmpdir("specdrive-editing-lab-")
Dir.chdir(workspace)
[:editing_chrome_lab, :editing_jsdom_lab, :editing_jsdom31_lab, :"editing_happy-dom_lab"].each do |driver|
  results[driver] = {}
  [false, true].each do |force|
    page = nil
    label = force ? "forced_marker" : "native_decision"
    begin
      page = Capybara::Session.new(driver, app)
      page.visit("/")
      editor = page.find(:css, "#editor")
      editor.click
      editor.send_keys("Hey @Jas")
      report = json_eval(page, "window.editingProbe.marker(#{force})")
      editor.send_keys("!")
      report["after_next_key"] = json_eval(page, "window.editingProbe.snapshot()")
      report["events"] = json_eval(page, "window.editingProbe.trace")
      report["text_preserved"] = report.fetch("after").fetch("text") == report.fetch("before").fetch("text")
      report["caret_prefix_preserved"] = report.fetch("after").fetch("prefix") == report.fetch("before").fetch("prefix")
      results[driver][label] = report
      puts "EDITING_LAB #{driver} #{label}: " + JSON.generate(report.reject { |k,_| k == "events" || k == "stages" })
    rescue StandardError => error
      results[driver][label] = {error: error.class.name, message: error.message[0,1000]}
      warn "EDITING_LAB #{driver} #{label}: #{error.class}: #{error.message[0,500]}"
    ensure
      page&.driver&.quit
      File.write(output, JSON.pretty_generate(results))
    end
  end
end
exit(results.values.all? { |cases| cases.values.none? { |v| v.key?(:error) } } ? 0 : 1)
