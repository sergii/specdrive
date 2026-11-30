"use strict";
const {manifest,assets}=JSON.parse(document.getElementById("payload").textContent);
const $=id=>document.getElementById(id);
const select=$("variant"),stage=$("stage"),media=$("media"),hotspot=$("hotspot");
let variant=manifest.variants[0],index=0,generation=0,layout=()=>{};
const tooltip=$("context-tooltip"), reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");
let transition=null;
const localNav=$("hotspot-nav");
const actionIcons={"fill":["text-cursor-input","Text input",[["path",{"d":"M5 4h1a3 3 0 0 1 3 3 3 3 0 0 1 3-3h1"}],["path",{"d":"M13 20h-1a3 3 0 0 1-3-3 3 3 0 0 1-3 3H5"}],["path",{"d":"M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1"}],["path",{"d":"M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7"}],["path",{"d":"M9 7v10"}]]],"select":["list-filter","Select option",[["path",{"d":"M3 6h18"}],["path",{"d":"M7 12h10"}],["path",{"d":"M10 18h4"}]]],"click":["mouse-pointer-click","Click",[["path",{"d":"M14 4.1 12 6"}],["path",{"d":"m5.1 8-2.9-.8"}],["path",{"d":"m6 12-1.9 2"}],["path",{"d":"M7.2 2.2 8 5.1"}],["path",{"d":"M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"}]]],"submit":["send","Submit",[["path",{"d":"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"}],["path",{"d":"m21.854 2.147-10.94 10.939"}]]],"navigate":["external-link","Navigation",[["path",{"d":"M15 3h6v6"}],["path",{"d":"M10 14 21 3"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"}]]],"assert":["circle-check","Verification",[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]]],"setup":["package","Setup",[["path",{"d":"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"}],["path",{"d":"M12 22V12"}],["path",{"d":"m3.3 7 7.703 4.734a2 2 0 0 0 1.994 0L20.7 7"}],["path",{"d":"m7.5 4.27 9 5.15"}]]],"action":["play","Action",[["polygon",{"points":"6 3 20 12 6 21 6 3"}]]],"hourglass":["hourglass","Transition",[["path",{"d":"M5 22h14"}],["path",{"d":"M5 2h14"}],["path",{"d":"M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"}],["path",{"d":"M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"}]]],"form":["file-pen-line","Fill form",[["path",{"d":"m18 5-2.414-2.414A2 2 0 0 0 14.172 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2"}],["path",{"d":"M21.378 12.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"}],["path",{"d":"M8 18h1"}]]]};
function renderActionIcon(action){
  const [name,label,elements]=Object.hasOwn(actionIcons,action)?actionIcons[action]:actionIcons.action;
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  for(const [key,value] of Object.entries({viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"}))svg.setAttribute(key,value);
  svg.dataset.lucide=name;
  for(const [tag,attrs] of elements){const el=document.createElementNS(svg.namespaceURI,tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);svg.append(el)}
  hotspot.replaceChildren(svg);
  return label;
}
function placeLocalNav(){
  localNav.hidden=true;if(hotspot.hidden)return;
  const s=stage.getBoundingClientRect(),h=hotspot.getBoundingClientRect();
  const x=h.left+h.width/2-s.left,y=h.top+h.height/2-s.top,m=4,gap=5;
  if(x<0||y<0||x>s.width||y>s.height)return;
  localNav.hidden=false;
  const w=localNav.offsetWidth,t=localNav.offsetHeight;
  if(s.width<w+2*m){localNav.hidden=true;return}
  const top=[y-h.height/2-gap-t,y+h.height/2+gap].find(v=>v>=m&&v+t<=s.height-m);
  if(top===undefined){localNav.hidden=true;return}
  localNav.style.left=Math.max(m,Math.min(s.width-w-m,x-w/2))+"px";
  localNav.style.top=top+"px";
}
function cancelTransition(){if(transition)transition.cancel();transition=null;delete stage.dataset.transitioning}
function transitionPolicy(guided,hasEvidence,reduced){return guided&&hasEvidence&&!reduced?"fade":"none"}
function showTransition(node,guided){
  cancelTransition();
  if(transitionPolicy(guided,true,reducedMotion.matches)!=="fade"||typeof node.animate!=="function")return;
  const animation=node.animate([{opacity:.55},{opacity:1}],{duration:240,easing:"ease-out"});
  transition=animation;stage.dataset.transitioning="true";
  const done=()=>{if(transition===animation){transition=null;delete stage.dataset.transitioning}};
  animation.finished.then(done,done);
}
reducedMotion.addEventListener("change",e=>{if(e.matches)cancelTransition()});
function placeTooltip(){
  placeLocalNav();tooltip.hidden=true;if(hotspot.hidden)return;
  const s=stage.getBoundingClientRect(),h=hotspot.getBoundingClientRect();
  const x=h.left+h.width/2-s.left,y=h.top+h.height/2-s.top;
  if(x<0||y<0||x>s.width||y>s.height)return;
  tooltip.style.left="10px";tooltip.style.top="10px";tooltip.hidden=false;
  const w=tooltip.offsetWidth,t=tooltip.offsetHeight,gap=30,m=10;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  if(s.width<w+2*m||s.height<t+2*m){tooltip.hidden=true;return}
  const candidates=[[clamp(x-w/2,m,s.width-w-m),y+gap],[clamp(x-w/2,m,s.width-w-m),y-gap-t],[x+gap,clamp(y-t/2,m,s.height-t-m)],[x-gap-w,clamp(y-t/2,m,s.height-t-m)]];
  const nav=localNav.hidden?null:localNav.getBoundingClientRect();
  const p=candidates.find(([a,b])=>a>=m&&b>=m&&a+w<=s.width-m+.1&&b+t<=s.height-m+.1&&(!nav||a+w+4<=nav.left-s.left||a>=nav.right-s.left+4||b+t+4<=nav.top-s.top||b>=nav.bottom-s.top+4));
  if(!p){tooltip.hidden=true;return}
  tooltip.style.left=p[0]+"px";tooltip.style.top=p[1]+"px";
}
new MutationObserver(placeTooltip).observe(hotspot,{attributes:true,attributeFilter:["hidden"]});
$("title").textContent=manifest.title;
for(const v of manifest.variants){const option=document.createElement("option");option.value=v.id;option.textContent=v.application+" · "+v.id;select.append(option)}
// Parse into an inert template, copy only allowlisted HTML nodes and attributes.
// Styles, scripts, URLs, forms, custom elements, SVG and external resources are not retained.
const allowed=new Set("div span p h1 h2 h3 h4 h5 h6 header main section article footer nav ul ol li strong em b i small pre code br hr table thead tbody tr th td label button input select option".split(" "));
function safeMarkup(markup){
  const source=document.createElement("template");source.innerHTML=markup;
  const out=document.createElement("div");let count=0;
  function copy(node,parent,depth){
    if(++count>10000||depth>64)throw Error("DOM complexity limit");
    if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return}
    if(node.nodeType!==1||node.namespaceURI!=="http://www.w3.org/1999/xhtml"||!allowed.has(node.localName))return;
    const el=document.createElement(node.localName);
    const key=node.getAttribute("data-walkthrough-key");
    if(key&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(key))el.setAttribute("data-walkthrough-key",key);
    if(node.localName==="button")el.type="button";
    if(node.localName==="input"){
      el.type="text";
      if(["text","search","email","number"].includes(node.getAttribute("type")))el.type=node.getAttribute("type");
      // Do not reveal values of unsupported input types (e.g. passwords).
      if(["text","search","email","number"].includes(node.getAttribute("type")))el.setAttribute("value",(node.getAttribute("value")||"").slice(0,1024));
      el.readOnly=true;
    }
    parent.append(el);for(const child of node.childNodes)copy(child,el,depth+1);
  }
  for(const child of source.content.childNodes)copy(child,out,0);
  return out.innerHTML;
}
function setPoint(x,y){hotspot.style.left=x+"px";hotspot.style.top=y+"px";hotspot.hidden=index===variant.steps.length-1;placeTooltip()}
function clearMedia(message){cancelTransition();tooltip.hidden=true;media.replaceChildren();stage.style.height="";stage.style.width="";hotspot.hidden=true;layout=()=>{};const p=document.createElement("p");p.className="note";p.textContent=message;media.append(p)}
function render(guided=false){
  cancelTransition();tooltip.hidden=true;
  const token=++generation,step=variant.steps[index];layout=()=>{};hotspot.hidden=true;media.replaceChildren();stage.style.height="";stage.style.width="";
  $("step-title").textContent=step.title;$("description").textContent=step.description;
  $("tooltip-title").textContent=step.title;$("tooltip-description").textContent=step.description;hotspot.setAttribute("aria-label",renderActionIcon(step.action)+": "+step.title+" (next step)");
  $("counter").textContent=(index+1)+" / "+variant.steps.length;$("progress").max=variant.steps.length;$("progress").value=index+1;
  $("back").disabled=index===0;$("next").disabled=index===variant.steps.length-1;
  $("hotspot-back").disabled=index===0;$("hotspot-next").disabled=index===variant.steps.length-1;
  $("hotspot-counter").textContent=(index+1)+" / "+variant.steps.length;
  $("viewport").textContent=variant.viewport.width+" × "+variant.viewport.height+" logical px";
  $("source").textContent="Producer: "+variant.source.producer+" · Run: "+variant.source.run_id;
  if(!step.evidence){$("evidence").textContent="No evidence supplied";clearMedia("This step has instructions only.");return}
  const asset=assets[step.evidence.file];
  if(asset.kind==="screenshot"){
    $("evidence").textContent=step.capture_privacy?.policy==="required-mask-v1"?"Masked capture PNG · declared policy, integrity checked":"Captured PNG · integrity checked";
    const img=document.createElement("img");img.alt=step.title;
    stage.style.width=asset.width+"px";media.append(img);
    layout=()=>{if(token!==generation||!img.complete||!img.naturalWidth)return;
      if(step.target)setPoint(step.target.x*img.clientWidth,step.target.y*img.clientHeight)};
    img.onload=()=>{if(token!==generation)return;layout();showTransition(img,guided)};img.onerror=()=>{if(token===generation)clearMedia("PNG could not be decoded.")};
    img.src="data:image/png;base64,"+asset.data;
  }else{
    $("evidence").textContent=step.derivation?.policy==="dom-minimize-v1"?"Derived DOM · declared minimization, not original pixels":"Reconstructed DOM · restricted markup, not original pixels";
    let markup;try{markup=safeMarkup(asset.markup)}catch{clearMedia("Snapshot exceeds safe preview limits.");return}
    const frame=document.createElement("iframe");frame.title="Inert reconstructed application";frame.setAttribute("sandbox","allow-same-origin");
    const {width,height}=variant.viewport;stage.style.width=width+"px";
    frame.style.width=width+"px";frame.style.height=height+"px";
    frame.onload=()=>{
      if(token!==generation)return;
      const doc=frame.contentDocument;
      if(!doc?.body?.hasAttribute("inert"))return;
      const matches=step.target?[...doc.querySelectorAll("[data-walkthrough-key]")].filter(e=>e.getAttribute("data-walkthrough-key")===step.target.key):[];
      const target=matches.length===1?matches[0]:null;
      if(step.target&&!target)$("evidence").textContent+=" · Target unavailable";
      if(target)target.scrollIntoView({block:"center",inline:"center"});
      layout=()=>{
        if(token!==generation)return;
        const fit=Math.min(1,stage.clientWidth/width);
        frame.style.transform="scale("+fit+")";stage.style.height=height*fit+"px";
        if(!target)return;
        const r=target.getBoundingClientRect();
        const x=r.left+r.width/2,y=r.top+r.height/2;
        if(r.width>0&&r.height>0&&x>=0&&x<=width&&y>=0&&y<=height)setPoint(x*fit,y*fit);
        else hotspot.hidden=true;
      };
      frame.contentWindow.addEventListener("scroll",layout);
      layout();showTransition(frame,guided);
    };
    frame.srcdoc='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'"><style>body{margin:16px;font:16px/1.5 system-ui;color:#172033}button,input,select{font:inherit;max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:6px}</style></head><body inert>'+markup+'</body></html>';
    media.append(frame);
    stage.style.height=height*Math.min(1,stage.clientWidth/width)+"px";
  }
}
function move(delta,guided=false){index=Math.max(0,Math.min(variant.steps.length-1,index+delta));$("notice").textContent="";render(guided)}
$("hotspot-back").onclick=()=>move(-1);$("hotspot-next").onclick=()=>move(1);$("back").onclick=()=>move(-1);$("next").onclick=()=>move(1);hotspot.onclick=()=>move(1,true);$("restart").onclick=()=>{index=0;$("notice").textContent="";render()};
select.onchange=()=>{const semantic=variant.steps[index].semantic_id;variant=manifest.variants.find(v=>v.id===select.value);const next=variant.steps.findIndex(s=>s.semantic_id===semantic);index=next<0?0:next;$("notice").textContent=next<0?"This variant has a different workflow. Showing its first step.":"";render()};
document.addEventListener("keydown",e=>{if(e.target.matches("select,input,button"))return;if(e.key==="ArrowRight")move(1);if(e.key==="ArrowLeft")move(-1)});
new ResizeObserver(()=>{layout();placeTooltip()}).observe(stage);
render();
