# Test-only bridge for the common producer input; not a public CLI.
require "json"
require "base64"
require_relative "../../adapters/ruby/write_walkthrough"
if ARGV.fetch(0) == "parse"
  WalkthroughMetadata.validate!(WalkthroughJSON.parse(STDIN.binmode.read))
elsif ARGV.fetch(0) == "validate"
  WalkthroughMetadata.validate!(JSON.parse(STDIN.read))
else
  input = JSON.parse(STDIN.read, symbolize_names: true)
  input.fetch(:variants).each do |v|
    v.fetch(:steps).each do |s|
      s[:bytes] = Base64.strict_decode64(s[:bytes]) if s[:bytes]
    end
  end
  WalkthroughArtifact.write(ARGV.fetch(1), **input)
end
