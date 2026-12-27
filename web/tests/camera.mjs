// Exercise the real frame pipeline and local classifier without accessing a personal camera.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import path from "node:path";
import { inspectFrame, nextReading } from "../src/scan.ts";
const testFrame = colour => new Uint8ClampedArray(Array.from({length:144},()=>colour).flat());
assert.equal(inspectFrame(testFrame([0,0,0,255]),12),"dark");
assert.equal(inspectFrame(testFrame([255,255,255,255]),12),"glare");
assert.equal(inspectFrame(testFrame([180,180,180,255]),12),"framing");
assert.equal(inspectFrame(testFrame([60,130,50,255]),12),"focus");
const first=nextReading(null,"spot",1);
const second=nextReading(first,"spot",1000);
assert.equal(second.count,2);
assert.equal(nextReading(second,"other",2000).count,1);
assert.equal(nextReading(second,"spot",8000).count,1);
assert.equal(nextReading(second,"spot",2000).count,3);
const browser=await chromium.launch({
  executablePath:process.env.LEAFLENS_CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless:true
});
try {
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:844}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  const calls=[];
  page.on("request",r=>{if(r.method()==="POST")calls.push(new URL(r.url()).pathname)});
  const hosted=!!process.env.LEAFLENS_SITE;
  page.setDefaultTimeout(hosted?90000:18000);
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  const snapshot=async name=>{
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.ok(await page.locator("dialog.camera").evaluate(d=>d.scrollWidth<=d.clientWidth));
    if(process.env.LEAFLENS_SCREENSHOTS)
      await page.screenshot({path:path.join(process.env.LEAFLENS_SCREENSHOTS,name+width+".png")});
  };
  await page.addInitScript(hosted=>{
    window.tracks=[];
    window.leaf="Potato___Early_blight";
    window.denied=false;
    navigator.mediaDevices.getUserMedia=async constraints=>{
      if(constraints.audio!==false)throw Error("No audio expected");
      if(window.denied)throw new DOMException("Denied","NotAllowedError");
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=512;
      const ctx=canvas.getContext("2d");
      const image=new Image();
      const photos=hosted?(await (await fetch("/leaf/catalog.json")).json()).photos:null;
      const src=name=>photos?photos[name]:"/example/"+encodeURIComponent(name);
      image.src=src(window.leaf);
      await image.decode();
      window.switchLeaf=async name=>{
        image.src=src(name);
        await image.decode();
      };
      function paint(){
        ctx.fillStyle="#478238";ctx.fillRect(0,0,512,512);
        if(!window.blurFrame&&image.complete)ctx.drawImage(image,0,0,512,512);
      }
      paint();
      const stream=canvas.captureStream(12);
      const track=stream.getVideoTracks()[0];
      window.tracks.push(track);
      const tick=setInterval(()=>{if(track.readyState==="ended")clearInterval(tick);else paint()},80);
      return stream;
    };
  },hosted);
  await page.goto(process.env.LEAFLENS_SITE||"http://127.0.0.1:8000/");
  await page.getByText("Model ready").waitFor();
  await page.getByText(/14 crops/).waitFor();
  const noStream=()=>page.waitForFunction(()=>window.tracks.length>0&&window.tracks.every(t=>t.readyState==="ended"));
  await page.evaluate(()=>window.blurFrame=true);
  await click("Live camera");
  await page.getByText(/Hold still and let/).waitFor();
  assert.equal(calls.length,0);
  await click("Pause");
  await noStream();
  await click("Resume scan");
  await page.getByText(/Hold still and let/).waitFor();
  if(width===1280)await page.evaluate(()=>window.switchLeaf("Apple___Apple_scab"));
  await page.evaluate(()=>window.blurFrame=false);
  await page.getByText(/Hold the same leaf/).waitFor();
  if(width===1280){
    await page.evaluate(()=>window.switchLeaf("Potato___Early_blight"));
    await page.getByText(/Matches changed/).waitFor();
    assert.equal(await page.locator(".segments .complete").count(),1);
  }
  await snapshot("scanning");
  await page.getByText(/Three frames agree/).waitFor();
  await noStream();
  await snapshot("stable");
  assert.deepEqual(calls,hosted?[]:Array(width===1280?4:3).fill("/identify"));
  await click("Confirm crop & view actions");
  await page.locator("h1").filter({hasText:"Early blight"}).waitFor();
  await page.getByRole("heading",{name:"What to do next"}).waitFor();
  await click("Different signs");
  await page.getByText(/Photograph one other/).waitFor();
  await click("Signs match");
  assert.match(await page.locator(".next-steps").innerText(),/Clear diseased debris/);
  await page.locator(".signs input").first().check();
  await page.evaluate(()=>window.leaf="Tomato___Leaf_miner");
  await click("Scan again");
  await page.getByLabel("Camera model").selectOption("field");
  await page.getByText(/Three frames agree/).waitFor();
  await noStream();
  assert.deepEqual(calls.slice(-3),hosted?[]:Array(3).fill("/predict"));
  await click("View report & actions");
  await page.locator("h1").filter({hasText:/Possible leaf stress|Check another leaf/}).waitFor();
  assert.equal(await page.locator("input:checked").count(),0);
  await click("Scan again");
  await page.getByRole("button",{name:"Capture photo"}).waitFor();
  await page.keyboard.press("Escape");
  await noStream();
  await page.evaluate(()=>window.denied=true);
  await click("Scan again");
  await page.getByText(/Camera unavailable/).waitFor();
  await click("Cancel");
  assert.deepEqual(errors,[]);
  console.log(width,"live camera, scan, actions, pause, stop and permission handling passed");
  await page.close();
 }
} finally {await browser.close()}
