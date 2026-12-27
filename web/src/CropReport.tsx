import {useContext, useState} from "react";
import {Library,describe,Examples,Management,CropOptions} from "./FieldGuide";
import {cropName, species, useText, safety, printText} from "./lang";
import type {Analysis} from "./Results";

export type Ranking={model_version:string;suggestion:string;crops:Record<string,number>;candidates:{label:string;score:number}[]};
export const matchesFor=(r:Ranking,crop:string)=>r.candidates.filter(c=>species(c.label)===crop);
export function canRank(r:Ranking,crop:string){
  const list=matchesFor(r,crop);
  // Conservative UI guardrails, not calibrated accuracy or a field-validation threshold.
  return list.length>1 && r.suggestion===crop && r.crops[crop]>=.65 && list[0].score>=.5;
}
export function CropReport({ranking,crop,choose,specialist,confirmed,confirmCrop}:{
  ranking:Ranking;crop:string;choose:(v:string)=>void;specialist?:()=>void;confirmed:boolean;confirmCrop:()=>void
}){
  const t=useText(),lib=useContext(Library);
  const list=matchesFor(ranking,crop);
  const usable=canRank(ranking,crop);
  const item=describe(lib,list[0].label,t);
  return <>
    <div className="eyebrow">{t("Crop suggestion|संभावित फसल|పంట సూచన")} · {cropName(ranking.suggestion,t)}</div>
    <h1 id="title" tabIndex={-1}>{usable?(confirmed?item.name:t("Confirm your crop|फसल की पुष्टि करें|మీ పంటను నిర్ధారించండి")):t("Uncertain result|अनिश्चित परिणाम|అనిశ్చిత ఫలితం")}</h1>
    <label>{t("Check the crop|फसल की पुष्टि करें|పంట సరిచూడండి")}
      <select value={crop} onChange={e=>choose(e.target.value)}><CropOptions/></select>
    </label>
    {usable&&!confirmed?<div className="condition">
      <p>{t("Check the crop name before viewing possible conditions. Choose a different crop above if needed.|संभावित रोग देखने से पहले फसल जाँचें। जरूरत हो तो ऊपर से बदलें।|తెగుళ్లు చూసే ముందు పంట పేరు సరిచూడండి. అవసరమైతే పైన మార్చండి.")}</p>
      <button className="primary" onClick={confirmCrop}>{t("Confirm crop|पुष्टि करें|నిర్ధారించండి")}</button>
    </div>:<div className="condition">
      {usable?<><b>{t("Visual match only|केवल दृश्य मिलान|దృశ్య పోలిక మాత్రమే")}</b><p>{item.note}</p></>
      :<p>{list.length===1?t("The model knows only one label for this crop and cannot distinguish healthy from affected leaves.|इस फसल का एक ही वर्ग है। स्वस्थ और रोगी में अंतर नहीं कर सकते।|ఈ పంటకు ఒకే వర్గం ఉంది. ఆరోగ్యంగా ఉందో లేదో చెప్పలేం."):
      t("Weak match or different crop. Retake a clear photo. The comparisons below are for reference only.|कमज़ोर मिलान या अलग फसल। स्पष्ट फोटो फिर लें। नीचे केवल उदाहरण हैं।|బలహీన పోలిక లేదా వేరే పంట. స్పష్టమైన ఫోటో మళ్లీ తీయండి. క్రింద ఉదాహరణలు మాత్రమే.")}</p>}
    </div>}
    <p className="caution">{t(safety)} {t("Unfamiliar crops can give high scores.|अनजान फसल में भी उच्च स्कोर आ सकते हैं।|తెలియని పంటకూ అధిక స్కోరు రావచ్చు.")}</p>
    {crop==="Tomato"&&specialist&&<>
      <p className="small">{t("The tomato field model performed better on our field photos.|खेत की तस्वीरों पर टमाटर मॉडल बेहतर रहा।|పొలం చిత్రాలపై టమాటా మోడల్ మెరుగ్గా పనిచేసింది.")}</p>
      <button className="secondary screen-only" onClick={specialist}>{t("Try tomato field model|टमाटर खेत मॉडल आज़माएँ|టమాటా పొలం మోడల్ ప్రయత్నించండి")}</button>
    </>}
  </>;
}
export function Comparison({ranking,crop,original}:{ranking:Ranking;crop:string;original?:Analysis}){
  const lib=useContext(Library),t=useText();
  const [choice,setChoice]=useState(0);
  const items=matchesFor(ranking,crop).slice(0,3);
  const entry=describe(lib,items[choice].label,t);
  const showScores=original || canRank(ranking,crop);
  return <section className="report-details">
    <h2>{t("Compare signs & care|लक्षण और देखभाल|లక్షణాలు, సంరక్షణ")}</h2>
    <p>{showScores?t("Scores show visual similarity, not disease probabilities.|स्कोर केवल समानता बताते हैं। ये रोग की संभावना नहीं हैं।|స్కోర్లు పోలికను మాత్రమే సూచిస్తాయి. ఇవి వ్యాధి సంభావ్యతలు కావు."):t("Reference examples only. No reliable match.|केवल उदाहरण। विश्वसनीय मिलान नहीं।|ఉదాహరణలు మాత్రమే. నమ్మదగిన పోలిక లేదు.")}</p>
    <ol className="scores">{items.map((x,i)=><li key={x.label}>
      <button className="match-choice" aria-pressed={choice===i} onClick={()=>setChoice(i)}>
        <span className="rank"><span>{describe(lib,x.label,t).name}</span>{showScores&&<b>{x.score<.001?"<0.1":x.score>.999?">99.9":(100*x.score).toFixed(1)}%</b>}</span>
        {showScores&&<span className="track"><span style={{width:x.score*100+"%"}}/></span>}
      </button>
    </li>)}</ol>
    <div className="review"><h3>{entry.name}</h3><p>{entry.note}</p>
      <Examples label={entry.label}/><Management item={entry}/>
    </div>
    {original?.field&&["tomato-kernel-v2","tomato-dino-v1"].includes(original.model_version)&&
      <p>{original.model_version==="tomato-kernel-v2"?116:108} / 193 · {t("Field test matches|खेत परीक्षण मिलान|పొలం పరీక్ష పోలికలు")}</p>}
  </section>;
}

const signs=[
  ["Older leaves uniformly pale|पुरानी पत्तियाँ पूरी पीली|పాత ఆకులు లేతగా","N"],
  ["Older leaves turn yellow between green veins|पुरानी पत्तियों की नसों के बीच पीलापन|పాత ఆకుల ఈనెల మధ్య పసుపు","Mg"],
  ["New leaves turn yellow between green veins|नई पत्तियों की नसों के बीच पीलापन|కొత్త ఆకుల ఈనెల మధ్య పసుపు","Fe"],
  ["Older leaves purple, slow growth|पुरानी पत्तियाँ बैंगनी, धीमी वृद्धि|పాత ఆకులు ఊదా రంగు, పెరుగుదల నెమ్మది","P"],
  ["Old leaf edges scorch|पुरानी पत्ती के किनारे झुलसे|పాత ఆకు అంచులు మాడటం","K"],
  ["Brown edges after fertilizing|खाद के बाद भूरे किनारे|ఎరువు తర్వాత గోధుమ అంచులు","Salt stress|लवण तनाव|లవణ ఒత్తిడి"],
];
export function SymptomChecks(){
  const t=useText();
  const [checks,setChecks]=useState<string[]>([]);
  return <section className="report-details">
    <h2>{t("Nutrient checks|पोषक तत्व जाँच|పోషకాల తనిఖీ")}</h2>
    <p>{t("Select signs to discuss with a lab. Water stress, disease and soil pH can look similar. Confirm with soil and leaf tests before adding fertilizer.|लक्षण चुनें। पानी, रोग और मिट्टी के pH के प्रभाव समान हो सकते हैं। खाद से पहले जाँच कराएँ।|లక్షణాలు ఎంచుకోండి. నీరు, తెగులు, నేల pH ప్రభావాలు ఒకేలా ఉండొచ్చు. ఎరువు ముందు పరీక్ష చేయించండి.")}</p>
    <div className="signs">{signs.map(([s,id])=><label key={id}><input type="checkbox" checked={checks.includes(id)}
      onChange={e=>setChecks(e.target.checked?[...checks,id]:checks.filter(v=>v!==id))}/>{t(s)}</label>)}</div>
    <p aria-live="polite">{checks.length?t("Ask about|इनकी जाँच पूछें|వీటి గురించి అడగండి")+" · "+checks.map(t).join(", "):t("Levels unknown|स्तर अज्ञात|స్థాయులు తెలియవు")}</p>
    <button className="primary screen-only" onClick={()=>window.print()}>{t(printText)}</button>
  </section>
}
