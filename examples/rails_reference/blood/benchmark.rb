require "selenium-webdriver"
require_relative "../capybara_scenario"

Capybara.server = :puma, { Silent: true }
Capybara.register_driver(:blood) do |app|
  Capybara::Selenium::Driver.new(
    app, browser: :remote,
    url: ENV.fetch("WD_URL", "http://127.0.0.1:4444"),
    options: Selenium::WebDriver::Chrome::Options.new
  )
end

# Run the same warmup, timed examples and database checks as the other drivers.
ENV["CAPYBARA_DRIVER"] = "blood"
load File.expand_path("../capybara_benchmark.rb", __dir__)
