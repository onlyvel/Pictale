import type { SkinPart } from "./skinUv";
import { segmentCharacterReference } from "./imageToSkinSegmentation";

export type Detection = { label:string; detail:string; confidence:number };
export type CharacterAnalysis = {
  bounds:{left:number;top:number;right:number;bottom:number};
  detections:Detection[];
  parts:Array<{part:SkinPart;confidence:number}>;
  masks:{foreground:Uint8Array;hair:Uint8Array;clothing:Uint8Array;accessories:Uint8Array};
};

export function analyzeCharacterReference(image:ImageData):CharacterAnalysis {
  const result=segmentCharacterReference(image);
  const maskConfidence=(mask:Uint8Array)=>Math.min(.86,.25+mask.reduce((n,v)=>n+v,0)/Math.max(1,result.foreground.reduce((n,v)=>n+v,0))*.9);
  const base=result.confidence;
  return {
    bounds:{left:Math.round(result.bounds.left*image.width),top:Math.round(result.bounds.top*image.height),right:Math.round(result.bounds.right*image.width)-1,bottom:Math.round(result.bounds.bottom*image.height)-1},
    masks:{foreground:result.foreground,hair:result.hair,clothing:result.clothing,accessories:result.accessories},
    detections:[
      {label:"Character silhouette",detail:"Foreground mask estimated from transparency and corner-background contrast",confidence:base},
      {label:"Hair region",detail:"Top-of-silhouette mask with contrast against the estimated face tone",confidence:maskConfidence(result.hair)},
      {label:"Clothing region",detail:"Torso/lower-body foreground mask; clothing boundaries remain approximate",confidence:maskConfidence(result.clothing)},
      {label:"Accessories",detail:"High-contrast edge candidates; this mask may include decorative pixels",confidence:maskConfidence(result.accessories)},
      {label:"Body part segmentation",detail:"Six normalized anatomy regions prepared for UV sampling",confidence:Math.max(.2,base-.04)},
      {label:"Smart UV reconstruction",detail:"Normalized character bounds and anatomy regions feed the UV mapper",confidence:Math.max(.2,base-.08)},
      {label:"Seam correction",detail:"UV boundary continuity is checked during generation; manual inspection is still recommended",confidence:.55},
    ],
    parts:([{part:"Head",confidence:base},{part:"Body",confidence:base*.94},{part:"Right arm",confidence:base*.78},{part:"Left arm",confidence:base*.78},{part:"Right leg",confidence:base*.8},{part:"Left leg",confidence:base*.8}] as const).map(x=>({...x})),
  };
}
