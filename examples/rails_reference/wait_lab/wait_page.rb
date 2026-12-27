require_relative "../protocol/clients"
require_relative "../protocol/page"

module WaitProbe
  SCRIPT = <<~JS.freeze
    const [css, expected, limit, done] = arguments;
    const matches = () => document.querySelector(css)?.innerText?.trim() === expected;
    if (matches()) { done("ready"); return; }
    let timer;
    const observer = new MutationObserver(() => { if (matches()) finish("changed"); });
    function finish(state) {
      observer.disconnect();
      clearTimeout(timer);
      done(state);
    }
    observer.observe(document, {subtree:true, childList:true, attributes:true, characterData:true});
    timer = setTimeout(() => finish(matches() ? "late" : "timeout"), limit);
  JS

  def reset
    @metrics = Hash.new(0)
    @calls.counts.clear
  end

  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  def stats = @metrics.merge(commands: @calls.counts.values.sum)

  def visit(path)
    started = now
    super
  ensure
    @metrics[:navigation] += (now - started) * 1000
  end

  def observe(css, expected)
    state = yield SCRIPT, [css, expected, 3000]
    raise "Observer failed #{css}: #{state.inspect}" unless %w[ready changed].include?(state)
    @metrics[state] += 1
    true
  end

  def find(type, css, exact_text: nil, **opts)
    started = now
    super
  ensure
    elapsed = (now - started) * 1000
    if exact_text
      @metrics[:checks] += elapsed
      @metrics["check_#{css}"] += elapsed
    else
      @metrics[:queries] += elapsed
    end
  end
end

class ProtocolWait < ProtocolPage
  prepend WaitProbe

  def initialize(mode, origin, strategy)
    super(mode, origin)
    @strategy = strategy
    @calls = client
    reset
  end

  def find(type, css, exact_text: nil)
    raise type.inspect unless type == :css
    if exact_text && %w[observer hybrid].include?(@strategy)
      return true if @strategy == "hybrid" && lookup(css, exact_text)
      return observe(css, exact_text) do |script, args|
        client.command("/execute/async", script: script, args: args)
      end
    end
    deadline = now + 5
    loop do
      result = lookup(css, exact_text)
      return result if result
      raise "Timeout #{css}" if now >= deadline
      started = now
      sleep(@strategy == "1ms" ? 0.001 : 0.010)
      @metrics[:sleep_ms] += (now - started) * 1000
      @metrics[:retries] += 1
    end
  end

  def close = client.close
end

class CapybaraWait
  prepend WaitProbe

  def initialize(strategy)
    @strategy = strategy
    @calls = CountingHttp.new
    counter = @calls
    Capybara.register_driver(:wait_probe) do |app|
      Capybara::Selenium::Driver.new(app, browser: :remote, url: "http://127.0.0.1:4444",
        options: Selenium::WebDriver::Chrome::Options.new, http_client: counter)
    end
    @session = Capybara::Session.new(:wait_probe, Rails.application)
    reset
  end

  def visit(path) = @session.visit(path)
  def close = @session.driver.quit

  def find(type, css, exact_text: nil)
    return @session.find(type, css) unless exact_text
    if @strategy == "observer"
      observe(css, exact_text) { |script, args| @session.driver.browser.execute_async_script(script, *args) }
    end
    # Keep the original Capybara assertion and visibility semantics.
    @session.find(type, css, exact_text: exact_text)
  end
end
