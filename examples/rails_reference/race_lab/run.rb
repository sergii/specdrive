require "capybara"
require_relative "app"
require_relative "../protocol/clients"

class Explorer
  def initialize(origin, driver)
    @origin = origin
    @driver = driver
  end

  def start(version, hold:)
    @driver.visit("#{@origin}/race?version=#{version}")
    @cart = js("document.body.dataset.cart")
    raise "Missing new cart" if @cart.to_s.empty? || RaceOrder.exists?(cart: @cart)
    js("window.lab.hold = #{hold}")
  end

  def js(expression)
    @driver.evaluate(expression)
  end

  def click(css)
    el = @driver.command("/element", using: "css selector", value: css)
    @driver.command("/element/#{el.fetch('element-6066-11e4-a52e-4f735466cecf')}/click", {})
  end

  def wait(key, n)
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 5
    loop do
      state = js("({count:lab.#{key}.length, errors:lab.errors})")
      raise state.inspect unless state.fetch("errors").empty?
      return if state.fetch("count") == n
      raise "Inconclusive: #{key} expected #{n}, got #{state}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) > deadline
      sleep 0.01
    end
  end

  def release(order)
    order.each_with_index do |id, index|
      js("lab.release(#{Integer(id)})")
      wait("settled", index + 1)
    end
  end

  def evidence(order = nil)
    state = js("({requests:lab.requests, ready:lab.ready, delivered:lab.delivered, settled:lab.settled, errors:lab.errors})")
    raise state.inspect unless state.fetch("errors").empty?
    if order
      raise "Schedule drift" unless %w[delivered settled].all? { |k| state.fetch(k) == order }
    end
    state
  end

  def address(version, plan = nil)
    start(version, hold: !!plan)
    %w[UA DE FR].each { |code| click("[data-code='#{code}']") }
    wait("ready", 3)
    if plan
      raise "Request drift" unless js("lab.requests") == plan.fetch("requests")
      release(plan.fetch("order"))
    end
    wait("settled", 3)
    state = evidence(plan && plan.fetch("order"))
    country = js("document.querySelector('#country').textContent")
    city = js("document.querySelector('#city').textContent")
    raise "Invalid UI" unless country == "FR" && %w[Kyiv Berlin Paris].include?(city)
    state.merge("country" => country, "city" => city, "pass" => city == "Paris")
  end

  # Two actual button clicks. Hold only the first acknowledgement until
  # after the database commit, then vary its position relative to click two.
  def checkout(version, overlap)
    start(version, hold: true)
    click("#checkout")
    wait("ready", 1)
    raise "Missing first order" unless RaceOrder.where(cart: @cart).count == 1
    unless overlap
      release([0])
      raise "Button still enabled" unless js("document.querySelector('#checkout').disabled")
    end
    click("#checkout")
    order = overlap ? [0, 1] : [0]
    if overlap
      wait("ready", 2)
      release(order)
    end
    state = evidence(order)
    raise "Unexpected POSTs" unless state.fetch("requests") == Array.new(order.length, { "method" => "POST", "url" => "/orders" })
    ids = RaceOrder.where(cart: @cart).order(:id).pluck(:id)
    raise "Invalid confirmation" unless js("document.querySelector('#confirmation').textContent") == "Order #{ids.last}"
    state.merge("orders" => ids.size, "pass" => ids.size == 1)
  end
end

# Discover bounded repeated reads without using UI selectors or country names.
def discover(requests)
  raise "Expected successful reads" unless requests.all? { |r| r.fetch("method") == "GET" }
  groups = requests.each_index.group_by { |i| URI(requests[i].fetch("url")).path }
  raise "Unsupported request shape" unless groups.size == 1 && (2..4).cover?(requests.size)
  groups.values.first.permutation.map { |order| { "requests" => requests, "order" => order } }
end

def run(engine, origin, phase, file)
  client = if engine == "chrome"
    WebDriverHttp.new(port: 4445, options: { "goog:chromeOptions" => {
      binary: ENV.fetch("CHROME_BIN"), args: %w[--headless=new --disable-dev-shm-usage]
    } })
  else
    WebDriverHttp.new
  end
  explorer = Explorer.new(origin, client)
  baseline = explorer.address("buggy")
  if phase == "discover"
    File.write(file, JSON.pretty_generate(discover(baseline.fetch("requests"))))
  end
  plans = JSON.parse(File.read(file))
  raise "Discovery drift" unless plans == discover(baseline.fetch("requests"))
  rows = []
  %w[buggy fixed].each do |version|
    plans.each do |plan|
      result = explorer.address(version, plan)
      rows << result.merge("case" => "address", "version" => version, "order" => plan.fetch("order"))
    end
    [false, true].each do |overlap|
      result = explorer.checkout(version, overlap)
      rows << result.merge("case" => "checkout", "version" => version, "overlap" => overlap)
    end
  end
  File.write("results/#{engine}-#{phase}.json", JSON.pretty_generate(baseline: baseline, rows: rows))
  puts JSON.generate(engine: engine, phase: phase, baseline: baseline["city"],
    failures: rows.reject { |r| r["pass"] }.map { |r| r.slice("case", "version", "order", "city", "orders", "overlap") })
ensure
  client&.close
end

$stdout.sync = true
Capybara.server = :puma, { Silent: true }
server = Capybara::Server.new(Rails.application).boot
origin = "http://#{server.host}:#{server.port}"
Dir.mkdir("results") unless Dir.exist?("results")
%w[blood chrome].each do |engine|
  %w[discover replay].each { |phase| run(engine, origin, phase, "results/#{engine}-plans.json") }
end
