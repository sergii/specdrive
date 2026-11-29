const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{spawnSync}=require("node:child_process");
const {writeWalkthrough}=require("../../adapters/protocol/write_walkthrough.cjs");
const {validateWalkthrough}=require("../../protocol/validate_walkthrough.cjs");
const {createFixture}=require("../../viewer/walkthrough/fixture.cjs");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs");
const {buildWalkthrough}=require("../../viewer/walkthrough/build.cjs");
const bridge=path.join(__dirname,"ruby_contract_bridge.rb");
function ruby(mode,data,dest){return spawnSync("ruby",[bridge,mode,...(dest?[dest]:[])],{input:JSON.stringify(data),encoding:"utf8"})}
function setup(t){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"cross-language-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const fixture=path.join(root,"fixture"),m=createFixture(fixture);
  const {guide_id,title,variants}=m;
  const input={guide_id,title,variants:variants.map(v=>({...v,future_variant:"preserved",steps:v.steps.map(({evidence,...s})=>evidence?{...s,kind:evidence.kind,bytes:fs.readFileSync(path.join(fixture,evidence.file)).toString("base64")} : s)}))};
  return {root,m,input};
}
function nodeInput(input){return {...input,variants:input.variants.map(v=>({...v,steps:v.steps.map(s=>s.bytes?{...s,bytes:Buffer.from(s.bytes,"base64")}:s)}))}}
test("Ruby and Node produce equal manifests, asset bytes and standalone HTML",t=>{
  const {root,input}=setup(t);
  const a=path.join(root,"ruby"),b=path.join(root,"node");
  const r=ruby("write",input,a);assert.equal(r.status,0,r.stderr);
  writeWalkthrough(b,nodeInput(input));
  const x=loadWalkthrough(a),y=loadWalkthrough(b);
  assert.deepEqual(x,y);
  const ha=path.join(root,"a.html"),hb=path.join(root,"b.html");
  buildWalkthrough(a,ha);buildWalkthrough(b,hb);
  assert.deepEqual(fs.readFileSync(ha),fs.readFileSync(hb));
  assert.ok(x.manifest.variants.every(v=>v.future_variant==="preserved"));
});
const mutations={
  unknownVersion:m=>m.schema_version=2,
  unknownFormat:m=>m.format="other",
  duplicateVariant:m=>m.variants[1].id=m.variants[0].id,
  duplicateStep:m=>m.variants[0].steps[1].id=m.variants[0].steps[0].id,
  duplicateSemantic:m=>m.variants[0].steps[1].semantic_id=m.variants[0].steps[0].semantic_id,
  badViewport:m=>m.variants[0].viewport.width=0,
  badSource:m=>delete m.variants[0].source.run_id,
  badAction:m=>m.variants[0].steps[0].action="invented",
  traversal:m=>m.variants[0].steps[0].evidence.file="assets/../private.png",
  remote:m=>m.variants[0].steps[0].evidence.file="https://example.invalid/frame.png",
  wrongExtension:m=>m.variants[0].steps[0].evidence.file="assets/frame.html",
  wrongHash:m=>m.variants[0].steps[0].evidence.sha256="bad",
  badPoint:m=>m.variants[0].steps[0].target.x=1.5,
  badMarker:m=>m.variants[1].steps[1].target.key="x y",
  missingEvidence:m=>delete m.variants[0].steps[0].evidence,
  missingEvidenceTarget:m=>m.variants[1].steps[0].target={kind:"marker",key:"menu"},
  tooLarge:m=>m.variants[0].steps[0].evidence.size_bytes=8388609,
  unicodeLimit:m=>m.title="🐾".repeat(65),
  excessiveMetadata:m=>m.future="x".repeat(262144)
};
test("both validators accept the same valid fixture",t=>{const {m}=setup(t);m.future=true;assert.doesNotThrow(()=>validateWalkthrough(m));const r=ruby("validate",m);assert.equal(r.status,0,r.stderr)});
for(const [name,mutate] of Object.entries(mutations))test("both reject "+name,t=>{const {m}=setup(t);mutate(m);assert.throws(()=>validateWalkthrough(m),/Invalid walkthrough/);const r=ruby("validate",m);assert.notEqual(r.status,0);assert.match(r.stderr,/Invalid walkthrough/)});
test("both writers reject bad metadata without publishing a bundle",t=>{
  const {root,input}=setup(t);input.variants[0].steps[0].semantic_id="invalid id";
  const a=path.join(root,"ruby"),b=path.join(root,"node");
  assert.notEqual(ruby("write",input,a).status,0);assert.throws(()=>writeWalkthrough(b,nodeInput(input)),/Invalid walkthrough/);
  assert.ok(!fs.existsSync(a)&&!fs.existsSync(b));assert.ok(!fs.readdirSync(root).some(f=>f.startsWith(".walkthrough-")));
});
test("both writers preserve an existing or dangling symlink destination",t=>{
  const {root,input}=setup(t);
  const a=path.join(root,"occupied");fs.mkdirSync(a);fs.writeFileSync(path.join(a,"sentinel"),"keep");
  for(const dest of [a,path.join(root,"link")]){
    if(dest!==a)fs.symlinkSync(path.join(root,"missing"),dest);
    assert.notEqual(ruby("write",input,dest).status,0);assert.throws(()=>writeWalkthrough(dest,nodeInput(input)),/Destination exists/);
  }
  assert.equal(fs.readFileSync(path.join(a,"sentinel"),"utf8"),"keep");assert.ok(fs.lstatSync(path.join(root,"link")).isSymbolicLink());
});
