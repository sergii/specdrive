require "selenium-webdriver"

Capybara.register_driver(:blood_lab) do |app|
  Capybara::Selenium::Driver.new(
    app, browser: :remote, url: "http://127.0.0.1:4444",
    options: Selenium::WebDriver::Chrome::Options.new
  )
end

class ApplicationSystemTestCase
  driven_by :blood_lab
end
