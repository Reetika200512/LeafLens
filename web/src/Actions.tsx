import { useState } from "react";
import type { Condition } from "./FieldGuide";
import { useText } from "./lang";

type Props = {
  item: Condition;
  review: boolean;
  rescan: () => void;
  care: () => void;
  help: () => void;
};

export function Actions({ item, review, rescan, care, help }: Props) {
  const t = useText();
  const [observed,setObserved] = useState<"yes"|"no"|null>(null);
  const healthy=item.label.endsWith("___healthy");
  const unclear = review || observed==="no";
  return <section className="report-details action-panel" aria-labelledby="action-title">
    <div className="eyebrow">{t("Action plan|कार्य योजना|చర్యల ప్రణాళిక")}</div>
    <h2 id="action-title">{t("What to do next|अब क्या करें|తర్వాత ఏం చేయాలి")}</h2>
    {!review&&!healthy&&<>
      <p><strong>{t("Do you see these signs on the plant?|क्या पौधे पर ये लक्षण हैं?|మొక్కపై ఈ లక్షణాలు ఉన్నాయా?")}</strong> {item.note}</p>
      <div className="switcher screen-only">
        <button aria-pressed={observed==="yes"} onClick={()=>setObserved("yes")}>{t("Signs match|लक्षण मिलते हैं|లక్షణాలు సరిపోతాయి")}</button>
        <button aria-pressed={observed==="no"} onClick={()=>setObserved("no")}>{t("Different signs|लक्षण अलग हैं|వేరే లక్షణాలు")}</button>
      </div>
    </>}
    <ol className="next-steps" aria-live="polite">
      {unclear?<><li>{t("Photograph one other affected leaf in indirect light. Use a plain background and show the entire leaf.|दूसरी प्रभावित पत्ती की फोटो अप्रत्यक्ष रोशनी में लें। सादी पृष्ठभूमि पर पूरी पत्ती दिखाएँ।|మరో దెబ్బతిన్న ఆకును మెత్తటి వెలుతురులో సాదా నేపథ్యంపై పూర్తిగా చూపండి.")}</li>
        <li>{t("Check both sides for insects and compare older leaves with new growth. Avoid starting sprays or fertilizer from this image.|दोनों ओर कीट देखें और पुरानी व नई पत्तियाँ मिलाएँ। केवल इस फोटो पर दवा या खाद न डालें।|రెండు వైపులా పురుగులు చూడండి. పాత, కొత్త ఆకులు పోల్చండి. ఫోటో ఆధారంగా మందులు లేదా ఎరువులు వాడవద్దు.")}</li></>:
        <><li>{healthy?item.manage:<><strong>{t("If confirmed|पुष्टि होने पर|నిర్ధారణ అయితే")} · {item.name}</strong> — {item.manage}</>}</li>
          {item.prevent&&<li>{item.prevent}</li>}
        </>}
      <li>{t("If damage spreads quickly, contact a local crop adviser. Include a whole-plant photo and when symptoms began.|नुकसान तेजी से बढ़े तो कृषि विशेषज्ञ को पूरा पौधा दिखाएँ और लक्षण शुरू होने का समय बताएँ।|నష్టం వేగంగా పెరిగితే వ్యవసాయ నిపుణుడిని సంప్రదించండి. పూర్తి మొక్క ఫోటో, లక్షణాలు మొదలైన సమయం తెలపండి.")}</li>
    </ol>
    {!unclear&&<p className="small"><a href={item.url} target="_blank" rel="noreferrer">{item.source} ↗</a></p>}
    <div className="actions screen-only">
      <button className={unclear?"primary":"secondary"} onClick={rescan}>{t("Scan again|फिर स्कैन करें|మళ్లీ స్కాన్ చేయండి")}</button>
      <button className="secondary" onClick={care}>{t("Plan care|देखभाल योजना|సంరక్షణ ప్రణాళిక")}</button>
      <button className="secondary" onClick={help}>{t("Get expert help|विशेषज्ञ सहायता|నిపుణుల సహాయం")}</button>
    </div>
  </section>;
}
