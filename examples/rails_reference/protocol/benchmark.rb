require "benchmark"
require "json"
require_relative "../capybara_scenario"
require_relative "clients"
require_relative "page"

$stdout.sync = true
Capybara.server = :puma, { Silent: true }
server = Capybara::Server.new(Rails.application).boot
origin = "http://#{server.host}:#{server.port}"
modes = %w[capybara selenium raw batch wd_js cdp_js]
samples = Hash.new { |h, k| h[k] = [] }
failed = []
def check_rows(expected)
  model = ExpenseReference::Expense
  raise "Persistence mismatch at #{expected}" unless model.count == expected &&
    model.where(description: "Lunch", amount: 25, user_id: 1).count == expected
end


def with_page(mode, origin)
  if mode == "capybara"
    counter = CountingHttp.new
    Capybara.register_driver(:reference) do |app|
      Capybara::Selenium::Driver.new(app, browser: :remote, url: "http://127.0.0.1:4444",
        options: Selenium::WebDriver::Chrome::Options.new, http_client: counter)
    end
    page = Capybara::Session.new(:reference, Rails.application)
    yield page, counter
  else
    page = ProtocolPage.new(mode, origin)
    yield page, page.client
  end
ensure
  mode == "capybara" ? page&.driver&.quit : page&.client&.close
end

def measure(mode, page, client, round)
  expected = ExpenseReference::Expense.count
  CapybaraExpenseScenario.run(page)
  check_rows(expected + 1)
  client.counts.clear
  seconds = Benchmark.realtime { 5.times { CapybaraExpenseScenario.run(page) } }
  check_rows(expected + 6)
  row = { mode: mode, round: round, ms: seconds * 200, calls: client.counts.values.sum / 5.0,
          commands: client.counts.dup, persisted: true }
  unless mode == "capybara"
    { noop: ["1", 1], dom: ["document.querySelector('#identity').innerText.trim()", "Signed in"] }.each do |name, (js, expected_value)|
      raise "Probe failed" unless client.evaluate(js) == expected_value
      row[name] = Benchmark.realtime do
        100.times { raise "Probe failed" unless client.evaluate(js) == expected_value }
      end * 10_000 # microseconds per command
    end
  end
  row
end

def median(values)
  a = values.sort
  (a[(a.length - 1) / 2] + a[a.length / 2]) / 2.0
end

modes.size.times do |round|
  modes.rotate(round).each do |mode|
    next if failed.include?(mode)
    begin
      with_page(mode, origin) do |page, client|
        row = measure(mode, page, client, round)
        samples[mode] << row
        puts JSON.generate(row)
      end
    rescue StandardError => e
      warn "#{mode}: #{e.full_message.lines.first(12).join}"
      failed << mode
    end
  end
end
samples.each do |mode, rows|
  metrics = %i[ms calls noop dom].select { |k| rows.first.key?(k) }
  summary = metrics.to_h { |k| [k, median(rows.map { |row| row.fetch(k) }).round(3)] }
  puts JSON.generate(summary: mode, rounds: rows.size, **summary)
end
abort "Incomplete modes: #{failed.join(', ')}" unless failed.empty?
