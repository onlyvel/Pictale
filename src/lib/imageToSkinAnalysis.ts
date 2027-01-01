import type { SkinPart } from "./skinUv";

export type Detection = { label: string; detail: string; confidence: number };
export type CharacterAnalysis = { bounds: { left:number; top:number; right:number; bottom:number }; detections: Detection[]; parts: Array<{part:SkinPart; confidence:number}> };

const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

/**
 * Browser-local, heuristic character analysis. This is deliberately not labelled
 * as ML segmentation: it estimates a foreground box and semantic hints from
 * position, alpha, contrast and color clusters.
 */
export function analyzeCharacterReference(image: ImageData): CharacterAnalysis {
  const {width,height,data}=image;
  if(!width||!height||data.length!==width*height*4) throw new Error("Invalid image data");
  const cornerSamples:[[number,number],[number,number],[number,number],[number,number]]=[[0,0],[width-1,0],[0,height-1],[width-1,height-1]];
  const bg=cornerSamples.map(([x,y])=>{const i=(y*width+x)*4;return [data[i],data[i+1],data[i+2]] as const;});
  const background=[0,1,2].map(c=>bg.reduce((s,p)=>s+p[c],0)/bg.length);
  const isForeground=(x:number,y:number)=>{const i=(y*width+x)*4;if(data[i+3]<40)return false;const d=Math.sqrt([0,1,2].reduce((s,c)=>s+(data[i+c]-background[c])**2,0));return d>34;};
  let left=width,top=height,right=-1,bottom=-1,count=0;
  for(let y=0;y<height;y+=2)for(let x=0;x<width;x+=2)if(isForeground(x,y)){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);count++;}
  if(right<left||bottom<top){left=0;top=0;right=width-1;bottom=height-1;}
  const boxW=right-left+1,boxH=bottom-top+1;
  const regionStats=(y0:number,y1:number)=>{let n=0, r=0,g=0,b=0,edge=0;for(let y=Math.floor(top+boxH*y0);y<Math.min(height,Math.ceil(top+boxH*y1));y+=2)for(let x=left;x<=right;x+=2){if(!isForeground(x,y))continue;const i=(y*width+x)*4;n++;r+=data[i];g+=data[i+1];b+=data[i+2];if(x<left+boxW*.12||x>right-boxW*.12)edge++;}return {n,mean:n?[r/n,g/n,b/n]:[0,0,0],edge:n?edge/n:0};};
  const head=regionStats(0,.28), torso=regionStats(.28,.62), lower=regionStats(.62,1);
  const colorDistance=(a:number[],b:number[])=>Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0));
  const hairContrast=clamp(colorDistance(head.mean,torso.mean)/180,0,1);
  const clothingContrast=clamp(colorDistance(torso.mean,lower.mean)/180,0,1);
  const accessoryHint=clamp((head.edge+torso.edge+lower.edge)/3*1.6,0,1);
  const coverage=clamp(count/Math.max(1,(boxW/2)*(boxH/2)),0,1);
  const base=clamp(.35+coverage*.45+(boxH/boxW>1.15?.15:0),.2,.94);
  return {
    bounds:{left,top,right,bottom},
    detections:[
      {label:"Character silhouette",detail:count?"Foreground bounds estimated from contrast and transparency":"No clear foreground detected; full image will be used",confidence:base},
      {label:"Hair region",detail:"Top-region color contrast used as a hair hint; not pixel-accurate segmentation",confidence:clamp(.25+hairContrast*.62,.2,.88)},
      {label:"Clothing region",detail:"Torso/lower-body color separation used as a clothing hint",confidence:clamp(.28+clothingContrast*.6,.2,.88)},
      {label:"Accessories",detail:"Edge and color irregularity used as an accessory hint; manual review required",confidence:clamp(.18+accessoryHint*.5,.15,.72)},
      {label:"UV reconstruction",detail:"Maps estimated body regions onto the Minecraft 64×64 UV atlas",confidence:clamp(base-.08,.2,.9)},
      {label:"Seam correction",detail:"UV edge colors are normalized during reconstruction; inspect seams in preview",confidence:.58},
    ],
    parts:([{part:"Head",confidence:base},{part:"Body",confidence:base*.94},{part:"Right arm",confidence:base*.78},{part:"Left arm",confidence:base*.78},{part:"Right leg",confidence:base*.8},{part:"Left leg",confidence:base*.8}] as const).map(x=>({...x})),
  };
}
