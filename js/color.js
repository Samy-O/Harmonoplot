// Hex colour helpers. Pure, no DOM.

export const COLOR_PRESETS = Object.freeze([
  { name: 'Lava orange', value: '#ff5722' },
  { name: 'Lavender purple', value: '#b57edc' },
  { name: 'Light green', value: '#90ee90' },
  { name: 'Yellow', value: '#ffff00' },
  { name: 'Cottoncandy pink', value: '#ffb6c1' },
  { name: 'Electric blue', value: '#00bfff' },
]);

export function hexRgb(h){h=h.replace('#','');return [0,2,4].map(i=>parseInt(h.substr(i,2),16));}
export function mixHex(a,b,t){const A=hexRgb(a),B=hexRgb(b);return '#'+A.map((v,i)=>Math.round(v*t+B[i]*(1-t)).toString(16).padStart(2,'0')).join('');}

/* HSV <-> hex, for the colour picker. h in degrees [0, 360), s and v in [0, 1]. */
export function hexToHsv(hex){
  const [r,g,b]=hexRgb(hex).map(c=>c/255),mx=Math.max(r,g,b),d=mx-Math.min(r,g,b);
  let h=0;
  if(d){h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h=(h*60+360)%360;}
  return [h,mx?d/mx:0,mx];
}
export function hsvToHex(h,s,v){
  const f=n=>{const k=(n+h/60)%6;return v-v*s*Math.max(0,Math.min(k,4-k,1));};
  return '#'+[f(5),f(3),f(1)].map(c=>Math.round(c*255).toString(16).padStart(2,'0')).join('');
}
/* Normalise what someone types: '#abc', 'abc', 'AABBCC', ' #aabbcc ' -> '#aabbcc'; anything else -> null. */
export function parseHex(t){
  t=String(t).trim().replace(/^#/,'');
  if(/^[0-9a-f]{3}$/i.test(t))t=[...t].map(c=>c+c).join('');
  return /^[0-9a-f]{6}$/i.test(t)?'#'+t.toLowerCase():null;
}
