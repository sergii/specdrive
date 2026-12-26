require "json"
require "fileutils"
require "open3"

app, revision, output = ARGV
abort "Usage: probe.rb APP SHA OUTPUT" unless app && revision && output
output = File.expand_path(output)
FileUtils.mkdir_p(output)
abort "Expected pinned upstream checkout" unless `git rev-parse HEAD`.strip == revision
abort "Only test environment is allowed" unless ENV["RAILS_ENV"] == "test"

paths = Dir["test/system/**/*_test.rb"].sort
abort "No original system tests found" if paths.empty?
# Prefer authentication tests, then a deterministic first file. No test filtering by expected compatibility.
selected = paths.find { |path| File.basename(path).match?(/session|sign_in|login|authentication/i) } || paths.first
sources = paths.map { |path| File.read(path) }
patterns = {
  execute_script: /\b(?:execute_script|evaluate_script)\b/,
  upload: /\battach_file\b/,
  hover: /\bhover\b/,
  keyboard: /\bsend_keys\b/,
  window: /\b(?:switch_to_window|within_window|window_opened_by)\b/,
  cable: /(?:turbo-cable-stream-source|wait_for_cable_connection)/,
  rich_text: /(?:fill_in_rich_text_area|fill_in_lexxy|fill_house_editor)/,
  geometry: /\b(?:drag_to|scroll_to|resize_to|obscured\?)\b/
}
result = { app: app, revision: revision, ruby: RUBY_VERSION, selected_test_file: selected,
  original_system_test_files: paths.size,
  source_inventory: patterns.transform_values { |pattern| sources.count { |source| source.match?(pattern) } },
  importmap: File.file?("config/importmap.rb"), phases: {} }
def save(output, result)
  File.write(File.join(output, "result.json"), JSON.pretty_generate(result))
end
save(output, result)

def run_phase(output, name, *command, env: {})
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  log = File.join(output, "#{name}.log")
  status = nil
  File.open(log, "w") do |io|
    pid = Process.spawn(env, "timeout", "--kill-after=10s", "240s", *command, out: io, err: [:child, :out])
    _, status = Process.wait2(pid)
  end
  code = status.exitstatus || 128 + status.termsig.to_i
  content = File.read(log)
  summary = content.scan(/(\d+) runs, (\d+) assertions, (\d+) failures, (\d+) errors, (\d+) skips/).last
  warn "#{name} failed:\n#{content.lines.last(35).join}" if code != 0
  { exit_code: code, elapsed_seconds: Process.clock_gettime(Process::CLOCK_MONOTONIC) - started,
    test_summary: summary && %w[runs assertions failures errors skips].zip(summary.map(&:to_i)).to_h,
    timed_out: [124, 137].include?(code), log: File.basename(log) }
end

def valid_test_run?(phase)
  s = phase[:test_summary]
  phase[:exit_code] == 0 && s && s["runs"] > 0 && s["assertions"] > 0 && s["skips"] == 0
end

result[:phases][:database_setup] = run_phase(output, "database-setup", "bin/rails", "db:setup")
# The pinned single-database SQLite apps fail db:reset after a Chrome run.
# Snapshot only the disposable CI test DB, before any tests, including WAL state.
snapshot = nil
if ENV["LAB_CANDIDATE"] == "blood" && ENV["GITHUB_ACTIONS"] == "true" &&
    %w[campfire writebook].include?(app) && result[:phases][:database_setup][:exit_code] == 0
  db = "storage/db/test.sqlite3"
  abort "Expected test DB" unless File.file?(db)
  snapshot = File.join(ENV.fetch("RUNNER_TEMP"), "baseline.sqlite3")
  abort "Snapshot failed" unless system("sqlite3", db, ".backup '#{snapshot}'")
  result[:reset_method] = "sqlite_snapshot"
end
reset_command = snapshot ? ["sqlite3", db, ".restore '#{snapshot}'"] : ["bin/rails", "db:reset"]
save(output, result)
if result[:phases][:database_setup][:exit_code] != 0
  result[:status] = "setup_blocked"
else
  result[:phases][:browser] = run_phase(output, "browser", "bin/rails", "test", selected, "--seed", "12345")
  save(output, result)
  original_browser = result[:phases][:browser]
  log = File.read(File.join(output, original_browser.fetch(:log)))
  # Retry only the observed Chrome/Capybara teardown incompatibility. Retain the first run.
  if !valid_test_run?(original_browser) && log.include?("invalid argument: * is not a valid URL") &&
      log.include?("ChromeDriver#reset!")
    result[:phases][:browser_retry_reset] = run_phase(output, "browser-retry-reset", *reset_command)
    if result[:phases][:browser_retry_reset][:exit_code] == 0
      shim = File.expand_path("fresh_browser_reset.rb", __dir__)
      result[:phases][:browser_retry] = run_phase(output, "browser-retry", "bin/rails", "test", selected, "--seed", "12345",
        env: { "RUBYOPT" => [ENV["RUBYOPT"], "-r#{shim}"].compact.join(" ") })
    end
    save(output, result)
  end
  baseline = valid_test_run?(original_browser) ? original_browser : result[:phases][:browser_retry]
  result[:baseline_mode] = baseline.equal?(original_browser) ? "original" : "fresh_browser_per_test_retry" if baseline
  if !baseline || !valid_test_run?(baseline)
    result[:status] = "browser_baseline_blocked"
  else
    result[:phases][:database_reset] = run_phase(output, "database-reset", *reset_command)
    save(output, result)
    if result[:phases][:database_reset][:exit_code] != 0
      result[:status] = "database_reset_blocked"
    else
      helper = "test/application_system_test_case.rb"
      original = File.read(helper)
      begin
        # Preserve upstream tests, fixtures and helpers. Replace only driver selection.
        driver = ENV["LAB_CANDIDATE"] == "blood" ? :blood : :domstride
        File.open(helper, "a") do |file|
          file.puts
          if driver == :blood
            file.puts File.read(File.join(__dir__, "blood_driver.rb"))
            next
          end
          file.puts <<~RUBY
            require "domstride/rails"
            class ApplicationSystemTestCase
              include Domstride::RailsSystemTestSupport
              driven_by :domstride
              Capybara.app_host = "http://example.test"
            end
          RUBY
        end
        env = driver == :blood ? {} : { "DOMSTRIDE_ASSETS" => "bundle" }
        env["RUBYOPT"] = [ENV["RUBYOPT"], "-r#{shim}"].compact.join(" ") if driver == :blood && shim
        result[:phases][driver] = run_phase(output, driver.to_s, "bin/rails", "test", selected, "--seed", "12345", env: env)
      ensure
        File.write(helper, original)
      end
      reference = baseline[:test_summary]
      candidate = result[:phases][driver]
      if valid_test_run?(candidate) && candidate[:test_summary]["runs"] == reference["runs"] && candidate[:test_summary]["assertions"] == reference["assertions"]
        result[:status] = "selected_file_passed"
      else
        result[:status] = "candidate_blocked_or_different"
      end
    end
  end
end
save(output, result)
puts JSON.pretty_generate(result)
# A discovery run is not a compatibility pass. Preserve failure evidence as artifacts.
