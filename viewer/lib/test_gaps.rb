require_relative "coverage"

# Deterministic review hints from trusted synthetic single-checkpoint evidence.
# These are not missing-test claims, business requirements or generated tests.
module UITestGaps
  module_function

  def analyze(mapping)
    report = UICoverage.aggregate(mapping)
    findings = report.fetch("runs").flat_map { |run| analyze_run(run) }
    { "format" => "specdrive.research.test-gaps", "version" => 1,
      "source_revision" => report.fetch("source_revision"),
      "scope" => report.fetch("scope"),
      "policy" => "Review hints only; absence of evidence is not evidence of a missing test",
      "findings" => findings,
      "counts" => findings.group_by { |f| f.fetch("kind") }.sort.to_h.transform_values(&:size),
      "assertion_coverage" => nil }
  end

  def analyze_run(run)
    number = run.fetch("run")
    observations = run.fetch("observations")
    findings = []
    context = { "run" => number, "archive_enabled" => run.fetch("archive_enabled") }
    run.fetch("candidates").each do |candidate|
      id = candidate.fetch("candidate_id")
      matched = observations.select { |n| n.fetch("status") == "source_matched" && n.fetch("candidate_ids") == [id] }
      ambiguous = observations.select { |n| n.fetch("status") == "ambiguous" && n.fetch("candidate_ids").include?(id) }
      clicked = matched.count { |n| n.fetch("clicked") }
      kind, hint = if matched.empty? && ambiguous.any?
        ["source_mapping_uncertain", "Resolve ambiguous attribution before assessing this source candidate."]
      elsif matched.empty?
        ["source_not_observed", "Review whether another intended state renders this candidate; absence in this checkpoint is not a missing test."]
      elsif clicked.zero?
        ["observed_without_successful_click", "Review whether an interaction and its expected behavior should be exercised in this state."]
      elsif clicked < matched.size
        ["some_instances_without_successful_click", "Review whether other instances require distinct behavior checks; repeated instances may be equivalent."]
      end
      next unless kind
      findings << context.merge("kind" => kind, "candidate_id" => id,
        "file" => candidate.fetch("file"), "source" => candidate.fetch("source"),
        "tag" => candidate.fetch("tag"), "matched_instances" => matched.size,
        "successful_clicks" => clicked, "ambiguous_instances" => ambiguous.size,
        "observations" => (matched + ambiguous).map { |n| n.fetch("observation") }.sort,
        "suggested_review" => hint)
    end
    observations.each do |node|
      status = node.fetch("status")
      next if status == "source_matched"
      findings << context.merge("kind" => "mapping_review", "mapping_status" => status,
        "candidate_ids" => node.fetch("candidate_ids"), "observation" => node.fetch("observation"),
        "successful_click_observed" => node.fetch("clicked"),
        "suggested_review" => "Inspect attribution evidence before drawing source-level coverage conclusions.")
    end
    findings
  end
end
