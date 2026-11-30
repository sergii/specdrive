# Preserve the original assertion and exception; report only bounded metadata.
require "json"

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
            loginFormPresent: !!document.querySelector('#log_in'),
            readyState: document.readyState
          }
        JS
        puts "CAMPFIRE_BROWSER_STATE " + JSON.generate(state)
        begin
          entries = browser.logs.get(:browser)
          puts "CAMPFIRE_BROWSER_ERRORS " + JSON.generate({
            total: entries.length,
            unresolved_active_storage: entries.count { |entry| entry.message.include?("@rails/activestorage") },
            module_resolution: entries.count { |entry| entry.message.match?(/resolve module specifier|Failed to resolve/i) },
            syntax_error: entries.count { |entry| entry.message.include?("SyntaxError") }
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
