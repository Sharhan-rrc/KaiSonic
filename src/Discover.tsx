import SmartDetect from './SmartDetect';
import {catalogQuery,normalize,sameLabels,suggestions,type SongHint} from './songSearch';
import {details,read} from './Listening';
import {formatTime} from './player';
import {persist} from './library';
import {memo,useEffect,useMemo,useRef,useState} from 'react';
import {Radio,Music2,Search,Play,Library,Globe,Bookmark,X} from 'lucide-react';
import {nativeProviders,nativeWishlist,type ProviderId,type ProviderResult} from './rustBridge';
import {failure,isLink,localMatches,readWishes,uniqueResults,type ProviderFailure,type SearchScope,type Wish} from './discovery';
import SongActions,{type DiscoveryAction} from './SongActions';
import type {Playlist} from './library';
import type {Track} from './player';

const sources=[{id:'all',name:'All sources',description:'Your music, songs and radio',icon:Globe},{id:'local',name:'My Music',description:'Your local library, offline',icon:Library},{id:'audius',name:'Audius',description:'Independent artist releases',icon:Music2},{id:'radio',name:'Radio Browser',description:'Public live radio stations',icon:Radio}] as const;
const providerName=(id:string)=>id==='audius'?'Audius':'Radio Browser';
type Batch={pending:boolean;items:ProviderResult[];error?:ProviderFailure};
type Props={active:boolean;lookup:{title:string}|null;tracks:Track[];favorites:Set<string>;collected:Set<string>;explicitSaved:Set<string>;playlists:Playlist[];onAction:(result:ProviderResult,action:DiscoveryAction)=>Promise<void>;onLocalAction:(id:string,action:DiscoveryAction)=>void;onPlay:(result:ProviderResult)=>Promise<void>;onLocal:(track:Track,list:Track[])=>void;onImport:()=>void};
export default memo(function Discover({active,lookup,tracks,favorites,collected,explicitSaved,playlists,onAction,onLocalAction,onPlay,onLocal,onImport}:Props){
 const [kind,setKind]=useState('all'),[radioField,setRadioField]=useState('name');
 const [history,setHistory]=useState(()=>read<string[]>('searches',[]));
 const [scope,setScope]=useState<SearchScope>('all'),[query,setQuery]=useState(''),[searched,setSearched]=useState('');
 const [batches,setBatches]=useState<Partial<Record<ProviderId,Batch>>>({});
 const [status,setStatus]=useState(''),[opening,setOpening]=useState<string|null>(null);
 const [wishes,setWishes]=useState<Wish[]>([]),[wishLoaded,setWishLoaded]=useState(false),[wishError,setWishError]=useState(''),[saving,setSaving]=useState(false),[wishRetry,setWishRetry]=useState(0);
 const generation=useRef(0),lastRequest=useRef(0),cooldowns=useRef(new Map<ProviderId,number>());
 const [hints,setHints]=useState<SongHint[]>([]),[looking,setLooking]=useState(false),[hintError,setHintError]=useState(false);
 const hintCache=useRef(new Map<string,SongHint[]>());
 const busy=looking||Object.values(batches).some(b=>b.pending),link=isLink(query);
 const matches=useMemo(()=>kind!=='stations'&&searched&&!isLink(searched)&&(scope==='all'||scope==='local')?localMatches(tracks,searched):[],[tracks,searched,scope,kind]);
 const local=matches.filter(t=>!t.url.startsWith('missing:')),missing=matches.filter(t=>t.url.startsWith('missing:'));
 const results=uniqueResults((['audius','radio'] as const).filter(id=>isLink(searched)||scope==='all'||scope===id).flatMap(id=>batches[id]?.items??[])).filter(r=>kind==='all'||(kind==='stations')===(r.provider==='radio'));
 const available=results.filter(r=>r.playable),unavailable=results.filter(r=>!r.playable);
 const count=local.length+available.length;
 const needsSearch=nativeProviders&&searched&&!isLink(searched)&&scope!=='local'&&
  (scope==='all'?(!batches.audius||!batches.radio):!batches[scope]);
 useEffect(()=>()=>{generation.current++},[]);
 useEffect(()=>{let active=true;setWishLoaded(false);void (nativeWishlist?nativeWishlist.load():Promise.resolve().then(readWishes)).then(value=>{if(active){setWishes(value);setWishLoaded(true);setWishError('')}}).catch(()=>{if(active)setWishError('Unable to load your wishlist. Retry before making changes.');});return()=>{active=false}},[wishRetry]);
 function change(id:SearchScope){if(id===scope)return;setScope(id);setKind('all');setStatus('')}
 async function suggest(text:string,request:number){
  if(!nativeProviders)return;
  const clean=catalogQuery(text),key=normalize(clean);
  if(key.length<2)return;
  const cached=hintCache.current.get(key);
  if(cached){setHints(cached);return}
  setLooking(true);
  try{
   const found=suggestions(text,await nativeProviders.suggest(clean));
   if(request!==generation.current)return;
   setHints(found);
   if(hintCache.current.size>=32)hintCache.current.clear();
   hintCache.current.set(key,found);
  }catch{if(request===generation.current)setHintError(true)}
  finally{if(request===generation.current)setLooking(false)}
 }
 function cancel(){generation.current++;setLooking(false);setBatches(old=>Object.fromEntries(Object.entries(old).map(([id,b])=>[id,b.pending?{...b,pending:false,error:{code:'cancelled',message:'Search stopped.'}}:b])));setStatus('Search stopped. Local results remain available.')}
 async function play(result:ProviderResult){
  if(opening||!result.playable)return;
  setOpening(result.provider+':'+result.id);setStatus('Checking availability on '+providerName(result.provider)+'...');
  try{await onPlay(result);setStatus('Selected '+result.title+'. Connecting through the shared player.')}
  catch(error){setStatus(failure(error).message)}finally{setOpening(null)}
 }
 async function requestProvider(id:ProviderId,text:string,request:number){
  const until=cooldowns.current.get(id)??0;
  if(until>Date.now()){
   const error={code:'rate_limit',message:'Wait until '+new Date(until).toLocaleTimeString()+' before retrying this provider.'};
   if(request===generation.current)setBatches(old=>({...old,[id]:{pending:false,items:[],error}}));return;
  }
  try{
   const items=await nativeProviders!.search(id,text);
   if(request===generation.current)setBatches(old=>({...old,[id]:{pending:false,items:uniqueResults(items)}}));
  }catch(value){
   const error=failure(value);if(error.code==='rate_limit')cooldowns.current.set(id,Date.now()+1000*(error.retryAfterSeconds??60));
   if(request===generation.current)setBatches(old=>({...old,[id]:{pending:false,items:[],error}}));
  }
 }
 async function search(autoPlay=false,override?:Wish){
  const chosen=override?.scope??scope,raw=(override?.query??query).trim();
  const text=chosen==='radio'&&!override&&radioField!=='name'&&!isLink(raw)&&!/^(country|language|tag):/.test(raw)?radioField+':'+raw:raw;
  if(opening||raw.length<2)return;
  const url=isLink(text);
  if(text.length>(url?2048:100)){setStatus(url?'Use a link shorter than 2049 characters.':'Enter 2-100 search characters.');return}
  const online=!!nativeProviders&&(url||chosen!=='local');
  if(online&&Date.now()-lastRequest.current<1000){setStatus('Please wait a moment before searching again.');return}
  if(online)lastRequest.current=Date.now();
  const request=++generation.current;
  if(override){setQuery(text);setScope(chosen);setKind('all');setRadioField('name')}
  if(!url){const next=[text,...history.filter(h=>h!==text)].slice(0,8);setHistory(next);persist('kaisonic.searches',next)}
  else setKind('all');
  setSearched(text);setStatus('');setBatches({});setHints([]);setHintError(false);setLooking(false);
  if(!url&&chosen==='all'&&(override||kind!=='stations'))void suggest(text,request);
  if(url){
   if(!nativeProviders){setStatus('Open the desktop app to look up supported links. Your local library remains available.');return}
   if(chosen!=='all')setScope('all');
   let linkProvider:ProviderId='audius';try{if(new URL(text.includes('://')?text:'https://'+text).hostname.endsWith('radio-browser.info'))linkProvider='radio'}catch{/* Native validation reports unsupported links. */}
   setBatches({[linkProvider]:{pending:true,items:[]}});
   try{
    const items=await nativeProviders.resolve(text.startsWith('www.')||!text.includes('://')?'https://'+text:text);
    if(request!==generation.current)return;
    const id=items[0]?.provider??'audius';setBatches({[id]:{pending:false,items}});
    if(autoPlay&&items.length===1&&items[0].playable)await play(items[0]);
    else if(autoPlay)setStatus('This source is unavailable. Search by name or add your own music.');
   }catch(value){if(request===generation.current){const error=failure(value);setBatches({[linkProvider]:{pending:false,items:[],error}})}}
   return;
  }
  const ids=(['audius','radio'] as const).filter(id=>chosen==='all'||chosen===id);
  if(!nativeProviders||!ids.length)return;
  setBatches(Object.fromEntries(ids.map(id=>[id,{pending:true,items:[]}])));
  await Promise.all(ids.map(id=>requestProvider(id,text,request)));
 }
 async function retry(id:ProviderId){
  if(!nativeProviders||!searched||opening)return;
  if(isLink(searched)){void search(false);return}
  const request=generation.current;setBatches(old=>({...old,[id]:{pending:true,items:[]}}));await requestProvider(id,searched,request);
 }
 async function saveWishes(next:Wish[]){
  if(!wishLoaded||saving)return;setSaving(true);setWishError('');
  try{if(nativeWishlist)await nativeWishlist.save(next);else localStorage.setItem('kaisonic.wishlist.v1',JSON.stringify(next));setWishes(next)}
  catch{setWishError('Wishlist changes could not be saved. Try again; your saved searches are unchanged.')}finally{setSaving(false)}
 }
 useEffect(()=>{
  if(!lookup)return;
  clear();setQuery(lookup.title);setKind('all');setScope('all');setRadioField('name');
  setStatus('Review the title and press Search. Other versions are separate recordings.');
  document.querySelector<HTMLInputElement>('.provider-query input')?.focus()
 },[lookup]);
 const saved=Boolean(searched&&wishes.some(w=>w.query===searched&&w.scope===scope));
 function saveSearch(){if(!searched||saved)return;if(wishes.length>=100){setWishError('Your wishlist has 100 searches. Remove one before adding another.');return}void saveWishes([...wishes,{id:crypto.randomUUID(),query:searched,scope}]);}
 async function collect(result:ProviderResult,action:DiscoveryAction){
  if(opening)return;setOpening(result.provider+':'+result.id);setStatus('Updating your collection...');
  try{await onAction(result,action);setStatus(action.type==='queue'||action.type==='next'?'Added '+result.title+' to the queue.':'Updated '+result.title+' in your collection.')}catch(error){setStatus(failure(error).message)}finally{setOpening(null)}
 }
 function clear(){generation.current++;setHints([]);setLooking(false);setHintError(false);setQuery('');setSearched('');setBatches({});setStatus('Search cleared.')}
 const row=(result:ProviderResult)=> <li key={result.provider+':'+result.id}><span className="track provider-track"><span className="track-art">{result.provider==='radio'?<Radio aria-hidden="true"/>:<Music2 aria-hidden="true"/>}</span><span><strong>{result.title}</strong><small>{result.playable?(providerName(result.provider)+' - '+result.detail+(result.duration?' - '+formatTime(result.duration):'')+(collected.has(result.provider+':'+result.id)?' - Saved in your library':'')):result.reason}</small></span></span><button className="secondary" aria-label={(result.playable?'Play ':'Unavailable: ')+result.title} disabled={!result.playable||Boolean(opening)} onClick={()=>void play(result)}>{result.playable?<><Play aria-hidden="true"/> Play</>:'Unavailable'}</button>{result.playable&&<SongActions id={result.provider+':'+result.id} title={result.title} saved={collected.has(result.provider+':'+result.id)} canUnsave={explicitSaved.has(result.provider+':'+result.id)} favorite={favorites.has(result.provider+':'+result.id)} playlists={playlists} disabled={Boolean(opening)} onAction={action=>void collect(result,action)}/>}</li>;
 return <section className="discover">
  <div className="discover-heading"><h2>Search your music and beyond</h2>
  {active&&<SmartDetect tracks={tracks} onLocal={onLocal} focusLink={()=>document.querySelector<HTMLInputElement>('.provider-query input')?.focus()}/>}
  </div>
  <div className="provider-grid" role="group" aria-label="Music sources">{sources.map(({id,name,description,icon:Icon})=><button key={id} className="provider-card" aria-pressed={scope===id} disabled={Boolean(opening)} onClick={()=>change(id)}><Icon aria-hidden="true"/><span><strong>{name}</strong><small>{description}</small></span></button>)}</div>
  <div className="panel provider-results">
   <form className="provider-search" onSubmit={e=>{e.preventDefault();void search()}}>
    <label className="provider-query"><Search aria-hidden="true"/><input aria-label="Search music or paste a link" placeholder="Song, artist, station, or supported link" value={query} maxLength={2048} onChange={e=>setQuery(e.target.value)}/></label>
    <button className="primary" disabled={Boolean(opening)||query.trim().length<2} type="submit">Search</button>
    {link&&<button className="secondary paste-play" type="button" disabled={!nativeProviders||Boolean(opening)} onClick={()=>void search(true)}><Play aria-hidden="true"/> Play link</button>}
   </form>
   <div className="bulk-actions search-filters">{scope==='all'&&<label>Show results <select value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All music</option><option value="songs">Songs</option><option value="stations">Stations</option></select></label>}
   {scope==='radio'&&<label>Find stations by <select value={radioField} onChange={e=>setRadioField(e.target.value)}><option value="name">Name</option><option value="country">Country</option><option value="language">Language</option><option value="tag">Genre</option></select></label>}
   {history.length>0&&<><label>Recent searches <select value="" onChange={e=>setQuery(e.target.value)}><option value="">Choose a search</option>{history.map(h=><option key={h}>{h}</option>)}</select></label><button className="secondary" onClick={()=>{setHistory([]);persist('kaisonic.searches',[])}}>Clear recent searches</button></>}
   </div>
   {(query||searched)&&<div className="search-shortcuts"><button className="secondary" onClick={()=>{clear();document.querySelector<HTMLInputElement>('.provider-query input')?.focus()}}>Clear search</button>{searched&&<button className="secondary" onClick={saveSearch} disabled={!wishLoaded||saving||saved}>{saved?'Search saved':'Save search to wishlist'}</button>}</div>}
   {link?<p className="provider-note">Search previews an Audius track or Radio Browser station. Play link starts playback if available.</p>:scope==='all'&&kind!=='stations'&&<p className="provider-note">Search includes song suggestions from Deezer. Paste an Audius or Radio Browser link to preview it.</p>}
   {!nativeProviders&&<p>Online discovery is available in the desktop app. Search your local music here.</p>}
   <p role="status" aria-live="polite">{status||(needsSearch?'Press Search to include the selected sources.':searched?(busy&&scope!=='local'?'Searching online…':count+' playable · '+(unavailable.length+missing.length)+' unavailable'):'')}</p>
   {busy&&<button className="secondary" onClick={cancel}>Stop search</button>}
   {searched&&<h3 className="search-results-title">Results for <span>{searched}</span></h3>}
   {scope==='all'&&kind!=='stations'&&hints.length>0&&<section className="song-guesses" aria-label="Song suggestions">
    <h3>Did you mean?</h3>
    {hints.map((h,i)=>{
     const file=local.find(t=>!t.version&&sameLabels(h,t.title,t.artist));
     const online=available.find(r=>r.provider==='audius'&&sameLabels(h,r.title,r.detail));
     const label=h.title+' by '+h.artist;
     const saveText=h.title+' '+h.artist;
     const inList=wishes.some(w=>w.query===saveText&&w.scope==='all');
     return <div className="song-guess" key={h.id}>
      <div><strong>{h.title}</strong><p>{h.artist}{h.album?' · '+h.album:''}</p></div>
      <div className="search-shortcuts">
       {file?<button className="primary" onClick={()=>onLocal(file,local)}>Play local match</button>:online?<button className="primary" disabled={!!opening} onClick={()=>void play(online)}>Play Audius match</button>:null}
       <button className={i===0&&!file&&!online?'primary':'secondary'} aria-label={'Open on Deezer: '+label} onClick={()=>void nativeProviders?.openCatalog(h.id).catch(()=>setStatus('Could not open the song page.'))}>Open on Deezer</button>
       {saveText.length<=100&&<button className="secondary" aria-label={(inList?'Saved':'Save search')+' for '+label} disabled={!wishLoaded||saving||inList||wishes.length>=100} onClick={()=>void saveWishes([...wishes,{id:crypto.randomUUID(),query:saveText,scope:'all'}])}>{inList?'Saved':'Save search'}</button>}
      </div>
     </div>
    })}
    <p className="provider-note">Deezer opens in your browser. Playback there depends on availability.</p>
   </section>}
   {scope==='all'&&kind!=='stations'&&hintError&&<p>Song suggestions are temporarily unavailable.</p>}
   {local.length>0&&<section aria-label="Local matches"><h3>Your music ({local.length})</h3><ul className="track-list local-results">{local.map(t=><li key={t.id}><span className="track provider-track"><span className="track-art"><Library aria-hidden="true"/></span><span><strong>{t.title}</strong><small>{details(t)} - Available offline</small></span></span><button className="secondary" aria-label={'Play '+t.title} onClick={()=>onLocal(t,local)}><Play aria-hidden="true"/> Play</button><SongActions id={t.id} title={t.title} canSave={false} saved={true} favorite={favorites.has(t.id)} playlists={playlists} disabled={Boolean(opening)} onAction={action=>onLocalAction(t.id,action)}/></li>)}</ul></section>}
   {available.length>0&&<section aria-label="Online matches"><h3>Online matches ({available.length})</h3><ul className="track-list provider-list" aria-label="Playable results">{available.map(row)}</ul></section>}
   {Object.entries(batches).length>0&&<div className="provider-health" role="group" aria-label="Provider availability">{Object.entries(batches).filter(([id])=>isLink(searched)||scope==='all'||scope===id).map(([id,b])=><div key={id}><strong>{isLink(searched)?'Link lookup':providerName(id)}</strong><span>{b.pending?'Searching...':b.error?b.error.message:b.items.length?b.items.length+' results':'No matching results.'}</span>{b.error&&!['unsupported','restricted','cancelled','invalid','missing'].includes(b.error.code)&&<button className="secondary" onClick={()=>void retry(id as ProviderId)} disabled={Boolean(opening)||b.pending}>Retry {providerName(id)}</button>}</div>)}</div>}
   {searched&&!busy&&count===0&&<p>No playable matches were found in KaiSonic.</p>}
   {(unavailable.length>0||missing.length>0)&&<details className="provider-unavailable" key={searched+'-'+scope+'-'+generation.current}><summary>Unavailable results ({unavailable.length+missing.length})</summary><ul className="track-list provider-list">{missing.map(t=><li key={t.id}><span className="track provider-track"><span><strong>{t.title}</strong><small>Local source missing - reconnect the drive or sync your folders.</small></span></span><button className="secondary" disabled aria-label={'Unavailable: '+t.title}>Unavailable</button></li>)}{unavailable.map(row)}</ul></details>}
   {searched&&<div className="search-recovery"><button className="secondary" onClick={onImport}>Add your own music</button><p>Try another title or artist. Similar names do not verify that two sources are the same recording.</p></div>}
  </div>
  <section className="wishlist" aria-label="Wishlist"><h2>Your wishlist</h2><p>Saved searches stay on this device. KaiSonic checks again only when you ask.</p>{wishError&&<p role="alert">{wishError} {!wishLoaded&&<button className="secondary" onClick={()=>setWishRetry(n=>n+1)}>Retry wishlist</button>}</p>}{wishLoaded&&!wishes.length&&<p>No saved searches yet.</p>}{wishes.length>0&&<ul>{wishes.map(w=><li key={w.id}><button className="secondary" disabled={Boolean(opening)} onClick={()=>void search(false,w)}><span className="sr-only">Search again: </span>{w.query}<small>{sources.find(s=>s.id===w.scope)?.name}</small></button><button className="icon" aria-label={'Remove saved search: '+w.query} disabled={saving||!wishLoaded} onClick={()=>void saveWishes(wishes.filter(x=>x.id!==w.id))}><X aria-hidden="true"/></button></li>)}</ul>}</section>
 </section>;
});
