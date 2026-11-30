require "minitest/autorun"
require "domstride/capybara"

class PersistentWorkerTest < Minitest::Test
  def test_reset_reuses_pid_but_not_document_or_cookie_state
    previous = ENV["DOMSTRIDE_REUSE_WORKER"]
    ENV["DOMSTRIDE_REUSE_WORKER"] = "1"
    requests = []
    app = lambda do |env|
      requests << env["PATH_INFO"]
      if env["PATH_INFO"] == "/set"
        [200, {"content-type" => "text/html", "set-cookie" => "token=first; Path=/"}, [<<~HTML]]
          <p id="result">first</p>
          <script>
            window.probe = "old";
            localStorage.setItem("probe", "old");
            sessionStorage.setItem("probe", "old");
            setTimeout(() => fetch("/late"), 500);
          </script>
        HTML
      else
        cookie = env["HTTP_COOKIE"].to_s.include?("token=first") ? "leaked" : "clean"
        [200, {"content-type" => "text/html"}, ["<p id='result'>#{cookie}</p>"]]
      end
    end
    driver = Domstride::CapybaraAdapter::Driver.new(app, engine: "jsdom31", runtime: "node",
      clock: "real", assets: "off", websocket_url: nil, bundle_cache: "off")
    driver.visit("/set")
    pid = driver.worker.worker_pid
    old = driver.find_css("#result").first
    mounted = driver.worker.dom_command("memory_state")
    assert_equal pid, mounted.fetch("pid")
    assert_equal true, mounted.fetch("has_document")
    assert_operator mounted.fetch("handles"), :>, 0
    assert_operator mounted.fetch("heapUsed"), :>, 0
    driver.reset!
    reset = driver.worker.dom_command("memory_state")
    assert_equal pid, reset.fetch("pid")
    assert_equal false, reset.fetch("has_document")
    assert_equal 0, reset.fetch("handles")
    assert_equal 0, reset.fetch("pending_requests")
    assert_equal 0, reset.fetch("active_fetches")
    assert_equal "about:blank", driver.current_url
    assert_equal "", driver.html
    assert_raises(Domstride::CapybaraAdapter::StaleElement) { old.all_text }
    driver.visit("/")
    assert_equal pid, driver.worker.worker_pid
    assert_equal "clean", driver.find_css("#result").first.all_text
    assert_equal true, driver.evaluate_script("typeof window.probe === 'undefined' && localStorage.getItem('probe') === null && sessionStorage.getItem('probe') === null")
    sleep 0.55
    assert_equal "clean", driver.find_css("#result").first.all_text
    refute_includes requests, "/late"
    driver.quit
    refute driver.diagnostics[:worker_started]
  ensure
    driver&.quit
    ENV["DOMSTRIDE_REUSE_WORKER"] = previous
  end

  def test_diagnostic_gc_is_explicit_and_only_after_reset
    previous_gc = ENV["SPECDRIVE_DIAGNOSTIC_GC"]
    previous_reuse = ENV["SPECDRIVE_REUSE_WORKER"]
    ENV["SPECDRIVE_REUSE_WORKER"] = "1"
    app = ->(_env) { [200, {"content-type" => "text/html"}, ["<p id='result'>clean</p>"]] }

    ENV.delete("SPECDRIVE_DIAGNOSTIC_GC")
    driver = Specdrive::CapybaraAdapter::Driver.new(app, engine: "jsdom31", runtime: "node",
      clock: "real", assets: "off", websocket_url: nil, bundle_cache: "off")
    driver.visit("/")
    driver.reset!
    error = assert_raises(Specdrive::Error) { driver.worker.dom_command("diagnostic_collect_garbage") }
    assert_match(/UNSUPPORTED_DIAGNOSTIC_GC/, error.message)
    driver.quit

    ENV["SPECDRIVE_DIAGNOSTIC_GC"] = "1"
    driver = Specdrive::CapybaraAdapter::Driver.new(app, engine: "jsdom31", runtime: "node",
      clock: "real", assets: "off", websocket_url: nil, bundle_cache: "off")
    driver.visit("/")
    pid = driver.worker.worker_pid
    error = assert_raises(Specdrive::Error) { driver.worker.dom_command("diagnostic_collect_garbage") }
    assert_match(/UNSAFE_DIAGNOSTIC_GC/, error.message)
    driver.reset!

    2.times do
      state = driver.worker.dom_command("diagnostic_collect_garbage")
      assert_equal true, state.fetch("gc_completed")
      assert_equal pid, state.fetch("pid")
      assert_equal false, state.fetch("has_document")
      assert_equal false, state.fetch("confirm_armed")
      %w[handles pending_requests active_fetches error_listeners].each { |key| assert_equal 0, state.fetch(key) }
      assert_operator state.fetch("heapUsed"), :>, 0
      assert_operator state.fetch("heapTotal"), :>=, state.fetch("heapUsed")
    end
    driver.visit("/")
    assert_equal pid, driver.worker.worker_pid
    assert_equal "clean", driver.find_css("#result").first.all_text
  ensure
    driver&.quit
    ENV["SPECDRIVE_DIAGNOSTIC_GC"] = previous_gc
    ENV["SPECDRIVE_REUSE_WORKER"] = previous_reuse
  end
end
