require "minitest/autorun"
require "domstride"
require "open3"
require "rbconfig"

class RuntimeSetupTest < Minitest::Test
  def test_runtime_manifest_and_lock_match
    source = Specdrive::Runtime.source
    manifest = JSON.parse(File.read(File.join(source, "package.json")))
    lock = JSON.parse(File.read(File.join(source, "package-lock.json")))
    assert_equal 3, lock.fetch("lockfileVersion")
    assert_equal manifest.fetch("dependencies"), lock.fetch("packages").fetch("").fetch("dependencies")
    lock.fetch("packages").each do |path, entry|
      next if path.empty?
      assert_match %r{\Ahttps://registry\.npmjs\.org/}, entry.fetch("resolved")
      assert_match /\Asha(?:512|1)-/, entry.fetch("integrity")
    end
    assert_includes Specdrive::Runtime::FILES, "package-lock.json"
  end

  def test_failed_ci_never_falls_back_or_marks_cache_ready
    Dir.mktmpdir do |directory|
      bin = File.join(directory, "bin")
      FileUtils.mkdir_p(bin)
      trace = File.join(directory, "npm-args")
      fake = File.join(bin, "npm")
      File.write(fake, "#!/bin/sh\nprintf '%s\\n' \"$@\" >> \"$SPECDRIVE_TEST_TRACE\"\nexit 1\n")
      File.chmod(0o755, fake)
      home = File.join(directory, "runtime")
      env = {
        "PATH" => [bin, ENV.fetch("PATH")].join(File::PATH_SEPARATOR),
        "SPECDRIVE_RUNTIME_HOME" => home,
        "SPECDRIVE_TEST_TRACE" => trace
      }
      lib = File.expand_path("../lib", __dir__)
      output, status = Open3.capture2e(env, RbConfig.ruby, "-I", lib, "-rdomstride", "-e",
        "Specdrive::Runtime.setup!")
      refute status.success?
      assert_includes output, "npm ci failed"
      assert_equal %w[ci --omit=dev --ignore-scripts --no-audit --no-fund], File.readlines(trace, chomp: true)
      assert_empty Dir.glob(File.join(home, "**", ".ready"), File::FNM_DOTMATCH)
      assert_empty Dir.glob(File.join(home, "setup-*"))
    end
  end
end
