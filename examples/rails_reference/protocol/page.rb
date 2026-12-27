# The fixture uses only visit, exact CSS text checks, click and set.
# This adapter is deliberately too small to be a general Capybara driver.
class ProtocolPage
  KEY = "element-6066-11e4-a52e-4f735466cecf"
  attr_reader :client

  def initialize(mode, origin)
    @mode = mode
    @origin = origin
    @client = case mode
              when "selenium" then SeleniumClient.new
              when "cdp_js" then DevTools.new
              else WebDriverHttp.new
              end
  end

  def visit(path) = client.visit(@origin + path)

  def find(type, css, exact_text: nil)
    raise type.inspect unless type == :css
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 5
    loop do
      value = lookup(css, exact_text)
      return value if value
      raise "Timeout #{css} #{exact_text.inspect}" if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
      sleep 0.01
    end
  end

  def lookup(css, expected)
    if @mode == "selenium"
      el = client.element(css)
      return nil unless el && (!expected || el.text == expected)
      return Element.new(client, el, :selenium)
    end
    if @mode == "raw"
      el = client.command("/elements", using: "css selector", value: css).first
      return nil unless el
      path = "/element/#{el.fetch(KEY)}"
      return nil if expected && client.command("#{path}/text") != expected
      return Element.new(client, path, :webdriver)
    end

    # Combine the selector and text read. innerText lacks WebDriver visibility semantics.
    selector = "document.querySelector(#{JSON.generate(css)})"
    return client.evaluate("#{selector}?.innerText?.trim() === #{JSON.generate(expected)}") if expected
    if @mode == "batch"
      el = client.evaluate(selector)
      return el && Element.new(client, "/element/#{el.fetch(KEY)}", :webdriver)
    end
    Element.new(client, selector, :script)
  end

  Element = Struct.new(:client, :target, :kind) do
    def click
      case kind
      when :selenium then target.click
      when :webdriver then client.command("#{target}/click", {})
      when :script then client.evaluate("#{target}.click(), true")
      end
    end

    def set(value)
      case kind
      when :selenium
        target.clear
        target.send_keys(value)
      when :webdriver
        client.command("#{target}/clear", {})
        client.command("#{target}/value", text: value, value: value.chars)
      when :script
        client.evaluate(<<~JS)
          (() => {
            const el = #{target};
            el.value = #{JSON.generate(value)};
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          })()
        JS
      end
    end
  end
end
