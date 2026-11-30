# Build an artifact-only preview directory from an explicit allowlist.
require "fileutils"
require "digest"
require "json"

root = File.expand_path("..", __dir__)
abort "Usage: ruby viewer/build.rb NEW_DIRECTORY" unless ARGV.size == 1
destination = File.expand_path(ARGV.fetch(0))
abort "Destination already exists" if File.exist?(destination) || File.symlink?(destination)
version = File.read(File.join(__dir__, "VERSION")).strip
abort "Invalid Viewer version" unless version.match?(/\A\d+\.\d+\.\d+\z/)
mapping = {
  "viewer/VERSION" => "VERSION",
  "viewer/bin/viewer" => "bin/viewer",
  "viewer/README.md" => "README.md",
  "viewer/lib/coverage.rb" => "lib/coverage.rb",
  "viewer/lib/coverage_bundle.rb" => "lib/coverage_bundle.rb",
  "viewer/lib/test_gaps.rb" => "lib/test_gaps.rb",
  "viewer/lib/requirement_suggestions.rb" => "lib/requirement_suggestions.rb",
  "viewer/lib/suggestion_report.rb" => "lib/suggestion_report.rb",
  "viewer/lib/ai_review.rb" => "lib/ai_review.rb",
  "viewer/lib/scenario_expansion.rb" => "lib/scenario_expansion.rb",
  "viewer/lib/gherkin_dedup.rb" => "lib/gherkin_dedup.rb",
  "viewer/lib/human_review.rb" => "lib/human_review.rb",
  "viewer/walkthrough/build.cjs" => "walkthrough/build.cjs",
  "viewer/walkthrough/publish.cjs" => "walkthrough/publish.cjs",
  "viewer/walkthrough/review.cjs" => "walkthrough/review.cjs",
  "viewer/walkthrough/load.cjs" => "walkthrough/load.cjs",
  "viewer/walkthrough/player.html" => "walkthrough/player.html",
  "viewer/walkthrough/player.js" => "walkthrough/player.js",
  "LICENSE" => "LICENSE"
}
%w[
  lib/domstride/namespace.rb lib/domstride/errors.rb lib/domstride/protocol.rb
  lib/domstride/consumer.rb lib/domstride/consumer/report.rb
  lib/domstride/consumer/replay.rb lib/domstride/consumer/video.rb lib/domstride/replay.html
  lib/domstride/documentation/documentation-model.cjs
  lib/domstride/documentation/artifact-validation.cjs
  lib/domstride/documentation/export-docs.cjs
  protocol/case-v1.schema.json protocol/run-v1.schema.json
  protocol/specification-v1.schema.json protocol/compatibility-v1.json
  protocol/walkthrough-v1.schema.json protocol/validate_walkthrough.cjs protocol/parse_walkthrough.cjs
].each { |path| mapping[path] = path }
entries = mapping.sort_by { |_, target| target }.map do |source, target|
  path = File.join(root, source)
  abort "Missing package source: #{source}" unless File.file?(path) && !File.symlink?(path)
  bytes = File.binread(path)
  [target, bytes]
end
FileUtils.mkdir_p(File.dirname(destination))
Dir.mkdir(destination)
entries.each do |target, bytes|
  path = File.join(destination, target)
  FileUtils.mkdir_p(File.dirname(path))
  File.binwrite(path, bytes)
  File.chmod(target == "bin/viewer" ? 0o755 : 0o644, path)
end
manifest = {
  format: "viewer.preview-package", schema_version: 1, version: version,
  files: entries.map { |target, bytes| {file: target, size_bytes: bytes.bytesize, sha256: Digest::SHA256.hexdigest(bytes)} }
}
File.write(File.join(destination, "manifest.json"), JSON.pretty_generate(manifest) + "\n")
puts destination
