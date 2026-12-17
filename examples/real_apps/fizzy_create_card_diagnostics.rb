# Read-only diagnostics for the pinned upstream test. Never change its assertions.
require "json"

module FizzyCreateCardDiagnostics
  TITLE = "Hello, world!"
  BODY = "I am editing this thing"
  CONTROLLERS = %w[CardsController Cards::DraftsController Cards::PublishesController].freeze
  MUTEX = Mutex.new
  START = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  def self.emit(event, data)
    record = { event: event, ms: ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - START) * 1000).round(2), data: data }
    MUTEX.synchronize do
      File.open(ENV.fetch("FIZZY_CREATE_CARD_TRACE"), "a", 0o600) { |io| io.puts(JSON.generate(record)) }
      puts "FIZZY_TRACE #{JSON.generate(record)}"
    end
  rescue StandardError => error
    warn "Fizzy diagnostic unavailable: #{error.class}"
  end

  def self.install!
    raise "Test-only diagnostic" unless Rails.env.test?
    ActiveSupport::Notifications.subscribe("process_action.action_controller") do |*args|
      event = ActiveSupport::Notifications::Event.new(*args)
      payload = event.payload
      next unless CONTROLLERS.include?(payload[:controller])
      params = payload[:params] || {}
      card = params["card"] || {}
      emit("controller", {
        controller: payload[:controller], action: payload[:action], method: payload[:method],
        status: payload[:status], format: payload[:format].to_s,
        title_present: card.key?("title"), title_matches: card["title"] == TITLE,
        description_present: card.key?("description"),
        description_matches: card["description"].to_s.include?(BODY),
        creation_type: %w[add add_another].include?(params["creation_type"]) ? params["creation_type"] : nil,
        duration_ms: event.duration.round(2)
      })
    end
    ApplicationSystemTestCase.prepend(self)
  end

  def fill_in_lexxy(*args, **kwargs)
    super
    diagnostic_snapshot("after_editor")
  end
  private :fill_in_lexxy

  def click_on(locator = nil, **options, &block)
    diagnostic_snapshot("before_publish_click") if locator == "Create card"
    super
  end

  def before_teardown
    if name == "test_create_a_card"
      diagnostic_snapshot("before_teardown")
      begin
        cards = boards(:writebook).cards.where(creator: users(:david))
        rows = cards.where(status: "drafted").or(cards.where(title: [TITLE, "Untitled", ""])).limit(30).map do |card|
          { status: card.status, title_matches: card.title == TITLE,
            blank_title: card.title.blank?, untitled: card.title == "Untitled",
            description_matches: card.description.to_plain_text.include?(BODY) }
        end
        FizzyCreateCardDiagnostics.emit("database", { matching_or_draft_cards: rows, expected_title_count: cards.where(title: TITLE).count })
      rescue StandardError => error
        FizzyCreateCardDiagnostics.emit("database_error", { error: error.class.name })
      end
    end
    super
  end

  private

  def diagnostic_snapshot(label)
    data = page.evaluate_script(<<~JS)
      (() => {
        const form = document.querySelector("#card_form");
        const title = document.querySelector("#card_title");
        const editor = document.querySelector("lexxy-editor");
        const button = Array.from(document.querySelectorAll("button")).find(n => n.textContent.trim() === "Create card");
        const entries = form ? new FormData(form) : null;
        const value = entries?.get("card[description]");
        return {
          draft_form: Boolean(form), editor_present: Boolean(editor),
          title_matches: title?.value === "Hello, world!",
          title_serialized: entries?.get("card[title]") === "Hello, world!",
          description_serialized: typeof value === "string" && value.includes("I am editing this thing"),
          editor_value_matches: typeof editor?.value === "string" && editor.value.includes("I am editing this thing"),
          active_tag: document.activeElement?.tagName,
          active_is_title: document.activeElement === title,
          publish_button: Boolean(button), publish_disabled: Boolean(button?.disabled),
          publish_form: Boolean(button?.form),
          expected_heading: Array.from(document.querySelectorAll("h3")).some(n => n.textContent.trim() === "Hello, world!")
        };
      })()
    JS
    FizzyCreateCardDiagnostics.emit(label, data)
  rescue StandardError => error
    FizzyCreateCardDiagnostics.emit(label, { error: error.class.name })
  end
end

FizzyCreateCardDiagnostics.install!
