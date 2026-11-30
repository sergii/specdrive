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
imports = maps.flat_map { |map| map.fetch("imports", {}).keys }.uniq.sort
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
lexxy = Gem.loaded_specs.fetch("lexxy")
puts JSON.generate(lexxy_version: lexxy.version.to_s,
  lexxy_imports_active_storage: Dir[File.join(lexxy.full_gem_path, "app/assets/javascripts/**/*.js")].any? { |file| File.read(file).include?("@rails/activestorage") })
