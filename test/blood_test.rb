# frozen_string_literal: true

require "minitest/autorun"
require "specdrive/capybara"
require "specdrive/rails"
require "specdrive/blood/service"

class BloodTest < Minitest::Test
  Runtime = Specdrive::Blood::Runtime

  def test_separate_registration_and_explicit_bdd_selection
    assert Capybara.drivers[:specdrive_blood]
    assert Capybara.drivers[:specdrive]
    assert_equal :domstride, Specdrive::RailsSupport.driver_name(env: {})
    assert_equal :specdrive_blood, Specdrive::RailsSupport.driver_name(env: {"SPECDRIVE_DRIVER" => "specdrive_blood"})
    assert_raises(ArgumentError) { Specdrive::RailsSupport.driver_name(env: {"SPECDRIVE_DRIVER" => "missing"}) }
    assert_equal "happy-dom", Specdrive::Configuration.resolve(env: {"SPECDRIVE_ENGINE" => "happy-dom"})[:engine]
  end

  def test_pinned_optional_runtime_and_actionable_missing_binary
    packages = JSON.parse(File.read(File.join(Runtime::SOURCE, "package-lock.json"))).fetch("packages")
    assert_equal Runtime::VERSION, packages.fetch("node_modules/@context-dot-dev/blood-browser").fetch("version")
    packages.reject { |k, _| k.empty? }.each_value { |pkg| assert_match(/\Asha512-/, pkg.fetch("integrity")) }
    Dir.mktmpdir do |dir|
      Runtime.stub(:cache, dir) do
        error = assert_raises(Specdrive::Error) { Runtime.binary }
        assert_includes error.message, "setup --blood"
        assert_empty Dir.children(dir)
      end
    end
  end

  def test_owned_process_lifecycle_and_early_failure
    Dir.mktmpdir do |dir|
      bin = File.join(dir, "browser")
      File.write(bin, "#!/bin/sh\necho 'WebDriver listening on http://127.0.0.1:41321' >&2\nexec sleep 30\n")
      File.chmod(0o755, bin)
      Runtime.stub(:binary, bin) do
        service = Specdrive::Blood::Service.new
        begin
          assert_equal "http://127.0.0.1:41321", service.start
          pid = service.pid
          assert_raises(Specdrive::Error) { service.start }
          service.stop
          assert_raises(Errno::ECHILD) { Process.waitpid(pid, Process::WNOHANG) }
          File.write(bin, "#!/bin/sh\nexit 1\n")
          assert_raises(Specdrive::Error) { service.start }
          assert_nil service.pid
        ensure
          service.stop
        end
      end
    end
  end
end
