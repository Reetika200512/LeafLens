import {useContext, useEffect, useState} from "react";
import {Library,describe,Examples,Management} from "./FieldGuide";
import {cropName,offline,saveText,useText} from "./lang";
import {jsonRequest} from "./Weather";
import {hosted} from "./service";

type Note={time:number;status:number;text:string};
type Case={id:string;plant:string;label:string;model:string;notes:Note[]};
const states=["Monitoring|निगरानी|పరిశీలన","Improving|सुधार|మెరుగుదల","Unchanged|समान|మారలేదు","Worse|बिगड़ा|క్షీణించింది","Recovered|स्वस्थ हुआ|కోలుకుంది"];
const key="leaflens.garden.v1";
function read():Case[]{
  const data=JSON.parse(localStorage.getItem(key)??"[]");
  if(!Array.isArray(data))throw Error();
  return data;
}
const storageError="Browser storage unavailable.|ब्राउज़र में सहेज नहीं सके।|బ్రౌజర్‌లో భద్రపరచలేకపోయాం.";
export function SaveCase({label,model,open,ask}:{label:string;model:string;open:()=>void;ask:(s:string)=>void}){
  const t=useText(),lib=useContext(Library);
  const [plant,setPlant]=useState(""),[saved,setSaved]=useState(false),[failed,setFailed]=useState(false);
  const title=cropName(label,t)+" · "+describe(lib,label,t).name;
  function save(){
    try{
      const item={id:crypto.randomUUID(),plant:plant.trim(),label,model,notes:[{time:Date.now(),text:"",status:0}]};
      localStorage.setItem(key,JSON.stringify([item,...read()]));setSaved(true);
    }catch{setFailed(true)}
  }
  return <section className="report-details farm screen-only">
    <h2>{t("Track recovery|सुधार देखें|కోలుకునే తీరు")}</h2>
    <p>{title} · {t("Save this possible match in this browser without a photo.|फोटो के बिना यह संभावित मिलान इसी ब्राउज़र में सहेजें।|ఫోటో లేకుండా ఈ సూచనను ఇదే బ్రౌజర్‌లో భద్రపరచండి.")}</p>
    {saved?<button className="primary" onClick={open}>{t("View history|इतिहास देखें|చరిత్ర చూడండి")} →</button>:<div className="inline">
      <input placeholder={t("Plant or plot name|पौधा या खेत का नाम|మొక్క లేదా పొలం పేరు")} maxLength={60} value={plant} onChange={e=>setPlant(e.target.value)}/>
      <button className="primary" disabled={!plant.trim()} onClick={save}>{t(saveText)}</button>
    </div>}
    {failed&&<p role="alert">{t(storageError)}</p>}
    <button className="secondary" onClick={()=>ask(t("Can someone help me verify this visual match?|क्या कोई इस मिलान की पुष्टि में मदद कर सकता है?|ఈ సూచన నిర్ధారించడానికి ఎవరైనా సహాయం చేయగలరా?")+" "+title+" · "+model)}>
      {t("Draft a question|प्रश्न तैयार करें|ప్రశ్న రాయండి")} →
    </button>
  </section>;
}
export function History(){
  const t=useText(),lib=useContext(Library);
  const [items,setItems]=useState<Case[]>([]);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{try{setItems(read())}catch{setFailed(true)}},[]);
  const [status,setStatus]=useState(1),[text,setText]=useState("");
  const [active,setActive]=useState("");
  function update(next:Case[]){
    try{localStorage.setItem(key,JSON.stringify(next));setItems(next);setText("");setFailed(false)}
    catch{setFailed(true)}
  }
  return <section className="report-details farm">
    <h2>{t("Recovery history|सुधार का इतिहास|పంట ఆరోగ్య చరిత్ర")}</h2>
    <p>{t("Possible matches and your observations in this browser only. Clearing site data deletes this log.|संभावित मिलान और आपके नोट इसी ब्राउज़र में हैं। साइट डेटा हटाने से इतिहास मिटेगा।|సూచనలు, మీ గమనికలు ఈ బ్రౌజర్‌లో మాత్రమే. సైట్ డేటా తొలగిస్తే చరిత్ర పోతుంది.")}</p>
    {failed?<p role="alert">{t(storageError)}</p>:!items.length&&<p>{t("Save a leaf report to start tracking.|शुरू करने के लिए रिपोर्ट सहेजें।|మొదలుపెట్టడానికి నివేదిక భద్రపరచండి.")}</p>}
    {items.map(item=>{
      const entry=describe(lib,item.label,t);
      return <article className="post" key={item.id}>
        <h3>{item.plant} · {cropName(item.label,t)} · {entry.name}</h3>
        <small>{item.model}</small>
        {item.notes.map((n,i)=><p key={i}>{new Date(n.time).toLocaleString()} · <b>{t(states[n.status])}</b> {n.text}</p>)}
        <button className="secondary" onClick={()=>{setActive(active===item.id?"":item.id);setText("");setStatus(1)}}>{t("Update & review|नया विवरण|స్థితి మార్చండి")}</button>
        {active===item.id&&<>
          <div className="inline">
            <select aria-label="Recovery" value={status} onChange={e=>setStatus(+e.target.value)}>{states.map((s,i)=><option key={i} value={i}>{t(s)}</option>)}</select>
            <input maxLength={400} placeholder={t("Treatment or observation|उपचार या अवलोकन|చికిత్స లేదా గమనిక")} value={text} onChange={e=>setText(e.target.value)}/>
            <button className="primary" onClick={()=>update(items.map(r=>r===item?{...r,notes:[...r.notes,{time:Date.now(),text:text.trim(),status}]}:r))}>{t("Add update|जोड़ें|చేర్చండి")}</button>
          </div>
          <Examples label={item.label}/><Management item={entry}/>
          <button className="remove" onClick={()=>{if(confirm(t("Delete this record?|रिकॉर्ड मिटाएँ?|ఈ రికార్డు తొలగించాలా?")))update(items.filter(r=>r!==item))}}>{t("Delete record|मिटाएँ|తొలగించండి")}</button>
        </>}
      </article>
    })}
  </section>;
}

type Post={id:number;author:string;text:string;created:string;parent:number|null};
export function Community({draft,setDraft}:{draft:string;setDraft:(text:string)=>void}){
  const t=useText();
  const [posts,setPosts]=useState<Post[]>([]),[parent,setParent]=useState<number|null>(null);
  const [author,setAuthor]=useState(""),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false);
  async function refresh(){
    try{setPosts(await jsonRequest<Post[]>("/community"));setFailed(false)}catch{setFailed(true)}
  }
  useEffect(()=>{void refresh()},[]);
  async function submit(){
    setBusy(true);
    try{await jsonRequest("/community",{author,text:draft,parent});setDraft("");setParent(null);await refresh()}
    catch{setFailed(true)}finally{setBusy(false)}
  }
  const show=(p:Post)=><><b>{p.author}</b> · <small>{new Date(p.created).toLocaleString()}</small><p>{p.text}</p></>;
  return <section className="report-details farm">
    <h2>{t("Community & expert help|समुदाय और विशेषज्ञ|సమాజం, నిపుణుల సహాయం")}</h2>
    <div className="watch">
      <b>{t("Speak to an agricultural adviser in India|भारत में कृषि विशेषज्ञ से बात करें|భారతదేశంలో వ్యవసాయ సలహాదారుని సంప్రదించండి")}</b>
      <p><a href="tel:18001801551">1800 180 1551</a> · <a target="_blank" rel="noreferrer" href="https://www.dackkms.gov.in/Account/aboutus.aspx">Kisan Call Centre ↗</a></p>
      <a href="https://www.plantix.net/en/" target="_blank" rel="noreferrer">{t("Find the Plantix community in their app|Plantix ऐप में समुदाय खोजें|Plantix యాప్‌లో సమాజం చూడండి")} ↗</a>
    </div>
    <h3 id="compose">{t("Local discussion board|स्थानीय चर्चा|స్థానిక చర్చ")}</h3>
    <p>{hosted?t("Posts and replies stay in this browser. Copy your question to share it with an adviser.|पोस्ट और जवाब इसी ब्राउज़र में रहते हैं। विशेषज्ञ से पूछने के लिए प्रश्न कॉपी करें।|పోస్టులు, జవాబులు ఈ బ్రౌజర్‌లో మాత్రమే ఉంటాయి. నిపుణుడికి పంపడానికి ప్రశ్న కాపీ చేయండి."):t("Posts stay on this computer, visible to anyone using this server. Replies are unverified. Nothing goes to external experts automatically.|पोस्ट इसी कंप्यूटर पर सहेजी जाती हैं और सर्वर के सभी उपयोगकर्ता देख सकते हैं। उत्तर अप्रमाणित हैं। विशेषज्ञ को कुछ नहीं भेजा जाता।|ఈ కంప్యూటర్‌లో భద్రపరిచిన పోస్టులు సర్వర్ వాడే అందరికీ కనిపిస్తాయి. జవాబులు ధృవీకరించలేదు. నిపుణులకు ఏమీ పంపబడదు.")}</p>
    {parent&&<button onClick={()=>setParent(null)}>{t("Replying to|उत्तर|సమాధానం")} #{parent} ×</button>}
    <input placeholder={t("Display name|नाम|పేరు")} maxLength={40} value={author} onChange={e=>setAuthor(e.target.value)}/>
    <textarea rows={4} maxLength={900} placeholder={t("Describe symptoms and timing|लक्षण और समय लिखें|లక్షణాలు, సమయం రాయండి")} value={draft} onChange={e=>{setDraft(e.target.value);setCopied(false)}}/>
    <div className="inline"><button className="primary" disabled={busy||!draft.trim()||!author.trim()} onClick={()=>void submit()}>{t("Post locally|स्थानीय पोस्ट करें|స్థానికంగా పోస్ట్ చేయండి")}</button>
      <button className="secondary" disabled={!draft} onClick={()=>navigator.clipboard.writeText(draft).then(()=>setCopied(true)).catch(()=>setFailed(true))}>{copied?t("Copied|कॉपी हुआ|కాపీ అయింది"):t("Copy text|कॉपी करें|కాపీ చేయండి")}</button>
      <button onClick={()=>void refresh()}>{t("Refresh|रिफ्रेश|తాజా సమాచారం")}</button></div>
    {failed&&<p role="alert">{t(offline)}</p>}
    {posts.filter(p=>!p.parent).map(p=><article className="post" key={p.id}>
      #{p.id} · {show(p)}
      {posts.filter(r=>r.parent===p.id).reverse().map(r=><blockquote key={r.id}>{show(r)}</blockquote>)}
      <button className="secondary" onClick={()=>{setParent(p.id);document.getElementById("compose")?.scrollIntoView()}}>{t("Reply|जवाब दें|స్పందించండి")}</button>
    </article>)}
  </section>;
}
