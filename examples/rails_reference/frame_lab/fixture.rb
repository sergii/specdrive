require "benchmark"
require "json"
require_relative "../capybara_scenario"
require_relative "../wait_lab/wait_page"

class FrameFixture
  attr_reader :hits

  def initialize(mode)
    @mode = mode
    @hits = 0
    @trace = File.read(File.join(__dir__, "trace.js"))
    @frames = File.read(File.join(__dir__, "frames.js"))
    @bundle = File.read(File.join(__dir__, "../application.bundle.js"))
  end

  def call(env)
    if env["PATH_INFO"] == "/lab-bundle.js"
      @hits += 1
      return [200, { "content-type" => "text/javascript", "cache-control" => "public, max-age=3600" }, [@bundle]]
    end
    status, headers, body = Rails.application.call(env)
    return [status, headers, body] unless env["PATH_INFO"] == "/" && status == 200
    html = +""
    begin
      body.each { |chunk| html << chunk }
    ensure
      body.close if body.respond_to?(:close)
    end
    tag = '<script data-domstride-cache="bundle">'
    raise "Missing reference tag" unless html.include?(tag)
    scripts = "<script>#{@trace}</script>"
    scripts << "<script>#{@frames}</script>" if %w[fast combined].include?(@mode)
    if %w[external combined].include?(@mode)
      html.sub!(/<script data-domstride-cache="bundle">.*?<\/script>/m) do
        scripts + '<script src="/lab-bundle.js"></script>'
      end
    else
      html.sub!(tag) { scripts + tag }
    end
    adjusted = headers.to_h.reject { |key, _| %w[content-length etag].include?(key.downcase) }
    [status, adjusted, [html]]
  end
end

class FramePage < ProtocolWait
  # Frame loads are observable after insertion. Streams have only a before
  # event, so still require final DOM text for every stream assertion.
  FRAME_WAIT = <<~JS
    const [selector, text, id, done] = arguments;
    const match = () => document.querySelector(selector)?.innerText?.trim() === text;
    const loaded = () => window.labTrace.some(([name]) => name === "turbo:frame-load:" + id);
    if (loaded() && match()) { done(true); return; }
    const listener = () => { if (loaded() && match()) finish(true); };
    const timer = setTimeout(() => finish(false), 3000);
    function finish(value) {
      clearTimeout(timer);
      document.removeEventListener("turbo:frame-load", listener);
      done(value);
    }
    document.addEventListener("turbo:frame-load", listener);
  JS

  def initialize(origin, mode, engine)
    @origin = origin
    @variant = mode
    @mode = "batch"
    @strategy = "observer"
    @history = []
    @client = @calls = engine == "chrome" ?
      WebDriverHttp.new(port: 4445, options: { "goog:chromeOptions" => {
        binary: ENV.fetch("CHROME_BIN"), args: %w[--headless=new --disable-dev-shm-usage]
      } }) : WebDriverHttp.new
    reset
  end

  def visit(path)
    @history << client.evaluate("window.labTrace") if @collect
    super
    @collect = true
  end

  def find(type, css, exact_text: nil)
    id = { "#receipt" => "details", "#persisted" => "latest" }[css]
    return super unless id && @variant == "lifecycle"
    ok = client.command("/execute/async", script: FRAME_WAIT, args: [css, exact_text, id])
    raise "Missing frame load #{css}" unless ok
    true
  end

  def scenario
    @history.clear
    @collect = false
    CapybaraExpenseScenario.run(self)
    @history << client.evaluate("window.labTrace")
    raise "Expected two documents" unless @history.size == 2
    @history.map do |events|
      names = events.map(&:first)
      raise "Script error #{names}" if names.any? { |name| name.start_with?("error:") }
      names
    end
  end
end
