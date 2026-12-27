import * as ort from "onnxruntime-web/wasm";
import wasmAsset from "../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import type { BrowserRelease } from "./service";
import type { Condition } from "./FieldGuide";

ort.env.wasm.numThreads=1;
ort.env.wasm.wasmPaths={wasm:new URL(wasmAsset,location.origin).href};
const sessions=new Map<string,Promise<ort.InferenceSession>>();
function session(url:string){
  let task=sessions.get(url);
  if(!task){
    task=ort.InferenceSession.create(url,{executionProviders:["wasm"]}).catch(e=>{
      sessions.delete(url);
      throw e;
    });
    sessions.set(url,task);
  }
  return task;
}
let head:Promise<Float32Array>|undefined;
function coefficients(url:string){
  return head??=fetch(url).then(async r=>{
    if(!r.ok)throw Error("Field classifier unavailable");
    return new Float32Array(await r.arrayBuffer());
  }).catch(e=>{head=undefined;throw e});
}
const failure=(message:string)=>Response.json({detail:{message,code:"poor_photo"}},{status:422});

function softmax(logits:ArrayLike<number>){
  const max=Math.max(...Array.from(logits));
  const values=Array.from(logits,v=>Math.exp(v-max));
  const total=values.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(total)||total<=0)throw Error("Invalid logits");
  return values.map(v=>v/total);
}

function fieldScores(tokens:Float32Array, weights:Float32Array, model:BrowserRelease["field"]){
  const dim=384, size=dim*3;
  const patches=tokens.length/dim-1;
  const classes=model.labels.length;
  const offset=(model.rows+2)*size;
  if(patches!==256||weights.length!==offset+model.rows*classes)throw Error("Field model mismatch");
  const x=new Float64Array(size);
  for(let d=0;d<dim;d++){
    x[d]=tokens[d];
    let total=0,squares=0;
    for(let row=1;row<=patches;row++){
      const v=tokens[row*dim+d]; total+=v; squares+=v*v;
    }
    const mean=total/patches;
    x[dim+d]=mean;
    x[dim*2+d]=Math.sqrt(Math.max(0,squares/patches-mean*mean));
  }
  for(let base=0;base<size;base+=dim){
    let norm=0;
    for(let i=base;i<base+dim;i++){
      x[i]=(x[i]-weights[i])/weights[size+i];
      norm+=x[i]*x[i];
    }
    norm=Math.sqrt(3*norm)||1;
    for(let i=base;i<base+dim;i++)x[i]/=norm;
  }
  const logits=new Float64Array(classes);
  for(let row=0;row<model.rows;row++){
    let sim=0;
    const start=(row+2)*size;
    for(let i=0;i<size;i++)sim+=x[i]*weights[start+i];
    const k=Math.exp(model.gamma*(sim-1))/model.temperature;
    for(let j=0;j<classes;j++)logits[j]+=k*weights[offset+row*classes+j];
  }
  return softmax(logits);
}

type Mode="general"|"field"|"studio";
function canvas(side:number){
  const el=document.createElement("canvas");
  el.width=el.height=side;
  const ctx=el.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw Error("Canvas unavailable");
  ctx.imageSmoothingQuality="high";
  return ctx;
}

async function pixels(file:File,mode:Mode,size:number){
  const image=await createImageBitmap(file,{imageOrientation:"from-image"});
  try{
    const {width:w,height:h}=image;
    if(w*h>16000000||Math.min(w,h)<64)return null;
    const ctx=canvas(size);
    if(mode==="general"){
      const side=Math.min(w,h)*224/256;
      ctx.drawImage(image,(w-side)/2,(h-side)/2,side,side,0,0,size,size);
    }else if(mode==="field"){
      const base=canvas(192);
      base.drawImage(image,0,0,192,192);
      ctx.drawImage(base.canvas,0,0,size,size);
    }else ctx.drawImage(image,0,0,size,size);
    const rgb=ctx.getImageData(0,0,size,size).data;
    const count=size*size;
    let light=0,squares=0,leaf=0;
    const x=new Float32Array(3*count);
    const mean=[.485,.456,.406],std=[.229,.224,.225];
    for(let i=0;i<count;i++){
      const r=rgb[i*4],g=rgb[i*4+1],b=rgb[i*4+2];
      const y=.299*r+.587*g+.114*b;
      light+=y;
      squares+=y*y;
      if(g>b+7&&g>.8*r&&g>25)leaf++;
      for(let j=0;j<3;j++){
        const v=rgb[4*i+j];
        x[count*j+i]=mode==="general"?v/127.5-1:mode==="field"?(v/255-mean[j])/std[j]:v;
      }
    }
    light/=count;
    if(light<18||light>246||squares/count-light*light<81||leaf/count<.025)return null;
    return x;
  }finally{image.close()}
}

async function score(x:Float32Array,size:number,mode:Mode,data:BrowserRelease,signal?:AbortSignal|null){
  const [net,weights]=await Promise.all([session(data[mode].url),mode==="field"?coefficients(data.field.kernel):undefined]);
  signal?.throwIfAborted();
  const input=new ort.Tensor("float32",x,[1,3,size,size]);
  const outputs=await net.run({[net.inputNames[0]]:input});
  try{
    signal?.throwIfAborted();
    const values=outputs[net.outputNames[0]].data as Float32Array;
    if(weights)return fieldScores(values,weights,data.field);
    if(mode==="general")return softmax(values);
    return Array.from(values);
  }finally{input.dispose();Object.values(outputs).forEach(t=>t.dispose())}
}

export async function predict(file:File,url:URL,data:BrowserRelease,signal?:AbortSignal|null){
  const mode=url.pathname==="/identify"?"general":url.searchParams.get("mode")==="studio"?"studio":"field";
  const size=mode==="studio"?data.studio.size:224;
  const x=await pixels(file,mode,size);
  if(!x)return failure("Use a clear, evenly lit photo with a leaf filling the frame.");
  const scores=await score(x,size,mode,data,signal);
  const labels=mode==="general"?data.catalog.labels:data[mode].labels;
  if(scores.length!==labels.length||!scores.every(Number.isFinite))throw Error("Label mismatch");
  const ranked=labels.map((label,i)=>({label,score:scores[i]})).sort((a,b)=>b.score-a.score);
  const model_version=data[mode].version;
  if(mode==="general"){
    const crops:Record<string,number>={};
    for(const row of ranked){
      const key=row.label.split("___")[0];
      crops[key]=(crops[key]??0)+row.score;
    }
    const suggestion=Object.keys(crops).sort((a,b)=>crops[b]-crops[a])[0];
    return Response.json({candidates:ranked,crops,suggestion,model_version});
  }
  const candidates=ranked.slice(0,3).map(row=>({
    ...data.catalog.tomato.find((item:Condition)=>item.label===row.label),...row
  }));
  const threshold=data[mode].threshold;
  const first=candidates[0];
  const uncertain=first.score<threshold;
  const healthy=scores[labels.indexOf("Tomato___healthy")];
  return Response.json({model_version,candidates,threshold,uncertain,heatmap:null,
    health_screen:mode==="field"?(healthy>=.9?"healthy_like":healthy<=.1?"possible_stress":"review"):undefined,
    health_pattern:first.label.endsWith("___healthy")?"healthy_like":"possible_stress",
    report:data.reports[first.label][Number(uncertain)]});
}

// Display how much masking each of 16 patches reduces the top score.
export async function overlay(file:File,mode:"field"|"studio",label:string,data:BrowserRelease,signal:AbortSignal){
  const size=mode==="studio"?data.studio.size:224;
  const x=await pixels(file,mode,size);
  if(!x)throw Error();
  const index=data[mode].labels.indexOf(label);
  const base=(await score(x,size,mode,data,signal))[index];
  const deltas=[];
  const plane=size*size,step=size/4;
  const neutral=[0,1,2].map(c=>x.subarray(plane*c,plane*(c+1)).reduce((a,b)=>a+b,0)/plane);
  for(let cell=0;cell<16;cell++){
    const masked=x.slice();
    for(let c=0;c<3;c++)for(let i=0;i<step;i++){
      const pos=c*plane+(Math.floor(cell/4)*step+i)*size+cell%4*step;
      masked.fill(neutral[c],pos,pos+step);
    }
    deltas.push(Math.max(0,base-(await score(masked,size,mode,data,signal))[index]));
  }
  const peak=Math.max(...deltas);
  if(peak<=0)throw Error();
  const small=canvas(4);
  deltas.forEach((d,i)=>{
    small.fillStyle="rgba(255,60,24,"+d/peak*.72+")";
    small.fillRect(i%4,Math.floor(i/4),1,1);
  });
  const image=await createImageBitmap(file);
  const ctx=canvas(512);
  const scale=512/Math.max(image.width,image.height);
  ctx.canvas.width=Math.max(1,Math.round(image.width*scale));
  ctx.canvas.height=Math.max(1,Math.round(image.height*scale));
  image.close();
  ctx.drawImage(small.canvas,0,0,ctx.canvas.width,ctx.canvas.height);
  return ctx.canvas.toDataURL("image/png");
}
