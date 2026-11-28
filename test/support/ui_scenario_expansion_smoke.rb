require "json"
require "tmpdir"
require "open3"
require_relative "../../viewer/lib/scenario_expansion"

def check(value,message)
  raise message unless value
end

def reject(mapping,requirements,variants,response=nil)
  begin
    if response
      UIScenarioExpansion.validate(mapping,requirements,variants,response)
    else
      UIScenarioExpansion.request(mapping,requirements,variants)
    end
  rescue ArgumentError,KeyError
    return
  end
  raise "Invalid expansion input accepted"
end

def variant(id,parent,state,reference,given)
  {"id"=>id,"parent_requirement_id"=>parent,"archive_enabled"=>state,"reference"=>reference,
    "title"=>"Open Milo card","given"=>[given],"when"=>["I open Milo's card"],"then"=>["The result displays Milo"]}
end

def simulate(packet,ids)
  {"format"=>"specdrive.research.scenario-expansion-response","version"=>1,
    "request_id"=>packet.fetch("request_id"),"selected_option_ids"=>ids}
end

candidate = {"candidate_id"=>"card","file"=>"private/path.erb","source"=>{"start"=>[1,0],"end"=>[1,5]},"tag"=>"button"}
runs = [false,true].map do |state|
  {"archive_enabled"=>state,"candidates"=>[candidate],
    "nodes"=>[{"path"=>[1,0],"candidate_ids"=>["card"],"status"=>"source_matched","clicked"=>false}]}
end
mapping = {"format"=>"specdrive.research.source-mapping","version"=>1,"source_revision"=>"fixture","runs"=>runs}
parent = {"id"=>"private-parent","candidate_id"=>"card","archive_enabled"=>false,"reference"=>"private-parent-reference",
  "title"=>"Open card","given"=>["Milo is listed"],"when"=>["I open Milo's card"],"then"=>["The result displays Milo"]}
requirements = {"format"=>"specdrive.research.ui-requirements","version"=>1,"source_revision"=>"fixture","requirements"=>[parent]}
catalog = {"format"=>"specdrive.research.scenario-variants","version"=>1,"source_revision"=>"fixture","variants"=>[
  variant("private-variant","private-parent",true,"private-variant-reference","Milo is listed and archive is enabled"),
  variant("duplicate","private-parent",false,"duplicate reference","Milo is listed")]}
packet = UIScenarioExpansion.request(mapping,requirements,catalog)
check(packet==UIScenarioExpansion.request(mapping,requirements,catalog),"Non-deterministic packet")
check(packet.fetch("options").size==1,"Duplicate was not excluded")
check(packet.fetch("options").first.fetch("different_sampled_state"),"Lost state difference")
serialized = JSON.generate(packet)
%w[private/path.erb private-parent private-variant private-parent-reference private-variant-reference].each { |v| check(!serialized.include?(v),"Leaked local provenance") }
response = simulate(packet,["option-1"])
report = UIScenarioExpansion.validate(mapping,requirements,catalog,response)
row = report.fetch("selected").first
check(row.fetch("variant_requirement_id")=="private-variant" && row.fetch("reference")=="private-variant-reference","Lost provenance")
check(row.fetch("gherkin_draft").end_with?("Then The result displays Milo") && row.fetch("human_review_required"),"Changed assertion or review policy")
check(report.fetch("excluded")==[{"variant_id"=>"duplicate","reason"=>"same_steps_and_state_as_parent"}],"Wrong exclusion")
check(UIScenarioExpansion.validate(mapping,requirements,catalog,simulate(packet,[])).fetch("selected").empty?,"Empty selection rejected")
reject(mapping,requirements,catalog,simulate(packet,["option-1","option-1"]))
reject(mapping,requirements,catalog,simulate(packet,["option-99"]))
reject(mapping,requirements,catalog,response.merge("approved"=>true))
reject(mapping,requirements,catalog,response.merge("request_id"=>"0"*64))
reject(mapping,requirements,catalog.merge("source_revision"=>"stale"))
reject(mapping,requirements,catalog.merge("variants"=>[catalog["variants"].first.merge("then"=>[])]))
reject(mapping,requirements,catalog.merge("variants"=>[catalog["variants"].first.merge("parent_requirement_id"=>"unknown")]))
reject(mapping,requirements,catalog.merge("variants"=>[catalog["variants"].first.merge("candidate_id"=>"other")]))
reject(mapping,requirements,catalog.merge("variants"=>[catalog["variants"].first]*2))
reject(mapping,requirements,catalog.merge("variants"=>[catalog["variants"].first.merge("then"=>["Different result"])]),response)
blocked = Marshal.load(Marshal.dump(mapping))
blocked["runs"][1]["nodes"][0]["clicked"]=true
check(UIScenarioExpansion.request(blocked,requirements,catalog).fetch("options").empty?,"Variant without eligible gap exported")

if ARGV[0]
  cli = File.expand_path(ARGV.fetch(0))
  Dir.mktmpdir do |dir|
    input,req,var,res,out,review = %w[mapping.json requirements.json variants.json response.json request.json review.json].map { |name| File.join(dir,name) }
    [[input,mapping],[req,requirements],[var,catalog],[res,response]].each { |path,data| File.write(path,JSON.generate(data)) }
    invoke = ->(*args) { Open3.capture3({"RUBYOPT"=>nil,"RUBYLIB"=>nil,"BUNDLE_GEMFILE"=>nil},cli,*args,chdir:dir) }
    _,err,status = invoke.call("expansion-request",input,req,var,out)
    check(status.success?,"Expansion request failed: #{err}")
    check(JSON.parse(File.read(out))==packet,"CLI packet mismatch")
    _,err,status = invoke.call("expansion-review",input,req,var,res,review)
    check(status.success?,"Expansion review failed: #{err}")
    check(JSON.parse(File.read(review))==report,"CLI review mismatch")
    check(!invoke.call("expansion-review",input,req,var,res,review).last.success?,"Overwrite accepted")
    File.symlink(var,File.join(dir,"link.json"))
    check(!invoke.call("expansion-request",input,req,File.join(dir,"link.json"),File.join(dir,"bad.json")).last.success?,"Symlink accepted")
  end
end
if ARGV[1]
  actual = JSON.parse(File.read(ARGV.fetch(1)))
  req = JSON.parse(File.read(ARGV.fetch(2)))
  catalog = {"format"=>"specdrive.research.scenario-variants","version"=>1,"source_revision"=>actual.fetch("source_revision"),
    "variants"=>[variant("pet-card-archive-enabled",req.fetch("requirements").first.fetch("id"),true,
      "Explicit synthetic fixture variant: card interaction in archive-enabled state","Milo and Luna are listed and archive is enabled")]}
  actual_packet = UIScenarioExpansion.request(actual,req,catalog)
  check(actual_packet.fetch("options").size==1,"Expected eligible Rails variant")
  response = simulate(actual_packet,["option-1"])
  result = UIScenarioExpansion.validate(actual,req,catalog,response).fetch("selected").first
  check(result.fetch("archive_enabled") && result.fetch("gherkin_draft").end_with?("Then The result displays Milo"),"Lost Rails variant outcome")
  if ARGV[3]
    [["variants.json",catalog],["simulated-expansion-response.json",response]].each do |name,data|
      File.open(File.join(ARGV.fetch(3),name),File::WRONLY | File::CREAT | File::EXCL,0o600) { |f| f.write(JSON.pretty_generate(data)) }
    end
  end
end
puts "Explicit scenario expansion contract passed (simulated model selection)"
