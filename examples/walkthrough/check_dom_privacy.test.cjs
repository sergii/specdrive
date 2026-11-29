const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {createFixture}=require("../../viewer/walkthrough/fixture.cjs"),{loadWalkthrough}=require("../../viewer/walkthrough/load.cjs"),{publishWalkthrough}=require("../../viewer/walkthrough/publish.cjs"),{prepareDOM,redactDOM}=require("./prepare_dom.cjs");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
test("derived publication removes DOM canaries from actual exported bytes",t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"privacy-dom-")));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const input=path.join(root,"input"),derived=path.join(root,"derived"),published=path.join(root,"published");
  const m=createFixture(input),e=m.variants[1].steps[1].evidence;
  const secrets=["SECRET_TEXT","SECRET_VALUE","SECRET_PASSWORD","SECRET_HIDDEN","SECRET_STYLE","SECRET_SUBTREE","SECRET_ATTRIBUTE","SECRET_SCRIPT","SECRET_COMMENT","SECRET_OTHER_MARKER","SECRET_ENTITY"];
  const markup='<h1>Find an item</h1><p>SECRET_TEXT</p><input type="search" value="SECRET_VALUE" data-walkthrough-key="search" title="SECRET_ATTRIBUTE"><input type="password" value="SECRET_PASSWORD"><div hidden>SECRET_HIDDEN</div><p style="display:none">SECRET_STYLE</p><section data-walkthrough-private>SECRET_SUBTREE</section><script>SECRET_SCRIPT</script><!-- SECRET_COMMENT --><p data-walkthrough-key="SECRET_OTHER_MARKER">Search</p><p>SECRET&#95;ENTITY</p>';
  const original=Buffer.from(markup);e.size_bytes=original.length;e.sha256=hash(original);
  fs.writeFileSync(path.join(input,e.file),original);fs.writeFileSync(path.join(input,"walkthrough.json"),JSON.stringify(m));
  prepareDOM(input,derived,{approvedText:["Find an item","Search"]});
  const result=loadWalkthrough(derived),s=result.manifest.variants[1].steps[1],body=result.assets[s.evidence.file].markup;
  assert.ok(body.includes("Find an item")&&body.includes("Search")&&body.includes("[redacted]"));
  assert.deepEqual(s.target,{kind:"marker",key:"target"});
  assert.equal(s.derivation.source_sha256,e.sha256);assert.equal(s.derivation.derived_sha256,hash(Buffer.from(body)));assert.notEqual(s.evidence.sha256,e.sha256);
  assert.equal(s.evidence.sha256,s.derivation.derived_sha256);
  assert.equal(result.manifest.variants[0].steps[0].evidence.sha256,m.variants[0].steps[0].evidence.sha256);
  assert.deepEqual(fs.readFileSync(path.join(input,e.file)),original);
  publishWalkthrough(derived,published,{approved:true});
  for(const name of fs.readdirSync(published))for(const secret of secrets)assert.ok(!fs.readFileSync(path.join(published,name),"utf8").includes(secret),name+" "+secret);
  const html=fs.readFileSync(path.join(published,"player.html"),"utf8");
  const payload=JSON.parse(html.match(/<script type="application\/json" id="payload">([\s\S]*?)<\/script>/)[1]);
  assert.equal(payload.assets[s.evidence.file].markup,body);assert.deepEqual(payload.manifest.variants[1].steps[1].derivation,s.derivation);
  for(const secret of secrets)assert.ok(!JSON.stringify(payload).includes(secret));
});
test("redaction default denies text and all form values, removes sensitive target",()=>{
  const x=redactDOM('<div data-walkthrough-private><input type="search" data-walkthrough-key="search"></div><p>private</p>',{kind:"marker",key:"search"},new Set());
  assert.equal(x.target,undefined);assert.equal(x.markup,"<p>[redacted]</p>");
});
test("ambiguous surviving target rejected",()=>{
  assert.throws(()=>redactDOM('<p data-walkthrough-key="search">a</p><p data-walkthrough-key="search">b</p>',{kind:"marker",key:"search"},new Set()),/Ambiguous/);
});
test("foreign namespace, unsupported nodes and attributes are excluded",()=>{
  const x=redactDOM('<svg><text>hidden</text></svg><a href="https://example.invalid">hidden</a><p onclick="bad" class="private">safe</p>',null,new Set(["safe"]));
  assert.equal(x.markup,"<p>safe</p>");
});
