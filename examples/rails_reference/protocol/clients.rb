require "net/http"
require "socket"
require "timeout"
require "websocket/driver"
require "selenium-webdriver"

module Commands
  def counts
    @counts ||= Hash.new(0)
  end
end

class CountingHttp < Selenium::WebDriver::Remote::Http::Default
  include Commands

  def call(verb, path, payload)
    counts[path.to_s.split("/").last] += 1
    super
  end
end

class WebDriverHttp
  include Commands

  def initialize(port: 4444, options: {})
    @http = Net::HTTP.new("127.0.0.1", port, nil)
    @http.max_retries = 0
    @http.read_timeout = 10
    @http.start
    id = command("/session", capabilities: { alwaysMatch: { browserName: "chrome", **options } }).fetch("sessionId")
    @base = "/session/#{id}"
  end

  def command(path, body = nil)
    counts[path.split("/").last] += 1
    route = "#{@base}#{path}"
    response = body ? @http.post(route, JSON.generate(body), "Content-Type" => "application/json") : @http.get(route)
    raise "#{path}: #{response.body[0, 300]}" unless response.is_a?(Net::HTTPSuccess)
    JSON.parse(response.body).fetch("value")
  end

  def visit(url)
    command("/url", url: url)
  end

  def evaluate(expression)
    command("/execute/sync", script: "return (#{expression})", args: [])
  end

  def close
    @http.delete(@base).value
  ensure
    @http.finish
  end
end

class SeleniumClient
  def initialize
    @http = CountingHttp.new
    @driver = Selenium::WebDriver.for(:remote, url: "http://127.0.0.1:4444",
      options: Selenium::WebDriver::Chrome::Options.new, http_client: @http)
  end

  def counts = @http.counts
  def visit(url) = @driver.navigate.to(url)
  def evaluate(expression) = @driver.execute_script("return (#{expression})")
  def element(selector) = @driver.find_elements(css: selector).first
  def close = @driver.quit
end

# Synchronous CDP client. Only one command can be in flight.
class DevTools
  include Commands
  attr_reader :url

  def initialize
    @http = Net::HTTP.new("127.0.0.1", 9222, nil)
    page = JSON.parse(@http.put("/json/new?about:blank", "").body)
    @id = page.fetch("id")
    @url = page.fetch("webSocketDebuggerUrl")
    @socket = TCPSocket.new("127.0.0.1", 9222)
    @socket.setsockopt(Socket::IPPROTO_TCP, Socket::TCP_NODELAY, 1)
    @ws = WebSocket::Driver.client(self)
    @ws.on(:open) { @open = true }
    @ws.on(:error) { |e| raise e.message }
    @ws.on(:message) do |event|
      msg = JSON.parse(event.data)
      @reply = msg if msg["id"] == @seq && msg.key?("id")
      @loaded = true if msg["method"] == "Page.loadEventFired"
    end
    @seq = 0
    @ws.start
    read_until { @open }
    command("Page.enable")
  end

  def write(data) = @socket.write(data)

  def read_until
    until yield
      raise "CDP read timeout" unless IO.select([@socket], nil, nil, 10)
      @ws.parse(@socket.readpartial(65536))
    end
  end

  def command(method, params = {})
    counts[method] += 1
    @seq += 1
    @reply = nil
    @ws.text(JSON.generate(id: @seq, method: method, params: params))
    read_until { @reply }
    raise @reply["error"].inspect if @reply["error"]
    @reply.fetch("result")
  end

  def visit(url)
    @loaded = false
    command("Page.navigate", url: url)
    read_until { @loaded }
  end

  def evaluate(expression)
    result = command("Runtime.evaluate", expression: expression, returnByValue: true)
    raise result["exceptionDetails"].inspect if result["exceptionDetails"]
    result.fetch("result")["value"]
  end

  def close
    @socket.close
    @http.get("/json/close/#{@id}").value
  end
end
