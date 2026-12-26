require_relative "../rails_reference/capybara_scenario"
require "capybara/cuprite"

Capybara.server = :puma, { Silent: true }
Capybara.register_driver(:cuprite_blood) do |app|
  Capybara::Cuprite::Driver.new(app, url: "http://127.0.0.1:9222", timeout: 10)
end
ENV["CAPYBARA_DRIVER"] = "cuprite_blood"
ENV["DOMSTRIDE_ENGINE"] = "blood"
load File.expand_path("../rails_reference/capybara_benchmark.rb", __dir__)
