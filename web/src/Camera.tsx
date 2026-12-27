import { useContext, useEffect, useRef, useState } from "react";
import { cropName, useText } from "./lang";
import { Library, describe } from "./FieldGuide";
import { canRank, matchesFor, type Ranking } from "./CropReport";
import type { Analysis } from "./Results";
import { frameFrom, inspectFrame, nextReading, photograph, type Reading } from "./scan";
import "./camera.css";
import {appRequest,hosted} from "./service";

const messages = {
  opening:"Opening camera…|कैमरा खुल रहा है…|కెమెరా తెరుస్తోంది…",
  dark:"Move into brighter, even light.|समान रोशनी में जाएँ।|వెలుతురు ఉన్న చోటికి వెళ్లండి.",
  glare:"Move out of direct glare.|तेज़ चमक से बचें।|అధిక కాంతి నుంచి తప్పుకోండి.",
  framing:"Centre one leaf and move closer.|एक पत्ती बीच में रखें और पास जाएँ।|ఒక ఆకును మధ్యలో ఉంచి దగ్గరగా రండి.",
  focus:"Hold still and let the camera focus.|स्थिर रखें और फोकस होने दें।|కదలకుండా ఫోకస్ చేయండి.",
  ready:"Checking this frame…|फ्रेम जाँच रहे हैं…|ఫ్రేమ్ తనిఖీ చేస్తోంది…",
  scan:"Hold the same leaf steady.|उसी पत्ती को स्थिर रखें।|అదే ఆకును స్థిరంగా ఉంచండి.",
  stable:"Three frames agree|तीनों फ्रेम में समान संकेत|మూడు ఫ్రేముల్లో ఒకే సూచన",
  mixed:"Matches changed. Hold still or try a plain background.|मिलान बदल रहा है। स्थिर रखें या सादी पृष्ठभूमि लें।|పోలికలు మారాయి. కదలకుండా లేదా సాదా నేపథ్యంతో ప్రయత్నించండి.",
  weak:"No clear match. Try a closer angle or capture a photo for comparison.|स्पष्ट मिलान नहीं। पास से लें या तुलना के लिए फोटो खींचें।|స్పష్టమైన పోలిక లేదు. దగ్గరగా తీయండి లేదా పోల్చడానికి ఫోటో తీయండి.",
  single:"Only one reference for this crop. Capture a photo to compare.|इस फसल का एक वर्ग है। तुलना के लिए फोटो लें।|ఈ పంటకు ఒకే వర్గం. పోల్చడానికి ఫోటో తీయండి.",
  failed:"Check the connection or use Capture photo.|कनेक्शन जाँचें या फोटो लें।|కనెక్షన్ చూడండి లేదా ఫోటో తీయండి.",
  unavailable:"Camera unavailable. Allow camera access, close other camera apps, or choose a photo.|कैमरा उपलब्ध नहीं। अनुमति दें, दूसरे कैमरा ऐप बंद करें या फोटो चुनें।|కెమెరా అందుబాటులో లేదు. అనుమతించండి, ఇతర కెమెరా యాప్‌లు మూసివేయండి లేదా ఫోటో ఎంచుకోండి.",
  paused:"Camera off|कैमरा बंद|కెమెరా ఆఫ్",
  manual:"Fit the whole leaf inside the square.|पूरी पत्ती चौकोर सीमा में रखें।|పూర్తి ఆకును చతురస్రంలో ఉంచండి.",
};

export type ScanResult =
  | { kind:"auto"; file:File; ranking:Ranking }
  | { kind:"field"; file:File; analysis:Analysis };

type Props = {
  onPhoto:(file:File, field:boolean)=>void;
  onScan:(scan:ScanResult)=>void;
  onClose:()=>void;
  onUpload:()=>void;
  fieldAvailable:boolean;
  initialField:boolean;
};

export function Camera(props:Props) {
  const t=useText();
  const lib=useContext(Library);
  const dialog=useRef<HTMLDialogElement>(null);
  const [device,setDevice]=useState("");
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [field,setField]=useState(props.fieldAvailable && (props.initialField || !lib.available));
  const [paused,setPaused]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const live=field || lib.available;
  useEffect(()=>{
    const modal=dialog.current!;
    modal.showModal();
    const stop=()=>{ if(document.hidden) setPaused(true); };
    document.addEventListener("visibilitychange",stop);
    return ()=>{
      document.removeEventListener("visibilitychange",stop);
      modal.close();
    };
  },[]);
  const restart=()=>{setPaused(false);setAttempt(n=>n+1)};
  return <dialog className="camera" ref={dialog} aria-labelledby="camera-title" onCancel={props.onClose}>
    <div className="cam-title">
      <h2 id="camera-title">{t("Live camera|लाइव कैमरा|లైవ్ కెమెరా")}</h2>
      <button className="close-camera" aria-label={t("Close camera|कैमरा बंद करें|కెమెరా మూసివేయండి")} onClick={props.onClose}>×</button>
    </div>
    <p className="small">{t("Centre one leaf. Frames are checked on this device only.|एक पत्ती बीच में रखें। जाँच इसी डिवाइस पर होती है।|ఒక ఆకును మధ్యలో ఉంచండి. ఈ పరికరంలోనే తనిఖీ జరుగుతుంది.")} {hosted&&t("The first scan downloads the model.|पहली जाँच पर मॉडल डाउनलोड होता है।|మొదటి స్కానులో మోడల్ డౌన్‌లోడ్ అవుతుంది.")}</p>
    <div className="cam-options">
      {props.fieldAvailable&&lib.available&&<select aria-label={t("Camera model|कैमरा मॉडल|కెమెరా మోడల్")} value={field?"field":"auto"}
        onChange={e=>setField(e.target.value==="field")}>
        <option value="auto">{t("Auto · 14 crops|स्वतः · 14 फसलें|ఆటో · 14 పంటలు")}</option>
        <option value="field">{t("Tomato · field & garden|टमाटर · खेत और बगीचा|టమాటా · పొలం, తోట")}</option>
      </select>}
      {devices.length>1&&<select aria-label={t("Camera device|कैमरा चुनें|కెమెరా ఎంచుకోండి")} value={device} onChange={e=>setDevice(e.target.value)}>
        <option value="">{t("Default camera|डिफ़ॉल्ट कैमरा|డిఫాల్ట్ కెమెరా")}</option>
        {devices.map((d,i)=><option value={d.deviceId} key={d.deviceId}>{d.label||"Camera "+(i+1)}</option>)}
      </select>}
    </div>
    {paused?<div className="camera-paused">
      <p>{t(messages.paused)}</p>
      <button className="primary" onClick={restart}>{t("Resume scan|फिर जाँचें|స్కాన్ కొనసాగించండి")}</button>
    </div>:<Feed key={device+"-"+field+"-"+attempt} {...props} device={device} setDevices={setDevices}
      field={field} live={live} restart={restart} pause={()=>setPaused(true)}/>}
    <div className="cam-foot">
      <button onClick={props.onUpload}>{t("Choose photo|फोटो चुनें|ఫోటో ఎంచుకోండి")}</button>
      <button onClick={props.onClose}>{t("Cancel|रद्द|రద్దు")}</button>
    </div>
  </dialog>;
}

type FeedProps=Props & {device:string;setDevices:(devices:MediaDeviceInfo[])=>void;
  live:boolean;field:boolean;restart:()=>void;pause:()=>void};

function Feed({device,setDevices,field,live,onPhoto,onScan,pause,restart}:FeedProps){
  const t=useText(),lib=useContext(Library);
  const video=useRef<HTMLVideoElement>(null);
  const stopped=useRef(false);
  const [status,setStatus]=useState<keyof typeof messages>("opening");
  const [progress,setProgress]=useState<Reading|null>(null);
  const [crop,setCrop]=useState("");
  const [stable,setStable]=useState<ScanResult|null>(null);
  const [picture,setPicture]=useState("");
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    if(!stable)return;
    const url=URL.createObjectURL(stable.file);
    setPicture(url);
    return ()=>URL.revokeObjectURL(url);
  },[stable]);

  useEffect(()=>{
    const view=video.current!;
    const controller=new AbortController();
    const {signal}=controller;
    stopped.current=false;
    let stream:MediaStream|undefined;
    let timer:number;
    let last:Reading|null=null;
    let previousTime=-1;
    let failures=0;
    const sample=document.createElement("canvas");
    sample.width=sample.height=192;
    const ctx=sample.getContext("2d",{willReadFrequently:true});
    function release(){
      window.clearTimeout(timer);
      controller.abort();
      stream?.getTracks().forEach(track=>track.stop());
      view.srcObject=null;
    }
    function fail(){
      if(signal.aborted)return;
      release();
      setReady(false);setProgress(null);setCrop("");setStatus("unavailable");
    }
    function reset(reason:keyof typeof messages){
      last=null;setProgress(null);setCrop("");setStatus(reason);
    }
    function schedule(ms:number){
      if(!signal.aborted)timer=window.setTimeout(()=>void scan(),ms);
    }

    async function scan(){
      if(signal.aborted || document.hidden)return;
      try{
        // A stalled video must never supply multiple votes from a single frame.
        if(view.currentTime===previousTime){reset("focus");schedule(500);return}
        previousTime=view.currentTime;
        const frame=frameFrom(view);
        if(!frame||!ctx){reset("focus");schedule(450);return}
        ctx.drawImage(frame,0,0,192,192);
        const quality=inspectFrame(ctx.getImageData(0,0,192,192).data,192);
        if(quality!=="ready"){reset(quality);schedule(450);return}
        if(!last)setStatus("ready");
        const file=await photograph(frame);
        if(signal.aborted)return;
        const data=new FormData();
        data.append("file",file);
        const response=await appRequest(field?"/predict?explain=false&mode=default":"/identify",{
          method:"POST",body:data,signal:AbortSignal.any([signal,AbortSignal.timeout(hosted?120000:12000)])
        });
        if(signal.aborted)return;
        if(response.status===422){reset("framing");schedule(800);return}
        if(!response.ok)throw Error();
        const body=await response.json();
        if(signal.aborted || document.hidden)return;
        failures=0;
        const name=field?"Tomato":body.suggestion;
        const items=field?body.candidates:matchesFor(body,name);
        const first=items[0];
        // Repeated views are correlated. Count agreement without boosting scores.
        const acceptable=field ? first.score>=.35 && first.score-items[1].score>=.10 : canRank(body,name);
        if(!acceptable){
          reset(items.length===1?"single":"weak");setCrop(name);schedule(1050);return;
        }
        const changed=last&&last.label!==first.label;
        last=nextReading(last,first.label,performance.now());
        setProgress(last);setCrop(name);
        if(last.count===3){
          release();
          setStatus("stable");
          setStable(field?{kind:"field",file,analysis:{...body,mode:"default",field:true,heatmap:null}}:
            {kind:"auto",file,ranking:body});
          return;
        }
        setStatus(changed?"mixed":"scan");
        schedule(850);
      }catch{
        if(signal.aborted)return;
        reset("failed");
        failures++;
        if(failures<3)schedule(2400);
      }
    }
    async function open(){
      try{
        stream=await navigator.mediaDevices.getUserMedia({
          audio:false,video:{...(device?{deviceId:{exact:device}}:{facingMode:{ideal:"environment"}}),
            width:{ideal:1280},height:{ideal:960}}
        });
        if(signal.aborted){release();return}
        view.srcObject=stream;
        stream.getVideoTracks()[0].addEventListener("ended",fail,{signal});
        await view.play();
        if(signal.aborted)return;
        setReady(true);setStatus("manual");
        if(live)schedule(500);
        const list=await navigator.mediaDevices.enumerateDevices().catch(()=>[]);
        if(!signal.aborted)setDevices(list.filter(d=>d.kind==="videoinput"&&d.deviceId));
      }catch{fail()}
    }
    timer=window.setTimeout(()=>void open(),0);
    return ()=>{stopped.current=true;release()};
  },[device,field,live,setDevices]);

  async function capture(){
    if(stable){onPhoto(stable.file,field);return}
    const frame=video.current&&frameFrom(video.current);
    if(!frame)return;
    try{
      const file=await photograph(frame);
      if(!stopped.current)onPhoto(file,field);
    }catch{if(!stopped.current)setStatus("failed")}
  }
  const failure=status==="unavailable";
  const weak=["mixed","weak","single","failed","framing","dark","glare","focus"].includes(status);
  return <>
    <div className={"viewfinder"+(stable?" locked":"")+(weak?" adjust":"")}>
      <video ref={video} muted playsInline aria-label={t("Live camera preview|लाइव कैमरा दृश्य|లైవ్ కెమెరా దృశ్యం")}/>
      {stable&&picture&&<img src={picture} alt={t("Selected frame|चुना फ्रेम|ఎంచుకున్న ఫ్రేమ్")}/>}
      {!failure&&<div className="corners" aria-hidden="true"/>}
      {ready&&<span className="scan-flag">{stable?t("Captured|फोटो मिली|చిత్రం సిద్ధం"):live?t("Live scan|लाइव जाँच|లైవ్ స్కాన్"):t("Live|लाइव|లైవ్")}</span>}
      {failure&&<span className="cam-denied">⊘</span>}
    </div>
    <div className="cam-reading" role="status" aria-live="polite">
      {live&&ready&&<div className="segments" aria-hidden="true">
        {[1,2,3].map(n=><span key={n} className={n<=(progress?.count??0)?"complete":""}/>)}
      </div>}
      <strong>{crop&&cropName(crop,t)+" · "}{t(messages[status])}</strong>
      {stable?.kind==="field"&&<p>{stable.analysis.health_screen==="review"?
        t("Health unclear. Check a second leaf.|स्वास्थ्य स्पष्ट नहीं। दूसरी पत्ती देखें।|ఆరోగ్యం స్పష్టంగా లేదు. మరో ఆకు చూడండి."):
        t("Possible match|संभावित मिलान|సాధ్యమైన పోలిక")+" · "+describe(lib,stable.analysis.candidates[0].label,t).name}</p>}
      {stable&&<p className="small">{t("Repeated frames can agree and still be wrong. Check the signs before treatment.|एक जैसे परिणाम भी गलत हो सकते हैं। उपचार से पहले लक्षण जाँचें।|ఒకే ఫలితం తప్పు కావచ్చు. చికిత్సకు ముందు లక్షణాలు చూడండి.")}</p>}
    </div>
    <div className="cam-buttons">
      {stable?<button className="primary" onClick={()=>onScan(stable)}>{stable.kind==="auto"?
        t("Confirm crop & view actions|फसल पुष्टि और उपाय देखें|పంట నిర్ధారించి చర్యలు చూడండి"):
        t("View report & actions|रिपोर्ट और उपाय देखें|నివేదిక, చర్యలు చూడండి")}</button>:
        !failure&&<button className="primary" disabled={!ready} onClick={()=>void capture()}>{t("Capture photo|फोटो खींचें|ఫోటో తీయండి")}</button>}
      {stable||failure||status==="failed"?<button className="secondary" onClick={restart}>{t("Try again|फिर कोशिश करें|మళ్లీ ప్రయత్నించండి")}</button>:
        <button className="secondary" onClick={pause}>{t("Pause|रोकें|ఆపండి")}</button>}
    </div>
    {stable&&<button className="other-crop" onClick={()=>void capture()}>{t("Review this photo manually|फोटो अलग से जाँचें|ఫోటో విడిగా చూడండి")}</button>}
  </>;
}
