import { createContext, useContext } from "react";

export const languages = ["en", "hi", "te"];
export const Locale = createContext(0);
export type Translate = (s: string) => string;
export function useText(): Translate {
  const i = useContext(Locale);
  return s => s.split("|")[i] || s.split("|")[0];
}

export const crops: Record<string,string> = {
  Tomato: "Tomato|टमाटर|టమాటా", Apple: "Apple|सेब|ఆపిల్",
  Blueberry: "Blueberry|ब्लूबेरी|బ్లూబెర్రీ", "Cherry_(including_sour)": "Cherry|चेरी|చెర్రీ",
  "Corn_(maize)": "Maize|मक्का|మొక్కజొన్న", Grape: "Grape|अंगूर|ద్రాక్ష",
  Orange: "Orange|संतरा|నారింజ", Peach: "Peach|आड़ू|పీచ్",
  "Pepper,_bell": "Bell pepper|शिमला मिर्च|క్యాప్సికమ్", Potato: "Potato|आलू|బంగాళదుంప",
  Raspberry: "Raspberry|रास्पबेरी|రాస్ప్‌బెర్రీ", Soybean: "Soybean|सोयाबीन|సోయాబీన్",
  Squash: "Squash|स्क्वैश|స్క్వాష్", Strawberry: "Strawberry|स्ट्रॉबेरी|స్ట్రాబెర్రీ",
};
export const species = (label: string) => label.split("___")[0];
export const cropName = (label: string,t: Translate) => t(crops[species(label)] || "Unknown|अज्ञात|తెలియదు");
export const pages = ["Leaf check|पत्ती जाँच|ఆకు తనిఖీ", "Care planner|फसल देखभाल|పంట సంరక్షణ",
  "Field guide|रोग गाइड|తెగుళ్ల గైడ్", "Weather|मौसम|వాతావరణం", "History|इतिहास|చరిత్ర", "Community|समुदाय|సమాజం"];
export const safety = "Screening only. Confirm the cause with a local plant expert before treatment.|यह शुरुआती जाँच है। उपचार से पहले स्थानीय कृषि विशेषज्ञ से पुष्टि करें।|ఇది ప్రాథమిక పరీక్ష మాత్రమే. చికిత్సకు ముందు స్థానిక వ్యవసాయ నిపుణుడితో నిర్ధారించుకోండి.";
export const saveText = "Save to history|इतिहास में सहेजें|చరిత్రలో భద్రపరచండి";
export const printText = "Print or save PDF|प्रिंट या PDF सहेजें|ప్రింట్ లేదా PDF";
export const offline = "Service unavailable. Try again.|सेवा उपलब्ध नहीं है। फिर प्रयास करें।|సేవ అందుబాటులో లేదు. మళ్ళీ ప్రయత్నించండి.";
