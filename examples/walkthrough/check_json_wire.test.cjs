const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{spawnSync}=require("node:child_process");
const {parseWalkthroughJSON}=require("../../protocol/parse_walkthrough.cjs");
const {validateWalkthrough}=require("../../protocol/validate_walkthrough.cjs");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs");
const {createFixture}=require("../../viewer/walkthrough/fixture.cjs");
const fixture=require("../../protocol/fixtures/walkthrough-v1.metadata.json");
const base=JSON.stringify(fixture),bridge=path.join(__dirname,"ruby_contract_bridge.rb");
const add=field=>base.slice(0,-1)+","+field+"}";
const cases=[
 ["baseline",true,base],
 ["valid Unicode",true,add('"extra":"🐾"')],
 ["escaped surrogate pair",true,add(String.raw`"extra":"\ud83d\udc3e"`)],
 ["escaped equivalent keys",false,add(String.raw`"extra":1,"\u0065xtra":2`)],
 ["duplicate known key",false,add('"schema_version":1')],
 ["duplicate nested key",false,add('"extra":{"x":1,"x":2}')],
 ["different scopes",true,add('"extra":[{"x":1},{"x":2}]')],
 ["unpaired high surrogate",false,add(String.raw`"extra":"\ud800"`)],
 ["unpaired low surrogate",false,add(String.raw`"extra":"\udc00"`)],
 ["unpaired surrogate key",false,add(String.raw`"\udc00":0`)],
 ["BOM",false,"\uFEFF"+base],
 ["invalid UTF-8",false,Buffer.concat([Buffer.from(base.slice(0,-1)+',"extra":"'),Buffer.from([0xc0,0xaf]),Buffer.from('"}')])],
 ["NaN",false,add('"extra":NaN')],
 ["Infinity",false,add('"extra":Infinity')],
 ["exponent overflow",false,add('"extra":1e999')],
 ["largest safe integer",true,add('"extra":9007199254740991')],
 ["unsafe integer",false,add('"extra":9007199254740992')],
 ["negative unsafe integer",false,add('"extra":-9007199254740992')],
 ["valid exponent",true,add('"extra":1.25e-2')],
 ["leading zero",false,add('"extra":01')],
 ["comments",false,add('"extra":/* comment */1')],
 ["invalid escape",false,add(String.raw`"extra":"\q"`)],
 ["trailing comma",false,base.slice(0,-1)+",}"],
 ["trailing content",false,base+" {}"],
 ["depth at limit",true,add('"extra":'+"[".repeat(63)+"0"+"]".repeat(63))],
 ["depth over limit",false,add('"extra":'+"[".repeat(64)+"0"+"]".repeat(64))],
 ["raw byte limit",false,base+" ".repeat(262144)]
];
for(const [name,accepted,raw] of cases)test(name,()=>{
  const bytes=Buffer.isBuffer(raw)?raw:Buffer.from(raw);
  const parse=()=>validateWalkthrough(parseWalkthroughJSON(bytes));
  if(accepted)assert.doesNotThrow(parse);else assert.throws(parse);
  const ruby=spawnSync("ruby",[bridge,"parse"],{input:bytes,encoding:"utf8"});
  assert.equal(ruby.status===0,accepted,ruby.stderr);
});
test("real asset loader rejects ambiguous manifest before rendering",t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"raw-walkthrough-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  createFixture(root);
  const file=path.join(root,"walkthrough.json"),raw=fs.readFileSync(file,"utf8");
  assert.doesNotThrow(()=>loadWalkthrough(root));
  fs.writeFileSync(file,raw.slice(0,-1)+',"schema_version":1}');
  assert.throws(()=>loadWalkthrough(root),/duplicate key/);
});
