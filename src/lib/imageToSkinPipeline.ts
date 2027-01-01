import type { SkinPart } from "./skinUv";

export type MaskRefinement = "Balanced" | "Keep details" | "Clean silhouette";
export type GeneratedTextureReport = {
  occupiedPixels:number;
  mappedPixels:number;
  paletteColors:number;
  partCoverage:Array<{part:SkinPart;coverage:number;occupied:number}>;
  warnings:string[];
};

const clamp=(value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

/** Median-cut palette extraction over a 5-bit RGB histogram. */
export function extractAdaptivePalette(image:ImageData,maxColors:number):string[]{
  const histogram=new Map<number,{r:number;g:number;b:number;count:number}>();
  for(let i=0;i<image.data.length;i+=16){
    if(image.data[i+3]<96)continue;
    const r=image.data[i]>>3,g=image.data[i+1]>>3,b=image.data[i+2]>>3,key=(r<<10)|(g<<5)|b;
    const entry=histogram.get(key)||{r:0,g:0,b:0,count:0};
    entry.r+=image.data[i];entry.g+=image.data[i+1];entry.b+=image.data[i+2];entry.count++;
    histogram.set(key,entry);
  }
  let boxes=[...histogram.values()].map(item=>[item]);
  const target=clamp(Math.round(maxColors),4,64);
  while(boxes.length<target){
    let selected=-1,score=-1;
    boxes.forEach((box,index)=>{
      if(box.length<2)return;
      const ranges=[0,1,2].map(channel=>Math.max(...box.map(p=>p[["r","g","b"][channel] as "r"|"g"|"b"]/p.count))-Math.min(...box.map(p=>p[["r","g","b"][channel] as "r"|"g"|"b"]/p.count)));
      const variance=Math.max(...ranges)*box.reduce((sum,p)=>sum+p.count,0);
      if(variance>score){score=variance;selected=index;}
    });
    if(selected<0)break;
    const box=boxes[selected];
    const ranges=[0,1,2].map(channel=>{const key=["r","g","b"][channel] as "r"|"g"|"b";return Math.max(...box.map(p=>p[key]/p.count))-Math.min(...box.map(p=>p[key]/p.count));});
    const channel=(["r","g","b"] as const)[ranges.indexOf(Math.max(...ranges))];
    box.sort((a,b)=>a[channel]/a.count-b[channel]/b.count);
    const total=box.reduce((sum,p)=>sum+p.count,0);let sum=0,split=1;
    for(;split<box.length;split++){sum+=box[split-1].count;if(sum>=total/2)break;}
    boxes.splice(selected,1,box.slice(0,split),box.slice(split));
  }
  return boxes.map(box=>{const count=box.reduce((s,p)=>s+p.count,0),r=box.reduce((s,p)=>s+p.r,0)/count,g=box.reduce((s,p)=>s+p.g,0)/count,b=box.reduce((s,p)=>s+p.b,0)/count;return "#"+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");});
}

/** Refines noisy masks with a 3x3 majority pass while preserving the original foreground boundary. */
export function refineBinaryMask(mask:Uint8Array,width:number,height:number,mode:MaskRefinement="Balanced"):Uint8Array{
  if(mask.length!==width*height)throw new Error("Mask dimensions do not match source image");
  const output=new Uint8Array(mask.length),threshold=mode==="Keep details"?3:mode==="Clean silhouette"?6:5;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let count=0,total=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=width||yy>=height)continue;total++;count+=mask[yy*width+xx];}
    output[y*width+x]=count>=Math.min(threshold,total)?1:0;
  }
  return output;
}

export function sampleEdgeAwareColor(image:ImageData,x:number,y:number,enabled=true):[number,number,number]{
  const center=(y*image.width+x)*4,cr=image.data[center],cg=image.data[center+1],cb=image.data[center+2];
  if(!enabled)return[cr,cg,cb];
  let r=0,g=0,b=0,total=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=image.width||yy>=image.height)continue;
    const i=(yy*image.width+xx)*4;if(image.data[i+3]<48)continue;
    const distance=Math.sqrt((image.data[i]-cr)**2+(image.data[i+1]-cg)**2+(image.data[i+2]-cb)**2);
    if(distance>54)continue;
    const weight=1/(1+Math.abs(dx)+Math.abs(dy));
    r+=image.data[i]*weight;g+=image.data[i+1]*weight;b+=image.data[i+2]*weight;total+=weight;
  }
  return total?[r/total,g/total,b/total]:[cr,cg,cb];
}

export function adjustColor(r:number,g:number,b:number,contrast:number,saturation:number):[number,number,number]{
  const factor=clamp(contrast,50,150)/100,sat=clamp(saturation,0,200)/100;
  const luma=.2126*r+.7152*g+.0722*b;
  return [r,g,b].map(channel=>clamp((luma+(channel-luma)*sat-128)*factor+128,0,255)) as [number,number,number];
}

export function analyzeGeneratedTexture(pixels:string[],model:"Classic"|"Slim",faces:ReturnType<typeof import("./skinUv").getSkinUvFaces>):GeneratedTextureReport{
  const occupiedPixels=pixels.filter(value=>value!=="transparent").length;
  const mapped=new Set<number>();
  const partCoverage=new Map<SkinPart,{occupied:number;total:number}>();
  faces.forEach(face=>{
    const state=partCoverage.get(face.part)||{occupied:0,total:0};
    for(let y=face.y;y<face.y+face.height;y++)for(let x=face.x;x<face.x+face.width;x++){state.total++;if(pixels[y*64+x]!=="transparent"){state.occupied++;mapped.add(y*64+x);}}
    partCoverage.set(face.part,state);
  });
  const warnings:string[]=[];
  if(!occupiedPixels)warnings.push("No visible pixels were generated. Try a simpler, higher-contrast reference.");
  if(mapped.size<120)warnings.push("Generated texture is sparse; check the crop and foreground mask.");
  const paletteColors=new Set(pixels.filter(value=>value!=="transparent")).size;
  if(paletteColors<4&&occupiedPixels)warnings.push("Very few colors were generated; increase detail or use a more colorful reference.");
  return{occupiedPixels,mappedPixels:mapped.size,paletteColors,partCoverage:[...partCoverage].map(([part,value])=>({part,coverage:value.total?value.occupied/value.total:0,occupied:value.occupied})),warnings};
}
