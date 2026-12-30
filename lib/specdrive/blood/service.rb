# frozen_string_literal: true

require_relative "runtime"
require "timeout"

module Specdrive
  module Blood
    class Service
      attr_reader :pid

      def start
        raise Error, "Blood WebDriver already started" if @pid
        executable = Runtime.binary
        @owner = Process.pid
        reader, writer = IO.pipe
        begin
          @pid = Process.spawn(executable, "serve", "--webdriver", "--host=127.0.0.1", "--port=0",
                               in: File::NULL, out: writer, err: writer, pgroup: true)
          writer.close
          # The OS assigns the port. Never connect to a pre-existing listener.
          url = Timeout.timeout(10, Error, "Blood WebDriver startup timed out") do
            reader.each_line do |line|
              match = /\AWebDriver listening on (http:\/\/127\.0\.0\.1:\d+)\z/.match(line.strip)
              break match[1] if match
            end
          end
          raise Error, "Blood WebDriver exited before startup. Run bundle exec specdrive doctor --blood" unless url.is_a?(String)
          @drain = Thread.new { IO.copy_stream(reader, File::NULL) }
          @reader = reader
          url
        ensure
          writer.close
          unless @reader
            reader.close
            stop
          end
        end
      end

      def owned?
        @owner == Process.pid
      end

      def stop
        return unless @pid && owned?
        begin
          Process.kill("TERM", -@pid)
          deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + 2
          loop do
            break if Process.waitpid(@pid, Process::WNOHANG)
            if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
              Process.kill("KILL", -@pid)
              Process.waitpid(@pid)
              break
            end
            sleep 0.01
          end
        rescue Errno::ESRCH
          Process.waitpid(@pid, Process::WNOHANG)
        rescue Errno::ECHILD
          # A process supervisor may have reaped the child already.
        ensure
          @drain&.join(0.5)
          @reader&.close
          @pid = @reader = @drain = nil
        end
      end
    end
  end
end
