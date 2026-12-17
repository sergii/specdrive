require "minitest/autorun"
require "domstride/capybara"
require "rack"
require "cgi"

class NativeFormNavigationTest < Minitest::Test
  PROFILE = "fullscreen-detection-dialogs-scroll-intent-native-form"

  def setup
    skip "Native form experiment requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
  end

  def test_validation_cancellation_submitter_direct_response_and_stale_handle
    requests = []
    html = <<~HTML
      <form data-turbo="false" method="post" action="/wrong">
        <input name="title" id="title" required>
        <input type="hidden" name="_method" value="patch">
        <button id="save" name="intent" value="save" formaction="/save">Save</button>
      </form>
      <script>
        window.cancelNext = true;
        window.addEventListener("submit", e => {
          if (window.cancelNext) { window.cancelNext = false; e.preventDefault(); }
        });
      </script>
    HTML
    app = lambda do |env|
      req = Rack::Request.new(env)
      if req.path_info == "/"
        [200, {"content-type"=>"text/html", "set-cookie"=>"session=abc; path=/"}, [html]]
      else
        requests << [req.request_method, req.path_info, req.POST, req.cookies["session"]]
        [200, {"content-type"=>"text/html"}, ['<p id="result">Saved</p><script>document.querySelector("#result").textContent += " by script"</script>']]
      end
    end
    driver = Domstride::CapybaraAdapter::Driver.new(app, dom_profile: PROFILE)
    begin
      driver.visit("/")
      button = driver.find_css("#save").first
      button.click
      assert_empty requests
      driver.find_css("#title").first.set("A & B")
      button.click
      assert_empty requests
      button.click
      assert_equal [["POST", "/save", {"title"=>"A & B", "_method"=>"patch", "intent"=>"save"}, "abc"]], requests
      assert_equal "http://example.test/save", driver.current_url
      assert_equal "Saved by script", driver.find_css("#result").first.all_text
      assert_raises(Domstride::CapybaraAdapter::StaleElement) { button.all_text }
    ensure
      driver.quit
    end
  end

  def test_get_query_and_post_redirect
    requests = []
    app = lambda do |env|
      req = Rack::Request.new(env)
      requests << [req.request_method, req.path_info, req.query_string]
      case req.path_info
      when "/"
        [200, {"content-type"=>"text/html"}, ['<form data-turbo="false" action="/search?old=1"><input name="q" value="a b"><button id="search">Search</button></form>']]
      when "/search"
        [200, {"content-type"=>"text/html"}, ['<form data-turbo="false" method="post" action="/submit"><button id="submit">Submit</button></form>']]
      when "/submit"
        [303, {"location"=>"/done", "content-type"=>"text/html"}, [""]]
      else
        [200, {"content-type"=>"text/html"}, ['<p id="done">Done</p>']]
      end
    end
    Domstride::Session.open(app: app, dom_profile: PROFILE) do |page|
      page.visit("/")
      page.click("#search")
      assert_equal "http://example.test/search?q=a+b", page.evaluate_script("location.href")
      page.click("#submit")
      assert_equal "Done", page.text("#done")
      assert_equal [["GET","/",""],["GET","/search","q=a+b"],["POST","/submit",""],["GET","/done",""]], requests
    end
  end

  def test_intercepted_non_native_form_does_not_duplicate_fetch
    requests = []
    app = lambda do |env|
      req = Rack::Request.new(env)
      if req.path_info == "/"
        [200, {"content-type"=>"text/html"}, [<<~HTML]]
          <form method="post" action="/save"><button id="save">Save</button></form><p id="result">Pending</p>
          <script>
            document.addEventListener("submit", async e => {
              e.preventDefault();
              await fetch("/save", {method: "POST"});
              document.querySelector("#result").textContent = "Saved";
            });
          </script>
        HTML
      else
        requests << req.request_method
        [200, {"content-type"=>"text/plain"}, ["ok"]]
      end
    end
    Domstride::Session.open(app: app, dom_profile: PROFILE) do |page|
      page.visit("/")
      page.click("#save")
      assert page.wait_for_text("#result", "Saved")
      assert_equal ["POST"], requests
      assert_equal "http://example.test/", page.evaluate_script("location.href")
    end
  end

  def test_unsupported_target_fails_without_request
    requests = []
    app = lambda do |env|
      requests << env["PATH_INFO"]
      [200, {"content-type"=>"text/html"}, ['<form data-turbo="false" action="/save" target="_blank"><button id="save">Save</button></form>']]
    end
    Domstride::Session.open(app: app, dom_profile: PROFILE) do |page|
      page.visit("/")
      error = assert_raises(Domstride::Error) { page.click("#save") }
      assert_match(/UNSUPPORTED_NATIVE_FORM_OPTIONS/, error.message)
      assert_equal ["/"], requests
    end
  end
end
