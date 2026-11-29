const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto"),{spawnSync}=require("node:child_process");
const {buildProtocol}=require("./build.cjs");
test("isolated protocol distribution and portable conformance vectors",t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"protocol-dist-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const out=path.join(root,"contract"),other=path.join(root,"second");
  buildProtocol(out);buildProtocol(other);
  const manifest=JSON.parse(fs.readFileSync(path.join(out,"manifest.json")));
  assert.equal(manifest.status,"experimental-preview");assert.equal(manifest.wire_version,1);
  const actual=fs.readdirSync(out,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>path.relative(out,path.join(e.parentPath||e.path,e.name))).sort();
  assert.deepEqual(actual,[...manifest.files.map(e=>e.file),"manifest.json"].sort());
  for(const e of manifest.files){
    const bytes=fs.readFileSync(path.join(out,e.file));
    assert.equal(bytes.length,e.size_bytes);assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"),e.sha256);
    assert.deepEqual(bytes,fs.readFileSync(path.join(other,e.file)));
    assert.ok(!/^(viewer|lib|adapters|node_modules|examples)\//.test(e.file));
  }
  assert.deepEqual(fs.readFileSync(path.join(out,"manifest.json")),fs.readFileSync(path.join(other,"manifest.json")));
  assert.throws(()=>buildProtocol(out),/EEXIST/);
  const vectors=JSON.parse(fs.readFileSync(path.join(out,"fixtures/conformance.json"))),base=JSON.parse(fs.readFileSync(path.join(out,"fixtures",vectors.base)));
  for(const c of vectors.cases){
    const m=structuredClone(base);
    for(const e of c.edits||[]){const obj=e.path.slice(0,-1).reduce((v,k)=>v[k],m);obj[e.path.at(-1)]=e.value}
    let raw=JSON.stringify(m);if(c.raw_append)raw=raw.slice(0,-1)+","+c.raw_append+"}";
    const node=spawnSync(process.execPath,["-e",'const fs=require("node:fs");const {parseWalkthroughJSON}=require("./node/parse_walkthrough.cjs");const {validateWalkthrough}=require("./node/validate_walkthrough.cjs");validateWalkthrough(parseWalkthroughJSON(fs.readFileSync(0)))'],{cwd:out,input:raw,encoding:"utf8",env:{...process.env,NODE_PATH:""}});
    const ruby=spawnSync("ruby",["-r","./ruby/parse_walkthrough","-r","./ruby/validate_walkthrough","-e",'WalkthroughMetadata.validate!(WalkthroughJSON.parse(STDIN.binmode.read))'],{cwd:out,input:raw,encoding:"utf8",env:{...process.env,RUBYLIB:"",RUBYOPT:"",BUNDLE_GEMFILE:""}});
    assert.equal(node.status===0,c.accept,c.id+": "+node.stderr);assert.equal(ruby.status===0,c.accept,c.id+": "+ruby.stderr);
  }
  console.log("Portable vectors:",vectors.cases.length,"; package files:",actual.length);
});
