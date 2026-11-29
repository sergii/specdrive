const test=require("node:test");
const assert=require("node:assert/strict");
const fixture=require("./fixtures/walkthrough-v1.metadata.json");
const {validateWalkthrough}=require("./validate_walkthrough.cjs");
const fresh=()=>structuredClone(fixture);
test("independent variants and missing evidence",()=>assert.deepEqual(validateWalkthrough(fresh()),{assetCount:2,assetBytes:384}));
test("unknown additive fields remain compatible",()=>{const m=fresh();m.future={anything:true};m.variants[0].steps[0].future=true;assert.doesNotThrow(()=>validateWalkthrough(m))});
const invalid={
  version:m=>m.schema_version=2,
  format:m=>m.format="domstride.case",
  duplicateVariant:m=>m.variants[1].id=m.variants[0].id,
  duplicateStep:m=>m.variants[0].steps[1].id=m.variants[0].steps[0].id,
  duplicateSemantic:m=>m.variants[0].steps[1].semantic_id="search",
  badViewport:m=>m.variants[0].viewport.width=0,
  missingSource:m=>delete m.variants[0].source.run_id,
  traversal:m=>m.variants[0].steps[0].evidence.file="assets/../secret.png",
  remote:m=>m.variants[0].steps[0].evidence.file="https://example.com/image.png",
  invalidHash:m=>m.variants[0].steps[0].evidence.sha256="bad",
  wrongExtension:m=>m.variants[0].steps[0].evidence.file="assets/search.html",
  wrongTarget:m=>m.variants[0].steps[0].target={kind:"marker",key:"search"},
  outsideViewport:m=>m.variants[0].steps[0].target.x=1.1,
  absentEvidenceTarget:m=>m.variants[0].steps[1].target={kind:"point",x:.2,y:.2},
  tooLarge:m=>m.variants[0].steps[0].evidence.size_bytes=8388609,
  conflictingAsset:m=>{const s=m.variants[0].steps[0];m.variants[0].steps[1].evidence={...s.evidence,size_bytes:129}},
  excessiveMetadata:m=>m.future="x".repeat(262144)
};
for(const [name,edit] of Object.entries(invalid))test("reject "+name,()=>{const m=fresh();edit(m);assert.throws(()=>validateWalkthrough(m),/Invalid walkthrough/)});
