# Discovery-only workaround for the Chrome CDP wildcard-origin reset error.
# Never load in the product or the first unmodified browser baseline.
require "capybara"
require "selenium-webdriver"
require "capybara/selenium/driver"
require "uri"

module DomstrideDiscoveryFreshBrowserReset
  def browser
    fresh = !@browser
    instance = super
    # Rails applies screen_size when registering the driver, not after our
    # discovery-only fresh-session reset. Restore it on each new real browser.
    if fresh && ENV["SPECDRIVE_DISCOVERY_CHROME_SIZE"] == "1400x1400"
      instance.manage.window.resize_to(1400, 1400)
      width = instance.execute_script("return innerWidth")
      raise "Discovery desktop viewport not restored: #{width}" unless width >= 1200
      warn "Discovery restored Chrome desktop viewport: #{width}px"
    end
    instance
  end

  def reset!
    if ENV["SPECDRIVE_DISCOVERY_CHROME_RESET"] == "loopback-origin"
      return unless @browser
      # Keep Chrome alive through upstream CDP script-removal teardown.
      # Only replace the invalid wildcard origin in Capybara 3.40's reset.
      server = @session&.server
      raise "Expected local Capybara server" unless server
      uri = URI.parse(server.base_url)
      raise "Unexpected discovery origin" unless uri.scheme == "http" && %w[127.0.0.1 localhost].include?(uri.host) && uri.port
      @discovery_reset_origin = "#{uri.scheme}://#{uri.host}:#{uri.port}"
      begin
        return super
      ensure
        @discovery_reset_origin = nil
      end
    end
    # A fresh browser profile is stricter isolation than clearing selected storage.
    # Do not swallow assertion failures or errors from quitting the browser.
    quit if @browser
  end

  private

  def execute_cdp(command, params = {})
    if @discovery_reset_origin && command == "Storage.clearDataForOrigin" && params[:origin] == "*"
      # Actual Chromium cleanup, not an ignored command. Cookies are global;
      # local storage is restricted to the disposable test server's origin.
      super("Network.clearBrowserCookies", {})
      return super(command, params.merge(origin: @discovery_reset_origin))
    end
    super
  end
end

Capybara::Selenium::Driver::ChromeDriver.prepend(DomstrideDiscoveryFreshBrowserReset)
warn "Discovery browser reset mode: #{ENV.fetch("SPECDRIVE_DISCOVERY_CHROME_RESET", "fresh-browser")}; timings are not comparable."
