require "json"
require "digest"
require_relative "scenario_expansion"

# Consume compiled Cucumber Pickles; never parse arbitrary Gherkin or load step definitions.
module UIGherkinDedup
  module_function

  TYPES = {"Given"=>"Context","When"=>"Action","Then"=>"Outcome"}.freeze
  MAX_PICKLES = 10_000

  def draft_steps(draft)
    lines = draft.lines.map(&:chomp)
    raise ArgumentError, "Invalid generated draft" unless lines.shift&.start_with?("Scenario: ")
    phase = nil
    steps = lines.map do |line|
      match = /\A  (Given|When|Then|And) (.+)\z/.match(line)
      raise ArgumentError, "Invalid generated draft step" unless match
      phase = TYPES.fetch(match[1]) unless match[1] == "And"
      raise ArgumentError, "Missing draft phase" unless phase
      [phase,match[2]]
    end
    raise ArgumentError, "Empty draft" if steps.empty?
    steps
  end

  def index(messages)
    rows = {}
    comparable = Hash.new { |h,k| h[k] = [] }
    excluded = Hash.new(0)
    messages.each_line.with_index(1) do |line,number|
      next if line.strip.empty?
      envelope = JSON.parse(line)
      raise ArgumentError, "Invalid Cucumber envelope at line #{number}" unless envelope.is_a?(Hash)
      raise ArgumentError, "Cucumber messages contain parse errors" if envelope.key?("parseError")
      next unless envelope.key?("pickle")
      pickle = envelope.fetch("pickle")
      raise ArgumentError, "Invalid pickle" unless pickle.is_a?(Hash)
      id = UIRequirementSuggestions.line(pickle.fetch("id"))
      raise ArgumentError, "Duplicate pickle ID" if rows.key?(id)
      raise ArgumentError, "Too many pickles" if rows.size >= MAX_PICKLES
      uri = UIRequirementSuggestions.line(pickle.fetch("uri"))
      name = UIRequirementSuggestions.line(pickle.fetch("name"))
      ast_ids = pickle.fetch("astNodeIds")
      steps = pickle.fetch("steps")
      tags = pickle.fetch("tags")
      raise ArgumentError, "Invalid pickle provenance" unless ast_ids.is_a?(Array) && ast_ids.any? &&
        ast_ids.all? { |value| value.is_a?(String) && !value.empty? } &&
        tags.is_a?(Array) && tags.all? { |tag| tag.is_a?(Hash) && tag["name"].is_a?(String) }
      raise ArgumentError, "Invalid pickle steps" unless steps.is_a?(Array) && steps.all? { |step| step.is_a?(Hash) && step["text"].is_a?(String) }
      row = {"pickle_id"=>id,"uri"=>uri,"name"=>name,"ast_node_ids"=>ast_ids,"tags"=>tags.map { |tag| tag.fetch("name") }}
      rows[id] = row
      reason = if steps.empty?
        "empty_steps"
      elsif steps.any? { |step| step["argument"] || step["arguments"] }
        "structured_arguments"
      elsif steps.any? { |step| !TYPES.value?(step["type"]) }
        "unknown_step_type"
      end
      if reason
        excluded[reason] += 1
      else
        comparable[steps.map { |step| [step.fetch("type"),step.fetch("text")] }] << row
      end
    end
    [rows,comparable,excluded]
  end

  def analyze(mapping, requirements, messages, suite_revision, variants: nil, response: nil)
    revision = UIRequirementSuggestions.line(suite_revision)
    raise ArgumentError, "Suite revision mismatch" unless revision == mapping.fetch("source_revision") && revision != "local-unversioned"
    if variants
      expanded = UIScenarioExpansion.validate(mapping,requirements,variants,response)
      drafts = expanded.fetch("selected").map { |row| row.merge("requirement_id"=>row.fetch("variant_requirement_id")) }
    else
      drafts = UIRequirementSuggestions.analyze(mapping,requirements).fetch("results").select { |row| row["disposition"] == "draft_for_review" }
    end
    rows,comparable,excluded = index(messages)
    results = drafts.map do |draft|
      matches = comparable.fetch(draft_steps(draft.fetch("gherkin_draft")),[])
      {"requirement_id"=>draft.fetch("requirement_id"),"source"=>draft.fetch("source"),
        "archive_enabled"=>draft.fetch("archive_enabled"),"gherkin_draft"=>draft.fetch("gherkin_draft"),
        "reference"=>draft.fetch("reference"),"evidence"=>draft.fetch("evidence"),
        "disposition"=>matches.empty? ? "no_exact_step_match_observed" : "exact_step_match_review",
        "matches"=>matches,"human_review_required"=>true}
    end
    {"format"=>"specdrive.research.gherkin-dedup","version"=>1,"source_revision"=>revision,
      "suite_revision_provenance"=>"caller_declared_not_verified","messages_sha256"=>Digest::SHA256.hexdigest(messages),
      "source_inputs_sha256"=>Digest::SHA256.hexdigest(JSON.generate([mapping,requirements,variants,response])),
      "policy"=>"Exact compiled step types and text only; context, hooks, tags, execution and semantic equivalence are not established. No automatic suppression.",
      "inventory"=>{"pickles"=>rows.size,"comparable"=>rows.size-excluded.values.sum,"excluded"=>excluded.sort.to_h},
      "results"=>results}
  end
end
