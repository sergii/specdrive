// Preflight raw JSON before native parsing can discard duplicate keys or round unsafe integers.
// Restricted experimental wire profile; not a replacement for JSON.parse.
const {TextDecoder}=require("node:util");
const LIMIT=256*1024, MAX=Number.MAX_SAFE_INTEGER;
function parseWalkthroughJSON(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length>LIMIT)throw Error("Invalid walkthrough JSON: byte limit");
  const raw=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
  let i=0;
  const fail=reason=>{throw Error("Invalid walkthrough JSON: "+reason)};
  const ws=()=>{while(i<raw.length&&" \t\r\n".includes(raw[i]))i++};
  const strings=/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y;
  const numbers=/-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
  function string(){
    strings.lastIndex=i;const m=strings.exec(raw);if(!m)fail("string");
    i=strings.lastIndex;const decoded=JSON.parse(m[0]);
    if(/[\uD800-\uDFFF]/u.test(decoded))fail("unpaired surrogate");
    return decoded;
  }
  function value(depth){
    ws();const c=raw[i];
    if(c==="{"||c==="["){
      if(depth>=64)fail("nesting limit");
      const object=c==="{",end=object?"}":"]",keys=new Set();i++;ws();
      if(raw[i]===end){i++;return}
      for(;;){
        ws();
        if(object){const key=string();if(keys.has(key))fail("duplicate key");keys.add(key);ws();if(raw[i++]!==":")fail("colon")}
        value(depth+1);ws();
        if(raw[i]===end){i++;return}
        if(raw[i++]!==",")fail("separator");
      }
    }
    if(c==='"'){string();return}
    for(const literal of ["true","false","null"])if(raw.startsWith(literal,i)){i+=literal.length;return}
    numbers.lastIndex=i;const match=numbers.exec(raw);
    if(!match)fail("value");
    i=numbers.lastIndex;
    const n=Number(match[0]);
    if(!Number.isFinite(n)||Math.abs(n)>MAX)fail("numeric range");
  }
  value(0);ws();if(i!==raw.length)fail("trailing input");
  return JSON.parse(raw);
}
module.exports={parseWalkthroughJSON};
