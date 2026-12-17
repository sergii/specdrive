# Preserve the original assertion and exception; report only bounded metadata.
require "json"

# Capture only status and action, never credentials, cookies or request params.
ActiveSupport::Notifications.subscribe("process_action.action_controller") do |*args|
  event = ActiveSupport::Notifications::Event.new(*args)
  data = event.payload
  if data[:controller] == "SessionsController" && %w[new create].include?(data[:action])
    puts "CAMPFIRE_AUTH_RESPONSE " + JSON.generate(action: data[:action], status: data[:status], exception_class: data[:exception]&.first)
  end
end

module SpecdriveCampfireBrowserDiagnostics
  def sign_in(...)
    super
  rescue Minitest::Assertion, StandardError
    unless SpecdriveCampfireBrowserDiagnostics.instance_variable_get(:@captured)
      SpecdriveCampfireBrowserDiagnostics.instance_variable_set(:@captured, true)
      begin
        browser = page.driver.browser
        state = browser.execute_script(<<~JS)
          return {
            path: location.pathname,
            importKeys: Array.from(document.querySelectorAll('script[type=importmap]')).flatMap(node => Object.keys(JSON.parse(node.textContent).imports || {})).sort(),
            designersLinks: Array.from(document.querySelectorAll('a.btn')).filter(node => node.textContent.trim() === 'Designers').length,
            loginFormPresent: !!document.querySelector('[name="log_in"]'),
            rejectionAlert: Array.from(document.querySelectorAll('[role="alert"]')).some(node => node.textContent.includes('Too many requests or unauthorized.')),
            readyState: document.readyState,
            viewport: [innerWidth, innerHeight],
            desktopMedia: matchMedia("(min-width: 100ch)").matches,
            designersComputed: Array.from(document.querySelectorAll('a.btn')).filter(node => node.textContent.trim() === 'Designers').map(node => {
              const ancestors = [];
              for (let el = node; el && ancestors.length < 12; el = el.parentElement) {
                const style = getComputedStyle(el), rect = el.getBoundingClientRect();
                ancestors.push({tag: el.localName, display: style.display, visibility: style.visibility, opacity: style.opacity,
                  contentVisibility: style.contentVisibility, rect: [rect.x, rect.y, rect.width, rect.height]});
              }
              return {innerTextMatches: node.innerText.trim() === "Designers", ancestors};
            }),
            cableConnected: document.querySelectorAll("turbo-cable-stream-source[connected]").length
          }
        JS
        puts "CAMPFIRE_BROWSER_STATE " + JSON.generate(state)
        links = page.all("a.btn", visible: :all, wait: 0)
        puts "CAMPFIRE_BROWSER_CAPYBARA " + JSON.generate(total_links: links.length, matching_all_text: links.count { |link| link.text(:all).strip == "Designers" }, matching_visible_text: links.count { |link| link.text(:visible).strip == "Designers" }, matching_displayed: links.count { |link| link.text(:all).strip == "Designers" && link.visible? })
        begin
          entries = browser.logs.get(:browser)
          puts "CAMPFIRE_BROWSER_ERRORS " + JSON.generate({
            total: entries.length,
            unresolved_active_storage: entries.count { |entry| entry.message.include?("@rails/activestorage") },
            module_resolution: entries.count { |entry| entry.message.match?(/resolve module specifier|Failed to resolve/i) },
            syntax_error: entries.count { |entry| entry.message.include?("SyntaxError") },
            error_classes: entries.flat_map { |entry| entry.message.scan(/\b(?:TypeError|ReferenceError|SyntaxError|SecurityError|NotSupportedError|NetworkError|RangeError|EvalError|URIError)\b/) }.uniq,
            resource_statuses: entries.flat_map { |entry| entry.message.scan(/(?:status of |HTTP\s+)([45]\d\d)\b/).flatten }.uniq,
            service_worker: entries.count { |entry| entry.message.match?(/service.?worker/i) },
            missing_export: entries.count { |entry| entry.message.match?(/does not provide an export|not exported/i) }
          })
        rescue StandardError => error
          puts "CAMPFIRE_BROWSER_LOGS_UNAVAILABLE " + error.class.name
        end
      rescue StandardError => error
        puts "CAMPFIRE_BROWSER_DIAGNOSTICS_UNAVAILABLE " + error.class.name
      end
    end
    raise
  end
end
