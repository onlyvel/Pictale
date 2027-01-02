export type ShadingStyle = "Overshading" | "Hive-inspired" | "Hue Shifting" | "Pillow Shading" | "Light Source";
type RGB = { r: number; g: number; b: number; a: number };
const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
const toHex = ({r,g,b}: RGB) => "#" + [r,g,b].map(v=>clamp(v).toString(16).padStart(2,"0")).join("");
function parseColor(value: string): RGB | null {
  const hex = value.match(/^#([0-9a-f]{6})$/i);
  if (hex) return {r:parseInt(hex[1].slice(0,2),16),g:parseInt(hex[1].slice(2,4),16),b:parseInt(hex[1].slice(4,6),16),a:1};
  const rgba = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i);
  if (rgba) return {r:+rgba[1],g:+rgba[2],b:+rgba[3],a:rgba[4]===undefined?1:Math.max(0,Math.min(1,+rgba[4]))};
  return null;
}
function hueShift(c: RGB, amount: number): RGB {
  const max=Math.max(c.r,c.g,c.b)/255,min=Math.min(c.r,c.g,c.b)/255,d=max-min;
  let h=0;if(d){if(max===c.r/255)h=((c.g-c.b)/255/d)%6;else if(max===c.g/255)h=(c.b-c.r)/255/d+2;else h=(c.r-c.g)/255/d+4;}h=(h*60+360+amount)%360;
  const s=d===0?0:d/(1-Math.abs(2*(max+min)/2-1)),l=(max+min)/2,k=(n: number)=>(n+h/30)%12,a=s*Math.min(l,1-l);
  const f=(n: number)=>l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1)));
  return {r:f(0)*255,g:f(8)*255,b:f(4)*255,a:c.a};
}
function mix(a:RGB,b:RGB,t:number):RGB{return{r:a.r+(b.r-a.r)*t,g:a.g+(b.g-a.g)*t,b:a.b+(b.b-a.b)*t,a:a.a};}
function serialize(c:RGB):string{return c.a<.999?`rgba(${clamp(c.r)}, ${clamp(c.g)}, ${clamp(c.b)}, ${c.a.toFixed(3)})`:toHex(c);}
function transform(c:RGB,style:ShadingStyle,strength:number):RGB{
 const l=(.2126*c.r+.7152*c.g+.0722*c.b)/255;
 let target:RGB;
 if(style==="Overshading"){
   const factor=l<.35?.48:l<.58?.72:l<.78?1.08:1.22;
   target={r:c.r*factor,g:c.g*factor,b:c.b*factor,a:c.a};
   target=hueShift(target,l<.5?14:-8);
 }else if(style==="Hive-inspired"){
   const factor=l<.35?.68:l<.7?1.08:1.18;
   target=hueShift({r:c.r*factor,g:c.g*factor,b:c.b*factor,a:c.a},l<.5?8:-4);
 }else if(style==="Hue Shifting"){
   target=hueShift({...c,r:c.r*(l<.5?.78:1.12),g:c.g*(l<.5?.78:1.12),b:c.b*(l<.5?.78:1.12)},l<.5?24:-12);
 }else if(style==="Pillow Shading"){
   const factor=.72+Math.sin(l*Math.PI)*.48;
   target=mix(c,{r:c.r*factor,g:c.g*factor,b:c.b*factor,a:c.a},.82);
 }else{
   const factor=l<.5?.58:1.2;
   target={r:c.r*factor,g:c.g*factor,b:c.b*factor,a:c.a};
   target=hueShift(target,l<.5?10:-5);
 }
 return mix(c,target,Math.max(0,Math.min(1,strength)));
}
/** Applies a deterministic, non-destructive-to-alpha shading transform to opaque texture pixels. */
export function applyShadingStyle(pixels:string[],style:ShadingStyle,strength=0.72):string[]{
 const cache=new Map<string,string>();
 return pixels.map(value=>{
  if(value==="transparent")return value;
  const existing=cache.get(value);if(existing)return existing;
  const parsed=parseColor(value);if(!parsed)return value;
  const result=serialize(transform(parsed,style,strength));cache.set(value,result);return result;
 });
}
