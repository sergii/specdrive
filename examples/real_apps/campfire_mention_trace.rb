# Opt-in diagnostic wrapper for isolated original Campfire mention tests.
# Never changes events, selection, menu readiness, assertions or exceptions.
require "json"

module SpecdriveCampfireMentionTrace
  INSTALL = <<~JS
    (() => {
      if (window.__specdriveMentionTrace) return;
      const root = document.querySelector("#composer lexxy-editor .lexxy-editor__content");
      if (!root) return;
      const menuSelector = ".lexxy-prompt-menu__item, [role=listbox], [role=option]";
      const point = (node, offset) => ({type:node?.nodeType, name:node?.nodeName, offset});
      const rect = r => r && ({x:r.x,y:r.y,width:r.width,height:r.height});
      const snapshot = () => {
        const s = window.getSelection();
        const r = s?.rangeCount ? s.getRangeAt(0) : null;
        let prefix = null, geometry = null;
        if (r && root.contains(r.startContainer)) {
          try { const p = document.createRange(); p.selectNodeContents(root); p.setEnd(r.startContainer,r.startOffset); prefix = p.toString(); } catch (_) {}
          try { geometry = rect(r.getBoundingClientRect()); } catch (_) {}
        }
        return {text:root.textContent,html:root.innerHTML.slice(0,1200),
          active:document.activeElement?.tagName,focused:document.activeElement===root,
          anchor:point(s?.anchorNode,s?.anchorOffset),focus:point(s?.focusNode,s?.focusOffset),
          prefix,geometry,collapsed:s?.isCollapsed,
          menu:Array.from(document.querySelectorAll(menuSelector)).slice(0,12).map(n=>({
            tag:n.tagName,role:n.getAttribute("role"),selected:n.getAttribute("aria-selected"),
            active:n.getAttribute("aria-activedescendant"),hidden:n.hidden,
            className:String(n.className),text:n.textContent.slice(0,100),rect:rect(n.getBoundingClientRect())}))};
      };
      const events = [];
      const record = (kind,info={}) => {
        if (events.length < 160) events.push({kind,...info,state:snapshot()});
      };
      for (const kind of ["keydown","beforeinput","input","keyup","selectionchange","focusin","focusout"]) {
        document.addEventListener(kind,e => {
          if (kind !== "selectionchange" && !root.contains(e.target) && !e.target?.closest?.(menuSelector)) return;
          record(kind,{key:e.key,code:e.code,data:e.data,inputType:e.inputType,
            trusted:e.isTrusted,defaultPrevented:e.defaultPrevented});
        },true);
        if (kind === "keydown" || kind === "input") document.addEventListener(kind,e=>{
          if (root.contains(e.target)) record(kind+":bubble",{key:e.key,defaultPrevented:e.defaultPrevented});
        });
      }
      new MutationObserver(records => {
        const relevant = records.filter(r=>root.contains(r.target) ||
          r.target?.closest?.(menuSelector) ||
          Array.from(r.addedNodes).concat(Array.from(r.removedNodes)).some(n=>n.matches?.(menuSelector)||n.querySelector?.(menuSelector)));
        if (relevant.length) record("mutation",{types:relevant.map(r=>r.type).slice(0,20)});
      }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,
        attributeFilter:["aria-selected","aria-activedescendant","class","hidden","style"]});
      window.__specdriveMentionTrace = {events,snapshot};
    })()
  JS

  # Deliberately artificial positive rectangle: a causal control, not layout emulation.
  GEOMETRY_CONTROL = <<~JS
    (() => {
      const original = Range.prototype.getBoundingClientRect;
      const root = document.querySelector("#composer lexxy-editor .lexxy-editor__content");
      if (!root || typeof original !== "function") throw new Error("Geometry control requires an editor and Range");
      Object.defineProperty(Range.prototype, "getBoundingClientRect", {
        configurable: true, writable: true,
        value: function() {
          const rect = original.call(this);
          if (this.collapsed && root.contains(this.startContainer) && rect.width === 0 && rect.height === 0) {
            return new DOMRect(100, 100, 0, 17);
          }
          return rect;
        }
      });
    })()
  JS

  def type_in_composer(text)
    return super unless text.include?("@")
    page.execute_script(GEOMETRY_CONTROL) if ENV["SPECDRIVE_MENTION_GEOMETRY_CONTROL"] == "1"
    mention_trace_install
    begin
      super
    ensure
      mention_trace_capture("after_type", $!)
    end
  end

  def pick_mention(name)
    mention_trace_capture("before_pick")
    begin
      super
    ensure
      mention_trace_capture("after_pick", $!)
    end
  end

  private

  def mention_trace_install
    page.execute_script(INSTALL)
  rescue StandardError => error
    warn "MENTION_TRACE install: #{error.class}: #{error.message[0,200]}"
  end

  def mention_trace_capture(stage, original_error = nil)
    path = ENV["SPECDRIVE_MENTION_TRACE"]
    return unless path
    report = {test: self.name, stage: stage, original_error: original_error&.class&.name}
    begin
      raw = page.evaluate_script("JSON.stringify(window.__specdriveMentionTrace ? {state:window.__specdriveMentionTrace.snapshot(),events:window.__specdriveMentionTrace.events} : null)")
      report[:trace] = JSON.parse(raw)
    rescue StandardError => error
      report[:probe_error] = "#{error.class}: #{error.message[0,300]}"
    end
    File.open(path, "a") { |file| file.puts(JSON.generate(report)) }
    warn "MENTION_TRACE #{stage}: #{JSON.generate(report.reject { |k,_| k == :trace }.merge(state:report.dig(:trace,"state")))}"
  rescue StandardError => error
    warn "MENTION_TRACE capture: #{error.class}: #{error.message[0,200]}"
  end
end
