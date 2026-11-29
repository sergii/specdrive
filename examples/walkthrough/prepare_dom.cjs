// Explicit offline preparation of derived DOM evidence. Requires parse5 only here.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {parseFragment}=require("parse5");
const {loadWalkthrough}=require("../../viewer/walkthrough/load.cjs");
const {writeWalkthrough}=require("../../adapters/protocol/write_walkthrough.cjs");
const allowed=new Set("div span p h1 h2 h3 h4 h5 h6 header main section article footer nav ul ol li strong em b i small pre code br hr table thead tbody tr th td label button input select option".split(" "));
const escape=s=>s.replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function redactDOM(markup,target,approvedText){
  const source=parseFragment(markup),seen={count:0,markers:0};
  function copy(n,depth){
    if(++seen.count>10000||depth>64)throw Error("DOM privacy complexity limit");
    if(n.nodeName==="#text")return /^\s*$/u.test(n.value)?" ":escape(approvedText.has(n.value)?n.value:"[redacted]");
    if(n.namespaceURI!=="http://www.w3.org/1999/xhtml"||!allowed.has(n.tagName))return "";
    const attrs=Object.fromEntries((n.attrs||[]).map(a=>[a.name,a.value]));
    if(Object.hasOwn(attrs,"data-walkthrough-private")||Object.hasOwn(attrs,"hidden")||attrs["aria-hidden"]==="true"||Object.hasOwn(attrs,"style"))return "";
    if(n.tagName==="input"&&!["text","search","email","number"].includes(attrs.type))return "";
    let marker="";
    if(target&&attrs["data-walkthrough-key"]===target.key){seen.markers++;marker=' data-walkthrough-key="target"'}
    if(n.tagName==="input")return '<input type="'+attrs.type+'" value="[redacted]"'+marker+'>';
    if(n.tagName==="br"||n.tagName==="hr")return "<"+n.tagName+marker+">";
    const body=(n.childNodes||[]).map(c=>copy(c,depth+1)).join("");
    return "<"+n.tagName+marker+(n.tagName==="button"?' type="button"':"")+">"+body+"</"+n.tagName+">";
  }
  const output=source.childNodes.map(n=>copy(n,0)).join("")||"<p>[redacted]</p>";
  if(seen.markers>1)throw Error("Ambiguous DOM target after privacy transformation");
  return {markup:output,target:seen.markers===1?{kind:"marker",key:"target"}:undefined};
}
function prepareDOM(input,destination,{approvedText=[]}={}){
  if(!Array.isArray(approvedText)||approvedText.length>256||approvedText.some(s=>typeof s!=="string"||Buffer.byteLength(s)>2048))throw Error("Invalid exact text allowlist");
  const approved=new Set(approvedText),{manifest,assets}=loadWalkthrough(input);
  const variants=manifest.variants.map(v=>({...v,steps:v.steps.map(s=>{
    const {evidence,target,...step}=s;
    if(!evidence)return step;
    const a=assets[evidence.file];
    if(a.kind==="screenshot")return {...step,kind:a.kind,bytes:Buffer.from(a.data,"base64"),...(target?{target}:{})};
    const result=redactDOM(a.markup,target,approved),bytes=Buffer.from(result.markup);
    return {...step,kind:"dom_snapshot",bytes,...(result.target?{target:result.target}:{}),derivation:{policy:"dom-minimize-v1",source_sha256:evidence.sha256,derived_sha256:crypto.createHash("sha256").update(bytes).digest("hex")}};
  })}));
  return writeWalkthrough(destination,{guide_id:manifest.guide_id,title:manifest.title,variants});
}
if(require.main===module){try{
  const args=process.argv.slice(2);
  if(args.length<2||args.length>3)throw Error("Usage: node examples/walkthrough/prepare_dom.cjs BUNDLE NEW_BUNDLE [EXACT_TEXT_ALLOWLIST_JSON]");
  const approvedText=args[2]?JSON.parse(fs.readFileSync(args[2],"utf8")):[];
  console.log(prepareDOM(args[0],args[1],{approvedText}));
}catch(e){console.error(e.message);process.exitCode=1}}
module.exports={prepareDOM,redactDOM};
