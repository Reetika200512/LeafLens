/// <reference types="vite/client" />
import type { Catalog } from "./FieldGuide";
import type { Analysis } from "./Results";

export const hosted=import.meta.env.MODE==="hosted";

type Model={version:string; labels:string[]; size:number; threshold:number; url:string};
export type BrowserRelease={
  catalog:Catalog; reports:Record<string,[Analysis["report"],Analysis["report"]]>;
  photos:Record<string,string>; samples:Record<string,{url:string;label:string}>;
  general:{url:string;version:string}; studio:Model;
  field:Model & {kernel:string; rows:number; temperature:number; gamma:number};
};

let pending:Promise<BrowserRelease>|undefined;
function release(){
  return pending??=fetch("/leaf/catalog.json",{cache:"no-cache"}).then(async r=>{
    if(!r.ok)throw Error();
    const data=await r.json() as BrowserRelease;
    if(data.catalog.labels.length!==38||!data.field.kernel||!data.studio.url)throw Error();
    return data;
  }).catch(e=>{pending=undefined;throw e});
}

// The desktop server keeps its original endpoints. The hosted build runs the
// predictors in the browser and never forwards a FormData object to the network.
export async function appRequest(path:string, init:RequestInit={}):Promise<Response> {
  if(!hosted)return fetch(path,init);
  const url=new URL(path,location.origin);
  const data=await release();
  const json=(payload:unknown)=>Response.json(payload);
  init.signal?.throwIfAborted();
  switch(url.pathname){
    case "/health":
      return json({status:"ok",model_ready:typeof WebAssembly!=="undefined",field:true,studio:true,
        model_version:data.field.version});
    case "/catalog":return json({...data.catalog,photos:data.photos,samples:data.samples});
    case "/predict":
    case "/identify":{
      const file=init.body instanceof FormData ? init.body.get("file"):null;
      if(!(file instanceof File)) throw Error("Missing photo");
      const {predict}=await import("./portable");
      return predict(file,url,data,init.signal);
    }
    case "/feedback":{
      const vote=JSON.parse(String(init.body));
      const key=["leaflens.vote",vote.model_version,vote.label,vote.helpful].join(".");
      localStorage.setItem(key,String(Number(localStorage.getItem(key))+1));
      return json({recorded:true});
    }
    case "/community":{
      const key="leaflens.hosted.board.v1";
      const posts=JSON.parse(localStorage.getItem(key)??"[]");
      if(init.method==="POST"){
        const item=JSON.parse(String(init.body));
        const id=Date.now();
        posts.unshift({...item,id,created:new Date().toISOString()});
        localStorage.setItem(key,JSON.stringify(posts));
        return json({id});
      }
      return json(posts);
    }
    case "/places":
    case "/forecast":{
      const payload=JSON.parse(String(init.body));
      const locations=url.pathname==="/places";
      const api=new URL(locations?"https://geocoding-api.open-meteo.com/v1/search":"https://api.open-meteo.com/v1/forecast");
      api.search=locations?new URLSearchParams({name:payload.name,count:"8"}).toString():
        new URLSearchParams({latitude:payload.latitude,longitude:payload.longitude,timezone:"auto",forecast_days:"7",
          daily:"temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration",
          hourly:"relative_humidity_2m"}).toString();
      const response=await fetch(api,{signal:init.signal,referrerPolicy:"no-referrer"});
      if(!response.ok)return response;
      const body=await response.json();
      if(locations)return json((body.results??[]).map((row:Record<string,string>)=>({
        name:[...new Set([row.name,row.admin2,row.admin1,row.country].filter(Boolean))].join(", "),
        latitude:Math.round(Number(row.latitude)*1000)/1000,
        longitude:Math.round(Number(row.longitude)*1000)/1000
      })));
      const {daily,hourly}=body;
      if(daily.time.length!==7)throw Error("Missing days");
      let previous=false;
      return json(daily.time.map((date:string,i:number)=>{
        const high=daily.temperature_2m_max[i],low=daily.temperature_2m_min[i],
          rain=daily.precipitation_sum[i],et=daily.et0_fao_evapotranspiration[i];
        const humidity=hourly.relative_humidity_2m.filter((_:number,j:number)=>hourly.time[j].startsWith(date));
        if(humidity.length<23||![high,low,rain,et,...humidity].every(Number.isFinite))throw Error("Missing weather");
        const humid_hours=humidity.filter((x:number)=>x>=90).length;
        const conducive=low>=10&&humid_hours>=6;
        const hutton=previous&&conducive;
        previous=conducive;
        return {date,high,low,rain,et,humid_hours,conducive,hutton};
      }));
    }
    default:{
      const sample=Object.values(data.samples).find(s=>s.url===url.pathname);
      if(!sample&&!Object.values(data.photos).includes(url.pathname))throw Error("Unknown reference");
      const r=await fetch(url.pathname,{signal:init.signal});
      if(!sample||!r.ok)return r;
      return new Response(r.body,{headers:{"Content-Type":"image/jpeg","X-Sample-Label":sample.label}});
    }
  }
}

export function examplePath(label:string,library:Catalog){
  return hosted?library.photos?.[label]:"/example/"+encodeURIComponent(label);
}
export function samplePath(library:Catalog){
  return hosted?library.samples?.default.url:"/sample?mode=default";
}

export async function browserOverlay(file:File,field:boolean,label:string,signal:AbortSignal){
  if(!hosted)throw Error();
  const {overlay}=await import("./portable");
  return overlay(file,field?"field":"studio",label,await release(),signal);
}
