require_relative "test_gaps"

# Caller-provided requirements are claims, not independently verified approval.
module UIRequirementSuggestions
  module_function

  def line(value)
    raise ArgumentError, "Expected bounded single-line text" unless value.is_a?(String) && value.size.between?(1, 500) &&
      value == value.strip && !value.match?(/[[:cntrl:]\u2028\u2029]/)
    value
  end

  def analyze(mapping, requirements)
    gaps = UITestGaps.analyze(mapping)
    raise ArgumentError, "Unsupported requirements" unless requirements.is_a?(Hash) &&
      requirements["format"] == "specdrive.research.ui-requirements" && requirements["version"] == 1
    revision = line(requirements.fetch("source_revision"))
    raise ArgumentError, "Revision mismatch or unversioned input" unless revision == gaps.fetch("source_revision") && revision != "local-unversioned"
    entries = requirements.fetch("requirements")
    raise ArgumentError, "Invalid requirements" unless entries.is_a?(Array) && entries.size <= 1000
    ids = {}
    results = entries.map do |entry|
      raise ArgumentError, "Invalid requirement" unless entry.is_a?(Hash)
      id = line(entry.fetch("id"))
      raise ArgumentError, "Duplicate requirement ID" if ids[id]
      ids[id] = true
      candidate_id = line(entry.fetch("candidate_id"))
      state = entry.fetch("archive_enabled")
      raise ArgumentError, "Invalid fixture state" unless [true,false].include?(state)
      reference = line(entry.fetch("reference"))
      title = line(entry.fetch("title"))
      steps = %w[given when then].to_h do |keyword|
        values = entry.fetch(keyword)
        raise ArgumentError, "Expected explicit #{keyword} steps" unless values.is_a?(Array) && values.size.between?(1,10)
        [keyword, values.map { |value| line(value) }]
      end
      runs = mapping.fetch("runs").select { |run| run.fetch("archive_enabled") == state }
      candidates = runs.flat_map { |run| run.fetch("candidates").select { |candidate| candidate.fetch("candidate_id") == candidate_id } }
      raise ArgumentError, "Unknown candidate in required state" if candidates.empty?
      identities = candidates.map { |candidate| [candidate.fetch("file"),candidate.fetch("source"),candidate.fetch("tag")] }.uniq
      raise ArgumentError, "Conflicting candidate source" unless identities.size == 1
      findings = gaps.fetch("findings").select { |f| f["candidate_id"] == candidate_id && f["archive_enabled"] == state }
      # Ambiguous attribution is a review blocker, even if another observation matched.
      eligible = findings.select do |f|
        %w[observed_without_successful_click some_instances_without_successful_click].include?(f["kind"]) &&
          f.fetch("ambiguous_instances").zero?
      end
      disposition = if eligible.any?
        "draft_for_review"
      elsif findings.any?
        "review_evidence_first"
      else
        "no_eligible_gap_observed"
      end
      result = {"requirement_id"=>id,"reference"=>reference,"candidate_id"=>candidate_id,
        "archive_enabled"=>state,"source"=>{"file"=>identities.first[0],"range"=>identities.first[1],"tag"=>identities.first[2]},
        "disposition"=>disposition,"evidence"=>findings.map { |f| f.slice("run","kind","observations","matched_instances","successful_clicks","ambiguous_instances") }}
      if disposition == "draft_for_review"
        # Preserve supplied business wording; never infer a Then from a click.
        gherkin = ["Scenario: #{title}"]
        steps.each do |keyword,values|
          values.each_with_index { |value,i| gherkin << "  #{i.zero? ? keyword.capitalize : "And"} #{value}" }
        end
        result["gherkin_draft"] = gherkin.join("\n")
      end
      result
    end
    {"format"=>"specdrive.research.ui-suggestions","version"=>1,"source_revision"=>revision,
      "policy"=>"Caller-provided requirements; draft review only; not missing-test or verified assertion claims",
      "results"=>results}
  end
end
