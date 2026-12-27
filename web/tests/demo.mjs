// Local integration test. Isolated browser profile and synthetic camera only.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const url = "http://127.0.0.1:8000/";
const chrome = process.env.LEAFLENS_CHROME || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
assert.ok(existsSync(chrome), "Set LEAFLENS_CHROME to your local Chromium or Chrome executable");
const browser = await chromium.launch({
  executablePath: chrome, headless: true,
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});
const captures = process.env.LEAFLENS_SCREENSHOTS;

try {
  for (const [width, height] of [[1280, 760], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const click = name => page.getByRole("button", { name, exact: true }).click();
    const snapshot = async step => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Overflow");
      if (captures) {
        // Full-page capture can scroll the focused number field back into view on blur.
        await page.locator('input:focus').evaluateAll(fields => fields.forEach(field => field.blur()));
        await page.screenshot({ fullPage: true, path: path.join(captures, step + width + ".png") });
      }
    };
    await page.goto(url);
    await page.getByText("Model ready", { exact: true }).waitFor();
    await snapshot("start");
    await click("Field guide");
    const search = page.getByRole("searchbox");
    await search.fill("leaf miner");
    await page.locator(".library summary").first().click();
    assert.equal(await page.locator(".library details").count(), 1);
    await page.getByText(/parasitic wasps/).waitFor();
    if (await page.locator(".reference img").count()) await page.locator(".reference img").first().evaluate(img => img.decode());
    await snapshot("guide");
    await click("Care planner");
    const enter = (name, text) => page.getByLabel(name, { exact: true }).fill(text);
    await enter("Bed area", "2");
    await enter("Number of plants", "4");
    await enter("Effective rain", "5");
    await enter("Water already supplied", "10");
    await page.getByText("30.8 L", {exact:true}).waitFor();
    await page.getByLabel("Soil at 5 cm depth").selectOption("wet");
    await page.getByText(/Pause watering/).waitFor();
    await page.getByLabel("Method").selectOption("et");
    await page.getByRole("combobox", {name:"Growth stage", exact:true}).selectOption("mid");
    await enter("Mean daily reference ET₀", "4");
    await page.getByText("44.4 L", {exact:true}).waitFor();
    await snapshot("water");
    await click("Nutrients");
    await enter("Nitrogen (N)", "100");
    await enter("Phosphate (P₂O₅)", "50");
    await enter("Potash (K₂O)", "80");
    await page.getByText("4.4 g", {exact:true}).waitFor();
    for (const symbol of ["N","P₂O₅","K₂O"]) await enter(symbol+" (%)","10");
    await page.getByText("10–10–10 · 100 g",{exact:true}).waitFor();
    await snapshot("nutrients");
    await click("Leaf tests");
    await enter("Magnesium in tissue (%)", "0.15");
    await page.getByText("Below", {exact:true}).waitFor();
    await snapshot("tissue");
    await click("Water");
    await click("Leaf check");
    await click("Photo tips");
    await page.keyboard.press("Escape");
    await click("Live camera");
    await click("Capture photo");
    await page.locator(".photo").waitFor();
    await click("Remove photo");
    await page.locator("input[type=file]").setInputFiles({
      name: "bad.jpg", mimeType: "image/jpeg", buffer: Buffer.from("broken"),
    });
    await page.getByRole("alert").waitFor();
    const sample = await page.request.get(url + "sample");
    if (width > 500) {
      await page.getByRole("button", { name: /Try a sample leaf/ }).click();
    } else {
      await page.locator("input[type=file]").setInputFiles({
        name: "validation.jpg", mimeType: "image/jpeg", buffer: await sample.body(),
      });
    }
    await page.locator(".photo").waitFor();
    if (width <= 500) await page.getByLabel("Photo model").selectOption("default");
    await snapshot("preview");
    const response = page.waitForResponse(r => r.url().startsWith(url + "predict?"));
    await click("Analyze photo");
    const analysis = await (await response).json();
    await page.locator(".rank").first().waitFor();
    assert.equal(await page.locator(".rank").count(), 3);
    assert.equal(await page.locator(".rank span").first().innerText(), analysis.candidates[0].name);
    if (width > 500) await page.getByText(/Dataset label/).waitFor();
    await page.locator(".match-choice").nth(1).click();
    assert.ok((await page.locator(".review").innerText()).includes(analysis.candidates[1].manage));
    await page.locator(".match-choice").first().click();
    if (analysis.model_version === "tomato-cnn-v2") {
      assert.equal(analysis.candidates[0].label, sample.headers()["x-sample-label"]);
    }
    if (analysis.heatmap) {
      await click("Show heatmap");
      await page.locator(".overlay").evaluate(img => img.decode());
    }
    assert.equal(analysis.report.nutrition.status, "unassessed");
    assert.equal(await page.getByRole("checkbox").count(), 7);
    await page.getByText("44.4 L", {exact:true}).waitFor();
    await page.getByText("Levels unknown", { exact: true }).waitFor();
    if (captures && width > 500) {
      await page.pdf({ path: path.join(captures, "leaf-report.pdf"), format: "A4",
        printBackground: true, preferCSSPageSize: true });
    }
    await page.getByLabel("Older leaves turn yellow between green veins").check();
    await page.getByLabel("Leaf edges turned brown after fertilizing").check();
    await page.getByRole("heading", { name: "Low magnesium" }).waitFor();
    await page.getByRole("heading", { name: "Fertilizer burn or salt stress" }).waitFor();
    assert.equal(await page.locator(".observations article").count(), 2);
    await page.evaluate(() => { window.print = () => { document.body.dataset.printed = "yes"; }; });
    await click("Print or save PDF");
    assert.equal(await page.locator("body").getAttribute("data-printed"), "yes");
    await snapshot("result");
    if (captures && width > 500) {
      for (const choice of await page.getByRole("checkbox").all()) await choice.check();
      await page.pdf({ path: path.join(captures, "all-checks.pdf"), format: "A4",
        printBackground: true, preferCSSPageSize: true });
    }
    if (analysis.heatmap) await click("Hide heatmap");
    // Exercise vote controls without adding a test vote to the student's database.
    let vote;
    await page.route("**/feedback*", async route => {
      vote = route.request().postDataJSON();
      await route.fulfill({ json: { recorded: true } });
    });
    await click("Yes");
    await page.getByText("Thank you.", { exact: false }).waitFor();
    assert.deepEqual(vote, {
      model_version: analysis.model_version, label: analysis.candidates[0].label, helpful: true,
    });
    await click("Check another leaf");
    assert.equal(await page.locator(".photo").count(), 0);
    // This unmodified validation image fell below the shipped CNN threshold.
    const uncertain = path.join(process.env.LOCALAPPDATA || "", "LeafLensAI", "data",
      "PlantVillage", "raw", "color", "Tomato___Early_blight",
      "20459a26-c07a-4592-baf8-6d4172c23cec___RS_Erly.B 8358.JPG");
    const availability = await (await page.request.get(url + "health")).json();
    if ((availability.studio || analysis.model_version === "tomato-cnn-v2") && existsSync(uncertain)) {
      await page.locator("input[type=file]").setInputFiles(uncertain);
      if (availability.studio) await page.getByLabel("Photo model").selectOption("studio");
      await click("Analyze photo");
      await page.getByRole("heading", { name: "Uncertain result" }).waitFor();
      assert.equal(await page.locator("input:checked").count(), 0);
      assert.equal(await page.locator(".observations article").count(), 0);
      assert.equal(await page.locator(".match-line").count(), 0);
      assert.equal(await page.getByLabel("Bed area", { exact: true }).inputValue(), "");
      await snapshot("uncertain");
    }
    await page.route("**/health", route => route.fulfill({ json: { status: "ok", model_ready: false } }));
    await page.route("**/catalog", route => route.fulfill({ json: { available:false, labels:[], tomato:[], images:[] } }));
    await page.reload();
    await page.locator(".notice").waitFor();
    assert.equal(await page.locator(".sample").count(), 0);
    assert.deepEqual(errors, []);
    console.log(width, "passed", analysis.model_version, analysis.candidates[0].name);
    await page.close();
  }
} finally {
  await browser.close();
}
