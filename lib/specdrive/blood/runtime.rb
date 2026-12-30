# frozen_string_literal: true

require_relative "../../domstride/errors"
require_relative "../../domstride/runtime"
require "open3"
require "rbconfig"

module Specdrive
  module Blood
    # This cache is independent of the DOM worker. Only setup runs npm.
    module Runtime
      SOURCE = File.join(Specdrive::Runtime.source, "blood")
      FILES = %w[package.json package-lock.json].freeze
      VERSION = JSON.parse(File.read(File.join(SOURCE, FILES.first))).fetch("dependencies").fetch("@context-dot-dev/blood-browser")
      module_function

      def cache
        digest = Digest::SHA256.new
        FILES.each { |file| digest.update(File.binread(File.join(SOURCE, file))) }
        home = Configuration.env_value("DOMSTRIDE_RUNTIME_HOME") || File.join(Dir.home, ".cache", "domstride")
        File.expand_path(File.join(home, "blood", "#{RbConfig::CONFIG.fetch('arch')}-#{digest.hexdigest[0, 24]}"))
      end

      def executable(path = cache)
        File.join(path, "node_modules", ".bin", "blood-browser")
      end

      def binary
        path = executable
        return path if File.executable?(path) && File.file?(path)
        raise Error, "Blood Browser missing. Run bundle exec specdrive setup --blood"
      end

      def verify!(path)
        output, status = Open3.capture2e(executable(path), "--version")
        return if status.success? && output.lines.map(&:strip).include?("blood-browser #{VERSION}")
        raise Error, "Expected Blood Browser #{VERSION}. Check platform support and Node.js. #{output.strip[0, 500]}"
      end

      def setup!
        unless RUBY_PLATFORM.match?(/linux|darwin/)
          raise Error, "Managed Blood WebDriver requires Linux or macOS (Apple silicon)"
        end
        path = cache
        parent = File.dirname(path)
        FileUtils.mkdir_p(parent)
        File.open("#{path}.lock", File::RDWR | File::CREAT, 0o600) do |lock|
          lock.flock(File::LOCK_EX)
          if File.executable?(executable(path))
            verify!(path)
            return executable(path)
          end
          staging = Dir.mktmpdir("setup-", parent)
          begin
            FILES.each { |file| FileUtils.cp(File.join(SOURCE, file), staging) }
            ok = system("npm", "ci", "--omit=dev", "--include=optional", "--ignore-scripts",
                        "--no-audit", "--no-fund", chdir: staging)
            raise Error, "Blood Browser npm ci failed" unless ok
            verify!(staging)
            FileUtils.rm_rf(path)
            File.rename(staging, path)
          ensure
            FileUtils.rm_rf(staging)
          end
          executable(path)
        end
      end
    end
  end
end
