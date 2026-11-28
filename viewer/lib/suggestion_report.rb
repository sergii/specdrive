require "cgi"
require_relative "requirement_suggestions"

# Render only recomputed review suggestions; no script, remote assets or inferred links.
module UISuggestionReport
  module_function

  LABELS = {
    "draft_for_review"=>"Draft for review",
    "review_evidence_first"=>"Review evidence first",
    "no_eligible_gap_observed"=>"No eligible gap observed"
  }.freeze

  def escape(value)
    CGI.escapeHTML(value.to_s)
  end

  def render(report)
    raise ArgumentError, "Unsupported suggestion report" unless report.fetch("format") == "specdrive.research.ui-suggestions" && report.fetch("version") == 1
    results = report.fetch("results")
    summary = LABELS.map do |key,label|
      count = results.count { |result| result.fetch("disposition") == key }
      "<div class=\"metric\"><span>#{escape(label)}</span><strong>#{count}</strong></div>"
    end.join
    cards = results.each_with_index.map do |result,index|
      status = result.fetch("disposition")
      label = LABELS.fetch(status)
      source = result.fetch("source")
      location = "#{source.fetch("file")}:#{source.fetch("range").fetch("start").join(":")}"
      evidence = result.fetch("evidence").map do |item|
        "<tr><td>#{escape(item.fetch("run"))}</td><td>#{escape(item.fetch("kind"))}</td><td>#{escape(item.fetch("matched_instances"))}</td><td>#{escape(item.fetch("successful_clicks"))}</td><td>#{escape(item.fetch("ambiguous_instances"))}</td><td>#{escape(item.fetch("observations").join(", "))}</td></tr>"
      end.join
      table = if evidence.empty?
        "<p>No eligible gap was reported for this requirement in the sampled state. This does not establish test completeness.</p>"
      else
        "<div class=\"scroll\"><table><thead><tr><th>Run</th><th>Finding</th><th>Matched</th><th>Clicked</th><th>Ambiguous</th><th>Observations</th></tr></thead><tbody>#{evidence}</tbody></table></div>"
      end
      draft = if status == "draft_for_review"
        "<h3>Proposed scenario</h3><pre>#{escape(result.fetch("gherkin_draft"))}</pre><p>Caller-provided steps, not executable or approved tests.</p>"
      else
        "<p>No scenario draft emitted.</p>"
      end
      "<article id=\"requirement-#{index+1}\"><header><h2>#{escape(result.fetch("requirement_id"))}</h2><span class=\"status #{escape(status)}\">#{escape(label)}</span></header><dl><dt>Requirement reference</dt><dd>#{escape(result.fetch("reference"))}</dd><dt>Source (AST coordinates)</dt><dd><code>#{escape(location)}</code></dd><dt>Candidate</dt><dd><code>#{escape(result.fetch("candidate_id"))}</code></dd><dt>Fixture state</dt><dd>Archive #{result.fetch("archive_enabled") ? "enabled" : "disabled"}</dd></dl><h3>Evidence</h3>#{table}#{draft}</article>"
    end.join
    cards = "<p>No requirements supplied.</p>" if cards.empty?
    <<~HTML
      <!doctype html>
      <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Scenario suggestions - research preview</title>
      <style>body{font:15px/1.5 system-ui,sans-serif;color:#243142;background:#f5f7fa;margin:32px auto;max-width:1040px;padding:0 20px}h1{font-size:26px;letter-spacing:-.02em;margin-bottom:6px}h2{font-size:18px;margin:0;overflow-wrap:anywhere}h3{font-size:15px;margin:24px 0 8px}p,dt,.metric span{color:#526170}code{overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}article,.metric{background:#fff;border:1px solid #dce2e8;border-radius:10px;padding:20px}article{margin:18px 0}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:22px 0}.metric{display:grid;gap:6px}.metric strong{font-size:28px;font-variant-numeric:tabular-nums}.status{font-size:12px;border:1px solid #dce2e8;border-radius:6px;padding:3px 8px}.draft_for_review{color:#775215;border-color:#dfcda3}.review_evidence_first{color:#854b20}dl{display:grid;grid-template-columns:minmax(110px,170px) 1fr;gap:6px 14px}dd{margin:0;overflow-wrap:anywhere}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{padding:9px;border-bottom:1px solid #dce2e8;font-size:13px}th{color:#526170;font-weight:600}pre{background:#f4f6f9;border:1px solid #dce2e8;border-radius:8px;padding:16px;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.7 ui-monospace,monospace}</style></head>
      <body><h1>Scenario suggestions</h1><p>Research preview. Review hints only; not a missing-test claim, verified requirement, or assertion coverage.</p><p>Source revision: <code>#{escape(report.fetch("source_revision"))}</code></p><p>#{escape(report.fetch("policy"))}</p><div class="metrics">#{summary}</div>#{cards}</body></html>
    HTML
  end
end
