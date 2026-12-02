require "minitest/autorun"
require "domstride"

class SyncXHRTest < Minitest::Test
  def test_sync_multipart_uses_real_rack_session
    skip "Sync XHR requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
    require "rack"
    app = lambda do |env|
      request = Rack::Request.new(env)
      if request.post?
        # Force the reply pipe to remain empty while the worker awaits Rack.
        sleep 0.15
        valid = request.cookies["identity"] == "alice" && request.params.dig("message", "body") == "hello"
        [valid ? 201 : 403, {"content-type" => "text/plain"}, [valid ? "created" + ("x" * 131072) : "denied"]]
      else
        [200, {"content-type" => "text/html", "set-cookie" => "identity=alice; Path=/; HttpOnly"}, ["<p>ready</p>"]]
      end
    end
    Specdrive::Session.open(app: app, xhr_profile: "rack-sync-text") do |page|
      page.visit("/")
      assert_equal [201, "created" + ("x" * 131072), 4], page.evaluate_script(<<~JS)
        (() => {
          // An earlier async request must not prevent a serialized sync request.
          window.priorStatus = null;
          fetch("/prior").then(response => { window.priorStatus = response.status; });
          const xhr = new XMLHttpRequest();
          xhr.open("POST", "/messages", false);
          const fd = new FormData();
          fd.append("message[body]", "hello");
          xhr.send(fd);
          return [xhr.status, xhr.responseText, xhr.readyState];
        })()
      JS
      deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 2
      until (status = page.evaluate_script("window.priorStatus")) || Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
        sleep 0.01
      end
      assert_equal 200, status
      assert_raises(Specdrive::JavaScriptError) do
        page.evaluate_script('(() => { const x = new XMLHttpRequest(); x.open("GET", "https://external.test/", false); })()')
      end
    end
  end
end
