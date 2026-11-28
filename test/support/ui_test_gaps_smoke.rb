require "json"
require "tmpdir"
require "open3"
require_relative "../../viewer/lib/test_gaps"

def check(condition, message)
  raise message unless condition
end

def candidate(id)
  {"candidate_id"=>id,"file"=>"pets/index.html.erb","source"=>{"start"=>[1,0],"end"=>[1,8]},"tag"=>"button"}
end

def node(path,ids,status,clicked=false)
  {"path"=>[1,path],"candidate_ids"=>ids,"status"=>status,"clicked"=>clicked}
end

mapping = {"format"=>"specdrive.research.source-mapping","version"=>1,"source_revision"=>"synthetic",
  "runs"=>[{"archive_enabled"=>false,"candidates"=>%w[absent untouched repeated complete uncertain].map { |id| candidate(id) },
    "nodes"=>[node(0,["untouched"],"source_matched"),node(1,["repeated"],"source_matched",true),
      node(2,["repeated"],"source_matched"),node(3,["complete"],"source_matched",true),
      node(4,["uncertain","complete"],"ambiguous",true),node(5,[],"unstamped"),node(6,[],"unresolved_stamp")]}]}
report = UITestGaps.analyze(mapping)
findings = report.fetch("findings")
check(report["counts"] == {"mapping_review"=>3,"observed_without_successful_click"=>1,
  "some_instances_without_successful_click"=>1,"source_mapping_uncertain"=>1,"source_not_observed"=>1},"Incorrect findings")
check(findings.none? { |f| f["candidate_id"] == "complete" },"Fully interacted candidate flagged")
check(findings.find { |f| f["candidate_id"] == "uncertain" }["kind"] == "source_mapping_uncertain","Ambiguity treated as absence")
check(findings.find { |f| f["candidate_id"] == "repeated" }["observations"] == [2,3],"Missing instance provenance")
check(report["assertion_coverage"].nil?,"Invented assertion coverage")
check(report == UITestGaps.analyze(mapping),"Non-deterministic output")
check(UITestGaps.analyze(mapping.merge("runs"=>[]))["findings"].empty?,"Empty input yields fabricated gaps")
if ARGV[0]
  cli = File.expand_path(ARGV.fetch(0))
  Dir.mktmpdir do |dir|
    input = File.join(dir,"mapping.json")
    output = File.join(dir,"gaps.json")
    File.write(input,JSON.generate(mapping))
    invoke = ->(*args) { Open3.capture3({"RUBYOPT"=>nil,"RUBYLIB"=>nil,"BUNDLE_GEMFILE"=>nil},cli,*args,chdir:dir) }
    _,err,status = invoke.call("gaps",input,output)
    check(status.success?,"Isolated gaps CLI failed: #{err}")
    check(JSON.parse(File.read(output)) == report,"Isolated report mismatch")
    check(!invoke.call("gaps",input,output).last.success?,"Output overwrite accepted")
    check(JSON.parse(File.read(output)) == report,"Output changed")
    File.symlink(input,File.join(dir,"link.json"))
    check(!invoke.call("gaps",File.join(dir,"link.json"),File.join(dir,"link-output.json")).last.success?,"Symlink accepted")
    File.write(input,JSON.generate(mapping.merge("version"=>99)))
    check(!invoke.call("gaps",input,File.join(dir,"bad.json")).last.success?,"Unsupported version accepted")
  end
end
if ARGV[1]
  actual = UITestGaps.analyze(JSON.parse(File.read(ARGV[1])))
  check(actual["counts"] == {"observed_without_successful_click"=>3,"some_instances_without_successful_click"=>2,"source_not_observed"=>1},"Unexpected Rails gap counts")
end
puts "Deterministic UI test gap review contract passed"
