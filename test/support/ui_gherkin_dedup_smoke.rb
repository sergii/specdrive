require "json"
require "tmpdir"
require "open3"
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
  raise "Invalid dedup input accepted"
end

def pickle(id,steps)
  {"pickle"=>{"id"=>id,"uri"=>"existing.feature","name"=>"Different title","astNodeIds"=>["source-#{id}"],
    "tags"=>[{"name"=>"@existing"}],"steps"=>steps}}
end

def messages(*rows)
  rows.map { |row| JSON.generate(row) }.join("\n")+"\n"
end

candidate = {"candidate_id"=>"card","file"=>"pets/_card.erb","source"=>{"start"=>[1,0],"end"=>[1,5]},"tag"=>"button"}
mapping = {"format"=>"specdrive.research.source-mapping","version"=>1,"source_revision"=>"fixture",
  "runs"=>[{"archive_enabled"=>false,"candidates"=>[candidate],"nodes"=>[{"path"=>[1,0],"candidate_ids"=>["card"],"status"=>"source_matched","clicked"=>false}]}]}
entry = {"id"=>"card","candidate_id"=>"card","archive_enabled"=>false,"reference"=>"fixture",
  "title"=>"Open Milo","given"=>["Milo and Luna are listed"],"when"=>["I open Milo's card"],"then"=>["The result displays Milo"]}
req = {"format"=>"specdrive.research.ui-requirements","version"=>1,"source_revision"=>"fixture","requirements"=>[entry]}
steps = [{"type"=>"Context","text"=>entry["given"].first},{"type"=>"Action","text"=>entry["when"].first},{"type"=>"Outcome","text"=>entry["then"].first}]
different = steps.map(&:dup)
different[2]["text"]="The result displays Luna"
argument = steps.map(&:dup)
argument[1]["argument"]={"dataTable"=>{"rows"=>[]}}
unknown = steps.map(&:dup)
unknown[0].delete("type")
text = messages(pickle("exact",steps),pickle("different",different),pickle("table",argument),pickle("unknown",unknown),
  pickle("extra-background",[{"type"=>"Context","text"=>"I am an admin"}]+steps))
report = UIGherkinDedup.analyze(mapping,req,text,"fixture")
check(report["inventory"]=={"pickles"=>5,"comparable"=>3,"excluded"=>{"structured_arguments"=>1,"unknown_step_type"=>1}},"Wrong inventory")
row = report.fetch("results").first
check(row.fetch("disposition")=="exact_step_match_review" && row.fetch("matches").map { |m| m["pickle_id"] }==["exact"],"False positive or missed exact match")
check(row.fetch("matches").first.fetch("tags")==["@existing"] && row.fetch("human_review_required"),"Lost review provenance")
check(UIGherkinDedup.analyze(mapping,req,"","fixture").fetch("results").first.fetch("disposition")=="no_exact_step_match_observed","Empty inventory treated as proof")
reject { UIGherkinDedup.analyze(mapping,req,text,"stale") }
reject { UIGherkinDedup.index(messages(pickle("same",steps),pickle("same",steps))) }
reject { UIGherkinDedup.index(messages({"parseError"=>{"message"=>"invalid feature"}})) }
reject { UIGherkinDedup.index("{broken") }
if ARGV[0]
  cli = File.expand_path(ARGV.fetch(0))
  Dir.mktmpdir do |dir|
    input,requirements,suite,output = %w[mapping.json requirements.json messages.ndjson dedup.json].map { |name| File.join(dir,name) }
    File.write(input,JSON.generate(mapping)); File.write(requirements,JSON.generate(req)); File.write(suite,text)
    invoke = ->(*args) { Open3.capture3({"RUBYOPT"=>nil,"RUBYLIB"=>nil,"BUNDLE_GEMFILE"=>nil},cli,*args,chdir:dir) }
    _,err,status = invoke.call("dedup",input,requirements,suite,"fixture",output)
    check(status.success?,"Isolated dedup failed: #{err}")
    check(JSON.parse(File.read(output))==report,"CLI mismatch")
    check(!invoke.call("dedup",input,requirements,suite,"fixture",output).last.success?,"Overwrite accepted")
    File.symlink(suite,File.join(dir,"link.ndjson"))
    check(!invoke.call("dedup",input,requirements,File.join(dir,"link.ndjson"),"fixture",File.join(dir,"bad.json")).last.success?,"Symlink accepted")
  end
end
if ARGV[1]
  actual = JSON.parse(File.read(ARGV.fetch(1)))
  requirements = JSON.parse(File.read(ARGV.fetch(2)))
  suite = File.read(ARGV.fetch(3))
  actual_report = UIGherkinDedup.analyze(actual,requirements,suite,actual.fetch("source_revision"))
  check(actual_report.fetch("inventory").fetch("pickles")==2,"Expected two compiled outline rows")
  match = actual_report.fetch("results").first
  check(match.fetch("disposition")=="exact_step_match_review" && match.fetch("matches").size==1,"Expected one actual outline match including Background")
  variants = JSON.parse(File.read(ARGV.fetch(4)))
  response = JSON.parse(File.read(ARGV.fetch(5)))
  expansion = UIGherkinDedup.analyze(actual,requirements,suite,actual.fetch("source_revision"),variants:variants,response:response)
  check(expansion.fetch("results").first.fetch("disposition")=="no_exact_step_match_observed","Incorrectly conflated changed preconditions")
end
puts "Cucumber Pickle exact step match review contract passed"
