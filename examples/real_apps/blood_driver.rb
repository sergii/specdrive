require "selenium-webdriver"

# Fizzy's WebMock extension reads the peer address before Net::HTTP
# reconnects. Give each WebDriver command its own loopback connection.
class BloodLabHttp < Selenium::WebDriver::Remote::Http::Default
  def call(...)
    super
  ensure
    @http.finish if @http&.started?
    @http = nil
  end
end

Capybara.register_driver(:blood_lab) do |app|
  Capybara::Selenium::Driver.new(
    app, browser: :remote, url: "http://127.0.0.1:4444",
    http_client: BloodLabHttp.new, options: Selenium::WebDriver::Chrome::Options.new
  )
end

class ApplicationSystemTestCase
  driven_by :blood_lab
end
