require_relative "namespace"
require "capybara"
require "base64"
require "securerandom"
require "mini_mime"
require_relative "../domstride"

module Specdrive
  module CapybaraAdapter
    class StaleElement < Specdrive::Error; end

    # Narrow CDP spelling adapter for existing tests that register document fixtures.
    # This is not a Chrome debugging session or a general CDP implementation.
    class DocumentPreload
      def initialize(driver)
        @driver = driver
      end

      def execute_cdp(method, **params)
        case method
        when "Page.addScriptToEvaluateOnNewDocument"
          raise ArgumentError, "Expected source" unless params.keys == [:source] && params[:source].is_a?(String)
          {"identifier" => @driver.add_document_preload(params[:source])}
        when "Page.removeScriptToEvaluateOnNewDocument"
          raise ArgumentError, "Expected identifier" unless params.keys == [:identifier] && params[:identifier].is_a?(String)
          @driver.remove_document_preload(params[:identifier])
          {}
        else
          raise ::Capybara::NotSupportedByDriverError, "Unsupported document preload command: #{method}"
        end
      end
    end

    class Driver < ::Capybara::Driver::Base
      def initialize(app, performance_profile: nil, reuse_worker: nil, **options)
        @app = app
        @generation = 0
        @document_preloads = {}
        @settings = Configuration.resolve(performance_profile: performance_profile, **options)
        name = performance_profile || Configuration.env_value("DOMSTRIDE_PERFORMANCE_PROFILE")
        if name.to_s == "deterministic" && @settings[:clock] == "virtual"
          raise ArgumentError, "Deterministic profile requires the native DSL; Capybara virtual retries are not supported"
        end
        @query_prefetch = @settings[:query_prefetch]
        @reuse_worker_mode = normalize_reuse_mode(reuse_worker.nil? ? Configuration.env_value("DOMSTRIDE_REUSE_WORKER") : reuse_worker)
        if @reuse_worker_mode == true && !reuse_compatible?
          raise ArgumentError, "Persistent worker requires Node/jsdom, real clock, no websocket and no recording"
        end
        @worker_reusable = false
        @mounted = false
        @owner_pid = Process.pid
      end

      attr_reader :generation

      def normalize_reuse_mode(value)
        case value
        when nil, :auto, "auto" then :auto
        when true, "1" then true
        when false, "0" then false
        else raise ArgumentError, "reuse_worker must be :auto, true or false (ENV: auto, 1 or 0)"
        end
      end

      def reuse_compatible?
        @settings[:runtime] == "node" && %w[jsdom jsdom31].include?(@settings[:engine]) &&
          @settings[:clock] == "real" && !@settings[:websocket_url] &&
          Configuration.env_value("DOMSTRIDE_RECORD_DIR").to_s.empty?
      end

      def reuse_allowed?
        compatible = reuse_compatible? && !Specdrive::ReportCase.current
        if @reuse_worker_mode == true && !compatible
          raise ArgumentError, "Persistent worker requires Node/jsdom, real clock, no websocket and no recording"
        end
        @reuse_worker_mode != false && compatible
      end
      private :normalize_reuse_mode, :reuse_compatible?, :reuse_allowed?

      def worker
        if Process.pid != @owner_pid
          raise Specdrive::Error, "Cannot use an inherited live worker after fork; create a new driver in the child" if @worker
          @owner_pid = Process.pid
          @exit_cleanup_registered = false
        end
        reusable = reuse_allowed?
        if @worker && @worker_reusable && !reusable
          # Recording may begin after the driver was initialized, but never
          # silently replace the active document in the middle of a test.
          raise Specdrive::Error, "Reset the active session before starting recording" if @mounted
          pending_step = @recording_step
          close_worker
          @recording_step = pending_step
        end
        if !@worker
          @worker = Specdrive::Session.new(app: @app, **@settings)
          @document_preloads.each do |identifier, source|
            @worker.dom_command("preload_add", identifier: identifier, source: source)
          end
          @worker.recording_step = @recording_step
          @worker_reusable = reusable
          if reusable && !@exit_cleanup_registered
            @exit_cleanup_registered = true
            owner_pid = Process.pid
            at_exit { quit if Process.pid == owner_pid }
          end
        end
        @worker
      end

      def recording_step=(sequence)
        @recording_step = sequence
        @worker.recording_step = sequence if @worker
      end

      # Explicit visual evidence from a detached DOM snapshot, not a live browser.
      def save_screenshot(path, **options)
        return super unless @settings[:screenshot_profile] == "snapshot-chromium"
        raise ::Capybara::NotSupportedByDriverError, "Unsupported screenshot options" unless (options.keys - [:full]).empty? && [nil, true, false].include?(options[:full])
        result = command("snapshot_screenshot", full: options[:full] == true)
        bytes = Base64.strict_decode64(result.fetch("png"))
        raise Specdrive::Error, "Invalid PNG evidence" unless bytes.start_with?("\x89PNG\r\n\x1a\n".b)
        File.binwrite(path, bytes)
        File.write("#{path}.snapshot.json", JSON.pretty_generate(result.reject { |key, _| key == "png" }))
        path
      end

      def add_document_preload(source)
        raise ArgumentError, "Document preload limit exceeded" if source.bytesize > 65536 || @document_preloads.size >= 8
        identifier = SecureRandom.uuid
        @worker&.dom_command("preload_add", identifier: identifier, source: source)
        @document_preloads[identifier] = source
        identifier
      end

      def remove_document_preload(identifier)
        unless @document_preloads.key?(identifier)
          raise ::Capybara::NotSupportedByDriverError, "UNSUPPORTED_DOCUMENT_PRELOAD_IDENTIFIER"
        end
        @worker&.dom_command("preload_remove", identifier: identifier)
        @document_preloads.delete(identifier)
      end

      def browser
        raise ::Capybara::NotSupportedByDriverError, "No browser debugging session" unless @settings[:document_preload_profile] == "push-fixture-cdp"
        DocumentPreload.new(self)
      end

      def visit(path)
        worker.visit(path).tap { @mounted = true }
      end

      def current_url
        @worker && (!@worker_reusable || @mounted) ? command("current_url") : "about:blank"
      end

      def html
        @worker && (!@worker_reusable || @mounted) ? command("html") : ""
      end

      def refresh
        visit(current_url)
      end

      def find_css(query, **hints)
        find_nodes("css", query, **hints)
      end

      def find_xpath(query, **hints)
        find_nodes("xpath", query, **hints)
      end

      def find_nodes(kind, query, root: nil, **hints)
        if @query_prefetch
          rows = command("find_handles", kind_of_query: kind, query: query, root: root,
                         prefetch: true, uses_visibility: hints[:uses_visibility] == true)
          rows.map do |row|
            cache = { tag_name: row.fetch("tag_name") }
            cache[:visible] = row.fetch("visible") if row.key?("visible")
            Node.new(self, row.fetch("id"), cache)
          end
        else
          command("find_handles", kind_of_query: kind, query: query, root: root).map { |id| Node.new(self, id) }
        end
      end

      def command(name, **args)
        worker.dom_command(name, **args)
      rescue Specdrive::Error => e
        raise StaleElement, e.message if e.message == "STALE_ELEMENT"
        raise ::Capybara::NotSupportedByDriverError, e.message if e.message.start_with?("UNSUPPORTED_")
        raise
      end

      def send_keys(*keys)
        command("send_keys", keys: Node.encode_keys(keys, focus_aware: @settings[:interaction_profile] == "focus-aware"))
      end

      def accept_modal(type, **options, &block)
        handle_confirm(type, true, **options, &block)
      end

      def dismiss_modal(type, **options, &block)
        handle_confirm(type, false, **options, &block)
      end

      # A decision is armed before the triggering action, since a DOM confirm
      # call is synchronous and cannot pause for an interactive browser dialog.
      def handle_confirm(type, accept, text: nil, wait: nil, **options)
        unless type.to_sym == :confirm && (text.nil? || text.is_a?(String)) && options.empty?
          raise ::Capybara::NotSupportedByDriverError, "Only confirm dialogs with optional string text are supported"
        end
        command("confirm_arm", accept: accept, text: text)
        begin
          yield
          deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + (wait || ::Capybara.default_max_wait_time)
          loop do
            result = command("confirm_result")
            if result
              raise ::Capybara::ModalNotFound, "Confirmation text did not match" unless result.fetch("matched")
              return result.fetch("text")
            end
            break if Process.clock_gettime(Process::CLOCK_MONOTONIC) >= deadline
            sleep 0.01
          end
          raise ::Capybara::ModalNotFound, "No confirmation appeared"
        ensure
          original_error = $!
          begin
            command("confirm_clear")
          rescue StandardError
            raise unless original_error
          end
        end
      end
      private :handle_confirm

      def execute_script(script, *args)
        command("execute_script", script: script, arguments: script_arguments(args))
        nil
      end

      def evaluate_script(script, *args)
        command("evaluate_script", script: script, arguments: script_arguments(args))
      end

      def script_arguments(args)
        args.map do |arg|
          if arg.is_a?(Node)
            raise ArgumentError, "Element belongs to another driver" unless arg.driver.equal?(self)
            arg.ensure_current_generation!
            { kind: "element", handle: arg.native }
          else
            { kind: "json", value: Specdrive::Session.json_script_argument(normalize_script_hash_keys(arg)) }
          end
        end
      end

      # Capybara passes symbol-keyed option hashes to execute_script (e.g. attach_file).
      # Normalize only string and symbol keys; reject collisions rather than losing data.
      def normalize_script_hash_keys(value)
        case value
        when Array
          value.map { |item| normalize_script_hash_keys(item) }
        when Hash
          value.each_with_object({}) do |(key, item), result|
            raise ArgumentError, "Script argument keys must be strings or symbols" unless key.is_a?(String) || key.is_a?(Symbol)
            key = key.to_s
            raise ArgumentError, "Duplicate script argument key: #{key}" if result.key?(key)
            result[key] = normalize_script_hash_keys(item)
          end
        else
          value
        end
      end
      private :normalize_script_hash_keys

      def diagnostics
        {
          version: Specdrive::VERSION,
          engine: @settings[:engine],
          runtime: @settings[:runtime],
          clock: @settings[:clock],
          settling: @settings[:settling],
          assets: @settings[:assets],
          bundle_cache: @settings[:bundle_cache],
          query_prefetch: @settings[:query_prefetch],
          websocket_enabled: !@settings[:websocket_url].nil?,
          worker_started: !@worker.nil?,
          reuse_worker_mode: @reuse_worker_mode,
          worker_reusable: @worker_reusable,
          worker_pid: @worker&.worker_pid,
          profile: @worker && @settings[:profile] ? @worker.profile : nil
        }
      end

      # One document only. No additional browser windows or tabs.
      def current_window_handle = "domstride-main"
      def window_handles = [current_window_handle]

      def switch_to_window(handle)
        raise ::Capybara::WindowError, "Unknown window" unless handle == current_window_handle
      end

      def wait? = true
      def needs_server? = false
      def invalid_element_errors = [StaleElement]

      def reset!
        raise Specdrive::Error, "Cannot reset an inherited live worker after fork" if @worker && Process.pid != @owner_pid
        return close_worker unless @worker_reusable
        begin
          @worker&.reset_document!
        rescue StandardError
          close_worker
          raise
        ensure
          @mounted = false
          @recording_step = nil
          @generation += 1
        end
      end

      def quit
        close_worker
      ensure
        @document_preloads.clear
      end

      def close_worker
        raise Specdrive::Error, "Cannot quit an inherited live worker after fork" if @worker && Process.pid != @owner_pid
        begin
          @worker&.close
        ensure
          @worker = nil
          @worker_reusable = false
          @mounted = false
          @recording_step = nil
          @generation += 1
        end
      end
    end

    class Node < ::Capybara::Driver::Node
      def initialize(driver, native, initial_cache = {})
        super
        @generation = driver.generation
      end

      attr_reader :generation

      def ensure_current_generation!
        raise StaleElement, "STALE_ELEMENT" unless generation == driver.generation
      end

      def operation(name, **args)
        ensure_current_generation!
        driver.command("node_action", handle: native, operation: name, **args)
      end

      def all_text = operation("all_text")
      def visible_text = operation("visible_text")
      def [](name) = operation("attribute", name: name)
      def value = operation("value")
      def tag_name = operation("tag_name")
      def visible? = operation("visible")
      def disabled? = operation("disabled")
      def checked? = operation("checked")
      def selected? = operation("selected")

      def obscured?
        raise ::Capybara::NotSupportedByDriverError, "No layout or hit testing"
      end

      def set(value, **options)
        raise ::Capybara::NotSupportedByDriverError, "Input options" unless options.empty?
        if tag_name == "input" && self["type"] == "file"
          return attach_files(value)
        end
        operation("set", value: value)
      end

      def select_option = operation("select_option")
      def unselect_option = operation("unselect_option")

      KEY_NAMES = {
        backspace: "Backspace", delete: "Delete", left: "ArrowLeft", right: "ArrowRight",
        arrow_left: "ArrowLeft", arrow_right: "ArrowRight",
        home: "Home", end: "End", enter: "Enter", return: "Enter", escape: "Escape", tab: "Tab"
      }.freeze

      def self.encode_keys(keys, focus_aware: false)
        keys.map do |key|
          if key.is_a?(String)
            { kind: "text", value: key }
          elsif focus_aware && %i[up arrow_up].include?(key)
            { kind: "special", value: "ArrowUp" }
          elsif focus_aware && key == [:control, :enter]
            { kind: "chord", value: "Enter", control: true }
          elsif KEY_NAMES.key?(key)
            { kind: "special", value: KEY_NAMES.fetch(key) }
          else
            raise ::Capybara::NotSupportedByDriverError, "Unsupported key or chord"
          end
        end
      end

      def send_keys(*keys)
        operation("send_keys", keys: self.class.encode_keys(keys, focus_aware: driver.worker.settings[:interaction_profile] == "focus-aware"))
      end

      def attach_files(value)
        ensure_current_generation!
        raise ::Capybara::NotSupportedByDriverError, "File inputs require jsdom" if driver.worker.settings[:engine] == "happy-dom"
        paths = Array(value).map { |path| path.respond_to?(:to_path) ? path.to_path : path }
        raise ArgumentError, "Expected file paths" unless paths.all? { |path| path.is_a?(String) && File.file?(path) }
        remaining = 8 * 1024 * 1024
        files = paths.map do |path|
          data = File.binread(path, remaining + 1) || "".b
          remaining -= data.bytesize
          raise ArgumentError, "Upload byte limit exceeded" if remaining.negative?
          { name: File.basename(path), type: MiniMime.lookup_by_filename(path)&.content_type || "application/octet-stream",
            data: Base64.strict_encode64(data) }
        end
        operation("attach_files", files: files)
      end

      def click(keys = [], **options)
        # Capybara supplies the W3C default center offset even without coordinates.
        options.delete(:offset) if options[:offset] == :center
        raise ::Capybara::NotSupportedByDriverError, "Click modifiers or coordinates" unless keys.empty? && options.empty?
        operation("click")
      end

      def find_css(query, **hints)
        ensure_current_generation!
        driver.find_nodes("css", query, root: native, **hints)
      end

      def find_xpath(query, **hints)
        ensure_current_generation!
        driver.find_nodes("xpath", query, root: native, **hints)
      end

      def ==(other)
        other.is_a?(Node) && driver.equal?(other.driver) && generation == other.generation && native == other.native
      end
    end
  end
end

Capybara.register_driver(:domstride) { |app| Specdrive::CapybaraAdapter::Driver.new(app) }
