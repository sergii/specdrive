# frozen_string_literal: true

require "capybara/rspec"
require_relative "capybara"

# Explicit opt-in for existing RSpec/Turnip suites. Preserve the app's defaults
# when SPECDRIVE_DRIVER is unset. Per-example driver tags still take precedence.
RSpec.configure do |config|
  config.before(:suite) do
    next unless ENV.key?("SPECDRIVE_DRIVER")

    name = ENV.fetch("SPECDRIVE_DRIVER").to_sym
    raise ArgumentError, "Unregistered Capybara driver: #{name.inspect}" unless Capybara.drivers[name]
    Capybara.default_driver = Capybara.javascript_driver = name
    warn "[SpecDrive] Capybara default and JavaScript driver: #{name}"
  end
end
