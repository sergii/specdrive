# frozen_string_literal: true

require_relative "service"
require "capybara"

module Specdrive
  module Blood
    class Driver < ::Capybara::Selenium::Driver
      def initialize(app)
        super(app, browser: :remote, options: ::Selenium::WebDriver::Chrome::Options.new)
      end

      def browser
        if @service
          raise Error, "Create a fresh Blood session after fork" unless @service.owned?
          return super
        end
        @service = Service.new
        begin
          options[:url] = @service.start
          result = super
          started = true
          result
        ensure
          unless started
            @browser = nil
            stop_service
          end
        end
      end

      def quit
        return if @service && !@service.owned?
        begin
          super
        ensure
          stop_service
        end
      end

      private

      def stop_service
        @service&.stop
        @service = nil
        options.delete(:http_client)
        options.delete(:url)
      end
    end
  end
end
