import { createContext, useContext, useState } from "react";
import {examplePath} from "./service";
import { crops, species, cropName, useText, safety, type Translate } from "./lang";

export type Condition = {
  label: string; name: string; note: string; cause: string; manage: string; prevent: string;
  source: string; url: string; example?: string;
};
export type Catalog = {available: boolean; labels: string[]; images: string[]; tomato: Condition[];
  photos?:Record<string,string>;samples?:Record<string,{label:string;url:string}>};
export const Library = createContext<Catalog>({available:false, labels:[], images:[], tomato:[]});

// Indices use the pinned MobileNet class order. The last two are field-only tomato labels.
type Entry = [name: string, sign: string, action: string, source?: string];
const healthy: Entry = ["Healthy appearance|स्वस्थ जैसी पत्ती|ఆరోగ్యంగా కనిపించే ఆకు",
  "No obvious lesions in this example. Hidden problems remain possible.|स्पष्ट धब्बे नहीं दिखते। दूसरी पत्तियाँ भी जाँचें।|మచ్చలు కనిపించడం లేదు. ఇతర ఆకులనూ పరిశీలించండి.",
  "Check new growth and both sides of leaves weekly. Avoid preventive spraying based on this image.|हर सप्ताह नई पत्तियाँ दोनों ओर देखें। केवल फोटो देखकर छिड़काव न करें।|వారానికి ఒకసారి కొత్త ఆకుల రెండు వైపులా చూడండి. ఫోటో ఆధారంగా పిచికారీ చేయవద్దు."];
const mildew: Entry = ["Powdery mildew|चूर्णिल आसिता|బూడిద తెగులు",
  "White powdery patches expand across leaves.|पत्तियों पर सफेद पाउडर जैसे चकत्ते फैलते हैं।|ఆకులపై తెల్లని పొడి మచ్చలు విస్తరిస్తాయి.",
  "Improve airflow. Choose resistant varieties and inspect new leaves.|हवा का प्रवाह बढ़ाएँ। प्रतिरोधी किस्में लगाएँ।|గాలి ప్రసరణ పెంచి నిరోధక రకాలు ఎంచుకోండి."];
const bacterial: Entry = ["Bacterial spot|जीवाणु धब्बा|బాక్టీరియా మచ్చ",
  "Small wet-looking spots turn dark. Look for scabs on fruit.|छोटे गीले धब्बे काले होते हैं। फल पर पपड़ी देखें।|చిన్న తడి మచ్చలు నల్లబడతాయి. కాయలపై గరుకు మచ్చలు చూడండి.",
  "Avoid handling wet plants. Use clean transplants and water at soil level.|गीले पौधे न छुएँ। स्वस्थ पौध लगाएँ और जड़ों में पानी दें।|తడి మొక్కలు తాకవద్దు. ఆరోగ్యకరమైన నారు వాడి వేర్ల దగ్గర నీరు పెట్టండి.", "https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/disease-and-insect-management/bacterial-spot-of-tomato-and-pepper"];
const early: Entry = ["Early blight|अगेती झुलसा|ముందస్తు ఆకుమాడు",
  "Older leaves develop brown spots with concentric rings.|पुरानी पत्तियों पर भूरे गोल छल्ले।|పాత ఆకులపై గోధుమ వలయాలు.",
  "Clear diseased debris and rotate away from potato and tomato.|संक्रमित अवशेष हटाएँ। टमाटर और आलू की जगह अन्य फसल लें।|తెగులు అవశేషాలు తొలగించి బంగాళదుంప, టమాటా బదులు ఇతర పంటలు వేయండి.","https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/disease-management/early-blight-in-tomato-and-potato"];
const late: Entry = ["Late blight|पछेती झुलसा|ఆలస్య ఆకుమాడు",
  "Rapidly enlarging water-soaked areas, sometimes white underneath.|तेजी से बढ़ते गीले धब्बे, नीचे कभी सफेद परत।|వేగంగా పెరిగే తడి మచ్చలు, క్రింద తెల్లని పొర ఉండవచ్చు.",
  "Contact extension promptly. Keep suspect material in place and avoid overhead watering.|तुरंत कृषि अधिकारी से संपर्क करें। संक्रमित भाग न ले जाएँ। ऊपर से पानी न दें।|వెంటనే వ్యవసాయ అధికారిని సంప్రదించండి. అనుమానిత భాగాలు తరలించవద్దు. పై నుంచి నీరు పెట్టవద్దు.","https://potatoes.ahdb.org.uk/knowledge-library/late-blight-disease-and-its-management-in-potatoes"];
const data: Record<number,Entry> = {
  0:["Apple scab|सेब स्कैब|ఆపిల్ స్కాబ్","Olive, velvety patches and scabby fruit.|जैतूनी मखमली धब्बे और फल पर पपड़ी।|ఆలివ్ రంగు మెత్తటి మచ్చలు, పండుపై పొక్కులు.",
    "Clear fallen leaves and prune for airflow. Plant scab-resistant trees.|गिरी पत्तियाँ हटाएँ और छँटाई करें। रोगरोधी किस्म लगाएँ।|రాలిన ఆకులు తొలగించి గాలి కోసం కొమ్మలు కత్తిరించండి. నిరోధక రకాలు నాటండి.","https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/yard-and-garden-problems/apple-scab"],
  1:["Black rot|काली सड़न|నల్ల కుళ్లు","Tan spots with purple rims and dark rotting fruit.|बैंगनी किनारों वाले भूरे धब्बे, काले सड़े फल।|ఊదా అంచుల గోధుమ మచ్చలు, నల్లగా కుళ్లిన పండ్లు.",
    "Remove shrivelled fruit. Have dead or cankered wood pruned in dry weather.|सूखे फल हटाएँ। सूखे मौसम में रोगी टहनियों की छँटाई कराएँ।|ఎండిన పండ్లు తొలగించండి. పొడి వాతావరణంలో దెబ్బతిన్న కొమ్మలు కత్తిరించండి.","https://apps.extension.umn.edu/garden/diagnose/plant/fruit/apple/fruitrotted.html"],
  2:["Cedar apple rust|सेब का रतुआ|ఆపిల్ తుప్పు","Bright orange spots above, tubes below.|ऊपर नारंगी धब्बे, नीचे नलिकाएँ।|పైవైపు నారింజ మచ్చలు, కింద గొట్టాలు.",
    "Check nearby junipers for galls and select resistant apple varieties.|पास के जुनिपर पर गाँठें देखें। प्रतिरोधी सेब चुनें।|సమీప జునిపర్ గడ్డలు గమనించండి. నిరోధక రకాలు ఎంచుకోండి.","https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/yard-and-garden-problems/cedar-apple-rust"],
  5:[mildew[0],mildew[1],mildew[2],"https://ipm.ucanr.edu/agriculture/cherry/powdery-mildew/"],
  7:["Gray leaf spot|धूसर पत्ती धब्बा|బూడిద రంగు మచ్చ","Rectangular grey lesions between veins.|नसों के बीच चौकोर धब्बे।|ఈనెల మధ్య దీర్ఘచతురస్ర మచ్చలు.",
    "Check lower leaves. Rotate crops and choose resistant hybrids.|नीचे की पत्तियाँ जाँचें। फसल बदलें और प्रतिरोधी संकर चुनें।|కింది ఆకులు చూడండి. పంట మార్పిడి చేసి నిరోధక హైబ్రిడ్లు వాడండి.","https://extension.umn.edu/agriculture/crop-production/corn/gray-leaf-spot-on-corn"],
  8:["Common rust|सामान्य रतुआ|తుప్పు తెగులు","Raised cinnamon-brown pustules on both sides.|दोनों तरफ लाल भूरे उभरे दाने।|రెండు వైపులా గోధుమ రంగు పొక్కులు.",
    "Check ear leaves and distinguish southern rust with an adviser. Use resistant hybrids.|भुट्टे की पत्ती देखें। रतुआ का प्रकार जाँचें, प्रतिरोधी संकर लें।|కంకి ఆకులు పరిశీలించి తుప్పు రకం నిర్ధారించండి. నిరోధక రకాలు వాడండి.","https://extension.umn.edu/agriculture/crop-production/corn/common-rust-on-corn"],
  9:["Northern leaf blight|उत्तरी पत्ती झुलसा|ఉత్తర ఆకుమాడు","Long, tapered grey-green lesions.|लंबे नुकीले धूसर हरे धब्बे।|పొడవైన బూడిద ఆకుపచ్చ మచ్చలు.",
    "Monitor spread toward the ear. Rotate away from maize and use resistant seed.|भुट्टे तक फैलाव जाँचें। फसल चक्र और रोगरोधी बीज अपनाएँ।|కంకి వరకు వ్యాప్తి చూడండి. పంట మార్పిడి చేసి నిరోధక విత్తనాలు వాడండి.","https://extension.umn.edu/agriculture/crop-production/corn/northern-corn-leaf-blight"],
  11:["Black rot|काली सड़न|నల్ల కుళ్లు","Tan lesions with black dots and hard shrivelled berries.|काले बिंदु वाले भूरे धब्बे और सूखे फल।|నల్ల చుక్కలున్న మచ్చలు, ఎండిన పండ్లు.",
    "Remove mummified grapes and open the canopy to dry after rain.|सूखे संक्रमित गुच्छे हटाएँ। बेल में हवा आने दें।|ఎండిన గుత్తులు తొలగించి తీగలకు గాలి తగిలేలా చూడండి.","https://extension.psu.edu/grape-disease-black-rot"],
  12:["Esca · black measles|एस्का|ఎస్కా","Striped, scorched areas between veins and dark fruit flecks.|नसों के बीच जली धारियाँ और फलों पर काले दाग।|ఈనెల మధ్య మాడిన చారలు, పండ్లపై నల్ల మచ్చలు.",
    "Mark affected vines. Request a trunk assessment before pruning or replacing vines.|बेल को चिह्नित करें और काटने से पहले तने की जाँच कराएँ।|తీగను గుర్తించి కత్తిరించే ముందు కాండం పరీక్ష చేయించండి.","https://ipm.ucanr.edu/agriculture/grape/esca-black-measles/"],
  13:["Isariopsis leaf spot|इसारियोप्सिस धब्बा|ఇసారియోప్సిస్ మచ్చ",
    "Check for irregular brown lesions and premature leaf fall. Several grape diseases look similar.|भूरे अनियमित धब्बे और जल्दी पत्ती गिरना। कई रोग ऐसे दिखते हैं।|గోధుమ మచ్చలు, ఆకులు ముందే రాలడం. ఇతర తెగుళ్లు ఇలాగే కనిపిస్తాయి.",
    "Compare other leaf spots with a clinic. Improve air movement before considering products.|अन्य धब्बा रोगों से अंतर की जाँच कराएँ। हवा का प्रवाह बढ़ाएँ।|ఇతర మచ్చలతో పోల్చి నిపుణుడిని సంప్రదించండి. గాలి ప్రసరణ పెంచండి.","https://fruitscout.mgcafe.uky.edu/leaf-spots-grapes"],
  15:["Citrus greening · HLB|सिट्रस ग्रीनिंग|సిట్రస్ గ్రీనింగ్","Asymmetric yellow mottling and uneven fruit. Deficiencies can mimic this.|असममित पीली चितकबरी पत्तियाँ और टेढ़े फल। पोषक कमी भी ऐसी दिखती है।|అసమాన పసుపు మచ్చలు, వంకర పండ్లు. పోషక లోపం ఇలాగే ఉండొచ్చు.",
    "Do not move plant material. Contact local plant health authorities for testing. There is no cure for infected trees.|पौधे के भाग न ले जाएँ। कृषि अधिकारी से जाँच कराएँ। संक्रमित पेड़ का इलाज नहीं है।|మొక్క భాగాలు తరలించవద్దు. అధికారితో పరీక్ష చేయించండి. సోకిన చెట్టుకు నివారణ చికిత్స లేదు.","https://www.aphis.usda.gov/plant-pests-diseases/citrus-diseases/citrus-greening-and-asian-citrus-psyllid"],
  16:[bacterial[0],"Angular spots fall out leaving small holes. Look for fruit pits.|धब्बे झड़कर छेद बनते हैं। फल पर गड्ढे देखें।|మచ్చలు రాలి రంధ్రాలు ఏర్పడతాయి. పండుపై గుంటలు చూడండి.",
    "Check for wind injury. Select less susceptible cultivars and protect the orchard from wind.|हवा की क्षति जाँचें। कम संवेदनशील किस्में और हवा से बचाव अपनाएँ।|గాలి నష్టం పరిశీలించి తట్టుకునే రకాలు, గాలి రక్షణ వాడండి.","https://fruitscout.mgcafe.uky.edu/bacterial-leaf-spot-peach"],
  18:bacterial,20:early,21:late,25:[mildew[0],mildew[1],mildew[2],"https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/disease-and-insect-management/powdery-mildew-of-cucurbits"],
  26:["Leaf scorch|पत्ती झुलसन|ఆకు మాడుట","Purple spots merge and leaf edges look burnt.|बैंगनी दाग मिलते हैं, किनारे जले दिखते हैं।|ఊదా మచ్చలు కలిసి అంచులు మాడతాయి.",
    "Remove old affected foliage and use healthy nursery plants. Keep leaves dry.|पुरानी रोगी पत्तियाँ हटाएँ। स्वस्थ पौधे लगाएँ और पत्तियाँ सूखी रखें।|తెగులు ఉన్న పాత ఆకులు తొలగించండి. ఆరోగ్యమైన నారు వాడి ఆకులు పొడిగా ఉంచండి.","https://extension.psu.edu/strawberry-disease-identification"],
  28:bacterial,29:early,30:late,
  31:["Leaf mold|पत्ती फफूँद|ఆకు బూజు","Yellow above, olive mould below.|ऊपर पीला और नीचे जैतूनी फफूँद।|పైన పసుపు, కింద ఆలివ్ బూజు.","Ventilate and lower humidity.|हवा बढ़ाएँ, नमी घटाएँ।|గాలి ప్రసరణ పెంచి తేమ తగ్గించండి."],
  32:["Septoria leaf spot|सेप्टोरिया धब्बा|సెప్టోరియా మచ్చ","Small pale spots with black dots.|छोटे हल्के धब्बों में काले बिंदु।|లేత మచ్చల్లో నల్ల చుక్కలు.","Remove affected lower leaves and mulch against splashing.|रोगी निचली पत्तियाँ हटाएँ और मल्च बिछाएँ।|సోకిన కింది ఆకులు తీసి నేలపై కప్పు వేయండి."],
  33:["Two-spotted spider mite|दो धब्बे वाली मकड़ी|రెండు మచ్చల నల్లి","Look underneath for mites and fine webs.|नीचे महीन जाले और माइट देखें।|క్రింద సన్నని వలలు, నల్లులు చూడండి.","Separate affected pots. Ask about predatory mites.|प्रभावित गमले अलग करें। परभक्षी माइट के बारे में सलाह लें।|దెబ్బతిన్న కుండలు వేరు చేయండి. వేటాడే నల్లుల గురించి అడగండి."],
  34:["Target spot|लक्ष्य धब्बा|టార్గెట్ మచ్చ","Brown rings resemble early blight.|अगेती झुलसा जैसे भूरे छल्ले।|ముందస్తు ఆకుమాడులా గోధుమ వలయాలు.","Check fruit and improve ventilation.|फल जाँचें और हवा का प्रवाह बढ़ाएँ।|కాయలు పరిశీలించి గాలి ప్రసరణ పెంచండి."],
  35:["Yellow leaf curl virus|पीला पत्ती मोड़क विषाणु|పసుపు ఆకుముడత వైరస్","Small yellow leaves curl upward.|छोटी पीली पत्तियाँ ऊपर मुड़ती हैं।|చిన్న పసుపు ఆకులు పైకి ముడుచుకుంటాయి.","Check for whiteflies. Use resistant plants. Sprays cannot cure the virus.|सफेद मक्खी देखें। रोगरोधी पौध लें। छिड़काव से वायरस नहीं जाता।|తెల్లదోమ చూడండి. నిరోధక రకాలు వాడండి. పిచికారీతో వైరస్ నయం కాదు."],
  36:["Mosaic virus|मोज़ेक विषाणु|మొజాయిక్ వైరస్","Irregular light and dark green patterns.|हल्के और गहरे हरे चकत्ते।|లేత, ముదురు ఆకుపచ్చ మచ్చలు.","Clean tools between plants. There is no curative spray.|हर पौधे के बाद औजार साफ करें। कोई उपचार स्प्रे नहीं है।|ప్రతి మొక్క తర్వాత పనిముట్లు శుభ్రం చేయండి. నివారణ స్ప్రే లేదు."],
  38:["Leaf miner|पत्ती सुरंग कीट|ఆకు తొలిచే పురుగు","Winding pale tunnels.|घुमावदार सफेद सुरंगें।|వంకర తెల్ల సొరంగాలు.","Protect parasitic wasps. Avoid routine broad-spectrum insecticides.|परजीवी ततैया बचाएँ। अंधाधुंध कीटनाशक न डालें।|పరాన్నజీవి కందిరీగలను కాపాడండి. అనవసర పురుగుమందులు వాడవద్దు."],
  39:["Magnesium deficiency|मैग्नीशियम की कमी|మెగ్నీషియం లోపం","Yellowing between green veins on old leaves.|पुरानी पत्तियों की हरी नसों के बीच पीलापन।|పాత ఆకుల పచ్చని ఈనెల మధ్య పసుపు.","Confirm with tissue and soil tests before adding nutrients.|उर्वरक से पहले पत्ती और मिट्टी की जाँच कराएँ।|ఎరువు ముందు ఆకు, నేల పరీక్ష చేయించండి."],
};
const options: Record<number,string> = {
  0:"Fungicides protect new growth only. Ask about spring timing.|फफूँदनाशक नई बढ़वार बचाते हैं। वसंत का समय पूछें।|శిలీంద్రనాశకాలు కొత్త పెరుగుదలను రక్షిస్తాయి. తగిన సమయం అడగండి.",
  18:"Copper resistance is common. Confirm bacterial spot and local suitability before considering copper products.|ताँबे का प्रतिरोध आम है। कॉपर उत्पाद से पहले रोग और स्थानीय उपयोग की पुष्टि करें।|రాగి నిరోధకత సాధారణం. రాగి మందుకు ముందు తెగులు, స్థానిక అనుమతి నిర్ధారించండి.",
  25:"Ask about a registered mildew fungicide at the first confirmed signs. Resistance varies.|पुष्टि होते ही पंजीकृत फफूँदनाशक के बारे में पूछें। प्रतिरोध भिन्न होता है।|నిర్ధారణ తరువాత అనుమతించిన బూజు మందు గురించి అడగండి. నిరోధకత మారుతుంది.",
  33:"Predatory mites may help. Ask about a selective miticide only if active mites persist.|परभक्षी माइट उपयोगी हैं। समस्या बनी रहे तो चयनात्मक माइटनाशक पर सलाह लें।|వేటాడే నల్లులు సహాయపడవచ్చు. సమస్య కొనసాగితే ప్రత్యేక మందుపై సలహా తీసుకోండి.",
};
options[28]=options[18];
options[5]=options[25];

export function allLabels(lib:Catalog) {
  return [...lib.labels, "Tomato___Leaf_miner", "Tomato___Magnesium_deficiency"];
}
export function describe(lib: Catalog, label: string, t: Translate): Condition {
  const i=allLabels(lib).indexOf(label);
  const original=lib.tomato.find(r=>r.label===label);
  if(original && t("en|hi|te")==="en") return original;
  const [name,note,action,url]=data[i] || healthy;
  return {label, name:t(name), note:t(note), cause:"", manage:t(action), prevent:"",
    source: original?.source || (url ? new URL(url).hostname : "PlantVillage"),
    url: original?.url || url || "https://github.com/spMohanty/PlantVillage-Dataset",
    example:original?.example || (lib.images.includes(label) ? "PlantVillage" : undefined)};
}

export function Management({ item }: { item: Condition }) {
  const lib=useContext(Library), t=useText();
  const shown=describe(lib,item.label,t);
  const healthy=item.label.endsWith("___healthy");
  const extra=options[allLabels(lib).indexOf(item.label)];
  return <div className="management">
    {shown.cause && <div><h3>{healthy ? "What this means" : "Cause & spread"}</h3><p>{shown.cause}</p></div>}
    <div><h3>{healthy ? t("What to monitor|क्या देखें|ఏమి చూడాలి") : t("Care & prevention|देखभाल और बचाव|చర్యలు, నివారణ")}</h3><p>{shown.manage}</p></div>
    {shown.prevent && <div><h3>Prevention</h3><p>{shown.prevent}</p></div>}
    {extra && <div><h3>{t("Control options|नियंत्रण विकल्प|నియంత్రణ మార్గాలు")}</h3><p>{t(extra)} {t("Follow local registrations and the label.|स्थानीय अनुमति और लेबल का पालन करें।|స్థానిక అనుమతి, లేబుల్ పాటించండి.")}</p></div>}
    <a target="_blank" rel="noreferrer" href={shown.url}>{shown.source} ↗</a>
  </div>;
}

export function Examples({label}:{label:string}) {
  const lib=useContext(Library), t=useText();
  const labels=allLabels(lib).filter(l=>species(l)===species(label));
  const second=labels.find(l=>l!==label && (label.endsWith("___healthy") || l.endsWith("___healthy")));
  return <div className="reference">{[label,second].map(l=>{
    if(!l)return null;
    const item=describe(lib,l,t);
    const pv=item.example==="PlantVillage";
    return item.example ? <figure key={l}>
      <img loading="lazy" src={examplePath(l,lib)} alt={item.name}/>
      <figcaption><b>{item.name}</b><br/>
        <a href={pv?"https://github.com/spMohanty/PlantVillage-Dataset":"https://doi.org/10.17632/jttrv2w27r.2"} target="_blank" rel="noreferrer">{pv?"PlantVillage · Hughes & Salathé":"Rachin & Likhon"}</a>
        {" · "}<a href={pv?"https://creativecommons.org/licenses/by-sa/3.0/":"https://creativecommons.org/licenses/by/4.0/"} target="_blank" rel="noreferrer">{pv?"CC BY-SA 3.0":"CC BY 4.0"}</a>
      </figcaption>
    </figure>:null;
  })}{!second && <p className="small">{t("Only one reference class for this crop. Health cannot be determined.|इस फसल का एक ही उदाहरण वर्ग है। स्वास्थ्य तय नहीं कर सकते।|ఈ పంటకు ఒకే వర్గం ఉంది. ఆరోగ్యం నిర్ధారించలేము.")}</p>}</div>;
}

export function CropOptions() {
  const t=useText();
  return Object.keys(crops).map(k=><option key={k} value={k}>{cropName(k,t)}</option>);
}

const insects=[
  ["Clusters of soft pear-shaped insects on new leaves|नई पत्तियों पर नाशपाती के आकार के मुलायम कीट|కొత్త ఆకులపై బేరి ఆకారపు మెత్తని పురుగుల గుంపులు",
    "Aphids|माहू|పేనుబంక",
    "Look for sticky deposits. Preserve lady beetles and lacewings that feed on aphids.|चिपचिपे स्राव को देखें। माहू खाने वाले लेडीबर्ड और लेसविंग बचाएँ।|జిగురు పదార్థం చూడండి. పేనుబంకను తినే లేడీబర్డ్, లేస్‌వింగ్ పురుగులను కాపాడండి.",
    "https://extension.umn.edu/garden-and-home/yard-and-garden/yard-and-garden-insects/aphids"],
  ["Tiny white insects fly up when a leaf moves|पत्ती हिलाने पर छोटे सफेद कीट उड़ते हैं|ఆకు కదిలిస్తే చిన్న తెల్ల పురుగులు ఎగురుతాయి",
    "Whiteflies|सफेद मक्खी|తెల్లదోమ",
    "Inspect leaf undersides for stationary young and honeydew. Protect natural enemies by avoiding unnecessary sprays.|पत्ती के नीचे शिशु कीट और चिपचिपा स्राव देखें। अनावश्यक छिड़काव से बचें।|ఆకు అడుగున పిల్ల పురుగులు, జిగురు చూడండి. అనవసర పిచికారీ మానండి.",
    "https://ipm.ucanr.edu/home-and-landscape/whiteflies/"],
  ["Silvery scars and slender moving specks|चाँदी जैसे निशान और पतले चलते कीट|వెండి రంగు గీతలు, సన్నని పురుగులు",
    "Thrips|थ्रिप्स|తామర పురుగులు",
    "Tap leaves over white paper. Ask an adviser to distinguish pest thrips from beneficial species.|सफेद कागज पर पत्ती थपथपाएँ। हानिकारक और लाभकारी थ्रिप्स की पहचान विशेषज्ञ से कराएँ।|తెల్ల కాగితంపై ఆకును తట్టండి. మేలు చేసే జాతుల నుంచి హానికర జాతిని నిపుణుడితో గుర్తించండి.",
    "https://ipm.ucanr.edu/home-and-landscape/thrips/"],
];
export function PestCheck(){
  const t=useText();
  const [index,setIndex]=useState(-1);
  const item=insects[index];
  return <div className="pestcheck">
    <label>{t("Pest check · choose a sign you saw|कीट जाँच · देखे गए लक्षण चुनें|పురుగుల తనిఖీ · కనిపించిన లక్షణం ఎంచుకోండి")}
      <select value={index} onChange={e=>setIndex(Number(e.target.value))}>
        <option value="-1">{t("No observation yet|अभी अवलोकन नहीं|ఇంకా చూడలేదు")}</option>
        {insects.map(([sign],i)=><option key={i} value={i}>{t(sign)}</option>)}
      </select>
    </label>
    {item&&<div className="watch" aria-live="polite">
      <p>{t(item[0])}</p>
      <b>{t("Possible pest from your observation|आपके अवलोकन से संभावित कीट|పరిశీలన ఆధారంగా సాధ్యమైన పురుగు")} · {t(item[1])}</b>
      <p>{t(item[2])} <a href={item[3]} target="_blank" rel="noreferrer">{t("Identification guide|पहचान गाइड|గుర్తింపు సూచిక")} ↗</a></p>
    </div>}
  </div>
}

export function FieldGuide({initial="",tryPhoto}:{initial?:string;tryPhoto:(label:string)=>void}) {
  const lib=useContext(Library),t=useText();
  const [query,setQuery]=useState("");
  const [crop,setCrop]=useState(initial);
  const matches=allLabels(lib).filter(label=>!crop || species(label)===crop).map(label=>describe(lib,label,t))
    .filter(item=>[item.name,item.note,item.cause,item.label.replaceAll("_"," "),cropName(item.label,t)].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="report-details library">
    <div className="eyebrow">{t("Crop library|फसल पुस्तकालय|పంటల గ్రంథాలయం")}</div>
    <h2>{t("Field guide|रोग गाइड|తెగుళ్ల గైడ్")}</h2>
    <p>{t(safety)}</p>
    <PestCheck/>
    <div className="form-grid">
      <select aria-label={t("Filter crop|फसल चुनें|పంట ఎంచుకోండి")} value={crop} onChange={e=>setCrop(e.target.value)}>
        <option value="">{t("All crops|सभी फसलें|అన్ని పంటలు")}</option><CropOptions/>
      </select>
      <input type="search" placeholder={t("Search conditions and symptoms|रोग या लक्षण खोजें|తెగుళ్లు, లక్షణాలు వెతకండి")} value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    {!lib.labels.length?<p role="alert">{t("Guide unavailable|गाइड उपलब्ध नहीं|గైడ్ అందుబాటులో లేదు")}</p>
      : !matches.length?<p>{t("No matches|कोई परिणाम नहीं|ఫలితాలు లేవు")}</p>
      : matches.map(item=><details key={item.label}>
        <summary>{cropName(item.label,t)} · {item.name}</summary>
        <p>{item.note}</p><Examples label={item.label}/>
        {lib.available&&item.example&&lib.labels.includes(item.label)&&
          <button className="secondary screen-only" onClick={()=>tryPhoto(item.label)}>{t("Test this photo|यह फोटो जाँचें|ఈ ఫోటో పరీక్షించండి")} →</button>}
        <Management item={item}/>
      </details>)}
  </section>;
}
