def median(values)
  a = values.sort
  ((a[(a.size - 1) / 2] + a[a.size / 2]) / 2.0).round(3)
end

def static_controls(origin)
  # Serve identical Rails markup with and without the inline reference bundle.
  html = Net::HTTP.get(URI(origin + "/"))
  plain = html.sub(/<script data-domstride-cache="bundle">.*?<\/script>/m, "")
  raise "Missing reference bundle" if plain == html
  app = lambda do |env|
    body = env["PATH_INFO"] == "/bundle" ? html : plain
    [200, { "content-type" => "text/html; charset=utf-8", "cache-control" => "no-store" }, [body]]
  end
  server = Capybara::Server.new(app).boot
  base = "http://#{server.host}:#{server.port}"
  client = WebDriverHttp.new
  samples = Hash.new { |h, k| h[k] = [] }
  13.times do |round|
    %w[plain bundle rails].rotate(round).each do |kind|
      url = kind == "rails" ? origin + "/" : base + "/" + kind
      elapsed = Benchmark.realtime { client.visit(url) } * 1000
      raise "Unexpected document" unless client.evaluate("document.title") == "Expense Lab"
      samples[kind] << elapsed unless round.zero?
    end
  end

  client.visit(base + "/bundle")
  raise "Stimulus unavailable" unless client.command("/execute/async", script: WaitProbe::SCRIPT,
    args: ["#expense[data-ready=true] #total", "0", 3000]) == "ready" ||
    client.evaluate("document.querySelector('#expense').dataset.ready") == "true"

  # Compare matched style writes with and without forced geometry reads.
  # Timings include one WebDriver round trip per 100 operations.
  ops = {
    write: "el.style.width = (130 + i % 2) + 'px';",
    geometry: "el.style.width = (130 + i % 2) + 'px'; sum += el.getBoundingClientRect().width;",
    stimulus: "el.click();"
  }
  13.times do |round|
    ops.keys.rotate(round).each do |key|
      value = nil
      elapsed = Benchmark.realtime do
        value = client.evaluate(<<~JS)
          (() => {
            const el = document.querySelector('#add');
            const total = document.querySelector('#total');
            const before = Number(total.textContent);
            let sum = 0;
            for (let i = 0; i < 100; i++) { #{ops.fetch(key)} }
            return [sum, Number(total.textContent) - before];
          })()
        JS
      end
      raise "Missing geometry" if key == :geometry && value.first <= 0
      raise "Lost Stimulus actions" if key == :stimulus && value.last != 2500
      samples[key] << elapsed * 1000 unless round.zero?
    end
  end
  samples.each { |key, values| puts JSON.generate(control: key, median_ms: median(values), samples_ms: values) }
ensure
  client&.close
end
