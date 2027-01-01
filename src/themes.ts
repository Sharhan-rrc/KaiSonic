export type Mode='dark'|'light';
export type ModePreference=Mode|'default';
type Colors={bg:string;side:string;panel:string;edge:string;text:string;muted:string;accent:string};
function dark(bg:string,side:string,panel:string,accent:string):Colors{return {bg,side,panel,accent,edge:'#77808a',text:'#fffaf3',muted:'#d6d3cf'};}
function light(bg:string,side:string,panel:string,accent:string):Colors{return {bg,side,panel,accent,edge:'#77736d',text:'#211e1b',muted:'#504b46'};}
export const themes=[
 {id:'signature',name:'Signature',description:'Charcoal and champagne',defaultMode:'dark',dark:dark('#171719','#111113','#242428','#dfc7a4'),light:light('#f5f0e9','#e7e0d5','#fffaf3','#6e4d2e')},
 {id:'aesthetic',name:'Aesthetic',description:'Soft linen and taupe',defaultMode:'light',dark:dark('#27211f','#1e1917','#392f2a','#e8c8b5'),light:light('#f7f1e9','#eee4d8','#fffaf3','#764b39')},
 {id:'anime',name:'Anime',description:'Twilight and mint',defaultMode:'dark',dark:dark('#172538','#101c2d','#22374c','#a6e6da'),light:light('#edf6fc','#dce9f5','#f8fcff','#175a61')},
 {id:'cinema',name:'Cinema',description:'The last screening',defaultMode:'dark',dark:dark('#25191c','#190f13','#39272b','#edae86'),light:light('#fbefeb','#eedbd8','#fff8f2','#873824')},
 {id:'old-school',name:'Old School',description:'Walnut and amber',defaultMode:'dark',dark:dark('#2d2118','#20170f','#403023','#f4c67c'),light:light('#f8edda','#ebdcc2','#fff8e9','#755017')},
 {id:'vinyl',name:'Vinyl',description:'Graphite and ivory',defaultMode:'dark',dark:dark('#202020','#101010','#303030','#f4e5bd'),light:light('#f6f4ee','#e3e1dc','#ffffff','#343434')},
 {id:'forest',name:'Forest',description:'Pine and moss',defaultMode:'dark',dark:dark('#152920','#0d1e16','#233b2d','#b4e2a4'),light:light('#eff5e9','#deead7','#f8fdf3','#365c2b')},
 {id:'ocean',name:'Ocean',description:'Deep blue and sea glass',defaultMode:'dark',dark:dark('#102637','#091c2a','#203b50','#94e8ff'),light:light('#eef8fc','#dceef5','#f9fdff','#075985')},
 {id:'aurora',name:'Aurora',description:'Violet and lavender',defaultMode:'dark',dark:dark('#211c37','#17142a','#302849','#dbc5ff'),light:light('#f5f0ff','#e9e0fa','#fdfaff','#6434a3')},
 {id:'sunset',name:'Sunset',description:'Terracotta and peach',defaultMode:'light',dark:dark('#31221e','#241715','#45302c','#ffc5a6'),light:light('#fff3eb','#f5e1d6','#fffaf5','#9a452e')},
 {id:'kingdom',name:'Old Kingdom',description:'Ruined gold and forgotten stone',defaultMode:'dark',dark:dark('#25221f','#161513','#332d28','#e2c795'),light:light('#eee8dd','#ded4c5','#fffaf2','#705329')},
 {id:'night',name:'Night',description:'Moonlight and midnight blue',defaultMode:'dark',dark:dark('#101831','#0a1024','#1d2947','#c6dcff'),light:light('#edf1fb','#dce3f3','#fafbff','#334c83')},
 {id:'hourglass',name:'Hourglass',description:'Amber sand and brushed bronze',defaultMode:'dark',dark:dark('#292219','#1b150f','#3b3023','#f3ce8e'),light:light('#f8efd9','#ecdfc5','#fffaf0','#765119')},
 {id:'cosmos',name:'Black Hole',description:'Starlight to darkness',defaultMode:'dark',dark:dark('#15162f','#0e1023','#242641','#c5caff'),light:light('#eff0fc','#e0e1f6','#fdfdff','#473c90')}
] as const;
export type ThemeId=typeof themes[number]['id'];
export type CustomTheme={id:string;name:string;base:ThemeId;darkAccent:string;lightAccent:string};
export function getTheme(id:ThemeId){return themes.find(t=>t.id===id)??themes[0];}
export function luminance(hex:string):number{
 if(!/^#[a-f0-9]{6}$/i.test(hex))return NaN;
 const [r,g,b]=hex.slice(1).match(/../g)!.map(c=>{const x=parseInt(c,16)/255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;});
 return r*.2126+g*.7152+b*.0722;
}
export function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function accentInk(accent:string){return contrast(accent,'#000000')>=contrast(accent,'#ffffff')?'#000000':'#ffffff';}
export function validAccent(base:ThemeId,mode:Mode,accent:string){const p=getTheme(base)[mode];return [p.bg,p.side,p.panel].every(c=>contrast(accent,c)>=4.5);}
export function readCustom():CustomTheme[]{try{const raw:unknown=JSON.parse(localStorage.getItem('kaisonic.customThemes.v2')??'[]');if(!Array.isArray(raw))return [];return raw.filter((t):t is CustomTheme=>Boolean(t&&typeof t.id==='string'&&typeof t.name==='string'&&t.name.trim()&&themes.some(s=>s.id===t.base)&&typeof t.darkAccent==='string'&&typeof t.lightAccent==='string'&&validAccent(t.base,'dark',t.darkAccent)&&validAccent(t.base,'light',t.lightAccent)));}catch{return [];}}
export function readMode():ModePreference{try{const mode=localStorage.getItem('kaisonic.mode');return mode==='light'||mode==='dark'?mode:'default';}catch{return 'default';}}

export type ThemeSelection={theme:ThemeId;customId:string|null};
export function parseThemeSelection(raw:string|null,custom:CustomTheme[]):ThemeSelection{
 try{
  const value=JSON.parse(raw??'null');
  const selected=custom.find(t=>t.id===value?.customId);
  if(selected)return {theme:selected.base,customId:selected.id};
  const builtIn=themes.find(t=>t.id===value?.theme);
  if(builtIn)return {theme:builtIn.id,customId:null};
 }catch{}
 return {theme:'signature',customId:null};
}
export function readThemeSelection(custom:CustomTheme[]):ThemeSelection{
 try{return parseThemeSelection(localStorage.getItem('kaisonic.themeSelection'),custom)}catch{return {theme:'signature',customId:null}}
}