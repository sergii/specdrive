# Candidate-only test server. Keep real Rails authentication and channels.
require "puma"
require "puma/server"

module SpecdriveWritebookCableServer
  def self.start!
    raise "Test environment required" unless Rails.env.test?
    raise "Parallel workers must be 1" unless ENV["PARALLEL_WORKERS"] == "1"
    cable = ActionCable.server
    cable.config.cable = { "adapter" => "async" }
    cable.config.allowed_request_origins = Array(cable.config.allowed_request_origins) | ["http://example.test"]
    server = Puma::Server.new(Rails.application)
    server.add_tcp_listener("127.0.0.1", 0)
    server.run
    ENV["SPECDRIVE_WEBSOCKET_URL"] = "ws://127.0.0.1:#{server.connected_ports.first}/cable"
    ENV["SPECDRIVE_WEBSOCKET_COOKIE_NAMES"] = "session_token"
    ENV["SPECDRIVE_WEBSOCKET_PATH_MODE"] = "exact"
    Minitest.after_run do
      begin
        Capybara.reset_sessions!
        cable.restart
        cable.event_loop.stop
      ensure
        server.stop(true)
      end
    end
  end
end
