require "benchmark"
require "json"
require "selenium-webdriver"
require_relative "../capybara_scenario"

engine = ENV.fetch("ENGINE")
Capybara.server = :puma, { Silent: true }
Capybara.default_max_wait_time = 10
Capybara.register_driver(:lab) do |app|
  options = Selenium::WebDriver::Chrome::Options.new
  if engine == "chrome"
    options.binary = ENV.fetch("CHROME_BIN")
    options.add_argument("--headless=new")
    options.add_argument("--disable-dev-shm-usage")
  end
  Capybara::Selenium::Driver.new(app, browser: :remote, url: ENV.fetch("WD_URL"), options: options)
end

def check_rows(expected)
  model = ExpenseReference::Expense
  raise "Persistence mismatch at #{expected}" unless model.count == expected &&
    model.where(description: "Lunch", amount: 25, user_id: 1).count == expected
end

def fresh_session
  page = Capybara::Session.new(:lab, Rails.application)
  begin
    yield page
  ensure
    page.driver.quit
  end
end

$stdout.sync = true
batch = Integer(ENV.fetch("BATCH"))
repeats = Integer(ENV.fetch("REPEATS"))
fresh_session do |page|
  warmup = Benchmark.realtime { CapybaraExpenseScenario.run(page) }
  check_rows(1)
  puts JSON.generate(ready: true, warmup: warmup)
  raise "Missing start signal" unless $stdin.gets
  repeats.times do |i|
    seconds = Benchmark.realtime { batch.times { CapybaraExpenseScenario.run(page) } }
    check_rows(1 + (i + 1) * batch)
    puts JSON.generate(completed: (i + 1) * batch, seconds: seconds)
  end
  page.find(:css, "#identity", exact_text: "Signed in")
  page.execute_script("localStorage.setItem('lab', 'private')")
end

fresh_session do |page|
  page.visit("/")
  page.find(:css, "#identity", exact_text: "Anonymous")
  raise "Storage leaked" if page.evaluate_script("localStorage.getItem('lab')")
  puts JSON.generate(isolated: true)
end
