import {useState} from "react";
import {appRequest} from "./service";
import {useText,offline} from "./lang";
type Place={name:string; latitude:number; longitude:number};
type Day={date:string; high:number; low:number; rain:number; et:number; humid_hours:number; hutton:boolean};
export type Forecast={name:string; days:Day[]; et:number; rain:number};
export async function jsonRequest<T>(url:string, body?:unknown):Promise<T> {
  const response=await appRequest(url,{signal:AbortSignal.timeout(17000),cache:"no-store",
    ...(body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
  if(!response.ok)throw Error("Unavailable");
  return response.json();
}
export function Weather({week,setWeek,plan}:{week:Forecast|null;setWeek:(w:Forecast|null)=>void;plan:()=>void}){
  const t=useText();
  const [query,setQuery]=useState("");
  const [places,setPlaces]=useState<Place[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function search(place?:Place){
    setBusy(true);setMessage("");setWeek(null);
    try{
      if(!place){
        setPlaces([]);
        const found=await jsonRequest<Place[]>("/places",{name:query.trim()});
        setPlaces(found);
        if(!found.length)setMessage("Try a nearby town.|नजदीकी शहर खोजें।|దగ్గర పట్టణం వెతకండి.");
      }else{
        const {name,latitude,longitude}=place;
        const days=await jsonRequest<Day[]>("/forecast",{latitude,longitude});
        setWeek({name,days,et:days.reduce((s,d)=>s+d.et,0)/7,rain:days.reduce((s,d)=>s+d.rain,0)});
        setPlaces([]);setQuery(name.split(",")[0]);
      }
    }catch{setMessage(offline)}finally{setBusy(false)}
  }
  const warnings=week?.days.filter(d=>d.hutton)??[];
  return <section className="report-details farm">
    <div className="eyebrow">{t("District outlook|जिला पूर्वानुमान|జిల్లా సూచన")}</div>
    <h2>{t("Weather & disease alerts|मौसम और रोग चेतावनी|వాతావరణం, తెగులు హెచ్చరికలు")}</h2>
    <p>{t("Search sends a place name and selected town coordinates to|खोज में जगह का नाम और चुने गए शहर के निर्देशांक भेजे जाते हैं|శోధనలో పేరు, ఎంచుకున్న పట్టణం అక్షాంశం, రేఖాంశం వెళ్తాయి")} <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a></p>
    <form className="inline" onSubmit={e=>{e.preventDefault();void search()}}>
      <input type="search" aria-label={t("Town or district|शहर या जिला|పట్టణం లేదా జిల్లా")} placeholder={t("Town or district|शहर या जिला|పట్టణం లేదా జిల్లా")} value={query} minLength={2} maxLength={80} disabled={busy} onChange={e=>{setQuery(e.target.value);setPlaces([])}}/>
      <button className="primary" disabled={busy||query.trim().length<2}>{busy?"…":t("Search|खोजें|వెతకండి")}</button>
    </form>
    {message&&<p role="alert">{t(message)}</p>}
    {places.map((place,i)=><button className="place" key={i} disabled={busy} onClick={()=>void search(place)}>{place.name} →</button>)}
    {week&&<>
      <h3>{week.name}</h3>
      <div className="week">{week.days.map(d=><div className={d.hutton?"humid":""} key={d.date}>
        <b>{new Date(d.date+"T12:00").toLocaleDateString(document.documentElement.lang,{weekday:"short",day:"numeric"})}</b>
        <strong>{Math.round(d.high)}° / {Math.round(d.low)}°</strong>
        <span>{d.rain} mm</span><small>ET₀ {d.et} mm</small>
      </div>)}</div>
      <p>{t("Rain total|कुल बारिश|మొత్తం వర్షం")} {week.rain.toFixed(1)} mm · {t("Daily mean|दैनिक औसत|రోజువారీ సగటు")} ET₀ {week.et.toFixed(2)} mm · °C</p>
      <div className="watch">
        <h3>{t("Potato late blight watch|आलू पछेती झुलसा निगरानी|బంగాళదుంప ఆలస్య ఆకుమాడు హెచ్చరిక")}</h3>
        <b>{warnings.length?t("Inspect leaves. Risk window ending|पत्तियाँ जाँचें। जोखिम अवधि का अंत|ఆకులు చూడండి. ప్రమాద కాలం ముగింపు")+" "+warnings.map(d=>d.date).join(", "):t("No forecast period meets both criteria. Keep scouting.|दोनों शर्तें पूरी नहीं हुईं। निगरानी जारी रखें।|రెండు ప్రమాణాలు కలవలేదు. పరిశీలన కొనసాగించండి.")}</b>
        <p>{t("Two days in a row each with minimum ≥10°C and ≥6 hours at ≥90% humidity. This UK weather rule cannot confirm an outbreak.|लगातार दो दिन न्यूनतम 10°C या अधिक और रोज़ कम से कम 6 घंटे 90% या अधिक आर्द्रता। यह ब्रिटिश मौसम नियम रोग की पुष्टि नहीं है।|వరుసగా రెండు రోజులు కనీసం 10°C, రోజుకు కనీసం 6 గంటలు 90% పైగా తేమ. ఈ బ్రిటిష్ వాతావరణ నియమం తెగులు నిర్ధారణ కాదు.")} <a href="https://potatoes.ahdb.org.uk/knowledge-library/late-blight-disease-and-its-management-in-potatoes" target="_blank" rel="noreferrer">AHDB</a></p>
      </div>
      <button className="primary" onClick={plan}>{t("Plan irrigation|सिंचाई योजना|నీటి ప్రణాళిక")} →</button>
    </>}
    <p><a href={t("https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_en.php|https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_lo.php|https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_lo.php")} target="_blank" rel="noreferrer">{t("View official district farm bulletins · IMD India|आधिकारिक जिला कृषि सलाह · IMD भारत|అధికారిక జిల్లా వ్యవసాయ సలహాలు · IMD ఇండియా")} ↗</a></p>
  </section>;
}
