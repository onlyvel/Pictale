export type ColorRamp = { name: string; colors: string[] };
const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const valid = (hex: string) => /^#[0-9a-fA-F]{6}$/.test(hex);
const rgb = (hex: string) => ({ r: parseInt(hex.slice(1,3),16), g: parseInt(hex.slice(3,5),16), b: parseInt(hex.slice(5,7),16) });
const hex = (r: number,g: number,b: number) => "#"+[r,g,b].map(n=>clamp(n).toString(16).padStart(2,"0")).join("");
export const isValidHex = valid;
export function generateHueShiftRamp(baseHex: string, steps = 5): ColorRamp {
 if(!valid(baseHex)) throw new Error("Invalid color");
 const c=rgb(baseHex), rn=c.r/255, gn=c.g/255, bn=c.b/255, max=Math.max(rn,gn,bn), min=Math.min(rn,gn,bn), d=max-min;
 let h=0; if(d){if(max===rn)h=((gn-bn)/d)%6;else if(max===gn)h=(bn-rn)/d+2;else h=(rn-gn)/d+4;} h=(h*60+360)%360;
 const l=(max+min)/2, sat=d===0?0:d/(1-Math.abs(2*l-1)), count=Math.max(3,Math.min(9,Math.round(steps)));
 const colors=Array.from({length:count},(_,i)=>{const t=i/(count-1), hh=(h+(1-t)*22)%360, ll=Math.max(.12,Math.min(.9,l*.48+t*.48)), ss=Math.max(.18,Math.min(.9,sat*(.72+t*.28))), chroma=(1-Math.abs(2*ll-1))*ss, x=chroma*(1-Math.abs(hh/60%2-1)), m=ll-chroma/2; const [r,g,b]=hh<60?[chroma,x,0]:hh<120?[x,chroma,0]:hh<180?[0,chroma,x]:hh<240?[0,x,chroma]:hh<300?[x,0,chroma]:[chroma,0,x]; return hex((r+m)*255,(g+m)*255,(b+m)*255);});
 colors[Math.floor(count/2)]=baseHex.toLowerCase(); return {name:"Hue-shift ramp",colors};
}
export function replaceExactColor(pixels:string[],source:string,target:string):string[]{return pixels.map(p=>p.toLowerCase()===source.toLowerCase()?target.toLowerCase():p);}

export function remapTextureToRamp(pixels: string[], ramp: string[]): string[] {
 if (ramp.length < 2 || ramp.some(color => !valid(color))) return [...pixels];
 return pixels.map(pixel => {
  if (pixel === "transparent") return pixel;
  const match = pixel.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i);
  const hexMatch = pixel.match(/^#([\da-f]{6})$/i);
  const r = match ? Number(match[1]) : hexMatch ? parseInt(hexMatch[1].slice(0,2),16) : null;
  const g = match ? Number(match[2]) : hexMatch ? parseInt(hexMatch[1].slice(2,4),16) : null;
  const b = match ? Number(match[3]) : hexMatch ? parseInt(hexMatch[1].slice(4,6),16) : null;
  if (r === null || g === null || b === null) return pixel;
  const luminance = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
  const target = ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(luminance * (ramp.length - 1))))];
  if (match && match[4] !== undefined) return `rgba(${parseInt(target.slice(1,3),16)}, ${parseInt(target.slice(3,5),16)}, ${parseInt(target.slice(5,7),16)}, ${match[4]})`;
  return target;
 });
}
