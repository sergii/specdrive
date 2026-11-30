require "minitest/autorun"
require "domstride/capybara"

class BlobURLTest < Minitest::Test
  PROFILE = "fullscreen-detection-dialogs-scroll-intent-native-form"

  def setup
    skip "Blob URL experiment requires Node/jsdom" if ENV["DOMSTRIDE_RUNTIME"] == "bun" || ENV["DOMSTRIDE_ENGINE"] == "happy-dom"
  end

  def test_blob_bytes_revocation_document_isolation_and_no_rack_fetch
    requests = []
    app = lambda do |env|
      requests << env["PATH_INFO"]
      [200, {"content-type"=>"text/html"}, ['<img id="preview"><p id="result">Pending</p>']]
    end
    Domstride::Session.open(app: app, dom_profile: PROFILE) do |page|
      page.visit("/")
      page.execute_script(<<~JS)
        const blob = new Blob([new Uint8Array([0, 255, 128, 65])], {type: "application/octet-stream"});
        window.firstURL = URL.createObjectURL(blob);
        window.secondURL = URL.createObjectURL(blob);
        document.querySelector("#preview").src = firstURL;
        (async () => {
          const response = await fetch(firstURL);
          const bytes = Array.from(new Uint8Array(await response.arrayBuffer()));
          URL.revokeObjectURL(firstURL);
          URL.revokeObjectURL(firstURL);
          const rejected = await fetch(firstURL).then(() => false, error => error.name === "TypeError");
          const second = await fetch(secondURL);
          document.querySelector("#result").textContent = JSON.stringify([bytes, response.headers.get("content-type"), rejected, second.ok]);
        })();
      JS
      assert page.wait_for_text("#result", '[[0,255,128,65],"application/octet-stream",true,true]')
      url = page.evaluate_script("secondURL")
      assert_match(/\Ablob:http:\/\/example\.test\//, url)
      refute_equal page.evaluate_script("firstURL"), url
      assert_equal page.evaluate_script("firstURL"), page.evaluate_script('document.querySelector("#preview").src')
      assert_equal ["/"], requests
      page.visit("/")
      page.execute_script(<<~JS, url)
        fetch(arguments[0]).then(() => { document.querySelector("#result").textContent = "Unexpected"; },
          () => { document.querySelector("#result").textContent = "Revoked by navigation"; });
      JS
      assert page.wait_for_text("#result", "Revoked by navigation")
      assert_equal ["/","/"], requests
    end
  end

  def test_registry_is_bounded_and_revoke_frees_capacity
    app = ->(_) { [200, {"content-type"=>"text/html"}, ["<p>Ready</p>"]] }
    Domstride::Session.open(app: app, dom_profile: PROFILE) do |page|
      page.visit("/")
      assert_equal true, page.evaluate_script(<<~JS)
        (() => {
          const urls = Array.from({length:64}, () => URL.createObjectURL(new Blob([])));
          let blocked = false;
          try { URL.createObjectURL(new Blob([])); } catch (error) { blocked = /registry limit/.test(error.message); }
          URL.revokeObjectURL(urls[0]);
          const replacement = URL.createObjectURL(new Blob([]));
          return blocked && replacement.startsWith("blob:");
        })()
      JS
      assert_equal true, page.evaluate_script(<<~JS)
        (() => {
          try { URL.createObjectURL("not a Blob"); } catch (error) { return error instanceof TypeError; }
          return false;
        })()
      JS
    end
  end
end
