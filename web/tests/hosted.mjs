// Smoke test the static Vercel build. Only the public reference photos are used.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const root = new URL(process.env.LEAFLENS_SITE || "http://127.0.0.1:8173/");
const browser=await chromium.launch({headless:true,
  executablePath:process.env.LEAFLENS_CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(30000);
  const errors=[],posts=[];
  page.on("request",r=>{if(r.method()==="POST")posts.push(new URL(r.url()).pathname)});
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(["error","warning"].includes(m.type()))console.log(m.text().slice(0,350))});
  page.on("response",r=>{if(!r.ok())console.log("Failed asset",r.status(),new URL(r.url()).pathname)});
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  await page.goto(root.href,{timeout:70000});
  await page.getByText(/14 crops/).waitFor();
  const lib=await page.evaluate(async()=>await (await fetch("/leaf/catalog.json")).json());
  assert.equal(Object.keys(lib.photos).length,40);
  const file=async item=>{
    const response=await page.request.get(new URL(lib.photos[item],root).href,{timeout:35000});
    assert.ok(response.ok());
    await page.locator("input[type=file]").setInputFiles({name:"reference.jpg",mimeType:"image/jpeg",buffer:await response.body()});
  };
  for(const [mode,label] of [["auto","Potato___Early_blight"],["default","Tomato___healthy"],["studio","Tomato___Early_blight"]]){
    await file(label);
    await page.getByLabel("Photo model").selectOption(mode);
    await click("Analyze photo");
    await page.locator(".finished, [role=alert]").first().waitFor({timeout:130000});
    const alert=page.locator("[role=alert]").first();
    if(await alert.isVisible())throw Error(await alert.innerText());
    if(mode==="auto"){
      assert.equal(await page.getByLabel("Check the crop").inputValue(),"Potato");
      await click("Confirm crop");
      assert.equal(await page.locator("h1").innerText(),"Early blight");
    }
    await page.locator(".rank").first().waitFor();
    console.log(mode,await page.locator(".rank").first().innerText());
    if(mode==="studio"){
      await click("Show heatmap");
      await page.locator(".overlay").evaluate(img=>img.decode());
    }
    await click("Check another leaf");
  }
  await click("Field guide");
  assert.equal(await page.locator(".library details").count(),40);
  await page.locator(".library summary").first().click();
  await page.locator(".library img").first().evaluate(img=>img.decode());
  await click("Community");
  await page.getByPlaceholder("Display name").fill("Local");
  await page.locator("textarea").fill("Browser storage test");
  await click("Post locally");
  await page.getByText("Browser storage test",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  assert.deepEqual(posts,[]);
  console.log("All three models, heatmap, guide and browser storage passed without uploads");
  if(process.env.LEAFLENS_WEATHER){
    await click("Weather");
    await page.getByLabel("Town or district").fill("Hyderabad");
    await click("Search");
    await page.locator(".place").first().click();
    await page.locator(".week").waitFor();
    assert.equal(await page.locator(".week>div").count(),7);
    console.log("Weather passed");
  }
}finally{await browser.close()}
