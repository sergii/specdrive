const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),{spawnSync}=require("node:child_process");
const Ajv=require("ajv/dist/2020").default;
const schema=require("../../protocol/walkthrough-v1.schema.json");
const fixture=require("../../protocol/fixtures/walkthrough-v1.metadata.json");
const {validateWalkthrough}=require("../../protocol/validate_walkthrough.cjs");
const bridge=path.join(__dirname,"ruby_contract_bridge.rb");
const structural=new Ajv({strict:true,strictTypes:false,strictRequired:false,allErrors:true}).compile(schema);
const png=m=>m.variants[0].steps[0];
const dom=m=>m.variants[1].steps.find(s=>s.evidence?.kind==="dom_snapshot");
const cases=[
  ["baseline",true,true,m=>{}],
  ["select action",true,true,m=>png(m).action="select"],
  ["submit action",true,true,m=>png(m).action="submit"],
  ["unknown action",false,false,m=>png(m).action="invented"],
  ["additive fields",true,true,m=>{m.future={version:2};png(m).future=true}],
  ["ASCII title at limit",true,true,m=>m.title="x".repeat(256)],
  ["UTF-8 title at byte limit",true,true,m=>m.title="🐾".repeat(64)],
  ["UTF-8 byte limit only",true,false,m=>m.title="🐾".repeat(65)],
  ["title over structural limit",false,false,m=>m.title="x".repeat(257)],
  ["unknown major",false,false,m=>m.schema_version=2],
  ["absent evidence",false,false,m=>delete png(m).evidence],
  ["explicit missing evidence",true,true,m=>{png(m).evidence=null;delete png(m).target}],
  ["missing evidence with target",false,false,m=>png(m).evidence=null],
  ["wrong target kind",false,false,m=>png(m).target={kind:"marker",key:"search"}],
  ["bad asset extension",false,false,m=>dom(m).evidence.file="assets/frame.png"],
  ["path traversal",false,false,m=>png(m).evidence.file="assets/../frame.png"],
  ["DOM size at limit",true,true,m=>dom(m).evidence.size_bytes=262144],
  ["DOM over limit",false,false,m=>dom(m).evidence.size_bytes=262145],
  ["PNG size at limit",true,true,m=>png(m).evidence.size_bytes=8388608],
  ["PNG over limit",false,false,m=>png(m).evidence.size_bytes=8388609],
  ["duplicate variant identity",true,false,m=>m.variants.push(structuredClone(m.variants[0]))],
  ["duplicate semantic identity",true,false,m=>m.variants[0].steps[1].semantic_id=png(m).semantic_id],
  ["conflicting asset declaration",true,false,m=>{const s=structuredClone(png(m));s.id="different";s.semantic_id="different";s.evidence.size_bytes++;m.variants[0].steps.push(s)}],
  ["aggregate asset budget",true,false,m=>{const v=m.variants[0];v.steps=Array.from({length:5},(_,i)=>{const s=structuredClone(png(m));s.id="step"+i;s.semantic_id="semantic"+i;s.evidence.file="assets/frame"+i+".png";s.evidence.size_bytes=8388608;return s})}],
  ["manifest byte budget",true,false,m=>m.future="x".repeat(262144)]
];
for(const [name,expectedStructural,expectedRuntime,edit] of cases)test(name,()=>{
  const m=structuredClone(fixture);edit(m);
  assert.equal(structural(m),expectedStructural,JSON.stringify(structural.errors));
  if(expectedRuntime)assert.doesNotThrow(()=>validateWalkthrough(m));else assert.throws(()=>validateWalkthrough(m),/Invalid walkthrough/);
  const r=spawnSync("ruby",[bridge,"validate"],{input:JSON.stringify(m),encoding:"utf8"});
  assert.equal(r.status===0,expectedRuntime,r.stderr);
  if(!expectedRuntime)assert.match(r.stderr,/Invalid walkthrough/);
});
