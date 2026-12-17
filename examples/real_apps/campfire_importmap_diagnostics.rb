# Inspect the pinned application's actual import map without changing its pins.
require "json"
require "nokogiri"
require "uri"

raise "CI test environment required" unless ENV["CI"] == "true" && Rails.env.test?
session = ActionDispatch::Integration::Session.new(Rails.application)
session.host! "example.test"
session.get("/")
5.times do
  break unless session.response.redirect?
  target = URI.join("http://example.test/", session.response.location)
  raise "Unexpected diagnostic redirect origin" unless target.host == "example.test"
  session.get(target.request_uri)
end
doc = Nokogiri::HTML(session.response.body)
maps = doc.css("script[type=importmap]").map { |node| JSON.parse(node.text) }
entries = maps.flat_map { |map| map.fetch("imports", {}).to_a }.to_h
imports = entries.keys.sort
puts JSON.generate(root_status: session.response.status, map_count: maps.length, import_keys: imports,
  active_storage_pin: imports.include?("@rails/activestorage"), lexxy_pin: imports.include?("lexxy"))
%w[activestorage.esm.js activestorage.js].each do |asset|
  begin
    path = ActionController::Base.helpers.asset_path(asset)
    target = URI.join("http://example.test/", path)
    raise "Unexpected asset origin" unless target.host == "example.test"
    session.get(target.request_uri)
    puts JSON.generate(asset: asset, path: target.path, status: session.response.status, content_type: session.response.media_type, bytes: session.response.body.bytesize)
  rescue StandardError => error
    puts JSON.generate(asset: asset, error_class: error.class.name)
  end
end
# Inspect only module specifier presence, never print rendered HTML or cookies.
entries.each do |specifier, asset_path|
  next unless asset_path.is_a?(String)
  target = URI.join("http://example.test/", asset_path)
  next unless target.host == "example.test" && target.scheme == "http"
  session.get(target.request_uri)
  next unless session.response.status == 200 && session.response.media_type.to_s.include?("javascript")
  if session.response.body.match?(/["']@rails\/activestorage["']/)
    puts JSON.generate(active_storage_reference_in: specifier, asset: target.path)
  end
end
lexxy = Gem.loaded_specs.fetch("lexxy")
puts JSON.generate(lexxy_version: lexxy.version.to_s,
  lexxy_imports_active_storage: Dir[File.join(lexxy.full_gem_path, "app/assets/javascripts/**/*.js")].any? { |file| File.read(file).include?("@rails/activestorage") })
