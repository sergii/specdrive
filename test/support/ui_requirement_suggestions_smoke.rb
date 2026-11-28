require "json"
require "tmpdir"
require "open3"
require_relative "../../viewer/lib/requirement_suggestions"
require_relative "../../viewer/lib/suggestion_report"

def check(value,message)
  raise message unless value
end

def reject(mapping,requirements)
  begin
    UIRequirementSuggestions.analyze(mapping,requirements)
  rescue ArgumentError,KeyError
    return
  end
  raise "Invalid requirements accepted"
end

def requirement(id,candidate,state=false)
  {"id"=>id,"candidate_id"=>candidate,"archive_enabled"=>state,"reference"=>"synthetic fixture requirement",
   "title"=>"Open first pet card","given"=>["Milo and Luna are listed"],"when"=>["I open Milo's card"],
   "then"=>["The result displays Milo"]}
end

candidates = %w[repeated absent uncertain complete].map.with_index do |id,i|
  {"candidate_id"=>id,"file"=>"pets/index.html.erb","source"=>{"start"=>[i+1,0],"end"=>[i+1,8]},"tag"=>"button"}
end
nodes = [
  {"path"=>[1,0],"candidate_ids"=>["repeated"],"status"=>"source_matched","clicked"=>true},
  {"path"=>[1,1],"candidate_ids"=>["repeated"],"status"=>"source_matched","clicked"=>false},
  {"path"=>[1,2],"candidate_ids"=>["uncertain","complete"],"status"=>"ambiguous","clicked"=>false},
  {"path"=>[1,3],"candidate_ids"=>["complete"],"status"=>"source_matched","clicked"=>true}
]
mapping = {"format"=>"specdrive.research.source-mapping","version"=>1,"source_revision"=>"fixture-revision",
  "runs"=>[{"archive_enabled"=>false,"candidates"=>candidates,"nodes"=>nodes}]}
requirements = {"format"=>"specdrive.research.ui-requirements","version"=>1,"source_revision"=>"fixture-revision",
  "requirements"=>%w[repeated absent uncertain complete].map { |id| requirement(id,id) }}
report = UIRequirementSuggestions.analyze(mapping,requirements)
results = report.fetch("results")
check(results.map { |r| r["disposition"] } == %w[draft_for_review review_evidence_first review_evidence_first no_eligible_gap_observed],"Wrong dispositions")
check(results.first["gherkin_draft"] == "Scenario: Open first pet card\n  Given Milo and Luna are listed\n  When I open Milo's card\n  Then The result displays Milo","Changed business wording")
check(results.drop(1).none? { |r| r.key?("gherkin_draft") },"Invented draft")
check(report == UIRequirementSuggestions.analyze(mapping,requirements),"Non-deterministic output")
html = UISuggestionReport.render(report)
check(html.include?("Draft for review") && html.include?("Review evidence first") && html.include?("No eligible gap observed"),"Missing dispositions")
check(html.scan("<pre>").size == 1 && html.include?("Then The result displays Milo"),"Wrong rendered draft count")
check(html.include?("Content-Security-Policy") && !html.include?("<script"),"Active content in report")
hostile = Marshal.load(Marshal.dump(requirements))
hostile["requirements"][0]["title"] = "<script>alert(1)</script>"
hostile["requirements"][0]["reference"] = "<img src=x onerror=alert(1)>"
escaped = UISuggestionReport.render(UIRequirementSuggestions.analyze(mapping,hostile))
check(escaped.include?("&lt;script&gt;") && escaped.include?("&lt;img") && !escaped.include?("<script") && !escaped.include?("<img"),"Unescaped requirement text")
empty = UISuggestionReport.render(UIRequirementSuggestions.analyze(mapping,requirements.merge("requirements"=>[])))
check(empty.include?("No requirements supplied."),"Missing empty state")
reject(mapping,requirements.merge("source_revision"=>"stale"))
reject(mapping.merge("source_revision"=>"local-unversioned"),requirements.merge("source_revision"=>"local-unversioned"))
reject(mapping,requirements.merge("requirements"=>[requirement("x","unknown")]))
reject(mapping,requirements.merge("requirements"=>[requirement("x","repeated",true)]))
reject(mapping,requirements.merge("requirements"=>[requirement("x","repeated").merge("then"=>[])]))
reject(mapping,requirements.merge("requirements"=>[requirement("x","repeated").merge("then"=>["Result\nScenario: injected"])]))
reject(mapping,requirements.merge("requirements"=>[requirement("x","repeated"),requirement("x","absent")]))
if ARGV[0]
  cli = File.expand_path(ARGV.fetch(0))
  Dir.mktmpdir do |dir|
    input = File.join(dir,"mapping.json")
    req = File.join(dir,"requirements.json")
    output = File.join(dir,"suggestions.json")
    File.write(input,JSON.generate(mapping))
    File.write(req,JSON.generate(requirements))
    invoke = ->(*args) { Open3.capture3({"RUBYOPT"=>nil,"RUBYLIB"=>nil,"BUNDLE_GEMFILE"=>nil},cli,*args,chdir:dir) }
    _,err,status = invoke.call("suggestions",input,req,output)
    check(status.success?,"Isolated suggestions failed: #{err}")
    check(JSON.parse(File.read(output))==report,"Isolated report mismatch")
    page = File.join(dir,"suggestions.html")
    _,err,status = invoke.call("suggestions-html",input,req,page)
    check(status.success?,"Isolated suggestion HTML failed: #{err}")
    check(File.read(page)==html,"Isolated HTML mismatch")
    check(!invoke.call("suggestions-html",input,req,page).last.success?,"HTML overwrite accepted")
    check(File.read(page)==html,"Existing HTML changed")
    check(!invoke.call("suggestions",input,req,output).last.success?,"Overwrite accepted")
    File.symlink(req,File.join(dir,"link.json"))
    check(!invoke.call("suggestions",input,File.join(dir,"link.json"),File.join(dir,"bad.json")).last.success?,"Symlink accepted")
  end
end
if ARGV[1]
  actual = JSON.parse(File.read(ARGV.fetch(1)))
  cards = actual.fetch("runs").first.fetch("candidates").select { |c| c["file"] == "app/views/pets/_card.html.erb" && c["tag"] == "button" }
  check(cards.size==1,"Expected unique synthetic card source")
  actual_requirements = {"format"=>"specdrive.research.ui-requirements","version"=>1,"source_revision"=>actual.fetch("source_revision"),
    "requirements"=>[requirement("pet-card-first",cards.first.fetch("candidate_id"))]}
  actual_report = UIRequirementSuggestions.analyze(actual,actual_requirements)
  check(actual_report.fetch("results").map { |r| r["disposition"] } == ["draft_for_review"],"Actual fixture draft missing")
  check(actual_report.fetch("results").first.fetch("evidence").first.fetch("kind") == "some_instances_without_successful_click","Wrong Rails evidence")
  if ARGV[2]
    File.open(ARGV.fetch(2),File::WRONLY | File::CREAT | File::EXCL,0o600) { |f| f.write(JSON.pretty_generate(actual_requirements)) }
  end
end
puts "Requirement-grounded scenario draft contract passed"
