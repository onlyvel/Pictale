import type { SkinPart } from "./skinUv";

export type NormalizedBox = { left:number; top:number; right:number; bottom:number };
export type SegmentationResult = {
  width:number;
  height:number;
  bounds:NormalizedBox;
  foreground:Uint8Array;
  hair:Uint8Array;
  clothing:Uint8Array;
  accessories:Uint8Array;
  regions:Record<SkinPart,NormalizedBox>;
  confidence:number;
};

const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
const distance=(a:number[],b:number[])=>Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0));

/**
 * Deterministic browser-side segmentation fallback. Produces editable masks
 * from alpha, corner-background estimation, vertical anatomy priors and local
 * color contrast. It is not a learned semantic segmentation model.
 */
export function segmentCharacterReference(image:ImageData):SegmentationResult {
  const {width,height,data}=image;
  if(width<8||height<8||data.length!==width*height*4)throw new Error("Reference image is too small or invalid");
  const corners=[[0,0],[width-1,0],[0,height-1],[width-1,height-1]];
  const bg=[0,1,2].map(c=>corners.reduce((s,[x,y])=>s+data[(y*width+x)*4+c],0)/4);
  const foreground=new Uint8Array(width*height);
  let left=width,top=height,right=-1,bottom=-1,count=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=(y*width+x)*4;
    const visible=data[i+3]>32;
    const d=distance([data[i],data[i+1],data[i+2]],bg);
    const isFg=visible&&(data[i+3]<245||d>28);
    if(isFg){foreground[y*width+x]=1;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);count++;}
  }
  if(right<left||bottom<top){left=0;top=0;right=width-1;bottom=height-1;foreground.fill(1);count=width*height;}
  // Expand slightly so antialiased edge pixels remain inside the character crop.
  const padX=Math.max(1,Math.round((right-left+1)*.025)),padY=Math.max(1,Math.round((bottom-top+1)*.015));
  left=clamp(left-padX,0,width-1);right=clamp(right+padX,0,width-1);top=clamp(top-padY,0,height-1);bottom=clamp(bottom+padY,0,height-1);
  const boxW=right-left+1,boxH=bottom-top+1;
  const regions:Record<SkinPart,NormalizedBox>={
    Head:{left:.22,top:0,right:.78,bottom:.27},
    Body:{left:.25,top:.27,right:.75,bottom:.62},
    "Right arm":{left:0,top:.27,right:.25,bottom:.64},
    "Left arm":{left:.75,top:.27,right:1,bottom:.64},
    "Right leg":{left:.25,top:.62,right:.5,bottom:1},
    "Left leg":{left:.5,top:.62,right:.75,bottom:1},
  };
  const hair=new Uint8Array(width*height),clothing=new Uint8Array(width*height),accessories=new Uint8Array(width*height);
  const colorAt=(x:number,y:number)=>{const i=(y*width+x)*4;return [data[i],data[i+1],data[i+2]];};
  // Estimate exposed face/skin tone from the central lower-head sample.
  const faceSamples:number[][]=[];
  for(let y=Math.floor(top+boxH*.12);y<top+boxH*.26;y+=Math.max(1,Math.floor(boxH/60)))for(let x=Math.floor(left+boxW*.38);x<left+boxW*.62;x+=Math.max(1,Math.floor(boxW/30)))if(foreground[y*width+x])faceSamples.push(colorAt(x,y));
  const skin=faceSamples.length?[0,1,2].map(c=>faceSamples.reduce((s,p)=>s+p[c],0)/faceSamples.length):[150,120,100];
  let hairCount=0,clothCount=0,accessoryCount=0;
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const idx=y*width+x;if(!foreground[idx])continue;
    const ny=(y-top)/boxH,nx=(x-left)/boxW,p=colorAt(x,y);
    const sat=Math.max(...p)-Math.min(...p),skinDistance=distance(p,skin);
    if(ny<.19&&skinDistance>38){hair[idx]=1;hairCount++;}
    if(ny>=.27&&ny<.72){clothing[idx]=1;clothCount++;}
    // Small high-contrast edge pixels are accessory candidates, not definitive labels.
    if((nx<.13||nx>.87||ny<.12||ny>.9)&&sat>55&&skinDistance>52){accessories[idx]=1;accessoryCount++;}
  }
  const area=Math.max(1,count),aspect=boxH/Math.max(1,boxW);
  const confidence=clamp(.35+Math.min(1,count/(boxW*boxH))*.3+(aspect>1.15?.2:0),.2,.88);
  return {width,height,bounds:{left:left/width,top:top/height,right:(right+1)/width,bottom:(bottom+1)/height},foreground,hair,clothing,accessories,regions,confidence};
}
