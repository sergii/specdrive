# Reference adapter only: translate the existing, completed Pet Store checkpoint format.
require "json"
require "nokogiri"
require_relative "../../adapters/ruby/write_walkthrough"

abort "Usage: convert_petstore.rb CAPTURE_DIRECTORY NEW_BUNDLE RUN_ID REFERENCE_COMMIT" unless ARGV.size == 4
directory, destination, run_id, commit = ARGV
manifest = JSON.parse(File.read(File.join(directory, "walkthrough.json")))
raise "Unexpected reference capture" unless manifest.fetch("version") == 1 && manifest.fetch("id") == "find-a-listing" && manifest.dig("source", "commit") == commit
kind = manifest.dig("source", "evidence")
raise "Unsupported evidence" unless ["dom-reconstruction", "screenshot"].include?(kind)
dom = kind == "dom-reconstruction"
steps = manifest.fetch("steps")
raise "Unexpected checkpoint count" unless steps.size == 4
# Semantic identities are explicitly curated for this reference scenario.
semantic = %w[find-search enter-query open-result inspect-listing]
actions = %w[fill click click other]
viewport = dom ? {"width" => 1024, "height" => 720} : steps.first.fetch("viewport")
items = steps.each_with_index.map do |step, i|
  item = {id: step.fetch("id"), semantic_id: semantic.fetch(i), title: step.fetch("title"), description: step.fetch("description"), action: actions.fetch(i)}
  if dom
    # Input is the existing allowlisted builder output, never the unsanitized capture.
    fragment = Nokogiri::HTML5.fragment(step.fetch("markup"))
    targets = fragment.css('[data-walkthrough-target="true"]')
    raise "Unexpected target count" unless targets.size == (i == 3 ? 0 : 1)
    fragment.css("[data-walkthrough-key]").each { |node| node.remove_attribute("data-walkthrough-key") }
    targets.each do |node|
      node.remove_attribute("data-walkthrough-target")
      node["data-walkthrough-key"] = "target"
    end
    # Preserve meaning as inert, supported markup instead of dropping form/link subtrees.
    fragment.css("form").each { |node| node.name = "div" }
    fragment.css("a").each { |node| node.name = "span" }
    fragment.css('input[type="submit"]').each do |node|
      label = node["value"].to_s
      node.name = "button"
      node.remove_attribute("value")
      node["type"] = "button"
      node.content = label
    end
    item.merge!(kind: "dom_snapshot", bytes: fragment.to_html)
    item[:target] = {kind: "marker", key: "target"} if i < 3
  else
    raise "Viewport changed within variant" unless step.fetch("viewport") == viewport
    image = step.fetch("image")
    raise "Invalid image filename" unless image.match?(/\A\d{2}\.png\z/)
    item.merge!(kind: "screenshot", bytes: File.binread(File.join(directory, image)))
    point = step["hotspot"]
    raise "Unexpected hotspot" unless !!point == (i < 3)
    item[:target] = {kind: "point", x: point.fetch("x"), y: point.fetch("y")} if point
  end
  item
end
source = {producer: dom ? "petstore-domstride" : "petstore-selenium", run_id: run_id, commit: commit,
          viewport_basis: dom ? "reconstruction" : "captured"}
variant = {id: dom ? "desktop-dom" : "desktop-png", application: "desktop", viewport: viewport, source: source, steps: items}
puts WalkthroughArtifact.write(destination, guide_id: manifest.fetch("id"), title: manifest.fetch("title"), variants: [variant])
