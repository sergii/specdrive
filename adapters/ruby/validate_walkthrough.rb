# Standard-library equivalent of the experimental metadata contract.
require "json"
module WalkthroughMetadata
  def self.validate!(m)
    check = ->(ok, field) { raise ArgumentError, "Invalid walkthrough: #{field}" unless ok }
    id = ->(v) { v.is_a?(String) && v.match?(/\A[A-Za-z0-9][A-Za-z0-9_-]{0,127}\z/) }
    string = ->(v, max) { v.is_a?(String) && v.bytesize.between?(1, max) }
    integer = ->(v, max) { v.is_a?(Numeric) && v.finite? && v == v.to_i && v.between?(1, max) }
    array = ->(v, max) { v.is_a?(Array) && v.size.between?(1, max) }
    unit = ->(v) { v.is_a?(Numeric) && v.finite? && v.between?(0, 1) }
    unique = ->(seen, v) { check.call(!seen.key?(v), "duplicate identity"); seen[v] = true }
    check.call(m.is_a?(Hash) && m["format"] == "domstride.walkthrough" && m["schema_version"] == 1, "format/version")
    check.call(JSON.generate(m).bytesize <= 256 * 1024, "manifest size")
    check.call(id.call(m["guide_id"]) && string.call(m["title"], 256) && array.call(m["variants"], 16), "guide")
    variants = {}; assets = {}; total = 0
    m["variants"].each do |v|
      check.call(v.is_a?(Hash) && id.call(v["id"]) && %w[desktop mobile tablet other].include?(v["application"]), "variant")
      unique.call(variants, v["id"])
      vp = v["viewport"]; source = v["source"]
      check.call(vp.is_a?(Hash) && integer.call(vp["width"], 8192) && integer.call(vp["height"], 8192), "viewport")
      check.call(source.is_a?(Hash) && string.call(source["producer"], 128) && id.call(source["run_id"]), "source")
      check.call(id.call(source["attempt_id"]), "attempt_id") if source.key?("attempt_id")
      check.call(string.call(source["commit"], 128), "commit") if source.key?("commit")
      check.call(array.call(v["steps"], 100), "steps")
      ids = {}; semantics = {}
      v["steps"].each do |s|
        check.call(s.is_a?(Hash) && id.call(s["id"]) && id.call(s["semantic_id"]) && string.call(s["title"], 256) && string.call(s["description"], 2048), "step")
        unique.call(ids, s["id"]); unique.call(semantics, s["semantic_id"])
        check.call(%w[fill click navigate select submit other].include?(s["action"]), "action") if s.key?("action")
        check.call(s.key?("evidence"), "evidence missing")
        e = s["evidence"]; t = s["target"]
        if e.nil?
          check.call(!s.key?("target"), "missing evidence target")
          next
        end
        check.call(e.is_a?(Hash) && %w[screenshot dom_snapshot].include?(e["kind"]), "evidence kind")
        extension = e["kind"] == "screenshot" ? "png" : "html"
        file = e["file"]
        check.call(file.is_a?(String) && file.match?(/\Aassets\/[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.#{extension}\z/) && integer.call(e["size_bytes"], extension == "png" ? 8388608 : 262144) && e["sha256"].is_a?(String) && e["sha256"].match?(/\A[0-9a-f]{64}\z/), "asset metadata")
        identity = e.values_at("kind", "size_bytes", "sha256")
        if assets.key?(file)
          check.call(assets[file] == identity, "conflicting asset")
        else
          assets[file] = identity; total += e["size_bytes"]
          check.call(total <= 32 * 1024 * 1024, "total asset size")
        end
        next unless s.key?("target")
        check.call(t.is_a?(Hash), "target")
        if extension == "png"
          check.call(t["kind"] == "point" && unit.call(t["x"]) && unit.call(t["y"]), "point")
        else
          check.call(t["kind"] == "marker" && id.call(t["key"]), "marker")
        end
      end
    end
    true
  end
end
