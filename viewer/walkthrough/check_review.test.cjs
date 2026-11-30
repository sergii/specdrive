const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto"),{spawnSync}=require("node:child_process");
const {createFixture}=require("./fixture.cjs"),{preparePublication,publishWalkthrough}=require("./publish.cjs"),{inspectPublication,finalizePublication,verifyPublication}=require("./review.cjs");
function setup(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"publication-review-")));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const input=path.join(root,"bundle"),candidate=path.join(root,"candidate"),output=path.join(root,"final");
  createFixture(input);preparePublication(input,candidate);
  return {root,input,candidate,output,digest:inspectPublication(candidate).digest};
}
test("review covers all six files; finalization copies identical bytes",t=>{
  const {candidate,output,digest}=setup(t),review=inspectPublication(candidate);
  assert.equal(review.files.length,6);assert.ok(review.files.some(f=>f.file==="publication.json"));
  assert.equal(JSON.parse(fs.readFileSync(path.join(candidate,"publication.json"))).review,"requires-exact-byte-review");
  assert.throws(()=>finalizePublication(candidate,output),/Explicit reviewed/);
  assert.throws(()=>finalizePublication(candidate,output,"0".repeat(64)),/digest mismatch/);
  assert.ok(!fs.existsSync(output));finalizePublication(candidate,output,digest);
  for(const f of review.files)assert.deepEqual(fs.readFileSync(path.join(candidate,f.file)),fs.readFileSync(path.join(output,f.file)));
  assert.equal(verifyPublication(output,digest),digest);assert.throws(()=>finalizePublication(candidate,output,digest),/Destination exists/);
  assert.throws(()=>verifyPublication(output,"0".repeat(64)),/digest mismatch/);
});
test("even a coherently rehashed edit requires fresh review",t=>{
  const {candidate,output,digest}=setup(t),file=path.join(candidate,"player.html"),meta=path.join(candidate,"publication.json");
  fs.appendFileSync(file," ");assert.throws(()=>finalizePublication(candidate,output,digest),/inventory/);
  const m=JSON.parse(fs.readFileSync(meta)),b=fs.readFileSync(file),e=m.files.find(f=>f.file==="player.html");
  e.sha256=crypto.createHash("sha256").update(b).digest("hex");e.size_bytes=b.length;fs.writeFileSync(meta,JSON.stringify(m));
  assert.notEqual(inspectPublication(candidate).digest,digest);assert.throws(()=>finalizePublication(candidate,output,digest),/digest mismatch/);assert.ok(!fs.existsSync(output));
});
test("publication inventory itself is covered by review",t=>{
  const {candidate,output,digest}=setup(t);fs.appendFileSync(path.join(candidate,"publication.json")," ");
  assert.throws(()=>finalizePublication(candidate,output,digest),/digest mismatch/);
});
test("unexpected files and symlink substitution fail closed",t=>{
  const {root,candidate,output,digest}=setup(t),extra=path.join(candidate,"extra.txt");fs.writeFileSync(extra,"private");
  assert.throws(()=>finalizePublication(candidate,output,digest),/contents/);fs.unlinkSync(extra);
  const f=path.join(candidate,"embed.txt"),moved=path.join(root,"outside.txt");fs.renameSync(f,moved);fs.symlinkSync(moved,f);
  assert.throws(()=>finalizePublication(candidate,output,digest),/review file/);assert.ok(!fs.existsSync(output));
});
test("final receipt tampering and extra output files fail verification",t=>{
  const {candidate,output,digest}=setup(t);finalizePublication(candidate,output,digest);
  fs.appendFileSync(path.join(output,"approval.json")," ");assert.throws(()=>verifyPublication(output,digest),/receipt mismatch/);
  fs.writeFileSync(path.join(output,"extra"),"private");assert.throws(()=>verifyPublication(output,digest),/contents/);
});
test("legacy flag-only synthetic publication is not an exact-byte review candidate",t=>{
  const {root,input}=setup(t),legacy=path.join(root,"legacy");publishWalkthrough(input,legacy,{approved:true});
  assert.throws(()=>inspectPublication(legacy),/inventory/);
});
test("installed Ruby Viewer CLI supports explicit review flow",t=>{
  const {root,input,output}=setup(t),pkg=path.join(root,"viewer"),candidate=path.join(root,"cli-candidate");
  const run=args=>spawnSync("ruby",args,{cwd:root,encoding:"utf8",env:{...process.env,NODE_PATH:"",RUBYLIB:"",BUNDLE_GEMFILE:"",RUBYOPT:""}});
  const built=run([path.resolve(__dirname,"../build.rb"),pkg]);assert.equal(built.status,0,built.stderr);
  const cli=(...args)=>run([path.join(pkg,"bin/viewer"),"walkthrough","review",...args]);
  const prep=cli("prepare",input,candidate);assert.equal(prep.status,0,prep.stderr);
  const inspection=cli("inspect",candidate);assert.equal(inspection.status,0,inspection.stderr);const digest=JSON.parse(inspection.stdout).digest;
  assert.notEqual(cli("finalize",candidate,output,"0".repeat(64)).status,0);
  const final=cli("finalize",candidate,output,digest);assert.equal(final.status,0,final.stderr);
  const verified=cli("verify",output,digest);assert.equal(verified.status,0,verified.stderr);
});
