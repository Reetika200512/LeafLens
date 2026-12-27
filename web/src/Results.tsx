import { useState } from "react";
import {appRequest} from "./service";
import { Examples, Management, type Condition } from "./FieldGuide";

type Reference = { source: string; url: string };
type Candidate = Condition & { score: number };
type NutrientCheck = Reference & {
  id: string; group: "deficiency" | "excess"; sign: string; possibility: string; action: string;
};
type Nutrition = Reference & {
  status: "unassessed"; reason: string; checks: NutrientCheck[]; confirmation: string;
};
type Report = {
  kind: string; condition: string; infection: string; inspection: string;
  action: string; nutrition: Nutrition;
};

export type Analysis = {
  model_version: string; threshold: number; candidates: Candidate[];
  uncertain: boolean; heatmap: string | null; report: Report;
  field: boolean; mode: string; health_pattern: "healthy_like" | "possible_stress";
  health_screen?: "healthy_like" | "possible_stress" | "review";
};

function percent(value: number) {
  if (value > 0.999 && value < 1) return ">99.9%";
  if (value > 0 && value < 0.001) return "<0.1%";
  return (value * 100).toFixed(1) + "%";
}

function Citation({ reference }: { reference: Reference }) {
  return <a href={reference.url} target="_blank" rel="noreferrer">{reference.source}</a>;
}

export function Results({ result, sampleLabel }: { result: Analysis; sampleLabel: string }) {
  const { report, uncertain } = result;
  const first = result.candidates[0];
  const review = uncertain && result.field;
  const screen = result.health_screen ?? result.health_pattern;
  const [date] = useState(() => new Date().toLocaleDateString("en-GB", { dateStyle: "medium" }));

  return (
    <>
      <div className="eyebrow">Tomato leaf report</div>
      <h1 id="title" tabIndex={-1}>{review ? (screen === "review" ? "Check another leaf" : screen === "healthy_like" ? "Healthy appearance" : "Possible leaf stress") : uncertain ? "Uncertain result" :
        report.kind === "healthy_like" ? "Looks healthy" : first.name}</h1>
      <div className="report-meta">{date} · {result.model_version}{review && " · Cause unconfirmed"}</div>
      <div className="condition">
        {!uncertain && <>
          <div className="match-line"><span>Closest visual match</span><b>{percent(first.score)} score</b></div>
          <strong>{report.condition}</strong>
        </>}
        {review && <>
          <div className="match-line"><span>Closest visual match</span><b>{percent(first.score)} score</b></div>
          <strong>{first.name === "Healthy" ? "Resembles a healthy leaf" : first.name}</strong>
          <p>{screen === "review" ? "This view does not clearly separate healthy tissue from damage. Check a second leaf before acting."
            : first.name === "Healthy" ? "One leaf cannot rule out infection, pests or nutrient stress."
            : "This is one possible explanation. Check the rest of the plant and compare the other matches."}</p>
        </>}
        {uncertain && !review && <strong>{result.threshold > 1 ? "Every result needs review."
          : "No score reached the " + Math.round(result.threshold * 100) + "% cutoff."}</strong>}
        {!review && <p>{report.infection}</p>}
        {sampleLabel && <p className="sample-label">
          Dataset label · <b>{sampleLabel.replace("Tomato___", "").replaceAll("_", " ")}</b>
          {sampleLabel !== first.label && " · The top prediction missed this example."}
        </p>}
      </div>
      <div className="care">
        <h2>What to check</h2>
        <p>{review ? first.note : report.inspection}</p>
        <h2>What to do now</h2>
        <p>{report.action}</p>
        {(!uncertain || review) && <p className="small"><Citation reference={first} /></p>}
      </div>
      <p className="caution">
        <strong>Screening only.</strong> {result.model_version === "tomato-kernel-v2"
          ? "The field model matched 116 of 193 exact labels. Only eight test images received a clear healthy call."
          : result.model_version === "tomato-dino-v1"
          ? "The field model matched the exact label on 108 of 193 test images. Even high scores can be wrong."
          : result.model_version === "tomato-cnn-v2" ? "The PlantVillage model recognized only 17 of 99 field photos in an earlier test."
          : "A high score can still be wrong."}
        {" "}Confirm the cause with a local plant expert before treatment.
      </p>
      <div className="jump-links">
        <a href="#scores">Compare matches</a>
        <a href="#planner">Water &amp; nutrients</a>
        <a href="#nutrition">Symptom checklist</a>
      </div>
    </>
  );
}

function NutritionChecks({ nutrition }: { nutrition: Nutrition }) {
  const [selected, setSelected] = useState<string[]>([]);
  const observations = nutrition.checks.filter(check => selected.includes(check.id));

  function toggle(id: string) {
    setSelected(previous => previous.includes(id)
      ? previous.filter(item => item !== id) : [...previous, id]);
  }

  return (
    <section id="nutrition" aria-labelledby="nutrition-title">
      <div className="nutrition-heading">
        <h2 id="nutrition-title">Nutrient checks</h2>
        <span className="unassessed">Levels unknown</span>
      </div>
      <p>{nutrition.reason}</p>
      <p className="screen-only">Select signs you have observed on the whole plant. Your choices stay in this browser.</p>
      <div className="check-groups">
        {(["deficiency", "excess"] as const).map(group => (
          <fieldset key={group}>
            <legend>{group === "deficiency" ? "Possible deficiency" : "Possible excess"}</legend>
            {nutrition.checks.filter(item => item.group === group).map(item => (
              <label key={item.id}>
                <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />
                <span>{item.sign}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="observations" aria-live="polite" aria-atomic="true">
        {observations.length > 0 ? <>
          <h3>What your observations could mean</h3>
          <p className="small">These are possibilities based on your selections. Different causes can look alike.</p>
          {observations.map(item => (
            <article key={item.id}>
              <h4>{item.possibility}</h4>
              <p className="reported-sign">You observed — {item.sign.toLowerCase()}.</p>
              <p>{item.action} <Citation reference={item} /></p>
            </article>
          ))}
        </> : <p className="small no-signs">No observations selected. Both deficiency and excess remain unassessed.</p>}
      </div>
      <div className="confirmation">
        <h3>Before changing fertilizer</h3>
        <p>{nutrition.confirmation} <Citation reference={nutrition} /></p>
      </div>
    </section>
  );
}

export function Matches({ result }: { result: Analysis }) {
  const [choice, setChoice] = useState(0);
  const selected = result.candidates[choice];
  return <section className="report-details" aria-labelledby="scores">
    <h2 id="scores">Compare visual matches</h2>
    <p className="small">Select a match to compare signs and care. Scores do not tell you how likely a disease is.</p>
    <ol className="scores">
      {result.candidates.map((candidate, i) => (
        <li key={candidate.label}>
          <button className="match-choice" aria-pressed={choice === i} onClick={() => setChoice(i)}>
            <span className="rank"><span>{candidate.name}</span><b>{percent(candidate.score)}</b></span>
            <span className="track" aria-hidden="true">
              <span style={{ width: candidate.score * 100 + "%" }} />
            </span>
          </button>
        </li>
      ))}
    </ol>
    <div aria-live="polite" className="review">
      <h3>What to look for · {selected.name}</h3>
      <p>{selected.note}</p>
      <Examples label={selected.label} />
      <Management item={selected} />
    </div>
  </section>;
}

export function ReportDetails({ result }: { result: Analysis }) {
  const [vote, setVote] = useState<"waiting" | "sending" | "saved" | "failed">("waiting");
  const first = result.candidates[0];

  async function feedback(helpful: boolean) {
    setVote("sending");
    try {
      const response = await appRequest("/feedback?mode=" + result.mode, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: first.label, model_version: result.model_version, helpful }),
        signal: AbortSignal.timeout(6000),
      });
      setVote(response.ok ? "saved" : "failed");
    } catch {
      setVote("failed");
    }
  }


  return (
    <section className="report-details" aria-label="Nutrition and model results">
      <NutritionChecks nutrition={result.report.nutrition} />
      <div className="report-print">
        <button className="primary" onClick={() => window.print()}>Print or save PDF</button>
        <p className="small">Includes selected observations and completed calculations. The photo stays out of the report.</p>
      </div>
      <div className="feedback" role="group" aria-label="Optional feedback">
        {vote === "saved" ? <span role="status">Thank you. Your vote was counted locally.</span> : (
          <>
            <span>Was this helpful?</span>
            <button className="secondary" onClick={() => void feedback(true)} disabled={vote === "sending"}>Yes</button>
            <button className="secondary" onClick={() => void feedback(false)} disabled={vote === "sending"}>No</button>
            {vote === "failed" && <span role="alert">Could not record your vote.</span>}
          </>
        )}
      </div>
      <p className="small">Only the vote, class and model version are counted. Votes do not retrain the model.</p>
    </section>
  );
}
