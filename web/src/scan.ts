// These thresholds flag obvious capture problems. They never increase a model score.
export function inspectFrame(rgba: Uint8ClampedArray, side: number) {
  const grey = new Float32Array(side * side);
  let sum = 0, green = 0, detail = 0;
  for (let i = 0; i < grey.length; i++) {
    const r = rgba[i*4], g = rgba[i*4+1], b = rgba[i*4+2];
    grey[i] = .299*r + .587*g + .114*b;
    sum += grey[i];
    if (g > b+7 && g > .8*r && g > 25) green++;
  }
  for (let y = 1; y < side-1; y++) {
    for (let x = 1; x < side-1; x++) {
      const i = y*side+x;
      detail += Math.abs(4*grey[i]-grey[i-1]-grey[i+1]-grey[i-side]-grey[i+side]);
    }
  }
  const light = sum / grey.length;
  if (light < 34) return "dark";
  if (light > 234) return "glare";
  if (green / grey.length < .08) return "framing";
  if (detail / (side-2)**2 < 3) return "focus";
  return "ready";
}

export type Reading = { label:string; count:number; at:number };
export function nextReading(last: Reading|null, label: string, at: number): Reading {
  const repeats=last && last.label===label && at-last.at<6000;
  return { label, count:repeats ? Math.min(3,last.count+1) : 1, at };
}

export function frameFrom(source: HTMLVideoElement) {
  const size = Math.min(source.videoWidth,source.videoHeight);
  if (size < 64 || source.readyState < 2) return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(size, 1024);
  const context=canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source,(source.videoWidth-size)/2,(source.videoHeight-size)/2,
    size,size,0,0,canvas.width,canvas.height);
  return canvas;
}

export function photograph(canvas: HTMLCanvasElement) {
  return new Promise<File>((resolve,reject)=>canvas.toBlob(blob=>{
    if (!blob) reject(new Error("No camera frame"));
    else resolve(new File([blob],"leaf.jpg",{type:"image/jpeg"}));
  },"image/jpeg",.94));
}
