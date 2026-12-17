# Full original system-suite parity on disposable, pinned SQLite reference apps.
require "json"
require "fileutils"
require "digest"
require "tmpdir"

app, revision, output = ARGV
abort "Expected Campfire or Writebook test checkout" unless %w[campfire writebook].include?(app) && ENV["RAILS_ENV"] == "test"
abort "Wrong checkout" unless IO.popen(["git","rev-parse","HEAD"], &:read).strip == revision
abort "CI-only disposable checkout required" unless ENV["CI"] == "true" && File.basename(Dir.pwd) == "upstream"
output = File.expand_path(output)
FileUtils.mkdir_p(output)
paths = Dir["test/system/**/*_test.rb"].sort
abort "No original system files" if paths.empty?
digests = -> { paths.to_h { |p| [p, Digest::SHA256.file(p).hexdigest] } }
original_digests = digests.call
helper = "test/application_system_test_case.rb"
original = File.binread(helper)
importmap_path = "config/importmap.rb"
original_importmap = File.binread(importmap_path)
repair_pin = app == "campfire" && ENV["CAMPFIRE_PIN_ACTIVESTORAGE"] == "1"
abort "Unexpected Selenium driver" unless original.match?(/driven_by :selenium, using: :headless_chrome/)
result = {app: app, revision: revision, ruby: RUBY_VERSION, files: original_digests,
  baseline: "Selenium Chrome; fresh browser per test teardown workaround", candidate: "SpecDrive compatible; asset bundle",
  timing: "Single ordered full-suite process elapsed time including Rails boot; not a tuning benchmark", phases: {}}
save = -> { File.write(File.join(output,"result.json"),JSON.pretty_generate(result)) }
def run(output, label, command, env: {})
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  log = File.join(output, "#{label}.log")
  status = File.open(log,"w") do |io|
    _, s = Process.wait2(Process.spawn(env,"timeout","--kill-after=15s","900s",*command,out:io,err:[:child,:out]))
    s
  end
  content = File.read(log)
  summary = content.scan(/(\d+) runs, (\d+) assertions, (\d+) failures, (\d+) errors, (\d+) skips/).last
  puts "#{label}: #{status.exitstatus}"
  puts content.lines.filter_map { |line| line[/CAMPFIRE_(?:BROWSER|AUTH)_[A-Z_]+ .*/] }.join("\n") if label == "selenium"
  # Expose bounded error headlines even when a long suite truncates its CI tail.
  if label == "specdrive"
    puts content.lines.grep(/^(?:Specdrive::\w+|Capybara::\w+|NoMethodError|ArgumentError|Minitest::Assertion|RuntimeError|TypeError|NameError):/).map(&:strip).tally.map { |headline,count| "CANDIDATE_ERROR #{count}x #{headline[0, 500]}" }.first(40)
  end
  # Preserve scenario names and assertion context, not just the final suite tail.
  if label == "specdrive" && env["SPECDRIVE_DISCOVERY_APP"] == "campfire"
    lines = content.lines
    lines.each_with_index do |line, index|
      next unless line.match?(/\A(?:Failure|Error):\s*\z/)
      block = lines[index, 8].take_while.with_index { |entry, offset| offset == 0 || !entry.match?(/\A(?:Failure|Error):\s*\z/) }
      puts "CANDIDATE_SCENARIO " + block.map(&:strip).reject(&:empty?).join(" | ")[0, 1500]
    end
  end
  puts content.lines.last(70).join
  {exit_code: status.exitstatus || 128 + status.termsig.to_i, elapsed_seconds: Process.clock_gettime(Process::CLOCK_MONOTONIC)-started,
   summary: summary && %w[runs assertions failures errors skips].zip(summary.map(&:to_i)).to_h}
end
def passed?(p)
  s = p && p[:summary]
  p && p[:exit_code] == 0 && s && s["runs"] > 0 && s["assertions"] > 0 && s.values_at("failures","errors","skips") == [0,0,0]
end
begin
  result[:phases][:setup] = run(output,"setup",["bin/rails","db:setup"])
  save.call
  abort "Database setup failed" unless result[:phases][:setup][:exit_code] == 0
  if app == "campfire" && repair_pin
    lab = File.expand_path("campfire_editing_diagnostics.rb", __dir__)
    result[:phases][:editing_diagnostics] = run(output, "editing-diagnostics", ["ruby", lab, File.join(output, "editing-diagnostics.json")])
    save.call
  end
  if app == "campfire"
    result[:phases][:importmap_diagnostics] = run(output, "importmap-diagnostics", ["bin/rails", "runner", File.expand_path("campfire_importmap_diagnostics.rb", __dir__)])
    save.call
    if repair_pin
      abort "Unexpected existing Active Storage pin" if original_importmap.match?(/^\s*pin\s+["']@rails\/activestorage["']/)
      File.binwrite(importmap_path, original_importmap + "\n# Diagnostic experiment only\npin \"@rails/activestorage\", to: \"activestorage.esm.js\"\n")
      result[:upstream_configuration] = "temporary Active Storage ESM importmap pin, identical in both arms"
      result[:phases][:patched_importmap_diagnostics] = run(output, "patched-importmap-diagnostics", ["bin/rails", "runner", File.expand_path("campfire_importmap_diagnostics.rb", __dir__)])
      abort "Patched importmap diagnostic failed" unless result[:phases][:patched_importmap_diagnostics][:exit_code] == 0
      save.call
    end
  end
  # Snapshot the freshly initialized local SQLite database and storage once.
  # Do not repeat db:reset: the pinned apps hit schema-load FK errors.
  db = "storage/db/test.sqlite3"
  abort "Unexpected DB or storage symlink" unless File.file?(db) && File.realpath(db) == File.expand_path(db) && File.realpath("storage") == File.expand_path("storage")
  abort "Unexpected SQLite databases" unless Dir["storage/db/*.sqlite3"].sort == [db]
  require "sqlite3"
  SQLite3::Database.new(db) do |sqlite|
    abort "Initial checkpoint blocked" unless sqlite.execute("PRAGMA wal_checkpoint(TRUNCATE)").first.first == 0
    abort "Initial DB integrity failed" unless sqlite.execute("PRAGMA integrity_check") == [["ok"]]
    abort "Initial FK violation" unless sqlite.execute("PRAGMA foreign_key_check").empty?
  end
  Dir.mktmpdir("specdrive-baseline-") do |tmp|
    snapshot = File.join(tmp,"storage")
    FileUtils.cp_r("storage",snapshot)
    command = ["bin/rails","test",*paths,"--seed","12345","--verbose"]
    shim = File.expand_path("fresh_browser_reset.rb",__dir__)
    baseline_env = {"RUBYOPT"=>[ENV["RUBYOPT"],"-r#{shim}"].compact.join(" ")}
    if app == "campfire"
      baseline_env["SPECDRIVE_DISCOVERY_CHROME_SIZE"] = "1400x1400"
      baseline_env["SPECDRIVE_DISCOVERY_CHROME_RESET"] = "loopback-origin"
      result[:baseline] = "Selenium Chrome; original 1400x1400 viewport; stock reset with exact loopback origin instead of invalid wildcard CDP storage clear"
      diagnostics = File.expand_path("campfire_browser_diagnostics.rb", __dir__)
      File.binwrite(helper, original + "\nrequire #{diagnostics.inspect}\nApplicationSystemTestCase.prepend(SpecdriveCampfireBrowserDiagnostics)\n")
    end
    result[:phases][:selenium] = run(output,"selenium",command,env: baseline_env)
    File.binwrite(helper, original)
    save.call
    # The previous child process has exited. Replace storage only in the disposable checkout.
    FileUtils.rm_rf("storage")
    FileUtils.cp_r(snapshot,"storage")
    abort "DB restore mismatch" unless Digest::SHA256.file(db).hexdigest == Digest::SHA256.file(File.join(snapshot,"db/test.sqlite3")).hexdigest
    patched = original + <<~RUBY

      require "domstride/rails"
      class ApplicationSystemTestCase
        include Domstride::RailsSystemTestSupport
        driven_by :domstride
        Capybara.app_host = "http://example.test"
      end
    RUBY
    if app == "writebook" || (app == "campfire" && repair_pin)
      patched += "\nrequire #{File.expand_path("writebook_cable_server.rb", __dir__).inspect}\nSpecdriveWritebookCableServer.start!\n"
    end
    File.binwrite(helper,patched)
    candidate_env = {"DOMSTRIDE_ASSETS"=>"bundle","DOMSTRIDE_PERFORMANCE_PROFILE"=>"compatible"}
    if app == "campfire" && repair_pin
      candidate_env["SPECDRIVE_DISCOVERY_APP"] = "campfire"
      candidate_env["DOMSTRIDE_ASSET_WARNINGS"] = "direct-eval"
      candidate_env["SPECDRIVE_OBSERVER_PROFILE"] = "logical-visible-manual-resize"
      candidate_env["SPECDRIVE_FORM_PROFILE"] = "face-proxy"
      candidate_env["SPECDRIVE_INTERACTION_PROFILE"] = "focus-aware"
      candidate_env["SPECDRIVE_RANGE_GEOMETRY"] = "logical-caret"
      candidate_env["SPECDRIVE_CLIPBOARD_PROFILE"] = "synthetic-text"
      candidate_env["SPECDRIVE_MEDIA_PROFILE"] = "static-desktop-non-touch"
      candidate_env["SPECDRIVE_STORAGE_PROFILE"] = "session-origin"
      candidate_env["SPECDRIVE_IMPORT_TIMING"] = "task-boundary"
      candidate_env["SPECDRIVE_EDITOR_CHECKPOINT"] = "rack-requests"
      candidate_env["SPECDRIVE_XHR_PROFILE"] = "rack-sync-text"
      # Exercise the same Rack transport independently of the upstream suite.
      result[:phases][:sync_xhr_regression] = run(output, "sync-xhr-regression", ["ruby", "-I", File.expand_path("../../lib", __dir__), File.expand_path("../../test/sync_xhr_test.rb", __dir__)])
      result[:phases][:forms_regression] = run(output, "forms-regression", ["ruby", "-I", File.expand_path("../../lib", __dir__), File.expand_path("../../test/forms_test.rb", __dir__), "--name", "/test_focus_aware_element_enter_submits_form_and_honors_cancel|test_tab_waits_for_editor_frame_handlers_without_faking_consumption|test_editor_checkpoint_waits_for_real_input_request_and_tab_handler|test_editor_tab_waits_for_rendered_listbox_to_finish_initializing|test_editor_tab_does_not_wait_indefinitely_for_unselected_listbox/"])
      result[:phases][:import_timing_regression] = run(output, "import-timing-regression", ["ruby", "-I", File.expand_path("../../lib", __dir__), File.expand_path("../../test/assets_test.rb", __dir__), "--name", "test_computed_import_task_boundary_preserves_prior_initialization"])
      result[:phases][:range_geometry_regression] = run(output, "range-geometry-regression", ["ruby", "-I", File.expand_path("../../lib", __dir__), File.expand_path("../../test/logical_dom_test.rb", __dir__), "--name", "/test_.*range_geometry|test_logical_caret_geometry/"])
      result[:phases][:snapshot_regression] = run(output, "snapshot-regression", ["ruby", "-I", File.expand_path("../../lib", __dir__), File.expand_path("../../test/snapshot_screenshot_test.rb", __dir__)], env: {"SPECDRIVE_SCREENSHOT_CHROME"=>"/usr/bin/google-chrome"})
      save.call
      candidate_env["SPECDRIVE_DOCUMENT_PRELOAD_PROFILE"] = "push-fixture-cdp"
      candidate_env["SPECDRIVE_SCREENSHOT_PROFILE"] = "snapshot-chromium"
      candidate_env["SPECDRIVE_SCREENSHOT_CHROME"] = "/usr/bin/google-chrome"
      candidate_env["SPECDRIVE_DOM_PROFILE"] = "logical-element-scroll-smooth-intent"
      result[:candidate] = "SpecDrive compatible; asset bundle; explicit direct-eval warning allowance; patched upstream pin; real same-process Rails Action Cable async adapter; logical intersection/manual resize observers; FACE proxy, focus-aware activation, experimental logical caret geometry (synthetic text plane, not layout) and static non-touch desktop media (browser display mode; no installed PWA); logical element/window offsets and smooth scroll intent (no layout/animation); synthetic text clipboard (no OS clipboard or default paste); worker-local origin storage across document navigation (no cross-window storage events)"
    end
    if app == "writebook"
      candidate_env["SPECDRIVE_DOM_PROFILE"] = "fullscreen-detection-dialogs-scroll-intent-native-form"
      candidate_env["SPECDRIVE_FORM_PROFILE"] = "face-proxy"
      result[:candidate] = "SpecDrive compatible; asset bundle; experimental fullscreen detection, logical dialogs, scroll intent, explicit non-Turbo native form navigation and document-scoped Blob URLs (no image decoding); existing FACE proxy and real loopback Rails Action Cable async adapter"
    end
    result[:phases][:specdrive] = run(output,"specdrive",command,env: candidate_env)
    if app == "campfire" && repair_pin
      # Diagnostic runs are separate from the untouched full-suite parity gate.
      probe = File.expand_path("campfire_mention_trace.rb", __dir__)
      trace_command = ["bin/rails", "test", "test/system/composer_test.rb", "--name",
        "/test_mentioning_a_user_with_@_inserts_a_mention_attachment|test_editing_a_message_with_a_mention_keeps_the_mention/", "--seed", "12345", "--verbose"]
      trace_hook = "\nrequire #{probe.inspect}\nApplicationSystemTestCase.prepend(SpecdriveCampfireMentionTrace)\n"
      arms = [
        ["chrome", original, baseline_env],
        ["empty-layout", patched, candidate_env.merge("SPECDRIVE_RANGE_GEOMETRY" => "empty-layout")],
        ["logical-caret", patched, candidate_env]
      ]
      arms.each do |label, driver_helper, driver_env|
        FileUtils.rm_rf("storage")
        FileUtils.cp_r(snapshot,"storage")
        abort "Diagnostic DB restore mismatch" unless Digest::SHA256.file(db).hexdigest == Digest::SHA256.file(File.join(snapshot,"db/test.sqlite3")).hexdigest
        File.binwrite(helper, driver_helper + trace_hook)
        watchdog = File.join(output, "editing-watchdog-#{label}.jsonl")
        result[:phases][:"mention_trace_#{label}"] = run(output, "mention-trace-#{label}", trace_command,
          env: driver_env.merge("SPECDRIVE_MENTION_TRACE" => File.join(output, "mention-trace-#{label}.jsonl"),
            "SPECDRIVE_EDITING_WATCHDOG_FILE" => watchdog))
        if File.file?(watchdog)
          puts "EDITING_WATCHDOG #{label}:"
          puts File.readlines(watchdog).last(80)
        end
        save.call
      end
    end
  end
  a,b = result[:phases].values_at(:selenium,:specdrive)
  result[:status] = if !passed?(a)
    "selenium_baseline_failed"
  elsif !passed?(b)
    "specdrive_failed"
  elsif app == "campfire" && repair_pin && !passed?(result[:phases][:range_geometry_regression])
    "range_geometry_regression_failed"
  elsif a[:summary] != b[:summary]
    "counts_differ"
  else
    "full_system_suite_passed"
  end
  if result[:status] == "full_system_suite_passed"
    result[:status] = "patched_upstream_full_system_suite_passed" if repair_pin
    result[:speedup] = a[:elapsed_seconds]/b[:elapsed_seconds] unless repair_pin
  end
ensure
  File.binwrite(helper,original)
  File.binwrite(importmap_path, original_importmap) if repair_pin
  result[:importmap_restored] = File.binread(importmap_path) == original_importmap
  result[:original_tests_unchanged] = original_digests == digests.call && paths == Dir["test/system/**/*_test.rb"].sort
  result[:helper_restored] = File.binread(helper) == original
  save.call
  puts JSON.pretty_generate(result)
end
expected_status = repair_pin ? "patched_upstream_full_system_suite_passed" : "full_system_suite_passed"
abort "Full suite parity not verified" unless result[:status] == expected_status && result[:original_tests_unchanged] && result[:helper_restored] && result[:importmap_restored]
