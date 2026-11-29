# Standard-library producer. Call only after the source scenario has passed.
require "json"
require "digest"
require "fileutils"
require "tmpdir"
require_relative "validate_walkthrough"
require_relative "parse_walkthrough"

module WalkthroughArtifact
  def self.write(directory, guide_id:, title:, variants:)
    destination = File.expand_path(directory)
    raise ArgumentError, "Destination exists" if File.exist?(destination) || File.symlink?(destination)
    parent = File.dirname(destination)
    raise ArgumentError, "Destination parent missing" unless File.directory?(parent)
    temporary = Dir.mktmpdir(".walkthrough-", parent)
    begin
      Dir.mkdir(File.join(temporary, "assets"), 0o700)
      total = 0
      entries = variants.each_with_index.map do |variant, vi|
        steps = variant.fetch(:steps).each_with_index.map do |step, si|
          item = step.reject { |key, _| [:bytes, :kind].include?(key) }
          bytes = step[:bytes]
          if bytes
            kind = step.fetch(:kind)
            extension = {"screenshot" => "png", "dom_snapshot" => "html"}.fetch(kind)
            limit = kind == "dom_snapshot" ? 256 * 1024 : 8 * 1024 * 1024
            raise ArgumentError, "Invalid evidence size" unless bytes.is_a?(String) && bytes.bytesize.between?(1, limit)
            total += bytes.bytesize
            raise ArgumentError, "Evidence total exceeds limit" if total > 32 * 1024 * 1024
            file = format("assets/v%02d-step%03d.%s", vi + 1, si + 1, extension)
            File.binwrite(File.join(temporary, file), bytes)
            item[:evidence] = {kind: kind, file: file, size_bytes: bytes.bytesize, sha256: Digest::SHA256.hexdigest(bytes)}
          else
            raise ArgumentError, "Target without evidence" if step.key?(:target)
            item[:evidence] = nil
          end
          item
        end
        variant.merge(steps: steps)
      end
      manifest = {format: "domstride.walkthrough", schema_version: 1, guide_id: guide_id, title: title, variants: entries}
      json = JSON.generate(manifest)
      WalkthroughMetadata.validate!(WalkthroughJSON.parse(json))
      raise ArgumentError, "Manifest exceeds limit" if json.bytesize > 256 * 1024
      File.write(File.join(temporary, "walkthrough.json"), json)
      raise ArgumentError, "Destination exists" if File.exist?(destination) || File.symlink?(destination)
      File.rename(temporary, destination)
      destination
    ensure
      FileUtils.remove_entry(temporary) if File.directory?(temporary)
    end
  end
end
