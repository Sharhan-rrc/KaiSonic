import {Cover,details,Listening,Lyrics,read} from './Listening';
import {useListening} from './useListening';
import ThemeArtwork from './ThemeArtwork';
import {runtime} from './rustBridge';
import {formatTime} from './player';
import {SmartSync,syncReport,useSmartSync,useSyncOptions} from './SmartSync';
import {usePageNavigation} from './usePageNavigation';
import {collectionIds,enqueue,moveId,playbackList} from './collections';
import LibraryTracks from './LibraryTracks';
import type {DiscoveryAction} from './SongActions';
import PlaybackTimeline from './PlaybackTimeline';
import {rust,nativeAudio,nativeProviders,saveMusicState,type NativeAudioState,type ProviderResult} from './rustBridge';
import {GlassSettings,readSurfaces} from './GlassSettings';
import Welcome from './Welcome';
import HomeMusic from './HomeMusic';
import Discover from './Discover';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import ThemeStudio from './ThemeStudio';
import LibraryPanel from './LibraryPanel';
import NowPlaying from './NowPlaying';
import type {PlayerCommand} from './compact';
import {persist,type ImportResult,type Snapshot,type Playlist,type MusicState} from './library';
import {themes,getTheme,accentInk,readCustom,readMode,readThemeSelection,type ThemeId,type CustomTheme,type ModePreference} from './themes';
import { Home, Compass, Palette, Library, Settings, Music2, FolderOpen, Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Volume2, VolumeX, Heart, Menu, Search } from 'lucide-react';
import { nextIndex, nextRepeat, sourceLabel, type RepeatMode, type Track } from './player';

const pages = [{name:'Home',icon:Home},{name:'Discover',icon:Compass},{name:'Themes',icon:Palette},{name:'My Music',icon:Library},{name:'Settings',icon:Settings}] as const;



export default function App({initialMusic}:{initialMusic:MusicState}) {
  const {page,navigate:setPage,main:mainElement}=usePageNavigation();
  const [modePreference,setModePreference]=useState<ModePreference>(readMode);
  const [customThemes,setCustomThemes]=useState<CustomTheme[]>(readCustom);
  const [selection,setSelection]=useState(()=>readThemeSelection(customThemes));
  const activeCustom=customThemes.find(t=>t.id===selection.customId)??null;
  const theme=activeCustom?.base??selection.theme;
  const chooseTheme=(id:ThemeId)=>setSelection({theme:id,customId:null});
  useEffect(()=>{persist('kaisonic.themeSelection',selection)},[selection]);
  const builtIn=getTheme(theme);
  const mode=modePreference==='default'?builtIn.defaultMode:modePreference;
  const colors=builtIn[mode];
  const accent=activeCustom?(mode==='dark'?activeCustom.darkAccent:activeCustom.lightAccent):colors.accent;
  const themeStyle={'--bg':colors.bg,'--side':colors.side,'--panel':colors.panel,'--edge':colors.edge,'--text':colors.text,'--muted':colors.muted,'--accent':accent,'--accentInk':accentInk(accent),colorScheme:mode} as CSSProperties;
  useEffect(()=>{try{localStorage.setItem('kaisonic.customThemes.v2',JSON.stringify(customThemes));}catch{/* unavailable */}},[customThemes]);
  useEffect(()=>{try{localStorage.setItem('kaisonic.mode',modePreference);}catch{/* unavailable */}},[modePreference]);
  function applyCustom(t:CustomTheme){setSelection({theme:t.base,customId:t.id});}
  function addCustom(t:CustomTheme){setCustomThemes(previous=>[...previous,t]);applyCustom(t);}
  function removeCustom(id:string){setCustomThemes(previous=>previous.filter(t=>t.id!==id));if(activeCustom?.id===id)chooseTheme(theme);}
  const [collapsed,setCollapsed] = useState(false);
  const [islandEnabled,setIslandEnabled]=useState(()=>{try{return localStorage.getItem('kaisonic.islandEnabled')!=='false';}catch{return true;}});
  useEffect(()=>{window.kaisonicCompact?.setIslandEnabled(islandEnabled);try{localStorage.setItem('kaisonic.islandEnabled',String(islandEnabled));}catch{/* unavailable */}},[islandEnabled]);
  const [surfaces,setSurfaces]=useState(readSurfaces);
  useEffect(()=>persist('kaisonic.surfaces',surfaces),[surfaces]);
  async function chooseMusic(){
    if(!rust){picker.current?.click();return}
    if(syncLock.current||!window.kaisonic)return;
    syncLock.current=true;setBusy(true);
    try{const result=await window.kaisonic.importFiles([]);if(result)applyImport(result)}
    catch{setNotice('Unable to import these audio files.')}
    finally{syncLock.current=false;setBusy(false)}
  }
  const [animations,setAnimations]=useState(()=>{
    try{const saved=localStorage.getItem('kaisonic.animations');if(saved!==null)return saved==='true'}catch{}
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  useEffect(()=>{
    const query=window.matchMedia('(prefers-reduced-motion: reduce)');
    function followSystem(){
      try{if(localStorage.getItem('kaisonic.animations')!==null)return}catch{}
      setAnimations(!query.matches);
    }
    query.addEventListener('change',followSystem);
    return ()=>query.removeEventListener('change',followSystem);
  },[]);
  function changeMotion(enabled:boolean){
    setAnimations(enabled);
    try{localStorage.setItem('kaisonic.animations',String(enabled))}catch{}
  }
  const motionSwitch=<label className="island-setting"><input type="checkbox" checked={animations} onChange={e=>changeMotion(e.target.checked)}/> Playback animations</label>;
  const [recent,setRecent]=useState<string[]>(initialMusic.recent);
  const [saved,setSaved]=useState<string[]>(initialMusic.saved??[]);
  const [deletedPlaylist,setDeletedPlaylist]=useState<{playlist:Playlist;index:number}|null>(null);
  const [tracks,setTracks] = useState<Track[]>([]);
  const [libraryReady,setLibraryReady]=useState(!rust);
  const [welcome,setWelcome]=useState(()=>!read<boolean>('welcomeDismissed',false));
  const [openingProgress,setOpeningProgress]=useState('');
  const [openFailed,setOpenFailed]=useState(false);
  function setWelcomeVisible(value:boolean){
    setWelcome(value);
    persist('kaisonic.welcomeDismissed',!value);
    requestAnimationFrame(()=>{mainElement.current?.scrollTo(0,0);mainElement.current?.focus({preventScroll:true})});
  }
  const [folders,setFolders]=useState<string[]>([]);
  const [busy,setBusy]=useState(false);
  const [playlists,setPlaylists]=useState<Playlist[]>(initialMusic.playlists);
  const newLibrary=libraryReady&&!tracks.length&&!playlists.length&&!folders.length;
  const showWelcome=welcome&&newLibrary;
  const [filter,setFilter]=useState('all');
  const [last]=useState(()=>rust?read<{volume?:number;muted?:boolean;shuffle?:boolean;repeat?:RepeatMode}>('session',{}):{});
  const [queue,setQueue]=useState<string[]>([]);
  const syncLock=useRef(false);
  const [currentId,setCurrentId] = useState<string|null>(null);
  const selectedIndex=useMemo(()=>tracks.findIndex(t=>t.id===currentId),[tracks,currentId]);
  const current=selectedIndex<0?null:selectedIndex;
  const [playing,setPlaying] = useState(false);
  const [position,setPosition] = useState(0);
  const [duration,setDuration] = useState(0);
  const [repeat,setRepeat] = useState<RepeatMode>(last.repeat??'off');
  const [shuffle,setShuffle] = useState(last.shuffle??false);
  const [volume,setVolume] = useState(last.volume??0.75);
  const [muted,setMuted] = useState(last.muted??false);
  const [favorites,setFavorites] = useState<Set<string>>(()=>new Set(initialMusic.favorites));
  const [query,setQuery] = useState('');
  const [notice,setNotice] = useState('');
  // HTML audio exists only in the browser development harness; desktop transport is Rust.
  const audio = useRef<HTMLAudioElement>(null);
  const nativeEvent=useRef<(state:NativeAudioState)=>void>(()=>{});
  const nativeRevision=useRef(-1);
  const endedTrack=useRef<string|null>(null);
  const pendingSeek=useRef<{id:string;position:number}|null>(null);
  const [program,setProgram]=useState('');
  const [nativePlaying,setNativePlaying]=useState(false);
  function reportNativeFailure(error:unknown){setPlaying(false);setNotice(typeof error==='string'?error:'Native playback failed. Try again.')}
  const picker = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  const track = current === null ? undefined : tracks[current];
  useEffect(()=>{if(currentId&&!track){setCurrentId(null);setPlaying(false);setPosition(0);setDuration(0);}},[currentId,track]);
  const {resume,setResume,timer,setTimer,flags,setFlags}=useListening({id:currentId,position,queue,volume,muted,shuffle,repeat},track,playing,setPlaying,previous,advance);
  const resumeTrack=useMemo(()=>resume&&tracks.find(t=>t.id===resume.id&&!t.url.startsWith('missing:')),[resume,tracks]);
  const resumeAt=useRef(0);
  function restoreSession(){
    if(!resume)return;
    const available=new Set(tracks.filter(t=>!t.url.startsWith('missing:')).map(t=>t.id));
    setQueue(resume.queue.filter(id=>available.has(id)));
    if(resumeTrack){
      resumeAt.current=resumeTrack.provider?0:resume.position;
      setCurrentId(resumeTrack.id);setPlaying(true)
    }
    setResume(null);setPage('Now Playing')
  }
  useEffect(()=>{
    if(libraryReady||!runtime)return;
    let active=true;
    const listener=runtime.event.listen<string>('library-opening',({payload})=>{if(active)setOpeningProgress(payload)});
    return ()=>{active=false;void listener.then(off=>off())};
  },[libraryReady]);
  function mergeSnapshot(data:Snapshot){setFolders(data.folders);setTracks(prev=>{const known=new Map(prev.map(t=>[t.id,t]));return [...data.tracks.map(t=>{const old=known.get(t.id);return old&&JSON.stringify(old)===JSON.stringify(t)?old:t;}),...prev.filter(t=>t.url.startsWith('blob:'))];});}
  useEffect(()=>{const bridge=window.kaisonic;if(!bridge)return;let active=true;bridge.library().then(data=>{if(active){mergeSnapshot(data);setLibraryReady(true)}}).catch(()=>{if(active){setOpenFailed(true);setNotice('Unable to open the saved library.')}});const unsubscribe=bridge.onProgress(c=>{if(active&&!background.current)setNotice(`Indexed ${c.added} new · ${c.duplicate} duplicates · ${c.errors} errors`);});return()=>{active=false;unsubscribe();};},[]);
  // SQLite is authoritative on desktop; localStorage remains for browser tests and appearance.
  const lastMusic=useRef(JSON.stringify(initialMusic));
  const [musicSaveError,setMusicSaveError]=useState(false);
  const [saveRetry,setSaveRetry]=useState(0);
  useEffect(()=>{
    const next:MusicState={favorites:[...favorites],playlists,recent,saved};
    const serial=JSON.stringify(next);
    if(serial===lastMusic.current)return;
    lastMusic.current=serial;
    if(!rust){
      persist('kaisonic.favorites',next.favorites);persist('kaisonic.playlists',next.playlists);persist('kaisonic.recent',next.recent);persist('kaisonic.saved',saved);
      return;
    }
    void saveMusicState(next).then(()=>{if(lastMusic.current===serial)setMusicSaveError(false)}).catch(()=>{
      if(lastMusic.current===serial){lastMusic.current='';setMusicSaveError(true);}
    });
  },[favorites,playlists,recent,saved,saveRetry]);
  function createPlaylist(name:string){const id=crypto.randomUUID();setPlaylists(old=>[...old,{id,name,tracks:[]}]);setFilter(id);setNotice('Playlist created. Use Add songs to choose tracks for it.');}
  function deletePlaylist(id:string){const index=playlists.findIndex(p=>p.id===id);if(index<0)return;setDeletedPlaylist({playlist:playlists[index],index});setPlaylists(old=>old.filter(p=>p.id!==id));setFilter('all');setNotice('Playlist deleted. You can undo this change.');}
  function undoPlaylist(){if(!deletedPlaylist)return;const {playlist,index}=deletedPlaylist;setPlaylists(old=>{if(old.some(p=>p.id===playlist.id))return old;const next=[...old];next.splice(Math.min(index,next.length),0,playlist);return next});setDeletedPlaylist(null);setFilter(playlist.id);setNotice('Playlist restored.');}
  function renamePlaylist(id:string,name:string){setPlaylists(old=>old.map(p=>p.id===id?{...p,name}:p));setNotice('Playlist renamed.');}
  function duplicatePlaylist(id:string){const p=playlists.find(p=>p.id===id);if(!p)return;const copy={...p,id:crypto.randomUUID(),name:p.name.slice(0,53)+' (copy)',tracks:[...p.tracks]};setPlaylists(old=>[...old,copy]);setFilter(copy.id);}
  function addPlaylist(id:string,ids:string[]){setPlaylists(old=>old.map(p=>p.id===id?{...p,tracks:[...new Set([...p.tracks,...ids])]}:p));setNotice('Songs added to playlist.');}
  function movePlaylist(id:string,trackId:string,offset:number){setPlaylists(old=>old.map(p=>p.id===id?{...p,tracks:moveId(p.tracks,trackId,offset)}:p));}
  function addQueue(id:string,next=false){if(id===currentId){setNotice('This track is already selected.');return}setQueue(old=>enqueue(currentId&&!old.includes(currentId)?[currentId,...old]:old,id,currentId,next));setNotice(next?'Added to play next.':'Added to the end of the queue.');}
  const moveQueue=useCallback((id:string,offset:number)=>setQueue(old=>moveId(old,id,offset)),[]);
  const removeQueue=useCallback((id:string)=>setQueue(old=>old.filter(x=>x!==id)),[]);
  function queueMany(ids:string[]){const available=new Set(tracks.filter(t=>!t.url.startsWith('missing:')).map(t=>t.id));setQueue(old=>[...new Set([...(currentId&&!old.includes(currentId)?[currentId]:[]),...old,...ids.filter(id=>available.has(id))])]);setNotice('Selected available tracks added to queue.');}
  const clearUpcoming=useCallback(()=>{setQueue(old=>currentId?(old.includes(currentId)?old.slice(0,old.indexOf(currentId)+1):[currentId]):[]);setNotice('Upcoming queue cleared. Current playback is unchanged.');},[currentId]);
  async function saveProvider(result:ProviderResult,action:DiscoveryAction){
    if(!nativeProviders||!window.kaisonic)throw Error('Desktop provider not available');
    const knownId=result.provider+':'+result.id;
    if(tracks.some(t=>t.id===knownId&&t.provider===result.provider)){applySongAction(knownId,action);return}
    const id=await nativeProviders.register(result.provider,result.id);
    mergeSnapshot(await window.kaisonic.library());
    applySongAction(id,action);
  }
  function applySongAction(id:string,action:DiscoveryAction){
    if(action.type==='save'){setSaved(old=>old.includes(id)?old:[...old,id]);setNotice('Saved to your collection.');}
    else if(action.type==='unsave')removeSaved(id);
    else if(action.type==='favorite')favorite(id);
    else if(action.type==='playlist'&&action.playlistId)togglePlaylist(action.playlistId,id);
    else if(action.type==='queue'||action.type==='next')addQueue(id,action.type==='next');
  }
  function togglePlaylist(id:string,trackId:string){setPlaylists(old=>old.map(p=>p.id===id?{...p,tracks:p.tracks.includes(trackId)?p.tracks.filter(t=>t!==trackId):[...p.tracks,trackId]}:p));}
  const {automatic,toggle,report,setReport}=useSyncOptions();
  const background=useRef(false);
  const missing=useMemo(()=>tracks.filter(t=>t.url.startsWith('missing:')).length,[tracks]);
  const [lookup,setLookup]=useState<{title:string}|null>(null);
  const findOther=useCallback((t:Track)=>{setPage('Discover');setLookup({title:t.title.slice(0,100)})},[setPage]);
  function applyImport(result:ImportResult,stay=false){
    const summary=syncReport(tracks,result);
    mergeSnapshot(result);setReport(summary);
    if(!stay){setNotice(summary.message);setPage('My Music');setFilter('all')}
  }
  async function folderAction(choose:boolean,auto=false){
    if(!window.kaisonic||syncLock.current)return;
    syncLock.current=true;background.current=auto;setBusy(true);
    if(!auto)setNotice('Preparing folder synchronization...');
    try{
      const result=await(choose?window.kaisonic.chooseFolders():window.kaisonic.sync());
      if(result){
        applyImport(result,true);
        if(!auto)setNotice('');
      }else if(!auto)setNotice('Folder selection canceled.');
    }catch{
      const message='Folder sync failed. Reconnect the drive and try again.';
      setReport({message,offline:[]});if(!auto)setNotice(message)
    }finally{syncLock.current=false;background.current=false;setBusy(false)}
  }
  useSmartSync(automatic,folders.length>0,()=>folderAction(false,true));
  const playableQueue=useMemo(()=>{
    const valid=new Set(tracks.filter(t=>!t.url.startsWith('missing:')).map(t=>t.id));
    return queue.filter(id=>id===currentId||valid.has(id))
  },[queue,tracks,currentId]);
  useEffect(() => () => { urls.current.forEach(URL.revokeObjectURL); }, []);
  nativeEvent.current=state=>{
    if(state.revision<nativeRevision.current)return;
    nativeRevision.current=state.revision;
    if(state.trackId!==currentId)return;
    setProgram(state.program??'');setNativePlaying(state.playing);
    const pending=pendingSeek.current;
    if(!pending||pending.id!==state.trackId||state.error||Math.abs(state.position-pending.position)<.3){
      pendingSeek.current=null;
      setPosition(state.position);
    }
    setDuration(state.duration);
    if(state.error){setPlaying(false);setNotice(state.error);return}
    if(state.playing&&state.trackId){
      if(state.position>0)setNotice(previous=>previous.startsWith('Connecting to ')?'':previous);
      const id=state.trackId;
      setRecent(ids=>ids[0]===id?ids:[id,...ids.filter(value=>value!==id)]);
    }
    if(state.playing&&flags&8&&timer!==-1&&!shuffle&&repeat!=='one'&&currentId&&!track?.provider&&state.duration>6&&state.position>=state.duration-3&&state.position<state.duration){
      const next=queue[queue.indexOf(currentId)+1];
      if(next&&tracks.some(t=>t.id===next&&t.url.startsWith('native:'))){selectFromQueue(next);return}
    }
    if(state.ended&&currentId){
      if(endedTrack.current!==currentId){endedTrack.current=currentId;advance(true)}
    }else endedTrack.current=null;
  };
  useEffect(()=>nativeAudio?.subscribe(state=>nativeEvent.current(state)),[]);
  useEffect(()=>{
    if(!nativeAudio)return;
    const start=resumeAt.current;resumeAt.current=0;
    if(track&&start>0&&playing){
      pendingSeek.current={id:track.id,position:start};
      void nativeAudio.configure(track.id,false).catch(reportNativeFailure);
      void nativeAudio.seek(track.id,start).catch(reportNativeFailure);
    }
    void nativeAudio.configure(track?.id??null,Boolean(track)&&playing).catch(reportNativeFailure);
  },[track?.id,playing]);
  useEffect(()=>{
    if(nativeAudio)void nativeAudio.volume(muted?0:volume).catch(reportNativeFailure);
  },[volume,muted]);
  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    let cancelled=false;
    if (!track || !playing) player.pause();
    else player.play().catch((error:unknown) => {
      if(cancelled || (error instanceof DOMException && error.name==='AbortError'))return;
      setPlaying(false);
      setNotice('Unable to play this audio file. Try another supported format.');
    });
    return ()=>{cancelled=true;};
  }, [track, playing]);
  useEffect(() => { if (audio.current) { audio.current.volume = volume; audio.current.muted = muted; } }, [volume, muted]);

  async function addFiles(fileList: FileList | null) {
    if (!fileList||syncLock.current) return;
    const selected=Array.from(fileList);
    if(window.kaisonic){
      syncLock.current=true;setBusy(true);setNotice('Indexing selected audio files...');
      try{const result=await window.kaisonic.importFiles(selected);if(result){applyImport(result);if(picker.current)picker.current.value='';return;}}
      catch{setNotice('Unable to save the selected files. Please try again.');if(picker.current)picker.current.value='';return;}
      finally{syncLock.current=false;setBusy(false);}
    }
    const added = selected.filter(file => file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|opus|webm)$/i.test(file.name)).map(file => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return {id:crypto.randomUUID(), title:file.name.replace(/\.[^.]+$/, ''), url};
    });
    setTracks(previous => [...previous, ...added]);
    setNotice(added.length ? `Added ${added.length} audio file${added.length === 1 ? '' : 's'} to this session.` : 'No supported audio files selected.');
    if (picker.current) picker.current.value = '';
    if (added.length) setPage('My Music');
  }
  async function playProvider(result:ProviderResult){
    if(!nativeProviders||!window.kaisonic)throw Error('Desktop provider not available');
    const id=await nativeProviders.register(result.provider,result.id);
    if(id===currentId&&playing)return;
    const data=await window.kaisonic.library();
    mergeSnapshot(data);pendingSeek.current=null;setPosition(0);setDuration(0);setQueue([id]);setCurrentId(id);setPlaying(true);
    setNotice(result.provider==='radio'?'Connecting to live radio.':'Connecting to Audius.');
  }
  function select(index: number,fromView=true) {
    if(fromView)setQueue(playbackList(tracks[index],tracks.filter(t=>!t.url.startsWith('missing:'))));
    selectFromQueue(tracks[index].id);
  }
  function advance(ended = false) {
    if(!ended&&timer===-1)setTimer(0);
    if(ended&&timer===-1){setPlaying(false);setTimer(0);return}
    if (current === null) return;
    const ids=playableQueue.length?playableQueue:currentId?[currentId]:[];
    const queueIndex=ids.indexOf(tracks[current].id);
    const next=nextIndex(Math.max(0,queueIndex),ids.length,ended?repeat:repeat==='one'?'off':repeat,shuffle);
    const target=next===null?null:tracks.findIndex(t=>t.id===ids[next]);
    if (target === null||target<0) { setPlaying(false); return; }
    if (target === current) {
      if(nativeAudio&&currentId){setPosition(0);setPlaying(true);void nativeAudio.restart(currentId).catch(reportNativeFailure)}
      else if(audio.current){audio.current.currentTime=0;setPosition(0);void audio.current.play().catch(()=>setPlaying(false))}
    }
    else select(target,false);
  }
  function previous() {
    if (current === null) return;
    if (position > 3&&!track?.provider) { seek(0); }
    else { const ids=playableQueue.length?playableQueue:currentId?[currentId]:[];const index=ids.indexOf(tracks[current].id);if(index>0){const previous=tracks.findIndex(t=>t.id===ids[index-1]);if(previous>=0)select(previous,false);}else if(track?.provider&&nativeAudio&&currentId){setPosition(0);setPlaying(true);void nativeAudio.restart(currentId).catch(reportNativeFailure)}else seek(0); }
  }
  const favorite=useCallback((id:string)=>setFavorites(previous=>{const next=new Set(previous);next.has(id)?next.delete(id):next.add(id);return next;}),[]);
  function seek(value:number){
    if(!currentId||track?.provider||duration<=0||!Number.isFinite(value))return;
    const next=Math.max(0,Math.min(duration,value));
    setPosition(next);
    if(nativeAudio){pendingSeek.current={id:currentId,position:next};void nativeAudio.seek(currentId,next).catch(error=>{pendingSeek.current=null;reportNativeFailure(error)})}
    else if(audio.current)audio.current.currentTime=next;
  }
  const commandRef=useRef<(command:PlayerCommand)=>void>(()=>{});
  commandRef.current=command=>{switch(command.type){
   case 'toggle':if(track)setPlaying(v=>!v);break;case 'previous':previous();break;case 'next':advance();break;
   case 'mute':setMuted(v=>!v);break;case 'shuffle':setShuffle(v=>!v);break;case 'repeat':setRepeat(v=>nextRepeat(v));break;
   case 'seek':seek(command.value);break;case 'volume':setVolume(command.value);setMuted(false);break;
  }};
  useEffect(()=>window.kaisonicCompact?.onCommand(command=>commandRef.current(command)),[]);
  useEffect(()=>{window.kaisonicCompact?.publish({trackId:track?.id,surfaces,animations,theme,title:track?.title??'Nothing playing',hasTrack:Boolean(track),source:track?sourceLabel(track):undefined,seekable:!track?.provider,playing,position,duration,volume,muted,shuffle,repeat,colors:{bg:colors.bg,panel:colors.panel,edge:colors.edge,text:colors.text,muted:colors.muted,accent,accentInk:accentInk(accent)},mode});},[track,playing,position,duration,volume,muted,shuffle,repeat,mode,colors,accent,theme,animations,surfaces]);
  const queueTracks=useMemo(()=>{
   if(!queue.length)return [];
   const byId=new Map(tracks.map(t=>[t.id,t]));
   return queue.map(id=>byId.get(id)).filter((t):t is Track=>Boolean(t));
  },[queue,tracks]);
  const selectFromQueue=useCallback((id:string)=>{
   if(!tracks.some(t=>t.id===id))return;
   if(id!==currentId){pendingSeek.current=null;setPosition(0);setDuration(0)}
   setCurrentId(id);setPlaying(true);
  },[tracks,currentId]);
  const homeLibrary=useCallback((id:string)=>{setFilter(id);setQuery('');setPage('My Music')},[]);
  const homeDiscover=useCallback(()=>setPage('Discover'),[]);
  const playFromHome=useCallback((song:Track,list:Track[])=>{
   if(song.id===currentId&&playing){setPlaying(false);return}
   setQueue(playbackList(song,list));selectFromQueue(song.id);
  },[currentId,playing,selectFromQueue]);
  // Discovery does not need to rebuild its lists for native playback ticks.
  const providerAction=useRef(playProvider);providerAction.current=playProvider;
  const importAction=useRef(chooseMusic);importAction.current=chooseMusic;
  const discoverProvider=useCallback((result:ProviderResult)=>providerAction.current(result),[]);
  const discoverImport=useCallback(()=>{void importAction.current()},[]);
  const discoverLocal=useCallback((song:Track,list:Track[])=>{setQueue(playbackList(song,list));selectFromQueue(song.id)},[selectFromQueue]);
  const explicitSaved=useMemo(()=>new Set(saved),[saved]);
  const removeSaved=useCallback((id:string)=>{setSaved(old=>old.filter(x=>x!==id));setNotice('Removed from saved music. Favorites and playlist entries are retained.');},[]);
  const collected=useMemo(()=>collectionIds(saved,favorites,playlists),[saved,favorites,playlists]);
  const saveAction=useRef(saveProvider);saveAction.current=saveProvider;
  const localAction=useRef(applySongAction);localAction.current=applySongAction;
  const discoverSave=useCallback((result:ProviderResult,action:DiscoveryAction)=>saveAction.current(result,action),[]);
  const discoverLocalAction=useCallback((id:string,action:DiscoveryAction)=>localAction.current(id,action),[]);
  const refreshLibrary=useCallback(async()=>{if(window.kaisonic)mergeSnapshot(await window.kaisonic.library())},[]);
  const libraryActionRef=useRef({togglePlaylist,addPlaylist,queue:addQueue,queueMany,movePlaylist});
  libraryActionRef.current={togglePlaylist,addPlaylist,queue:addQueue,queueMany,movePlaylist};
  const libraryActions=useMemo(()=>({
    togglePlaylist:(id:string,trackId:string)=>libraryActionRef.current.togglePlaylist(id,trackId),
    addPlaylist:(id:string,ids:string[])=>libraryActionRef.current.addPlaylist(id,ids),
    queue:(id:string,next?:boolean)=>libraryActionRef.current.queue(id,next),
    queueMany:(ids:string[])=>libraryActionRef.current.queueMany(ids),
    movePlaylist:(id:string,trackId:string,offset:number)=>libraryActionRef.current.movePlaylist(id,trackId,offset)
  }),[]);
  return <div className={'app theme-' + theme + (collapsed ? ' collapsed' : '')} data-mode={mode} data-playback-engine={rust?"native":"browser"} data-playing={rust?nativePlaying:playing} style={themeStyle}>
    <a className="skip" href="#main">Skip to content</a>
    <input ref={picker} type="file" accept="audio/*,.mp3,.flac,.wav,.m4a,.opus,.ogg,.aac" multiple hidden onChange={e=>addFiles(e.target.files)} />
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true" style={{maskImage:`url(${import.meta.env.BASE_URL}kaisonic-mark.png)`}}/><span>KaiSonic</span></div>
      <button className="icon collapse" aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}><Menu/></button>
      <nav aria-label="Main navigation">{pages.map(({name,icon:Icon})=><button key={name} aria-label={name} aria-current={page===name?'page':undefined} className={page===name?'active':''} onClick={()=>setPage(name)}><Icon aria-hidden="true"/><span>{name}</span></button>)}</nav>
      <div className="sidebar-foot"><span>Your music</span><small>Local playback works offline</small></div>
    </aside>
    <main ref={mainElement} id="main" tabIndex={-1}>
      <header><div><h1>{page}</h1></div><div className="header-actions"><button className="primary" disabled={busy} onClick={()=>void chooseMusic()}><FolderOpen aria-hidden="true"/> Add music</button></div></header>
      {busy&&runtime&&<button className="secondary" onClick={()=>void runtime?.core.invoke('cancel_scan')}>Stop indexing</button>}
      {page==='Home'&&resume&&(resumeTrack||resume.queue.some(id=>tracks.some(t=>t.id===id)))&&<div className="bulk-actions"><button className="primary" onClick={restoreSession}>{resumeTrack?'Resume '+resumeTrack.title+(resumeTrack.provider?' (reconnect)':' at '+formatTime(resume.position)):'Restore queue'}</button><button className="secondary" onClick={()=>setResume(null)}>Dismiss</button></div>}
      <p className="notice"  role="status">{notice}</p>{deletedPlaylist&&<div className="undo-playlist"><span>Deleted playlist: {deletedPlaylist.playlist.name}</span><button className="secondary" onClick={undoPlaylist}>Undo playlist deletion</button><button className="secondary" onClick={()=>setDeletedPlaylist(null)}>Dismiss undo</button></div>}{musicSaveError&&<div role="alert" className="panel">Music changes could not be saved. <button className="secondary" onClick={()=>setSaveRetry(n=>n+1)}>Retry saving</button></div>}
      {!libraryReady&&(openFailed?<button className="secondary" onClick={()=>location.reload()}>Retry opening library</button>:<p role="status">{openingProgress||'Opening your library…'}</p>)}
      {page==='Home'&&showWelcome&&<Welcome busy={busy} add={()=>void chooseMusic()} discover={homeDiscover} themes={()=>setPage('Themes')} dismiss={()=>setWelcomeVisible(false)}/>}
      {page==='Home'&&!showWelcome&&libraryReady&&<HomeMusic tracks={tracks} recent={recent} favorites={favorites} playlists={playlists} currentId={currentId} playing={playing} favorite={favorite} play={playFromHome} openLibrary={homeLibrary} discover={homeDiscover}/>}
      <div hidden={page!=='Discover'} data-page="Discover"><Discover active={page==='Discover'} lookup={lookup} tracks={tracks} favorites={favorites} collected={collected} explicitSaved={explicitSaved} playlists={playlists} onAction={discoverSave} onLocalAction={discoverLocalAction} onPlay={discoverProvider} onLocal={discoverLocal} onImport={discoverImport}/></div>
      {page==='Themes' && <section><h2>Find your atmosphere</h2><p>Drag artwork sideways to seek. Rotate Vinyl, Aurora or Black Hole. The timeline also works with the keyboard.</p><details className="listening"><summary>Preview selected theme</summary><div className="journey-preview"><ThemeArtwork theme={theme} position={45} duration={100} playing={animations}/></div></details>{motionSwitch}<fieldset className="mode-control"><legend>Color mode</legend>{(['default','light','dark'] as const).map(value=><label key={value}><input type="radio" name="color-mode" value={value} checked={modePreference===value} onChange={()=>setModePreference(value)}/>{value==='default'?'Theme default':value==='light'?'Light':'Dark'}</label>)}</fieldset><div className="theme-grid">{themes.map(t=>{const preview=t[modePreference==='default'?t.defaultMode:modePreference];return <button key={t.id} className="theme-tile" aria-pressed={theme===t.id&&!activeCustom} onClick={()=>{chooseTheme(t.id);}}><span className="swatch" aria-hidden="true"><i style={{background:preview.bg}}/><i style={{background:preview.panel}}/><i style={{background:preview.accent}}/></span><strong>{t.name}</strong><span>{t.description}</span><span>{theme===t.id&&!activeCustom?'Selected':'Apply theme'}</span></button>})}</div><ThemeStudio custom={customThemes} active={activeCustom?.id??null} add={addCustom} apply={applyCustom} remove={removeCustom}/></section>}
      <div hidden={page!=='My Music'} data-page="My Music"><section><LibraryPanel folders={folders} busy={busy} native={Boolean(window.kaisonic)} choose={()=>void folderAction(true)} sync={()=>void folderAction(false)} playlists={playlists} filter={filter} setFilter={setFilter} create={createPlaylist} remove={deletePlaylist} rename={renamePlaylist} duplicate={duplicatePlaylist}>{rust&&<SmartSync automatic={automatic} toggle={toggle} report={report} missing={missing} viewMissing={()=>homeLibrary('missing')}/>}</LibraryPanel><LibraryTracks find={findOther} refresh={refreshLibrary} tracks={tracks} favorites={favorites} collected={collected} explicitSaved={explicitSaved} unsave={removeSaved} playlists={playlists} recent={recent} filter={filter} setFilter={setFilter} query={query} setQuery={setQuery} play={discoverLocal} favorite={favorite} togglePlaylist={libraryActions.togglePlaylist} addPlaylist={libraryActions.addPlaylist} queue={libraryActions.queue} queueMany={libraryActions.queueMany} movePlaylist={libraryActions.movePlaylist} importMusic={discoverImport} discover={homeDiscover}/></section></div>
      {page==='Now Playing'&&<div className="bulk-actions"><label>Sleep timer <select value={timer===0?'off':timer===-1?'end':'active'} onChange={e=>{const v=e.target.value;setTimer(v==='off'?0:v==='end'?-1:Date.now()+Number(v)*60000)}}><option value="off">Off</option>{[15,30,60].map(n=><option key={n} value={n}>{n} minutes</option>)}<option value="end" disabled={!track||track.provider==='radio'}>End of track</option>{timer>0&&<option value="active" disabled>Until {new Date(timer).toLocaleTimeString()}</option>}</select></label>{track&&<Lyrics key={track.id} id={track.id}/>}</div>}
      {page==='Now Playing' && <NowPlaying program={program} animations={animations} playing={playing} theme={theme} track={track} position={position} duration={duration} queue={queueTracks} onSeek={seek} onSelect={selectFromQueue} onMove={moveQueue} onRemove={removeQueue} onClear={clearUpcoming} onBrowse={()=>homeLibrary('all')}/>}
      {page==='Settings' && <section className="panel"><h2>Local listening</h2><p>No account, ads, analytics or online connection required. Your desktop library, favorites, playlists and custom themes are saved on this device. Smart Sync is optional and can be enabled in My Music.</p>{newLibrary&&<button className="secondary" onClick={()=>{setWelcomeVisible(true);setPage('Home')}}>Show welcome</button>}<h3>Appearance</h3>{motionSwitch}<button className="secondary" onClick={()=>setPage('Themes')}>Change theme</button><GlassSettings value={surfaces} change={setSurfaces}/><h3>Playback windows</h3><label className="island-setting"><input type="checkbox" checked={islandEnabled} onChange={e=>setIslandEnabled(e.target.checked)}/> Show Mini Player when minimized</label><Listening flags={flags} change={setFlags} busy={busy}/><h3>About KaiSonic</h3><p>Version 0.3.0 · Created by Sharhan Kaji (Kaiser) · MIT license</p></section>}
    </main>
    <footer className="player" aria-label="Music player">
      <button className="now now-button" onClick={()=>setPage('Now Playing')}><span className="sr-only">Open Now Playing </span><Cover track={track}/><div><strong>{track?.title ?? 'Nothing playing'}</strong><small>{track?details(track):'Choose a track to begin'}</small></div></button>
      <div className="transport"><div className="controls">
        <button className="icon" aria-label="Shuffle" aria-pressed={shuffle} onClick={()=>setShuffle(!shuffle)}><Shuffle/></button>
        <button className="icon" aria-label="Previous track" disabled={!track} onClick={previous}><SkipBack/></button>
        <button className="play" aria-label={playing?'Pause':'Play'} disabled={!track} onClick={()=>setPlaying(!playing)}>{playing?<Pause/>:<Play/>}</button>
        <button className="icon" aria-label="Next track" disabled={!track} onClick={()=>advance()}><SkipForward/></button>
        <button className="icon" aria-label={'Repeat: '+repeat} aria-pressed={repeat!=='off'} onClick={()=>setRepeat(nextRepeat(repeat))}>{repeat==='one'?<Repeat1/>:<Repeat/>}</button>
      </div><PlaybackTimeline position={position} duration={duration} ready={Boolean(track)} seekable={!track?.provider} onSeek={seek}/></div>
      <div className="volume"><button className="icon" aria-label={muted?'Unmute':'Mute'} onClick={()=>setMuted(!muted)}>{muted?<VolumeX/>:<Volume2/>}</button><input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={volume} onChange={e=>{setVolume(Number(e.target.value));setMuted(false);}}/></div>
    </footer>
    {!rust&&<audio onPlaying={()=>{if(track)setRecent(ids=>ids[0]===track.id?ids:[track.id,...ids.filter(id=>id!==track.id)].slice(0,24))}} ref={audio} src={track?.url} preload="metadata" onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)} onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onEnded={()=>advance(true)} onError={()=>{setPlaying(false);if(track)setNotice('This file could not be played. If it moved or changed, sync its folder or add it again.');}}/>}
  </div>;
}
