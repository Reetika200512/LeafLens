// Run against LeafLens with local PlantVillage references installed.
// Use isolated browser storage. No messages are posted to the user's board.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import path from "node:path";
const url="http://127.0.0.1:8000/";
const browser=await chromium.launch({
  executablePath:process.env.LEAFLENS_CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless:true,
});
const captures=process.env.LEAFLENS_SCREENSHOTS;
try {
  for (const width of [1280,390]) {
    const page=await browser.newPage({viewport:{width,height:844}});
    page.setDefaultTimeout(12000);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const click=name=>page.getByRole("button",{name,exact:true}).click();
    const check=async step=>{
      assert.deepEqual(errors,[]);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),step+" overflow");
      if (captures) await page.screenshot({path:path.join(captures,step+width+".png")});
    };
    await page.goto(url);
    await page.getByText(/14 crops/).waitFor();
    const library=await (await page.request.get(url+"catalog")).json();
    assert.equal(library.available,true);
    const label="Potato___Early_blight";
    const image=await page.request.get(url+"example/"+label);
    assert.ok(image.ok());
    await page.locator("input[type=file]").setInputFiles({name:"potato.jpg",mimeType:"image/jpeg",buffer:await image.body()});
    await click("Analyze photo");
    await page.getByRole("button",{name:"Confirm crop",exact:true}).waitFor();
    assert.equal(await page.locator(".match-choice").count(),0);
    await click("Confirm crop");
    await page.getByRole("heading",{name:"Early blight",exact:true}).first().waitFor();
    assert.equal(await page.getByLabel("Check the crop").inputValue(),"Potato");
    assert.equal(await page.locator(".reference img").count(),2);
    await check("multi");
    await page.getByLabel("Check the crop").selectOption("Blueberry");
    await page.getByText(/only one label/).waitFor();
    assert.equal(await page.getByText("Save to history").count(),0);
    await page.getByLabel("Check the crop").selectOption("Potato");
    await click("Confirm crop");
    await page.getByPlaceholder("Plant or plot name").fill("North plot");
    await click("Save to history");
    await page.getByRole("button",{name:/View history/}).click();
    await click("Update & review");
    await page.getByPlaceholder("Treatment or observation").fill("Clear new growth");
    await click("Add update");
    await page.reload();
    await click("History");
    await page.getByText(/Clear new growth/).waitFor();
    await click("Field guide");
    assert.equal(await page.locator(".library details").count(),40);
    const links=await page.locator(".management a").evaluateAll(nodes=>nodes.map(a=>a.getAttribute("href")));
    assert.equal(links.length,40);
    assert.ok(links.every(href=>href.startsWith("https://")));
    await page.locator(".pestcheck select").selectOption("1");
    await page.locator(".pestcheck").getByText(/Whiteflies/).waitFor();
    await page.locator(".library summary").first().click();
    await page.getByRole("button",{name:/Test this photo/}).click();
    await page.locator(".photo").waitFor();
    assert.ok((await page.locator(".credit").first().innerText()).includes("Apple scab"));
    await click("Analyze photo");
    await click("Confirm crop");
    await page.getByText(/Top model label matches/).waitFor();
    assert.equal(await page.getByText("Save to history").count(),0);
    await click("Check another leaf");
    await click("Field guide");
    for (const locale of ["1","2"]) {
      await page.getByLabel("Language").selectOption(locale);
      await page.locator(".library summary").first().click();
      await check("guide-"+locale);
      await page.locator(".library summary").first().click();
      await page.locator("nav button").first().click();
      await check("home-"+locale);
      await page.locator("nav button").nth(2).click();
    }
    await page.getByLabel("Language").selectOption("0");
    await click("Community");
    await page.getByText("Local discussion board").waitFor();
    await check("board");
    await page.route("**/places",route=>route.fulfill({json:[{name:"Test town",latitude:17,longitude:78}]}));
    const days=Array.from({length:7},(_,i)=>({date:"2026-01-0"+(i+1),rain:1,et:4,high:25,low:14,hutton:i===2}));
    await page.route("**/forecast",route=>route.fulfill({json:days}));
    await click("Weather");
    await page.getByLabel("Town or district").fill("Test town");
    await click("Search");
    await page.getByRole("button",{name:/Test town/}).click();
    await page.getByText(/Risk window ending/).waitFor();
    await check("forecast");
    await page.getByRole("button",{name:/Plan irrigation/}).click();
    await page.getByLabel("Planning crop").selectOption("Potato");
    await click("Use forecast ET₀");
    for(const [label,value] of [["Bed area","2"],["Number of plants","4"],["Effective rain","5"],["Water already supplied","10"]])
      await page.getByLabel(label,{exact:true}).fill(value);
    await page.getByRole("combobox",{name:"Growth stage",exact:true}).selectOption("mid");
    await page.getByText("44.4 L",{exact:true}).waitFor();
    await check("forecast-plan");
    await page.close();
    console.log("Farm workflows passed at",width);
  }
} finally {
  await browser.close();
}
