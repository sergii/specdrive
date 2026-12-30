require_relative "../specdrive"
require_relative "../domstride/capybara"

# Register an additional public name without changing the existing driver.
Capybara.register_driver(:specdrive) { |app| Specdrive::CapybaraAdapter::Driver.new(app) }

# Loading the DOM driver must not require Selenium or start a browser.
Capybara.register_driver(:specdrive_blood) do |app|
  begin
    require "selenium-webdriver"
  rescue LoadError => e
    raise unless e.path == "selenium-webdriver"
    raise Specdrive::Error, "Add gem 'selenium-webdriver', '~> 4.8', group: :test and run bundle install"
  end
  require_relative "blood/driver"
  Specdrive::Blood::Driver.new(app)
end
