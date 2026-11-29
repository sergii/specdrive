// Exercise the packaged CLI without repository-relative code, dependencies or test runners.
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto"),{spawnSync}=require("node:child_process");
const {createFixture}=require("./fixture.cjs");
const root=path.resolve(__dirname,"../..");
test("isolated package walkthrough CLI",t=>{
  const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"viewer-package-")));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const pkg=path.join(tmp,"viewer"),bundle=path.join(tmp,"bundle"),output=path.join(tmp,"walkthrough.html");
  const invoke=(command,args)=>spawnSync(command,args,{cwd:tmp,encoding:"utf8",env:{...process.env,NODE_PATH:"",RUBYLIB:"",BUNDLE_GEMFILE:"",RUBYOPT:""}});
  const built=invoke("ruby",[path.join(root,"viewer/build.rb"),pkg]);assert.equal(built.status,0,built.stderr);
  createFixture(bundle);
  const inventory=JSON.parse(fs.readFileSync(path.join(pkg,"manifest.json"),"utf8"));
  const files=inventory.files.map(e=>e.file);
  for(const file of ["walkthrough/build.cjs","walkthrough/load.cjs","walkthrough/player.js","walkthrough/player.html","protocol/validate_walkthrough.cjs","protocol/walkthrough-v1.schema.json"])assert.ok(files.includes(file),file);
  for(const e of inventory.files){
    const b=fs.readFileSync(path.join(pkg,e.file));
    assert.equal(b.length,e.size_bytes);assert.equal(crypto.createHash("sha256").update(b).digest("hex"),e.sha256);
    assert.ok(!/^(adapters|examples|test|node_modules)\//.test(e.file));
  }
  assert.ok(!files.some(f=>/fixture|check_browser|check_player/.test(f)));
  const cli=path.join(pkg,"bin/viewer");
  const version=invoke("ruby",[cli,"--version"]);assert.equal(version.status,0,version.stderr);
  const result=invoke("ruby",[cli,"walkthrough",bundle,output]);assert.equal(result.status,0,result.stderr);
  const html=fs.readFileSync(output,"utf8");assert.ok(html.includes("domstride.walkthrough"));assert.ok(html.includes("context-tooltip"));
  assert.notEqual(invoke("ruby",[cli,"walkthrough",bundle,output]).status,0);
  assert.notEqual(invoke("ruby",[cli,"walkthrough",bundle]).status,0);
  fs.appendFileSync(path.join(bundle,"assets/frame.html"),"tamper");
  const bad=path.join(tmp,"bad.html"),rejected=invoke("ruby",[cli,"walkthrough",bundle,bad]);
  assert.notEqual(rejected.status,0);assert.ok(!fs.existsSync(bad));
  assert.equal(fs.readFileSync(output,"utf8"),html);
});
