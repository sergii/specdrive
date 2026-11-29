require "json"
require "digest"
require_relative "requirement_suggestions"

# A local decision record, not authenticated identity, authorization or executable output.
module UIHumanReview
  module_function

  DECISIONS = %w[accept_for_implementation reject defer duplicate_candidate].freeze

  def packet(report_bytes)
    report = JSON.parse(report_bytes)
    raise ArgumentError, "Expected current dedup report" unless report.is_a?(Hash) &&
      report["format"] == "specdrive.research.gherkin-dedup" && report["version"] == 1
    %w[messages_sha256 source_inputs_sha256].each do |key|
      raise ArgumentError, "Missing report input digest" unless report[key].is_a?(String) && report[key].match?(/\A[0-9a-f]{64}\z/)
    end
    revision = UIRequirementSuggestions.line(report.fetch("source_revision"))
    raise ArgumentError, "Unversioned report" if revision == "local-unversioned"
    rows = report.fetch("results")
    raise ArgumentError, "Invalid review rows" unless rows.is_a?(Array) && rows.size <= 1000
    ids = {}
    items = rows.map.with_index do |row,index|
      raise ArgumentError, "Invalid review row" unless row.is_a?(Hash) && row["human_review_required"] == true
      id = UIRequirementSuggestions.line(row.fetch("requirement_id"))
      raise ArgumentError, "Duplicate requirement ID" if ids[id]
      ids[id] = true
      matches = row.fetch("matches")
      evidence = row.fetch("evidence")
      draft = row.fetch("gherkin_draft")
      state = row.fetch("archive_enabled")
      disposition = row.fetch("disposition")
      raise ArgumentError, "Invalid review evidence" unless matches.is_a?(Array) && evidence.is_a?(Array) &&
        evidence.any? && draft.is_a?(String) && draft.start_with?("Scenario: ") && [true,false].include?(state) &&
        disposition == (matches.empty? ? "no_exact_step_match_observed" : "exact_step_match_review")
      match_ids = matches.map do |match|
        raise ArgumentError, "Invalid match" unless match.is_a?(Hash)
        UIRequirementSuggestions.line(match.fetch("pickle_id"))
      end
      raise ArgumentError, "Duplicate match ID" unless match_ids.uniq == match_ids
      {"review_item_id"=>"item-#{index+1}","requirement_id"=>id,
        "reference"=>UIRequirementSuggestions.line(row.fetch("reference")),
        "source"=>row.fetch("source"),"archive_enabled"=>state,"evidence"=>evidence,
        "gherkin_draft"=>draft,"disposition"=>disposition,"matches"=>matches}
    end
    {"format"=>"specdrive.research.human-review-packet","version"=>1,
      "report_sha256"=>Digest::SHA256.hexdigest(report_bytes),"source_revision"=>revision,
      "policy"=>"Trusted local report only; review decisions do not execute, delete or authorize tests",
      "allowed_decisions"=>DECISIONS,"items"=>items}
  end

  def record(report_bytes, decisions)
    review = packet(report_bytes)
    raise ArgumentError, "Invalid decision document" unless decisions.is_a?(Hash) &&
      decisions.keys.sort == %w[format version report_sha256 reviewer decisions].sort &&
      decisions["format"] == "specdrive.research.human-review-decisions" && decisions["version"] == 1
    raise ArgumentError, "Review report changed" unless decisions["report_sha256"] == review.fetch("report_sha256")
    reviewer = UIRequirementSuggestions.line(decisions.fetch("reviewer"))
    entries = decisions.fetch("decisions")
    items = review.fetch("items")
    raise ArgumentError, "Expected exactly one decision per item" unless entries.is_a?(Array) && entries.size == items.size
    index = items.to_h { |item| [item.fetch("review_item_id"),item] }
    seen = {}
    results = entries.map do |entry|
      raise ArgumentError, "Invalid decision fields" unless entry.is_a?(Hash) &&
        entry.keys.sort == %w[review_item_id decision reason matched_pickle_id].sort
      id = entry.fetch("review_item_id")
      item = index[id]
      raise ArgumentError, "Unknown or duplicate review item" unless item && !seen[id]
      seen[id] = true
      decision = entry.fetch("decision")
      raise ArgumentError, "Unknown review decision" unless DECISIONS.include?(decision)
      reason = UIRequirementSuggestions.line(entry.fetch("reason"))
      matched = entry.fetch("matched_pickle_id")
      if decision == "duplicate_candidate"
        raise ArgumentError, "Duplicate decision needs an observed exact match" unless
          item.fetch("matches").any? { |match| match.fetch("pickle_id") == matched }
      elsif !matched.nil?
        raise ArgumentError, "Unexpected matched pickle ID"
      end
      item.merge("decision"=>decision,"reason"=>reason,"matched_pickle_id"=>matched)
    end
    {"format"=>"specdrive.research.human-review-record","version"=>1,
      "report_sha256"=>review.fetch("report_sha256"),"source_revision"=>review.fetch("source_revision"),
      "reviewer"=>reviewer,"reviewer_provenance"=>"self_declared_not_authenticated",
      "policy"=>"Recorded review intent only; no feature generated, no test executed or suppressed",
      "decisions"=>results}
  end
end
