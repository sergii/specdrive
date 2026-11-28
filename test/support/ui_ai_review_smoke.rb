require "json"
require "tmpdir"
require "open3"
require_relative "../../viewer/lib/ai_review"

def check(value,message)
  raise message unless value
end

def reject(mapping,requirements,response)
  begin
    UIAIReview.validate(mapping,requirements,response)
  rescue ArgumentError,KeyError
    return
  end
  raise "Invalid model response accepted"
end

candidate = {"candidate_id"=>"a","file"=>"private/path.erb","source"=>{"start"=>[1,0],"end"=>[1,5]},"tag"=>"button"}
mapping = {"format"=>"specdrive.research.source-mapping","version"=>1,"source_revision"=>"fixture",
  "runs"=>[{"archive_enabled"=>false,"candidates"=>[candidate],
    "nodes"=>[{"path"=>[1,0],"candidate_ids"=>["a"],"status"=>"source_matched","clicked"=>false}],
    "recording_ref"=>{"directory"=>"private-recording"}}]}
entry = {"id"=>"private-id","candidate_id"=>"a","archive_enabled"=>false,"reference"=>"private-reference",
  "title"=>"Open card","given"=>["A card is listed"],"when"=>["I open the card"],"then"=>["The result displays the pet"]}
requirements = {"format"=>"specdrive.research.ui-requirements","version"=>1,"source_revision"=>"fixture","requirements"=>[entry,entry.merge("id"=>"other-id","title"=>"Review card")]}
packet = UIAIReview.request(mapping,requirements)
check(packet == UIAIReview.request(mapping,requirements),"Non-deterministic packet")
serialized = JSON.generate(packet)
%w[private/path.erb private-id private-reference private-recording].each { |value| check(!serialized.include?(value),"Leaked local provenance") }
check(packet.fetch("drafts").size == 2,"Missing eligible drafts")
# Simulated response, not a real model invocation.
response = {"format"=>"specdrive.research.ai-review-response","version"=>1,"request_id"=>packet.fetch("request_id"),
  "recommendations"=>[{"draft_id"=>"draft-2","decision"=>"clarify","questions"=>["Do both cards require distinct checks?"]},
    {"draft_id"=>"draft-1","decision"=>"review","questions"=>[]}]}
review = UIAIReview.validate(mapping,requirements,response)
rows = review.fetch("recommendations")
check(rows.map { |r| r.fetch("requirement_id") } == ["other-id","private-id"],"Lost model ordering")
check(rows.all? { |r| r.fetch("human_review_required") && r.fetch("gherkin_draft").end_with?("Then The result displays the pet") },"Changed assertion or review policy")
reject(mapping,requirements,response.merge("request_id"=>"0"*64))
reject(mapping,requirements.merge("requirements"=>[entry.merge("then"=>["Different outcome"]),requirements["requirements"][1]]),response)
reject(mapping,requirements,response.merge("recommendations"=>[response["recommendations"].first]))
reject(mapping,requirements,response.merge("recommendations"=>[response["recommendations"].first]*2))
reject(mapping,requirements,response.merge("recommendations"=>[response["recommendations"].first.merge("draft_id"=>"draft-99"),response["recommendations"].last]))
reject(mapping,requirements,response.merge("recommendations"=>[response["recommendations"].first.merge("questions"=>[]),response["recommendations"].last]))
reject(mapping,requirements,response.merge("recommendations"=>[response["recommendations"].first.merge("decision"=>"approved"),response["recommendations"].last]))
reject(mapping,requirements,response.merge("recommendations"=>[response["recommendations"].first.merge("gherkin_draft"=>"Then Invented"),response["recommendations"].last]))
empty = UIAIReview.request(mapping,requirements.merge("requirements"=>[]))
check(empty.fetch("drafts").empty?,"Invented draft")
if ARGV[0]
  cli = File.expand_path(ARGV.fetch(0))
  Dir.mktmpdir do |dir|
    input,req,res,out,validated = %w[mapping.json requirements.json response.json request.json review.json].map { |name| File.join(dir,name) }
    [[input,mapping],[req,requirements],[res,response]].each { |path,data| File.write(path,JSON.generate(data)) }
    invoke = ->(*args) { Open3.capture3({"RUBYOPT"=>nil,"RUBYLIB"=>nil,"BUNDLE_GEMFILE"=>nil},cli,*args,chdir:dir) }
    _,err,status = invoke.call("ai-request",input,req,out)
    check(status.success?,"AI request CLI failed: #{err}")
    check(JSON.parse(File.read(out))==packet,"CLI packet mismatch")
    _,err,status = invoke.call("ai-review",input,req,res,validated)
    check(status.success?,"AI review CLI failed: #{err}")
    check(JSON.parse(File.read(validated))==review,"CLI review mismatch")
    check(!invoke.call("ai-review",input,req,res,validated).last.success?,"Overwrite accepted")
    File.symlink(res,File.join(dir,"link.json"))
    check(!invoke.call("ai-review",input,req,File.join(dir,"link.json"),File.join(dir,"bad.json")).last.success?,"Symlink accepted")
  end
end
if ARGV[1]
  actual = JSON.parse(File.read(ARGV.fetch(1)))
  req = JSON.parse(File.read(ARGV.fetch(2)))
  actual_packet = UIAIReview.request(actual,req)
  check(actual_packet.fetch("drafts").size==1,"Expected one real fixture draft")
  simulated = {"format"=>"specdrive.research.ai-review-response","version"=>1,"request_id"=>actual_packet.fetch("request_id"),
    "recommendations"=>[{"draft_id"=>"draft-1","decision"=>"review","questions"=>[]}]}
  validated = UIAIReview.validate(actual,req,simulated)
  check(validated.fetch("recommendations").first.fetch("gherkin_draft").include?("Then The result displays Milo"),"Lost explicit Rails outcome")
  if ARGV[3]
    File.open(ARGV.fetch(3),File::WRONLY | File::CREAT | File::EXCL,0o600) { |f| f.write(JSON.pretty_generate(simulated)) }
  end
end
puts "Provider-neutral AI review handoff contract passed (simulated model response)"
