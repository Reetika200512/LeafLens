import { useEffect, useRef, useState } from "react";
import { ApiStatus, type Availability, type Status } from "./ApiStatus";
import { Camera, type ScanResult } from "./Camera";
import { Actions } from "./Actions";
import { Matches, ReportDetails, Results, type Analysis } from "./Results";
import { Library, FieldGuide, describe, PestCheck, type Catalog } from "./FieldGuide";
import { Planner } from "./Planner";
import {appRequest,browserOverlay,examplePath,hosted,samplePath} from "./service";

const maxBytes = 8 * 1024 * 1024;
const maxPixels = 16_000_000;

const icons = {
  upload: "M12 15V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
  camera: "M9 4h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  scan: "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M2 12h20",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 5v2",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.2",
  remove: "M6 6l12 12M18 6 6 18",
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

import { useContext } from "react";
import { Locale, useText, languages, pages, cropName, safety } from "./lang";
import { CropReport, Comparison, canRank, matchesFor, SymptomChecks, type Ranking } from "./CropReport";
import { SaveCase, History, Community } from "./Garden";
import { Weather, type Forecast } from "./Weather";

function PhotoTips(){
  const dialog=useRef<HTMLDialogElement>(null), t=useText();
  return <>
    <button className="tips" onClick={()=>dialog.current?.showModal()}><Icon name="book"/>{t("Photo tips|फोटो सुझाव|ఫోటో చిట్కాలు")}</button>
    <dialog ref={dialog}>
      <h2>{t("Taking a clear photo|साफ फोटो लें|స్పష్టమైన ఫోటో")}</h2>
      <p>{t("Centre one leaf in daylight against a plain background. Include its edges and focus on the symptoms. Check the crop suggestion and compare both sides of several leaves.|दिन के उजाले में सादी पृष्ठभूमि पर पूरी पत्ती बीच में रखें। लक्षणों पर फोकस करें। फसल जाँचें और कई पत्तियों के दोनों ओर देखें।|సహజ కాంతిలో సాదా నేపథ్యంపై పూర్తి ఆకును మధ్యలో ఉంచండి. లక్షణాలపై ఫోకస్ చేయండి. పంట పేరు, పలు ఆకుల రెండు వైపులా చూడండి.")}</p>
      <form method="dialog"><button className="primary">{t("Close|बंद करें|మూసివేయండి")}</button></form>
    </dialog>
  </>
}
export function App(){
  const [lang,setLang]=useState(()=>{try{return Math.max(0,languages.indexOf(localStorage.getItem("leaflang")||""))}catch{return 0}});
  const [library,setLib]=useState<Catalog>({available:false,labels:[],tomato:[],images:[]});
  useEffect(()=>{
    document.documentElement.lang=languages[lang];
    try{localStorage.setItem("leaflang",languages[lang])}catch{/* private browser */}
  },[lang]);
  useEffect(()=>{
    const ctrl=new AbortController();
    async function loadLibrary(){
      try{
        const response=await appRequest("/catalog",{signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(8000)])});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(!ctrl.signal.aborted)setLib(data);
      }catch{
        if(!ctrl.signal.aborted)retry=window.setTimeout(loadLibrary,10000);
      }
    }
    let retry:number|undefined;
    void loadLibrary();
    return ()=>{ctrl.abort();window.clearTimeout(retry)};
  },[]);
  return <Locale.Provider value={lang}><Library.Provider value={library}>
    <Dashboard setLang={setLang}/>
  </Library.Provider></Locale.Provider>
}

function Dashboard({setLang}:{setLang:(v:number)=>void}){
  const t=useText(),lang=useContext(Locale),lib=useContext(Library);
  const [page,changePage]=useState(0);
  const [week,setWeek]=useState<Forecast|null>(null);
  const [draft,setDraft]=useState("");
  const [multi,setMulti]=useState<Ranking|null>(null);
  const [confirmed,setConfirmed]=useState(false);
  const [crop,setCrop]=useState("Tomato");
  const [auto,setAuto]=useState(true);
  function go(i:number){changePage(i);window.scrollTo(0,0)}
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<Status>("checking");
  const [models, setModels] = useState<Availability>({ field: false, studio: false });
  const [studio, setStudio] = useState(false);
  const [planKey, setPlanKey] = useState(0);
  const [photo, setPhoto] = useState<File | null>(null);
  const [sample, setSample] = useState(false);
  const [sampleLabel, setSampleLabel] = useState("");
  const [reference,setReference]=useState("");
  const [camera, setCamera] = useState(false);
  const [preview, setPreview] = useState("");
  const [valid, setValid] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [overlay, setOverlay] = useState(false);

  const mode=studio&&models.studio?"studio":"default";
  const field=models.field&&mode==="default";
  const sampleUrl=samplePath(lib);
  const mapController=useRef<AbortController|null>(null);
  const [mapping,setMapping]=useState(false);
  const [mapError,setMapError]=useState(false);
  async function toggleMap(){
    if(!hosted||result?.heatmap){setOverlay(!overlay);return}
    if(!photo||!result)return;
    if(mapping){mapController.current?.abort();return}
    const control=new AbortController();
    mapController.current=control;
    setMapping(true);
    setMapError(false);
    try{
      const heatmap=await browserOverlay(photo,result.field,result.candidates[0].label,control.signal);
      if(!control.signal.aborted){setResult({...result,heatmap});setOverlay(true)}
    }catch{if(!control.signal.aborted)setMapError(true)}
    finally{if(mapController.current===control)setMapping(false)}
  }
  const checking=page===0;
  const useMulti=auto&&lib.available&&!sample;
  const ready=status==="online" || (lib.available&&status==="unready"&&useMulti);
  const finished=!!(result||multi);
  const awaitingCrop=multi&&canRank(multi,crop)&&!confirmed;
  const top=result?.candidates[0].label || (multi?matchesFor(multi,crop)[0]?.label:"");
  const version=result?.model_version||multi?.model_version||"";
  const summary=top?describe(lib,top,t):null;
  const specialist=()=>{setMulti(null);setAuto(false);setCrop("Tomato");setStudio(false);window.scrollTo(0,0)};
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (finished) {
      document.getElementById("title")?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [finished]);

  function selectPhoto(file: File | null, isSample = false) {
    mapController.current?.abort();setMapping(false);setMapError(false);
    setSampleLabel("");
    setReference("");
    setPreview("");
    setValid(false);
    setError("");
    setPhoto(null);
    setResult(null);setMulti(null);setAuto(true);setStudio(false);setCrop("Tomato");
    setConfirmed(false);
    setSample(isSample);
    setOverlay(false);
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError(t("Choose a JPG or PNG photo.|JPG या PNG चुनें।|JPG లేదా PNG ఎంచుకోండి."));
    } else if (!file.size || file.size > maxBytes) {
      setError(t("Choose a non-empty photo up to 8 MiB.|8 MiB तक की फोटो चुनें।|8 MiB లోపు ఫోటో ఎంచుకోండి."));
    } else {
      setPhoto(file);
    }
  }

  function rejectPhoto(message: string) {
    selectPhoto(null);
    setError(message);
  }

  function cameraPhoto(file:File,tomato:boolean) {
    setCamera(false);
    selectPhoto(file);
    setAuto(!tomato);
    if(finished)setPlanKey(k=>k+1);
    window.scrollTo(0,0);
  }

  function acceptScan(scan:ScanResult) {
    cameraPhoto(scan.file,scan.kind==="field");
    if(scan.kind==="auto"){
      setMulti(scan.ranking);
      setCrop(scan.ranking.suggestion);
      setConfirmed(true);
    }else{
      setResult(scan.analysis);
    }
  }

  async function request(action: "sample" | "analyze", label="") {
    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(hosted?120000:30000)]);
    setBusy(hosted&&action==="analyze"?t("Running on this device. First use downloads the model…|पहली बार मॉडल डाउनलोड होता है…|మొదటిసారి మోడల్ డౌన్‌లోడ్ అవుతుంది…"):t("Working…|जाँच जारी…|పరిశీలిస్తున్నాం…"));
    setError("");
    try {
      if (action === "sample") {
        const url=label?examplePath(label,lib):sampleUrl;
        if(!url)throw Error();
        const response = await appRequest(url, { signal });
        if (!response.ok) throw new Error();
        const blob = await response.blob();
        if (!signal.aborted) {
          selectPhoto(new File([blob], "sample.jpg", { type: blob.type }), !label);
          setReference(label);
          setSampleLabel(label || (response.headers.get("X-Sample-Label") ?? ""));
        }
      } else if (photo) {
        const data = new FormData();
        data.append("file", photo, photo.type === "image/png" ? "leaf.png" : "leaf.jpg");
        const response = await appRequest(useMulti?"/identify":"/predict?explain=true&mode=" + mode, { method: "POST", body: data, signal });
        const body = await response.json();
        if (signal.aborted) return;
        if (!response.ok) {
          setError(body.detail?.message ?? "Could not analyze this photo.");
        } else if (useMulti) {
          setMulti(body);setCrop(body.suggestion);setConfirmed(false);
        } else if (!body.report) {
          setError("The local API needs an update. Restart LeafLens to enable leaf reports.");
        } else {
          setResult({ ...body, mode, field });
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        setError(action === "sample" ? "Sample unavailable. Choose a photo instead."
          : hosted?"Analysis was interrupted. Check your connection and retry in an up-to-date browser.":"Analysis was interrupted. Check the local server and try again.");
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy("");
      }
    }
  }

  const nav=(i:number)=><button key={i} aria-current={page===i?"page":undefined} disabled={!!busy} onClick={()=>go(i)}>{t(pages[i])}</button>;
  return <>
    <header>
      <div className="bar">
        <div className="brand"><img src="/mark.svg" alt="" width="40"/>LeafLens <span>AI</span></div>
        <ApiStatus onStatus={setStatus} onModels={setModels}/>
        <PhotoTips/>
        <select className="language" aria-label="Language" value={lang} onChange={e=>setLang(+e.target.value)}>
          <option value={0}>English</option><option value={1}>हिन्दी</option><option value={2}>తెలుగు</option>
        </select>
      </div>
      <nav aria-label="LeafLens">{pages.map((_,i)=>nav(i))}</nav>
    </header>
    <main>
      <div hidden={!checking}>
        <input ref={input} type="file" accept="image/jpeg,image/png" hidden onChange={event=>{
          const file=event.target.files?.[0];if(file)selectPhoto(file);event.target.value="";
        }}/>
        {camera&&<Camera onClose={()=>setCamera(false)} onPhoto={cameraPhoto} onScan={acceptScan}
          fieldAvailable={models.field} initialField={!!result?.field || (!!multi&&crop==="Tomato") || (!auto&&field)}
          onUpload={()=>{setCamera(false);input.current?.click()}}/>}
        <section className={"workspace"+(finished?" finished":"")} aria-labelledby="title">
          <div className="panel">
            {multi?<CropReport ranking={multi} crop={crop} choose={v=>{setCrop(v);setConfirmed(false)}}
              confirmed={confirmed} confirmCrop={()=>setConfirmed(true)} specialist={models.field&&(!reference||reference.startsWith("Tomato___"))?specialist:undefined}/>:
            result&&summary?(lang===0?<Results key={planKey} result={result} sampleLabel={sampleLabel}/>:<>
              <div className="eyebrow">{cropName("Tomato",t)}</div>
              <h1 id="title" tabIndex={-1}>{result.health_screen==="healthy_like"?t("Healthy appearance|स्वस्थ जैसी पत्ती|ఆరోగ్యంగా కనిపించే ఆకు"):
                result.health_screen==="possible_stress"?t("Possible leaf stress|पत्ती पर संभावित तनाव|ఆకు ఒత్తిడి సంకేతాలు"):
                result.uncertain?t("Uncertain result|अनिश्चित परिणाम|అనిశ్చిత ఫలితం"):summary.name}</h1>
              <div className="condition"><b>{t("Closest visual match|सबसे निकट मिलान|దగ్గరగా ఉన్న పోలిక")} · {summary.name}</b><p>{summary.note}</p></div>
              <p className="caution">{t(safety)}</p>
            </>):<>
              <div className="eyebrow">{photo?t("Photo preview|फोटो देखें|ఫోటో చూడండి"):lib.available?t("Plant health · 14 crops|पौध स्वास्थ्य · 14 फसलें|మొక్క ఆరోగ్యం · 14 పంటలు"):cropName("Tomato",t)}</div>
              <h1 id="title">{photo?t("Check your photo|फोटो जाँचें|ఫోటో తనిఖీ"):t("How’s your plant?|आपका पौधा कैसा है?|మీ మొక్క ఎలా ఉంది?")}</h1>
              <p className="intro">{photo?t("Centre one clear leaf in the frame. Check the crop before using any suggestions.|एक पूरी पत्ती बीच में रखें। सलाह से पहले फसल जाँचें।|పూర్తి ఆకును మధ్యలో ఉంచండి. సూచనలు వాడే ముందు పంటను సరిచూడండి."):
              t("Photograph a leaf to check for disease or pests. Compare symptoms and plan water and nutrients for your crop.|रोग या कीट जाँचने के लिए पत्ती की फोटो लें। लक्षण मिलाएँ और सिंचाई व पोषण की योजना बनाएँ।|తెగుళ్లు లేదా పురుగులు చూడటానికి ఆకు ఫోటో తీయండి. లక్షణాలు పోల్చి నీరు, పోషకాలు ప్లాన్ చేయండి.")}</p>
              {photo&&ready&&<div className="model-choice">
                {!sample&&!reference&&status==="online"&&<label>{t("Photo model|फोटो मॉडल|ఫోటో మోడల్")}
                  <select value={useMulti?"auto":mode} disabled={!!busy} onChange={e=>{setAuto(e.target.value==="auto");setStudio(e.target.value==="studio")}}>
                    {lib.available&&<option value="auto">{t("Auto · 14 crops|स्वतः · 14 फसलें|ఆటో · 14 పంటలు")}</option>}
                    <option value="default">{cropName("Tomato",t)} · {models.field?t("Field & garden|खेत और बगीचा|పొలం, తోట"):"PlantVillage"}</option>
                    {models.studio&&<option value="studio">{cropName("Tomato",t)} · {t("Plain background|सादी पृष्ठभूमि|సాదా నేపథ్యం")}</option>}
                  </select>
                </label>}
                {useMulti&&models.field&&(!reference||reference.startsWith("Tomato___"))&&<button className="recommend" onClick={specialist} disabled={!!busy}>
                  {t("Tomato in a garden or field? Use the tomato field model →|खेत या बगीचे का टमाटर? टमाटर खेत मॉडल चुनें →|పొలం లేదా తోట టమాటా? టమాటా పొలం మోడల్ వాడండి →")}
                </button>}
                <p className="small">{useMulti?t("Best with one leaf on a plain background. Only some crops have both healthy and diseased examples.|सादी पृष्ठभूमि बेहतर है। कुछ फसलों में स्वस्थ और रोगी दोनों उदाहरण नहीं हैं।|సాదా నేపథ్యం మంచిది. కొన్ని పంటలకు ఆరోగ్య, తెగులు ఉదాహరణలు రెండూ లేవు."):field?
                  t("Tomato field model · Includes leaf miner and magnesium stress.|टमाटर खेत मॉडल · सुरंग कीट और मैग्नीशियम कमी सहित।|టమాటా పొలం మోడల్ · ఆకు తొలిచే పురుగు, మెగ్నీషియం లోపం సహా."):
                  t("Tomato studio model · Includes spider mites and target spot.|टमाटर मॉडल · माइट और लक्ष्य धब्बा सहित।|టమాటా మోడల్ · నల్లులు, టార్గెట్ మచ్చ సహా.")}</p>
              </div>}
              {busy?<div className="actions"><span role="status" className="working">{busy}</span>
                <button className="remove" onClick={()=>pending.current?.abort()}>{t("Cancel|रद्द|రద్దు")}</button></div>:<>
                <div className="actions">
                  {photo&&<button className="primary" disabled={!valid||!ready} onClick={()=>void request("analyze")}><Icon name="scan"/>{t("Analyze photo|फोटो जाँचें|ఫోటో విశ్లేషణ")}</button>}
                  <button className={photo?"secondary":"primary"} aria-describedby="limits" onClick={()=>input.current?.click()}>
                    <Icon name="upload"/>{photo?t("Change photo|फोटो बदलें|ఫోటో మార్చండి"):t("Choose photo|फोटो चुनें|ఫోటో ఎంచుకోండి")}
                  </button>
                  <button className="secondary" onClick={()=>setCamera(true)}><Icon name="camera"/>{t("Live camera|लाइव कैमरा|లైవ్ కెమెరా")}</button>
                </div>
                {photo&&<button className="remove" onClick={()=>selectPhoto(null)}><Icon name="remove"/>{t("Remove photo|फोटो हटाएँ|ఫోటో తొలగించండి")}</button>}
              </>}
              <p id="limits">JPG / PNG · ≤ 8 MiB · ≤ 16 MP</p>
              {error&&<p role="alert">{lang?t("Check the photo and connection. Try a clear leaf in daylight.|फोटो और कनेक्शन जाँचें। दिन में साफ पत्ती लें।|ఫోటో, కనెక్షన్ చూడండి. పగటి వెలుగులో మళ్ళీ ప్రయత్నించండి."):error}</p>}
              {status==="online"&&sampleUrl&&!photo&&!busy&&<button className="sample" onClick={()=>void request("sample")}>
                <img src={sampleUrl} alt="" width="56" height="56"/>
                <span>{t("Try a sample leaf|उदाहरण आज़माएँ|నమూనా ప్రయత్నించండి")}<small>{cropName("Tomato",t)} · {field?"Bangladesh":"PlantVillage"}</small></span><Icon name="arrow"/>
              </button>}
              {!ready&&status!=="checking"&&<div className="notice"><Icon name="info"/>{t("Local model unavailable. Check the server.|स्थानीय मॉडल उपलब्ध नहीं। सर्वर देखें।|స్థానిక మోడల్ అందుబాటులో లేదు. సర్వర్ చూడండి.")}</div>}
            </>}
          </div>
          <div className="media">
            <div className="visual">
              {preview?<img className="photo" src={preview} alt={t("Leaf preview|पत्ती|ఆకు")}
                onError={()=>rejectPhoto("Could not open this photo. Try another JPG or PNG.")}
                onLoad={({currentTarget:image})=>{if(image.naturalWidth*image.naturalHeight>maxPixels)rejectPhoto("Choose a photo of 16 megapixels or less.");else setValid(true)}}/>:
                <img className="botanical" src="/tomato.svg" alt=""/>}
              {overlay&&result?.heatmap&&<img className="overlay" src={result.heatmap} alt="Heatmap"/>}
            </div>
            {result&&(hosted||result.heatmap)&&<div className="tools heat-controls">
              <button className="secondary" aria-pressed={overlay} onClick={()=>void toggleMap()}>
                <Icon name="scan"/>{mapping?t("Cancel heatmap|रद्द करें|రద్దు"):overlay?t("Hide heatmap|हीटमैप हटाएँ|హీట్‌మ్యాప్ దాచండి"):t("Show heatmap|हीटमैप दिखाएँ|హీట్‌మ్యాప్ చూడండి")}
              </button>
              {mapError&&<p role="status">{t("Heatmap unavailable for this image.|हीटमैप उपलब्ध नहीं।|హీట్‌మ్యాప్ అందుబాటులో లేదు.")}</p>}
              <p className="small">{t("Red and orange show model influence only. The map cannot locate disease.|लाल और नारंगी मॉडल पर प्रभाव दिखाते हैं। रोग की जगह तय नहीं होती।|ఎరుపు, నారింజ మోడల్‌పై ప్రభావం మాత్రమే చూపుతాయి. తెగులు స్థానం తెలియదు.")}</p>
            </div>}
            {finished&&<div className="tools repeat">
              <p className="small">{version}</p>
              <button className="primary" onClick={()=>{selectPhoto(null);setPlanKey(k=>k+1);go(0)}}>{t("Check another leaf|दूसरी पत्ती जाँचें|మరొక ఆకు చూడండి")} <Icon name="arrow"/></button>
            </div>}
            {reference&&<p className="credit">
              {t("Dataset label|डेटासेट लेबल|డేటాసెట్ లేబుల్")} · {cropName(reference,t)} · {describe(lib,reference,t).name}
              {multi&&<><br/>{multi.candidates[0].label===reference?
                t("Top model label matches this example.|पहला मिलान सही है।|మొదటి అంచనా సరైంది."):
                t("The top model label missed this example.|पहला मिलान गलत है।|మొదటి అంచనా తప్పింది.")}</>}
            </p>}
            {(sample||reference) && (!reference&&(result?.field ?? field) ? <p className="credit">
              <a href="https://doi.org/10.17632/jttrv2w27r.2" target="_blank" rel="noreferrer">Rachin &amp; Likhon (2025)</a>
              {" "}· <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
            </p> : <p className="credit">
              <a href="https://github.com/spMohanty/PlantVillage-Dataset" target="_blank" rel="noreferrer">PlantVillage</a>
              {" "}· Hughes &amp; Salathé · <a href="https://creativecommons.org/licenses/by-sa/3.0/"
                target="_blank" rel="noreferrer">CC BY-SA 3.0</a>
            </p>)}
          </div>
        </section>

        {!photo&&!busy&&<div className="shortcuts">
          {[3,1,2].map((i,j)=><button key={i} onClick={()=>go(i)}><Icon name={j===0?"info":j===1?"scan":"book"}/>
            <span>{[t("Local forecast|स्थानीय मौसम|స్థానిక వాతావరణం"),t("Water & nutrients|पानी और पोषण|నీరు, పోషకాలు"),t("Explore crops|फसलें देखें|పంటలు చూడండి")][j]}
              <small>{[week?.name??t("Rain & blight alerts|बारिश और झुलसा|వర్షం, ఆకుమాడు"),t("Calculate for your plot|खेत की गणना|పొలం లెక్కలు"),t("Compare reference photos|फोटो मिलाएँ|ఫోటోలు పోల్చండి")][j]}</small>
            </span><Icon name="arrow"/></button>)}
        </div>}
        {summary&&!awaitingCrop&&<Actions key={"actions-"+top+planKey} item={summary}
          review={multi?!canRank(multi,crop):!!result?.uncertain&&(!result.field||result.health_screen==="review"||
            result.candidates[0].score<.35||result.candidates[0].score-result.candidates[1].score<.1)}
          rescan={()=>setCamera(true)} care={()=>go(1)} help={()=>go(5)}/>}
        {!awaitingCrop&&(multi?<Comparison key={crop+planKey} ranking={multi} crop={crop}/>:result&&(lang===0?<Matches key={planKey} result={result}/>:<Comparison key={planKey} ranking={{...result,crops:{Tomato:1},suggestion:"Tomato"}} crop="Tomato" original={result}/>))}
        {finished&&!awaitingCrop&&<section className="report-details"><PestCheck key={crop+planKey}/></section>}
        {top&&!reference&&!sample&&(!multi||(confirmed&&canRank(multi,crop)))&&<SaveCase key={"history-"+top+planKey} label={top} model={version} open={()=>go(4)} ask={s=>{setDraft(s);go(5)}}/>}
      </div>
      <div hidden={page!==1&&!(checking&&finished&&!awaitingCrop)}>
        <Planner key={planKey+crop} crop={crop} week={week} weatherPage={()=>go(3)}/>
      </div>
      {page===2&&<FieldGuide tryPhoto={label=>{
        if(photo&&!sample&&!reference&&!confirm(t("Replace the open photo and report with this example?|इस उदाहरण से खुली फोटो और रिपोर्ट बदलें?|ఈ ఉదాహరణతో ప్రస్తుత ఫోటో, నివేదిక మార్చాలా?")))return;
        selectPhoto(null);go(0);void request("sample",label)
      }}/>}
      <div hidden={page!==3}><Weather week={week} setWeek={setWeek} plan={()=>go(1)}/></div>
      {page===4&&<History/>}
      {page===5&&<Community draft={draft} setDraft={setDraft}/>}
      {finished&&!awaitingCrop&&<div hidden={!checking} key={crop+planKey}>{result&&lang===0?<ReportDetails result={result}/>:<SymptomChecks/>}</div>}
      <p className="privacy"><Icon name="lock"/>{t("Photos stay on this device. History is saved only when you choose.|फोटो इसी डिवाइस पर रहती हैं। इतिहास केवल आपके चुनने पर सहेजा जाता है।|ఫోటోలు ఈ పరికరంలోనే ఉంటాయి. మీరు ఎంచుకున్నప్పుడే చరిత్ర భద్రపడుతుంది.")}</p>
      {hosted&&<p className="privacy"><a href="/notices.txt" rel="noreferrer" target="_blank">Sources &amp; licenses</a></p>}
    </main>
  </>;
}
