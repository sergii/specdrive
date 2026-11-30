# Discovery-only workaround for the Chrome CDP wildcard-origin reset error.
# Never load in the product or the first unmodified browser baseline.
require "capybara"
require "selenium-webdriver"
require "capybara/selenium/driver"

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
    # A fresh browser profile is stricter isolation than clearing selected storage.
    # Do not swallow assertion failures or errors from quitting the browser.
    quit if @browser
  end
end

Capybara::Selenium::Driver::ChromeDriver.prepend(DomstrideDiscoveryFreshBrowserReset)
warn "Discovery browser retry: fresh Chrome session per test; timings are not comparable."
