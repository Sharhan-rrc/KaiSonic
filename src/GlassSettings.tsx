import type {CSSProperties} from 'react';
export type Kind='mini'|'island';
export type Surface={glass:boolean;transparency:number};
export type Surfaces=Record<Kind,Surface>;
export const defaults:Surfaces={mini:{glass:true,transparency:42},island:{glass:true,transparency:56}};
export function readSurfaces():Surfaces{
 try{
  const saved=JSON.parse(localStorage.getItem('kaisonic.surfaces')??'null');
  if(['mini','island'].every(k=>typeof saved?.[k]?.glass==='boolean'&&Number.isInteger(saved[k].transparency)&&saved[k].transparency>=0&&saved[k].transparency<=100))return saved;
 }catch{}
 return defaults;
}
export function surfaceStyle(s:Surface){
 return {'--tint':(100-s.transparency)+'%','--shine':s.glass?(100-s.transparency)*.18+'%':'0%'} as CSSProperties;
}
export function GlassSettings({value,change}:{value:Surfaces;change:(v:Surfaces)=>void}){
 return <section className="glass-settings"><h3>Window transparency</h3>
 <div className="surface-options">{(['mini','island'] as const).map(kind=>{
  const label=kind==='mini'?'Mini Player':'Floating Island',v=value[kind];
  const update=(s:Partial<Surface>)=>change({...value,[kind]:{...v,...s}});
  return <fieldset key={kind}><legend>{label}</legend>
   <div className="surface-preview" aria-hidden="true"><span className="surface-sample" style={surfaceStyle(v)}>KaiSonic</span></div>
   <div className="finish">{['Clear','Frosted glass'].map((name,i)=><button key={name} aria-label={label+' '+name} aria-pressed={v.glass===Boolean(i)} onClick={()=>update({glass:!!i})}>{name}</button>)}</div>
   <label>Transparency <output>{v.transparency}%</output><input aria-label={label+' transparency'} type="range" min="0" max="100" value={v.transparency} onChange={e=>update({transparency:Number(e.target.value)})}/></label>
  </fieldset>
 })}</div>
 <p>At 100%, only artwork and controls remain. Frosted glass uses Windows effects when available. Reduce transparency for stronger contrast.</p>
 <button className="secondary" onClick={()=>change(defaults)}>Reset transparency</button></section>
}
