require "json"
require "tmpdir"
require "open3"
require_relative "../../viewer/lib/human_review"
require_relative "../../viewer/lib/gherkin_dedup"

def check(value,message)
  raise message unless value
end

def reject
  begin
    yield
  rescue ArgumentError,KeyError,JSON::ParserError
    return
  end
  raise "Invalid review accepted"
end

def decision_packet(bytes,decision,matched=nil)
  packet = UIHumanReview.packet(bytes)
  {"format"=>"specdrive.research.human-review-decisions","version"=>1,
    "report_sha256"=>packet.fetch("report_sha256"),"reviewer"=>"synthetic reviewer",
    "decisions"=>packet.fetch("items").map { |item| {"review_item_id"=>item.fetch("review_item_id"),
      "decision"=>decision,"reason"=>"Synthetic review fixture only","matched_pickle_id"=>matched} }}
end

candidate = {"candidate_id"=>"card","file"=>"pets/_card.erb","source"=>{"start"=>[1,0],"end"=>[1,5]},"tag"=>"button"}
mapping = {"format"=>"specdrive.research.source-mapping","version"=>1,"source_revision"=>"fixture",
  "runs"=>[{"archive_enabled"=>false,"candidates"=>[candidate],"nodes"=>[{"path"=>[1,0],"candidate_ids"=>["card"],"status"=>"source_matched","clicked"=>false}]}]}
entry = {"id"=>"card","candidate_id"=>"card","archive_enabled"=>false,"reference"=>"fixture",
  "title"=>"Open Milo","given"=>["Milo is listed"],"when"=>["I open Milo's card"],"then"=>["The result displays Milo"]}
req = {"format"=>"specdrive.research.ui-requirements","version"=>1,"source_revision"=>"fixture","requirements"=>[entry]}
steps = [{"type"=>"Context","text"=>entry["given"].first},{"type"=>"Action","text"=>entry["when"].first},{"type"=>"Outcome","text"=>entry["then"].first}]
messages = JSON.generate({"pickle"=>{"id"=>"exact","uri"=>"existing.feature","name"=>"Existing","astNodeIds"=>["source"],"tags"=>[],"steps"=>steps}})+"\n"
bytes = JSON.pretty_generate(UIGherkinDedup.analyze(mapping,req,messages,"fixture"))+"\n"
packet = UIHumanReview.packet(bytes)
check(packet.fetch("items").size==1 && packet.fetch("items").first.fetch("evidence").size==1,"Lost evidence")
decisions = decision_packet(bytes,"duplicate_candidate","exact")
record = UIHumanReview.record(bytes,decisions)
check(record.fetch("decisions").first.fetch("decision")=="duplicate_candidate","Lost decision")
check(record.fetch("reviewer_provenance")=="self_declared_not_authenticated","Invented authentication")
%w[accept_for_implementation reject defer].each { |decision| check(UIHumanReview.record(bytes,decision_packet(bytes,decision)).fetch("decisions").first.fetch("decision")==decision,"Lost review intent") }
reject { UIHumanReview.record(bytes+" ",decisions) }
changed = Marshal.load(Marshal.dump(mapping))
changed["runs"][0]["nodes"][0]["path"]=[1,9]
changed_bytes = JSON.pretty_generate(UIGherkinDedup.analyze(changed,req,messages,"fixture"))+"\n"
reject { UIHumanReview.record(changed_bytes,decisions) }
reject { UIHumanReview.record(bytes,decision_packet(bytes,"duplicate_candidate","unknown")) }
reject { UIHumanReview.record(bytes,decision_packet(bytes,"approved")) }
reject { UIHumanReview.record(bytes,decisions.merge("decisions"=>[])) }
reject { UIHumanReview.record(bytes,decisions.merge("decisions"=>decisions["decisions"]*2)) }
reject { UIHumanReview.record(bytes,decisions.merge("decisions"=>[decisions["decisions"].first.merge("gherkin_draft"=>"Then invented")])) }
reject { UIHumanReview.record(bytes,decisions.merge("decisions"=>[decisions["decisions"].first.merge("reason"=>"")])) }
reject { UIHumanReview.packet(JSON.generate(JSON.parse(bytes).reject { |k,_| k=="source_inputs_sha256" })) }
empty = JSON.generate(UIGherkinDedup.analyze(mapping,req.merge("requirements"=>[]),messages,"fixture"))
check(UIHumanReview.record(empty,decision_packet(empty,"defer")).fetch("decisions").empty?,"Empty report created decision")
if ARGV[0]
  cli = File.expand_path(ARGV.fetch(0))
  Dir.mktmpdir do |dir|
    input,decision_file,output,record_file = %w[dedup.json decisions.json packet.json record.json].map { |name| File.join(dir,name) }
    File.write(input,bytes); File.write(decision_file,JSON.generate(decisions))
    invoke = ->(*args) { Open3.capture3({"RUBYOPT"=>nil,"RUBYLIB"=>nil,"BUNDLE_GEMFILE"=>nil},cli,*args,chdir:dir) }
    _,err,status = invoke.call("review-packet",input,output)
    check(status.success?,"Isolated packet failed: #{err}")
    check(JSON.parse(File.read(output))==packet,"Packet mismatch")
    _,err,status = invoke.call("review-record",input,decision_file,record_file)
    check(status.success?,"Isolated record failed: #{err}")
    check(JSON.parse(File.read(record_file))==record,"Record mismatch")
    check(!invoke.call("review-record",input,decision_file,record_file).last.success?,"Overwrite accepted")
    File.symlink(decision_file,File.join(dir,"link.json"))
    check(!invoke.call("review-record",input,File.join(dir,"link.json"),File.join(dir,"bad.json")).last.success?,"Symlink accepted")
  end
end
if ARGV[1]
  directory = ARGV.fetch(1)
  [["dedup.json","duplicate_candidate"],["expansion-dedup.json","accept_for_implementation"]].each do |name,decision|
    data = File.read(File.join(directory,name))
    packet = UIHumanReview.packet(data)
    check(packet.fetch("items").size==1,"Expected actual fixture review item")
    matched = decision=="duplicate_candidate" ? packet.fetch("items").first.fetch("matches").first.fetch("pickle_id") : nil
    decisions = decision_packet(data,decision,matched)
    result = UIHumanReview.record(data,decisions)
    check(result.fetch("decisions").first.fetch("decision")==decision,"Wrong fixture review decision")
    prefix = name.delete_suffix(".json")
    [["#{prefix}-review-packet.json",packet],["#{prefix}-simulated-decisions.json",decisions],["#{prefix}-review-record.json",result]].each do |path,value|
      File.open(File.join(directory,path),File::WRONLY | File::CREAT | File::EXCL,0o600) { |f| f.write(JSON.pretty_generate(value)+"\n") }
    end
  end
end
puts "Human review decision binding contract passed (synthetic reviewer)"
