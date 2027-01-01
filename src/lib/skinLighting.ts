export type LightingPreset="Studio"|"Soft"|"Dramatic"|"Flat"|"Custom";
export type LightingSettings={ambient:number;key:number};
export const LIGHTING_PRESETS:Record<LightingPreset,LightingSettings>={Studio:{ambient:1.15,key:.85},Soft:{ambient:1.55,key:.35},Dramatic:{ambient:.55,key:1.45},Flat:{ambient:2.1,key:.05},Custom:{ambient:1.15,key:.85}};
export function clampLighting(value:number):number{return Math.max(0,Math.min(2.5,Number.isFinite(value)?value:1));}
export type LightingProfile={name:string;ambient:number;key:number};
export const DEFAULT_LIGHTING_PROFILES:LightingProfile[]=[{name:"Studio",ambient:1.15,key:.85},{name:"Soft",ambient:1.55,key:.35},{name:"Dramatic",ambient:.55,key:1.45},{name:"Flat",ambient:2.1,key:.05}];
export function normalizeLightingProfile(value:unknown):LightingProfile|null{if(!value||typeof value!=="object")return null;const p=value as Partial<LightingProfile>;if(typeof p.name!=="string"||!p.name.trim()||typeof p.ambient!=="number"||typeof p.key!=="number")return null;return{name:p.name.trim().slice(0,28),ambient:clampLighting(p.ambient),key:clampLighting(p.key)};}
