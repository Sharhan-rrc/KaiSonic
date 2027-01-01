import {useState,type FormEvent} from 'react';
import {Palette,Plus,Trash2} from 'lucide-react';
import {themes,getTheme,validAccent,type CustomTheme,type ThemeId} from './themes';
interface Props{custom:CustomTheme[]; active:string|null; add:(theme:CustomTheme)=>void; apply:(theme:CustomTheme)=>void; remove:(id:string)=>void}
export default function ThemeStudio({custom,active,add,apply,remove}:Props){
 const [name,setName]=useState('');
 const [base,setBase]=useState<ThemeId>('signature');
 const [dark,setDark]=useState<string>(getTheme('signature').dark.accent);
 const [light,setLight]=useState<string>(getTheme('signature').light.accent);
 const valid=validAccent(base,'dark',dark)&&validAccent(base,'light',light);
 function submit(e:FormEvent){e.preventDefault();if(!valid||!name.trim())return;add({id:crypto.randomUUID(),name:name.trim(),base,darkAccent:dark,lightAccent:light});setName('');}
 return <section className="studio" aria-labelledby="studio-heading"><h2 id="studio-heading"><Palette aria-hidden="true"/> Theme Studio</h2><p>Make your own theme with separate dark and light accents. Colors must meet contrast guidelines.</p>
 <form className="studio-form" onSubmit={submit}>
 <label>Theme name<input required maxLength={48} value={name} onChange={e=>setName(e.target.value)} placeholder="My listening room"/></label>
 <label>Base style<select value={base} onChange={e=>{const id=e.target.value as ThemeId;setBase(id);const t=getTheme(id);setDark(t.dark.accent);setLight(t.light.accent);}}>{themes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <label>Dark accent<input type="color" value={dark} onChange={e=>setDark(e.target.value)}/></label>
 <label>Light accent<input type="color" value={light} onChange={e=>setLight(e.target.value)}/></label>
 <p className="studio-feedback" role="status">{valid?'Both colors pass the 4.5:1 contrast check.':'Choose higher-contrast accent colors for both modes.'}</p>
 <button className="primary" type="submit" disabled={!valid||!name.trim()}><Plus aria-hidden="true"/> Create theme</button></form>
 {custom.length>0&&<ul className="custom-list">{custom.map(t=><li key={t.id}><button className="secondary" aria-pressed={active===t.id} onClick={()=>apply(t)}>{t.name}{active===t.id?' (selected)':''}</button><button className="icon" aria-label={'Delete theme '+t.name} onClick={()=>remove(t.id)}><Trash2 aria-hidden="true"/></button></li>)}</ul>}</section>
}
