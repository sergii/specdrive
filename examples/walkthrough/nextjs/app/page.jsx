"use client";
import {useEffect,useState} from "react";
const listings=[{name:"Travel carrier",description:"A gently used dog carrier."},{name:"Cat bed",description:"A soft bed."}];
export default function Page(){
  const [ready,setReady]=useState(false),[query,setQuery]=useState(""),[filter,setFilter]=useState(""),[detail,setDetail]=useState(null);
  useEffect(()=>setReady(true),[]);
  if(detail)return <main><h1>{detail.name}</h1><p>{detail.description}</p><button onClick={()=>setDetail(null)}>Back to listings</button></main>;
  return <main><h1>Find an item</h1><label htmlFor="query">Search</label><input id="query" type="search" value={query} disabled={!ready} onChange={e=>setQuery(e.target.value)}/><button disabled={!ready} onClick={()=>setFilter(query)}>Search listings</button><section>{listings.filter(item=>item.name.toLowerCase().includes(filter.toLowerCase())).map(item=><article key={item.name}><button onClick={()=>setDetail(item)}>{item.name}</button></article>)}</section></main>
}
