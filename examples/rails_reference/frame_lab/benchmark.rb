require_relative "fixture"

$stdout.sync = true
Capybara.server = :puma, { Silent: true }

def trial(engine, mode, fixture, origin, round, n)
  page = FramePage.new(origin, mode, engine)
  model = ExpenseReference::Expense
  before = model.count
  page.scenario
  start_hits = fixture.hits
  page.reset
  traces = []
  ms = Benchmark.realtime { n.times { traces << page.scenario } } * 1000 / n
  unless model.count == before + n + 1 &&
      model.where(user_id: 1, description: "Lunch", amount: 25).count == model.count
    raise "Unexpected persisted rows"
  end
  row = { engine: engine, mode: mode, round: round, n: n, ms: ms.round(3),
          navigation: (page.stats[:navigation] / n).round(3),
          asset_hits: fixture.hits - start_hits, persisted: true, traces: traces }
  puts JSON.generate(row)
  row
ensure
  page&.close
end

modes = %w[normal fast lifecycle external combined]
servers = modes.to_h do |mode|
  app = FrameFixture.new(mode)
  server = Capybara::Server.new(app).boot
  [mode, [app, "http://#{server.host}:#{server.port}"]]
end
failed = []
%w[blood chrome].each do |engine|
  groups = Hash.new { |h, k| h[k] = [] }
  variants = engine == "blood" ? modes : %w[normal fast]
  variants.size.times do |round|
    variants.rotate(round).each do |mode|
      next if failed.include?([engine, mode])
      begin
        groups[mode] << trial(engine, mode, *servers.fetch(mode), round, engine == "blood" ? 5 : 3)
      rescue StandardError => e
        warn "FAILED #{engine}/#{mode}: #{e.full_message.lines.first(10).join}"
        failed << [engine, mode]
      end
    end
  end
  groups.each do |mode, rows|
    next if rows.empty?
    stats = %i[ms navigation].to_h do |key|
      values = rows.map { |r| r.fetch(key) }.sort
      [key, ((values[(values.size - 1) / 2] + values[values.size / 2]) / 2.0).round(3)]
    end
    puts JSON.generate(summary: engine, mode: mode, rounds: rows.size, **stats,
      hits: rows.sum { |r| r[:asset_hits] }, traces: rows.flat_map { |r| r[:traces] }.uniq.size)
  end
end
abort "Incomplete variants #{failed.inspect}" unless failed.empty?
