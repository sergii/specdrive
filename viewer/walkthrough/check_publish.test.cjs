const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto"),{spawnSync}=require("node:child_process");
const {createFixture}=require("./fixture.cjs"),{publishWalkthrough}=require("./publish.cjs");
function fixture(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"walkthrough-publication-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const input=path.join(root,"bundle"),output=path.join(root,"publication");
  createFixture(input);
  return {root,input,output};
}
test("explicit approval, integrity inventory, escaped prose and no overwrite",t=>{
  const {input,output}=fixture(t);
  assert.throws(()=>publishWalkthrough(input,output),/approval required/);
  assert.ok(!fs.existsSync(output));
  publishWalkthrough(input,output,{approved:true});
  assert.deepEqual(fs.readdirSync(output).sort(),["README.md","embed.txt","guide.mdx","index.html","player.html","publication.json"]);
  const read=name=>fs.readFileSync(path.join(output,name),"utf8");
  const m=JSON.parse(read("publication.json"));
  assert.equal(m.review,"operator-reviewed-synthetic");
  assert.deepEqual(m.variants.map(v=>v.step_count),[2,3]);
  for(const f of m.files){const bytes=fs.readFileSync(path.join(output,f.file));assert.equal(bytes.length,f.size_bytes);assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),f.sha256)}
  assert.ok(read("README.md").includes("[Open interactive walkthrough](./player.html)"));
  assert.ok(read("guide.mdx").includes('<iframe src="./player.html"'));
  assert.ok(read("index.html").includes("&lt;/script&gt;"));
  for(const name of ["README.md","guide.mdx","index.html","player.html"])assert.ok(!read(name).includes("</script><script>window.__executed"));
  assert.throws(()=>publishWalkthrough(input,output,{approved:true}),/Destination exists/);
  assert.equal(read("publication.json"),JSON.stringify(m,null,2)+"\n");
});
test("tampered evidence fails without finalizing publication",t=>{
  const {root,input,output}=fixture(t);
  fs.appendFileSync(path.join(input,"assets/frame.html"),"tamper");
  assert.throws(()=>publishWalkthrough(input,output,{approved:true}));
  assert.ok(!fs.existsSync(output));
  assert.ok(!fs.readdirSync(root).some(f=>f.startsWith(".walkthrough-publish-")));
});
test("isolated Viewer CLI publication",t=>{
  const {root,input,output}=fixture(t),repo=path.resolve(__dirname,"../.."),pkg=path.join(root,"viewer");
  const run=args=>spawnSync("ruby",args,{cwd:root,encoding:"utf8",env:{...process.env,NODE_PATH:"",RUBYLIB:"",BUNDLE_GEMFILE:"",RUBYOPT:""}});
  const built=run([path.join(repo,"viewer/build.rb"),pkg]);assert.equal(built.status,0,built.stderr);
  const cli=path.join(pkg,"bin/viewer");
  assert.notEqual(run([cli,"walkthrough","publish",input,output]).status,0);
  const result=run([cli,"walkthrough","publish","--reviewed-synthetic",input,output]);
  assert.equal(result.status,0,result.stderr);assert.ok(fs.existsSync(path.join(output,"player.html")));
  const manifest=JSON.parse(fs.readFileSync(path.join(pkg,"manifest.json"),"utf8"));
  assert.ok(manifest.files.some(f=>f.file==="walkthrough/publish.cjs"));
});
test("publication preserves a dangling destination symlink",t=>{
  const {root,input,output}=fixture(t);
  fs.symlinkSync(path.join(root,"missing"),output);
  assert.throws(()=>publishWalkthrough(input,output,{approved:true}),/Destination exists/);
  assert.ok(fs.lstatSync(output).isSymbolicLink());
});

test("publication loads one verified input snapshot",t=>{
  const {input,output}=fixture(t),manifestPath=path.join(input,"walkthrough.json");
  const open=fs.openSync;let reads=0;
  t.mock.method(fs,"openSync",function(file,...args){if(file===manifestPath)reads++;return open.call(fs,file,...args)});
  publishWalkthrough(input,output,{approved:true});
  assert.equal(reads,1);
});

test("publication drops unknown metadata at every nesting level, preserves original evidence",t=>{
  const {input,output}=fixture(t),file=path.join(input,"walkthrough.json");
  const m=JSON.parse(fs.readFileSync(file,"utf8")),v=m.variants[0],s=v.steps[0];
  const canaries=["ROOT_PRIVATE_CANARY","VARIANT_PRIVATE_CANARY","VIEWPORT_PRIVATE_CANARY","SOURCE_PRIVATE_CANARY","STEP_PRIVATE_CANARY","EVIDENCE_PRIVATE_CANARY","TARGET_PRIVATE_CANARY","BASIS_PRIVATE_CANARY"];
  for(const [i,o] of [m,v,v.viewport,v.source,s,s.evidence,s.target].entries())o.extension={private:canaries[i]};
  v.source.viewport_basis=canaries[7];
  const raw=JSON.stringify(m);fs.writeFileSync(file,raw);
  publishWalkthrough(input,output,{approved:true});
  for(const name of fs.readdirSync(output)){
    const text=fs.readFileSync(path.join(output,name),"utf8");
    for(const secret of canaries)assert.ok(!text.includes(secret),name);
  }
  const player=fs.readFileSync(path.join(output,"player.html"),"utf8");
  const payload=JSON.parse(player.match(/<script type="application\/json" id="payload">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(payload.manifest.variants[0].viewport,{width:1024,height:720});
  assert.equal(payload.manifest.variants[0].steps[0].target.x,s.target.x);
  assert.equal(payload.manifest.variants[0].steps[0].evidence.sha256,s.evidence.sha256);
  assert.equal(fs.readFileSync(file,"utf8"),raw);
  const {buildWalkthrough}=require("./build.cjs"),local=path.join(path.dirname(output),"local.html");
  buildWalkthrough(input,local);
  assert.ok(fs.readFileSync(local,"utf8").includes(canaries[0]));
});
