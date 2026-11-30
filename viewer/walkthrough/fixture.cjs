const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto"),zlib=require("node:zlib");
function chunk(type,data){
  const body=Buffer.concat([Buffer.from(type),data]);let crc=0xffffffff;
  for(const b of body){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
  const h=Buffer.alloc(4),t=Buffer.alloc(4);h.writeUInt32BE(data.length);t.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([h,body,t]);
}
function png(){
  const w=320,h=200,header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
  const pixels=Buffer.alloc((1+w*3)*h,210);for(let y=0;y<h;y++)pixels[y*(1+w*3)]=0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",zlib.deflateSync(pixels)),chunk("IEND",Buffer.alloc(0))]);
}
function createFixture(root){
  fs.mkdirSync(path.join(root,"assets"),{recursive:true});
  function asset(kind,name,bytes){const file="assets/"+name;fs.writeFileSync(path.join(root,file),bytes);return {kind,file,size_bytes:bytes.length,sha256:crypto.createHash("sha256").update(bytes).digest("hex")}}
  const screenshot=asset("screenshot","frame.png",png());
  const dom=asset("dom_snapshot","frame.html",Buffer.from('<h1>Find an item</h1><input type="search" value="carrier" data-walkthrough-key="search"><script>parent.__executed=true</script><img src="https://example.invalid/track"><button onclick="parent.__executed=true">Search</button>'));
  const step=(id,semantic_id,evidence,target,action)=>({id,semantic_id,title:semantic_id,description:"Synthetic instruction",evidence,...(target?{target}:{}),...(action?{action}:{})});
  const manifest={format:"domstride.walkthrough",schema_version:1,guide_id:"fixture",title:"Synthetic guide </script><script>window.__executed=true</script>",variants:[
    {id:"desktop",application:"desktop",viewport:{width:1024,height:720},source:{producer:"fixture",run_id:"desktop-run"},steps:[step("1","search",screenshot,{kind:"point",x:.5,y:.5},"click"),step("2","done",screenshot)]},
    {id:"mobile",application:"mobile",viewport:{width:390,height:844},source:{producer:"fixture",run_id:"mobile-run"},steps:[step("1","menu",null),step("2","search",dom,{kind:"marker",key:"search"},"fill"),step("3","done",null)]}
  ]};
  fs.writeFileSync(path.join(root,"walkthrough.json"),JSON.stringify(manifest));return manifest;
}
module.exports={createFixture};
