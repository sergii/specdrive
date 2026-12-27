require "benchmark"
require "json"
require_relative "../capybara_scenario"
require_relative "wait_page"
require_relative "static"

$stdout.sync = true
Capybara.server = :puma, { Silent: true }
server = Capybara::Server.new(Rails.application).boot
origin = "http://#{server.host}:#{server.port}"

class RailsTiming
  def initialize
    @lock = Mutex.new
    @totals = Hash.new(0)
    %w[process_action.action_controller sql.active_record].each do |name|
      ActiveSupport::Notifications.monotonic_subscribe(name) do |_, start, finish, _, payload|
        next if payload[:cached] || payload[:name] == "SCHEMA"
        kind = name.start_with?("sql") ? "sql" : "controller"
        @lock.synchronize do
          @totals[kind] += (finish - start) * 1000
          @totals["#{kind}_count"] += 1
          @totals["action_#{payload[:action]}"] += (finish - start) * 1000 if kind == "controller"
        end
      end
    end
  end

  def reset = @lock.synchronize { @totals.clear }
  def snapshot = @lock.synchronize { @totals.dup }
end

def check_rows(expected)
  model = ExpenseReference::Expense
  raise "Persistence mismatch" unless model.count == expected &&
    model.where(description: "Lunch", amount: 25, user_id: 1).count == expected
end

def measure(label, origin, timing, round)
  engine, strategy = label.split("/")
  page = engine == "capybara" ? CapybaraWait.new(strategy) : ProtocolWait.new(engine, origin, strategy)
  initial = ExpenseReference::Expense.count
  CapybaraExpenseScenario.run(page)
  check_rows(initial + 1)
  page.reset
  timing.reset
  ms = Benchmark.realtime { 5.times { CapybaraExpenseScenario.run(page) } } * 1000
  metrics = page.stats.merge(timing.snapshot)
  check_rows(initial + 6)
  metrics[:total] = ms
  metrics[:actions_and_other] = ms - metrics.values_at(:navigation, :checks, :queries).sum
  row = metrics.transform_values { |v| (v / 5.0).round(4) }
  puts JSON.generate(mode: label, round: round, persisted: true, **row)
  row
ensure
  page&.close
end

timing = RailsTiming.new
modes = %w[wd_js/10ms batch/observer capybara/default wd_js/1ms batch/10ms capybara/observer wd_js/observer batch/1ms wd_js/hybrid batch/hybrid]
samples = Hash.new { |h, k| h[k] = [] }
failures = []
modes.length.times do |round|
  modes.rotate(round).each do |mode|
    next if failures.include?(mode)
    begin
      samples[mode] << measure(mode, origin, timing, round)
    rescue StandardError => e
      warn "#{mode}: #{e.full_message.lines.first(10).join}"
      failures << mode
    end
  end
end
samples.each do |mode, rows|
  keys = %i[total navigation checks queries actions_and_other sleep_ms retries commands] +
    %w[ready changed controller controller_count sql sql_count]
  values = keys.to_h { |k| [k, median(rows.map { |r| r.fetch(k, 0) })] }
  puts JSON.generate(summary: mode, rounds: rows.size, **values)
end
static_controls(origin)
abort "Incomplete modes: #{failures.join(', ')}" unless failures.empty?
