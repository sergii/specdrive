require "json"
require "digest"
require "fileutils"
require "rubygems/package"
require "specdrive"

gem_file, out = ARGV
pkg = Gem::Package.new(gem_file)
paths = pkg.contents.sort
abort "Packaged node_modules or unexpected files" unless paths.all? do |path|
  path.match?(%r{\A(?:lib/|runtime/|exe/|protocol/|adapters/|README\.md\z|LICENSE\z|package\.json\z)}) &&
    !path.match?(%r{(?:\A|/)(?:node_modules|\.git|\.env(?:\.[^/]*)?|artifacts)(?:/|\z)})
end
abort "Missing packaged license or lock" unless (%w[LICENSE runtime/package-lock.json] - paths).empty?
File.write(File.join(out, "gem-inventory.json"), JSON.pretty_generate(
  name: pkg.spec.name, version: pkg.spec.version.to_s, size_bytes: File.size(gem_file),
  sha256: Digest::SHA256.file(gem_file).hexdigest, files: paths
))

# Preserve actual upstream notice files as audit evidence, not as a legal conclusion.
def notices(root, out, key)
  # Some packages use MIT-LICENSE or keep notices under a documentation directory.
  candidates = Dir.glob("**/*", base: root).sort
  candidates.filter_map do |name|
    next if name.split("/").any? { |part| %w[node_modules .git].include?(part) }
    basename = File.basename(name)
    next unless basename.match?(/(?:\A|[._ -])(?:licen[cs]e|copying|notice|copyright|third[._ -]party)(?:\z|[._ -])/i)
    path = File.join(root, name)
    next unless File.file?(path) && !File.symlink?(path)
    target = File.join("notices", key, name)
    FileUtils.mkdir_p(File.dirname(File.join(out, target)))
    FileUtils.cp(path, File.join(out, target))
    { file: name, sha256: Digest::SHA256.file(path).hexdigest, evidence: target }
  end
end

runtime = Specdrive::Runtime.cache_path
lock = JSON.parse(File.read(File.join(runtime, "package-lock.json")))
npm = lock.fetch("packages").filter_map do |path, entry|
  next if path.empty?
  root = File.join(runtime, path)
  manifest = File.join(root, "package.json")
  unless File.file?(manifest)
    abort "Missing required npm package: #{path}" unless entry["optional"]
    next({ path: path, version: entry.fetch("version"), license: entry["license"], installed: false, optional: true })
  end
  actual = JSON.parse(File.read(manifest))
  abort "Version mismatch: #{path}" unless actual.fetch("version") == entry.fetch("version")
  { path: path, name: actual.fetch("name"), version: actual.fetch("version"),
    license: actual["license"], lock_license: entry["license"], installed: true,
    notices: notices(root, out, "npm/#{path}") }
end

# Resolve the installed runtime dependency closure, not the repository's development Gemfile.
seen = {}
queue = [Gem.loaded_specs.fetch("specdrive")]
until queue.empty?
  spec = queue.shift
  next if seen.key?(spec.name)
  seen[spec.name] = spec
  spec.runtime_dependencies.each do |dependency|
    resolved = Gem.loaded_specs[dependency.name] || dependency.to_spec
    abort "Ruby dependency mismatch: #{dependency}" unless dependency.match?(resolved.name, resolved.version)
    queue << resolved
  end
end
ruby = seen.values.sort_by(&:name).map do |spec|
  { name: spec.name, version: spec.version.to_s, platform: spec.platform.to_s,
    licenses: spec.licenses, default_gem: spec.default_gem?,
    notices: notices(spec.full_gem_path, out, "ruby/#{spec.full_name}") }
end
review = {
  npm_missing_license: npm.select { |p| p[:installed] && !p[:license] }.map { |p| p[:path] },
  npm_license_mismatch: npm.select { |p| p[:installed] && p[:license] != p[:lock_license] }.map { |p| p[:path] },
  npm_missing_notice: npm.select { |p| p[:installed] && p[:notices].empty? }.map { |p| p[:path] },
  ruby_missing_license: ruby.select { |p| p[:licenses].empty? }.map { |p| p[:name] },
  ruby_missing_notice: ruby.select { |p| p[:notices].empty? }.map { |p| p[:name] }
}
File.write(File.join(out, "dependency-licenses.json"), JSON.pretty_generate(npm: npm, ruby: ruby, review: review))
puts JSON.pretty_generate(npm_entries: npm.size, npm_installed: npm.count { |p| p[:installed] },
  npm_licenses: npm.group_by { |p| p[:license] }.transform_values(&:size),
  ruby: ruby.map { |p| p.slice(:name, :version, :licenses) }, review: review)
