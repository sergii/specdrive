// Run actual archived producer code, not copies maintained in the current tree.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs"),{buildWalkthrough}=require("../../viewer/walkthrough/build.cjs");
const {writeWalkthrough}=require("../../adapters/protocol/write_walkthrough.cjs");
const revisions={
  ruby:{directory:process.env.HISTORICAL_RUBY_ROOT,commit:"fa2426eb27a4d4d073e489e2679685677159caa5"},
  node:{directory:process.env.HISTORICAL_NODE_ROOT,commit:"7c5696818505dd22e710a976c0c0e321a48b270d"}
};
function verifiedRoot(revision){
  assert.ok(revision.directory,"Historical checkout required");
  const root=fs.realpathSync(revision.directory);
  const git=spawnSync("git",["-C",root,"rev-parse","HEAD"],{encoding:"utf8"});
  assert.equal(git.status,0,git.stderr);assert.equal(git.stdout.trim(),revision.commit);
  return root;
}
const rubyRoot=verifiedRoot(revisions.ruby),nodeRoot=verifiedRoot(revisions.node);
const {createFixture}=require(path.join(nodeRoot,"viewer/walkthrough/fixture.cjs"));
const historicalNode=require(path.join(nodeRoot,"adapters/protocol/write_walkthrough.cjs")).writeWalkthrough;
function setup(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"historical-walkthrough-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const fixture=path.join(root,"fixture"),m=createFixture(fixture);
  const input={guide_id:m.guide_id,title:m.title,variants:m.variants.map(v=>({...v,legacy_note:"historical synthetic fixture",steps:v.steps.map(({evidence,...s})=>evidence?{...s,kind:evidence.kind,bytes:fs.readFileSync(path.join(fixture,evidence.file))}:s)}))};
  return {root,input};
}
function historicalRuby(destination,input){
  const data={...input,variants:input.variants.map(v=>({...v,steps:v.steps.map(s=>s.bytes?{...s,bytes:s.bytes.toString("base64")}:s)}))};
  const code='input=JSON.parse(STDIN.read,symbolize_names:true);input.fetch(:variants).each{|v|v.fetch(:steps).each{|s|s[:bytes]=Base64.strict_decode64(s[:bytes]) if s[:bytes]}};WalkthroughArtifact.write(ARGV.fetch(0),**input)';
  const result=spawnSync("ruby",["-r","json","-r","base64","-r",path.join(rubyRoot,"adapters/ruby/write_walkthrough.rb"),"-e",code,destination],{input:JSON.stringify(data),encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
}
for(const [name,producer] of [["A2 Ruby",historicalRuby],["A3 Node",historicalNode]])test(name+" valid historical bundle remains readable",t=>{
  const {root,input}=setup(t),old=path.join(root,"old"),current=path.join(root,"current");
  producer(old,input);writeWalkthrough(current,input);
  const a=loadWalkthrough(old),b=loadWalkthrough(current);
  assert.deepEqual(a,b);
  assert.equal(a.manifest.schema_version,1);assert.ok(a.manifest.variants.some(v=>v.steps.some(s=>s.evidence===null)));
  assert.ok(a.manifest.variants.every(v=>v.legacy_note==="historical synthetic fixture"));
  const oldHTML=path.join(root,"old.html"),currentHTML=path.join(root,"current.html");
  buildWalkthrough(old,oldHTML);buildWalkthrough(current,currentHTML);
  assert.deepEqual(fs.readFileSync(oldHTML),fs.readFileSync(currentHTML));
});
test("historical Ruby accepted invalid semantic metadata; current loader rejects",t=>{
  const {root,input}=setup(t),old=path.join(root,"old");input.variants[0].steps[0].semantic_id="invalid id";
  historicalRuby(old,input);
  assert.throws(()=>loadWalkthrough(old),/Invalid walkthrough/);
});
test("historical Node accepted out-of-profile numeric extension; current loader rejects",t=>{
  const {root,input}=setup(t),old=path.join(root,"old");input.variants[0].legacy_number=9007199254740992;
  historicalNode(old,input);
  assert.throws(()=>loadWalkthrough(old),/numeric range/);
});
test("historical raw artifact tampering is not accepted as compatibility",t=>{
  const {root,input}=setup(t),old=path.join(root,"old");historicalNode(old,input);
  const m=loadWalkthrough(old).manifest,e=m.variants[0].steps[0].evidence;
  const file=path.join(old,e.file),bytes=fs.readFileSync(file);bytes[bytes.length-1]^=1;fs.writeFileSync(file,bytes);
  assert.throws(()=>loadWalkthrough(old),/integrity mismatch/);
});
