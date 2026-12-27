import { useState } from "react";
import { compare, nutrients, productBudget, stages, tissue, waterBudget, value, type Stage } from "./care";
import { useText,cropName } from "./lang";
import {CropOptions} from "./FieldGuide";
import type {Forecast} from "./Weather";

const coefficients:Record<string, number[]> = {
  Tomato:[.45,.75,1.15,.80], Potato:[.45,.75,1.15,.85], Squash:[.45,.70,.90,.75],
  Soybean:[.35,.75,1.1,.60], "Pepper,_bell":[.35,.70,1.05,.90], "Corn_(maize)":[.4,.8,1.15,.7],
};
const rates:Record<string,[string,string,string]> = {
  Tomato:["120 / 80 / 50 · 180 / 100 / 60 (hybrid)","NHB · India","https://nhb.gov.in/pdf/vegetable/tomato/tom007.pdf#page=1"],
  Soybean:["20 / 80 / 40","TNAU · Tamil Nadu","https://www.agritech.tnau.ac.in/agriculture/agri_nutrientmgt_soybean.html"],
  Potato:["120 / 115 / 120","NHB · India · acidic southern plateau soils|NHB · दक्षिणी पठार की अम्लीय मिट्टी|NHB · దక్షిణ పీఠభూమి ఆమ్ల నేలలు","https://nhb.gov.in/pdf/vegetable/potato/pot007.pdf#page=1"],
  Strawberry:["75–100 / 40–120 / 40–80","NHB · India","https://nhb.gov.in/report_files/strawberry/STRAWBERRY.htm"],
  "Corn_(maize)":["180 / 60 / 40","Galgotias University · India","https://www.galgotiasuniversity.edu.in/public/pdfs/RAWE_Manual_of_SOAG_GU.pdf#page=45"],
};
const fmt = (n:number)=>n>0 && n<.01?"<0.01":n.toLocaleString("en-GB",{maximumFractionDigits:2});
type Entry = { label: string; unit: string; text: string; update: (s: string) => void;
  min?: number; max: number; whole?: boolean };
function Entry({ label, unit, text, update, min = 0, max, whole }: Entry) {
  return <label className="entry">{label}
    <span><input aria-label={label} type="number" step={whole ? 1 : "any"} min={min} max={max}
      value={text} placeholder="—" onChange={e => update(e.target.value)} /><small>{unit}</small></span>
  </label>;
}
type PlanProps={crop:string;week:Forecast|null;weatherPage:()=>void};
function Water({area,plants,crop,week,weatherPage}:PlanProps & {area:string;plants:string}){
  const t=useText();
  const [rain,setRain]=useState("");
  const [applied,setApplied]=useState("");
  const [stage,setStage]=useState<Stage>("initial");
  const [et,setET]=useState("");
  const [method,setMethod]=useState(crop==="Tomato"?"base":"et");
  const [moisture,setMoisture]=useState("unknown");
  const [manual,setManual]=useState("");
  const index=Object.keys(stages).indexOf(stage);
  const kc=coefficients[crop]?.[index]??value(manual,0.01,3);
  const live=method==="forecast";
  const daily=live?(week?String(week.et):""):method==="et"?et:null;
  const plan=waterBudget(area,plants,rain,applied,stage,daily,kc);
  return <section className={"calculation"+(plan?" calculated":"")}>
    <h3>{t("Weekly water budget|साप्ताहिक पानी की योजना|వారపు నీటి ప్రణాళిక")}</h3>
    <p>{t("Count only rain and irrigation reaching the roots in the same week. Enter 0 if none.|उसी सप्ताह जड़ों तक पहुँचा पानी और वर्षा गिनें। नहीं होने पर 0 लिखें।|అదే వారంలో వేర్లకు చేరిన వర్షం, నీరు మాత్రమే లెక్కించండి. లేకపోతే 0 ఇవ్వండి.")}</p>
    <div className="form-grid screen-only">
      <label>{t("Method|विधि|పద్ధతి")}<select value={method} onChange={e=>setMethod(e.target.value)}>
        {crop==="Tomato"&&<option value="base">{t("Garden guideline|बगीचा निर्देश|తోట మార్గదర్శకం")}</option>}
        <option value="et">{t("Local weather & growth stage|स्थानीय मौसम और अवस्था|స్థానిక వాతావరణం, దశ")}</option>
        <option value="forecast">{t("Seven-day forecast|सात दिन का पूर्वानुमान|ఏడు రోజుల అంచనా")}</option>
      </select></label>
      <label>{t("Soil at 5 cm depth|5 सेमी पर मिट्टी|5 సెం.మీ వద్ద నేల")}<select value={moisture} onChange={e=>setMoisture(e.target.value)}>
        <option value="unknown">{t("Not checked|जाँचा नहीं|చూడలేదు")}</option><option value="dry">{t("Dry|सूखी|పొడి")}</option>
        <option value="moist">{t("Moist|नम|తేమ")}</option><option value="wet">{t("Wet or waterlogged|गीली या जलभराव|నీరు నిల్వ")}</option>
      </select></label>
      {method!=="base"&&<>
        <label>{t("Growth stage|विकास अवस्था|పెరుగుదల దశ")}<select value={stage} onChange={e=>{setStage(e.target.value as Stage);setManual('')}}>
          {Object.entries(stages).map(([k,[name]],i)=><option key={k} value={k}>{t(name+["|स्थापना|ప్రారంభం","|विकास|పెరుగుదల","|मध्य अवस्था|మధ్య దశ","|अंतिम अवस्था|చివరి దశ"][i])}</option>)}
        </select></label>
        {!coefficients[crop]&&<Entry label={t("Local crop coefficient for this stage|इस अवस्था का स्थानीय गुणांक|స్థానిక పంట గుణకం")} text={manual} update={setManual} unit="Kc" max={3} min={0.01}/>}
        {!live&&<Entry label={t("Mean daily reference ET₀|औसत दैनिक ET₀|రోజువారీ సగటు ET₀")} text={et} update={setET} unit="mm/day" max={25}/>}
      </>}
      <Entry label={t("Effective rain|प्रभावी वर्षा|ప్రభావవంతమైన వర్షం")} text={rain} update={setRain} unit="mm" max={2000}/>
      <Entry label={t("Water already supplied|दिया गया पानी|ఇచ్చిన నీరు")} text={applied} update={setApplied} unit="L" max={1e9}/>
    </div>
    {week?<div className="watch">
      <b>{week.name} · {week.days[0].date} – {week.days[6].date}</b>
      <p>ET₀ {fmt(week.et)} mm/day · {t("Forecast rain|संभावित बारिश|అంచనా వర్షం")} {fmt(week.rain)} mm. {t("Estimate the part that will soak in above.|ऊपर केवल जमीन में सोखने वाली वर्षा लिखें।|పైన నేలలో ఇంకే వర్షం మాత్రమే ఇవ్వండి.")}</p>
      {!live&&<button className="secondary screen-only" onClick={()=>setMethod("forecast")}>{t("Use forecast ET₀|पूर्वानुमान ET₀ लें|అంచనా ET₀ వాడండి")}</button>}
    </div>:<button className="secondary screen-only" onClick={weatherPage}>{t("Find local forecast|स्थानीय मौसम देखें|స్థానిక అంచనా చూడండి")} →</button>}
    <p className="small">{method==="base"?<>25.4 mm / {t("week|सप्ताह|వారం")} · <a href="https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/growing-tomatoes" target="_blank" rel="noreferrer">Minnesota Extension</a></>
      :<>ET₀ × 7 × Kc ({kc??"?"}) · {crop==="Corn_(maize)"&&t("Grain maize · |दाना मक्का · |ధాన్యం మొక్కజొన్న · ")}
      {coefficients[crop]?<a href="https://www.fao.org/4/s2022e/s2022e07.htm" target="_blank" rel="noreferrer">FAO · Table 8</a>:t("Ask a local adviser for Kc.|स्थानीय विशेषज्ञ से Kc लें।|స్థానిక నిపుణుడిని Kc అడగండి.")}</>}</p>
    <div aria-live="polite" className="outcome">
      {plan?<><div className="numbers">
        <div><b>{fmt(plan.remaining)} L</b>{t("Weekly bed deficit|साप्ताहिक कमी|వారపు లోటు")}</div>
        <div><b>{fmt(plan.perPlant)} L</b>{t("Deficit per plant|प्रति पौधा कमी|మొక్కకు లోటు")}</div>
        <div><b>{fmt(plan.target)} mm</b>{t("Weekly target|साप्ताहिक लक्ष्य|వారపు లక్ష్యం")}</div>
      </div><p className="small">{area} m² · {plants} {t("plants|पौधे|మొక్కలు")} · {rain} mm + {applied} L</p></>:<p>{t("Complete the fields for an estimate.|अनुमान के लिए सभी मान भरें।|అంచనాకు అన్ని విలువలు ఇవ్వండి.")}</p>}
      <p>{moisture==="wet"?t("Pause watering. Check drainage.|सिंचाई रोकें। जल निकासी जाँचें।|నీరు ఆపండి. పారుదల చూడండి."):
        moisture==="moist"?t("Wait and recheck soil moisture.|रुकें और नमी फिर जाँचें।|వేచి తేమ మళ్ళీ చూడండి."):
        t("Check root moisture. Do not apply the whole weekly deficit at once.|जड़ों की नमी जाँचें। पूरी साप्ताहिक कमी एक बार में न डालें।|వేర్ల తేమ చూడండి. వారపు నీరు ఒకేసారి ఇవ్వవద్దు.")}</p>
    </div>
  </section>;
}

function Fertility({area,crop}:{area:string;crop:string}){
  const t=useText();
  const [n,setN]=useState(""),[p,setP]=useState(""),[k,setK]=useState("");
  const totals=nutrients(area,n,p,k);
  const [grade,setGrade]=useState(["","",""]);
  const product=totals&&productBudget(totals,grade);
  const rate=rates[crop];
  return <section className={"calculation"+(totals?" calculated":"")}>
    <h3>{t("Soil test recommendations|मिट्टी जाँच की सिफारिशें|నేల పరీక్ష సిఫార్సులు")}</h3>
    {rate&&<div className="watch"><b>{t("Seasonal reference|मौसमी संदर्भ|సీజన్ సూచన")} · N / P₂O₅ / K₂O (kg/ha)</b>
      <p>{rate[0]} · <a href={rate[2]} target="_blank" rel="noreferrer">{t(rate[1])}</a></p>
      <p>{t("Regional example only. Soil fertility, variety and prior applications change the requirement.|यह क्षेत्रीय उदाहरण है। मिट्टी, किस्म और पिछली खाद से जरूरत बदलती है।|ప్రాంతీయ ఉదాహరణ. నేల, రకం, ఇప్పటికే వేసిన ఎరువుతో అవసరం మారుతుంది.")}</p></div>}
    <p>{t("Enter the remaining rates from a soil lab in kg/ha. Leave blank without a recommendation. Do not enter ppm or product percentages.|मिट्टी जाँच के अनुसार शेष मात्रा kg/ha में भरें। सलाह न हो तो खाली रखें। ppm या प्रतिशत न डालें।|నేల పరీక్షలో సూచించిన మిగిలిన మోతాదు kg/ha లో ఇవ్వండి. లేకపోతే ఖాళీగా ఉంచండి. ppm లేదా శాతాలు ఇవ్వవద్దు.")}</p>
    <div className="form-grid triple screen-only">
      <Entry label={t("Nitrogen (N)|नाइट्रोजन (N)|నత్రజని (N)")} text={n} unit="kg/ha" update={setN} max={1000}/>
      <Entry label={t("Phosphate (P₂O₅)|फॉस्फेट (P₂O₅)|ఫాస్ఫేట్ (P₂O₅)")} text={p} unit="kg/ha" update={setP} max={1000}/>
      <Entry label={t("Potash (K₂O)|पोटाश (K₂O)|పొటాష్ (K₂O)")} text={k} unit="kg/ha" update={setK} max={1000}/>
    </div>
    {totals&&<div aria-live="polite" className="outcome">
      <strong>{t("Elemental amounts|तत्वों की मात्रा|మూలకాల మోతాదు")} · {area} m²</strong>
      <div className="numbers"><div><b>{fmt(totals.n)} g</b>N</div><div><b>{fmt(totals.p)} g</b>P</div><div><b>{fmt(totals.k)} g</b>K</div></div>
      <p>{fmt(totals.n)} g N · {fmt(totals.phosphate)} g P₂O₅ · {fmt(totals.potash)} g K₂O. {t("Nutrient totals only. Follow lab timing and product label.|ये पोषक तत्व हैं। जाँच की समय-सारणी और लेबल मानें।|పోషకాలు మాత్రమే. పరీక్ష సిఫార్సు సమయం, లేబుల్ పాటించండి.")}</p>
    </div>}
    {totals&&<>
      <h3>{t("Fertilizer bag calculator|उर्वरक मात्रा की गणना|ఎరువు మోతాదు లెక్క")}</h3>
      <p>{t("Enter all three percentages by weight from one fertilizer label. Enter zero for absent nutrients.|एक ही खाद के लेबल पर लिखे तीनों भार प्रतिशत भरें। अनुपस्थित तत्व पर शून्य लिखें।|ఒకే ఎరువు లేబుల్ నుంచి మూడు బరువు శాతాలు ఇవ్వండి. లేని పోషకానికి సున్నా ఇవ్వండి.")}</p>
      <div className="form-grid triple screen-only">{["N","P₂O₅","K₂O"].map((symbol,i)=>
        <Entry key={symbol} label={symbol+" (%)"} unit="%" text={grade[i]} max={100}
          update={v=>setGrade(grade.map((x,j)=>i===j?v:x))}/>)}</div>
      {product?<div className="outcome" aria-live="polite">
        <strong>{grade.join("–")} · {fmt(product.grams)} g</strong>
        <p>{t("Maximum product weight for this bed over the lab period before any NPK target is exceeded. Check label limits and split timing with an adviser.|प्रयोगशाला की अवधि में क्यारी के लिए अधिकतम उत्पाद भार जिससे NPK लक्ष्य न बढ़ें। लेबल सीमा और समय विशेषज्ञ से जाँचें।|పరీక్ష సూచించిన కాలానికి ఏ NPK లక్ష్యం దాటకుండా మడికి గరిష్ఠ ఎరువు బరువు. లేబుల్ పరిమితులు, విడతలు నిపుణుడితో నిర్ధారించండి.")}</p>
        <p>{t("Still needed|शेष मात्रा|మిగిలిన అవసరం")} · N / P₂O₅ / K₂O · {product.remaining.map(fmt).join(" / ")} g</p>
      </div>:grade.every(Boolean)&&<p role="alert">{t("Check the label percentages.|लेबल प्रतिशत जाँचें।|లేబుల్ శాతాలు చూడండి.")}</p>}
    </>}
    <p className="small">1 kg/ha = 0.1 g/m² · P ≈ 44% P₂O₅ · K ≈ 83% K₂O · <a href="https://extension.psu.edu/how-much-phosphorus-and-potassium-are-really-in-your-fertilizer" target="_blank" rel="noreferrer">Penn State Extension</a></p>
  </section>;
}

function Tissue(){
  const t=useText();
  const [values,setValues]=useState<Record<string,string>>({});
  const results:Record<string,string>={Unknown:"Unknown|अज्ञात|తెలియదు",Below:"Below|कम|తక్కువ",Above:"Above|अधिक|ఎక్కువ","In range":"In range|सामान्य|సాధారణం","Check value":"Check value|मान जाँचें|తనిఖీ"};
  return <section className={"calculation"+(Object.values(values).some(Boolean)?" calculated":"")}>
    <h3>{t("Leaf tissue analysis|पत्ती ऊतक परीक्षण|ఆకు కణజాల పరీక్ష")}</h3>
    <p>{t("Compare lab results for recently matured tomato leaves with stalk. Confirm any unusual range for your variety and stage before changing fertilizer.|डंठल सहित नई परिपक्व टमाटर पत्तियों की रिपोर्ट मिलाएँ। खाद बदलने से पहले किस्म और अवस्था के अनुसार पुष्टि करें।|కాడతో సహా కొత్తగా పరిపక్వమైన టమాటా ఆకుల పరీక్షను పోల్చండి. ఎరువు మార్చే ముందు రకం, దశ ప్రకారం నిర్ధారించండి.")}</p>
    <div className="tissue">
      {tissue.map(([symbol,name,low,high,unit])=>{
        const text=values[symbol]??"", result=compare(text,low,high,unit);
        return <label key={symbol} className={text?"measured":""}>
          <span>{name} ({symbol})<small>{low}–{high} {unit}</small></span>
          <input type="number" aria-label={name+" in tissue ("+unit+")"} step="any" min="0" max={unit==="%"?100:1e6}
            placeholder={unit} value={text} onChange={e=>setValues({...values,[symbol]:e.target.value})}/>
          <span className="print-value">{text} {unit}</span>
          <small data-result={result}>{t(results[result])}</small>
        </label>
      })}
    </div>
    <a href="https://ipm.missouri.edu/mpg/2022/2/tomatoTissueSampling-PB/" target="_blank" rel="noreferrer">University of Missouri · Table 1</a>
  </section>
}

function Inputs(props:PlanProps){
  const t=useText();
  const [area,setArea]=useState(""),[plants,setPlants]=useState(""),[tab,setTab]=useState(0);
  const titles=["Water|पानी|నీరు","Nutrients|पोषक तत्व|పోషకాలు","Leaf tests|पत्ती जाँच रिपोर्ट|ఆకు పరీక్షలు"];
  return <>
    <div className="switcher screen-only">
      {titles.slice(0,props.crop==="Tomato"?3:2).map((title,i)=><button key={i} aria-pressed={tab===i} onClick={()=>setTab(i)}>{t(title)}</button>)}
    </div>
    <div className="form-grid screen-only" hidden={tab===2}>
      <Entry label={t("Bed area|क्यारी का क्षेत्रफल|మడి వైశాల్యం")} text={area} unit="m²" update={setArea} min={.01} max={1e6}/>
      {tab===0&&<Entry label={t("Number of plants|पौधों की संख्या|మొక్కల సంఖ్య")} text={plants} unit={t("plants|पौधे|మొక్కలు")} update={setPlants} min={1} max={1e6} whole/>}
    </div>
    <div className="planning-view" hidden={tab!==0}><Water {...props} area={area} plants={plants}/></div>
    <div className="planning-view" hidden={tab!==1}><Fertility crop={props.crop} area={area}/></div>
    {props.crop==="Tomato"&&<div className="planning-view" hidden={tab!==2}><Tissue/></div>}
  </>;
}
export function Planner(props:PlanProps){
  const t=useText();
  const [crop,setCrop]=useState(props.crop);
  return <section id="planner" className="report-details" aria-labelledby="planner-title">
    <div className="eyebrow">{cropName(crop,t)}</div>
    <h2 id="planner-title">{t("Water & nutrients|पानी और पोषण|నీరు, పోషకాలు")}</h2>
    <p>{t("Use measured values for an outdoor bed. Photos alone cannot determine water and fertilizer needs. Changing crops resets the inputs.|खेत की माप लें। फोटो से पानी और खाद की मात्रा तय नहीं होती। फसल बदलने पर मान हटेंगे।|పొలం కొలతలు వాడండి. ఫోటోతో నీరు, ఎరువు అవసరం తెలియదు. పంట మారితే విలువలు తొలగుతాయి.")}</p>
    <select className="crop-select screen-only" aria-label={t("Planning crop|योजना की फसल|ప్రణాళిక పంట")} value={crop} onChange={e=>setCrop(e.target.value)}><CropOptions/></select>
    <Inputs key={crop} {...props} crop={crop}/>
  </section>;
}
