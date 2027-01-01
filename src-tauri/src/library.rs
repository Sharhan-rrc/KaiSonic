#[path="recovery.rs"] pub mod recovery;
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, io::{self, BufReader}, path::{Path, PathBuf}, sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

type Result<T> = std::result::Result<T, String>;
fn err(e: impl std::fmt::Display) -> String { e.to_string() }
#[tauri::command]
pub fn edit_details(window:WebviewWindow,db:tauri::State<'_,Database>,id:String,values:Value)->Result<()>{
    if window.label()!="main"{return Err("Main window only".into())}
    let conn=db.conn.lock().map_err(err)?;
    let key=format!("label:{id}");
    if values.is_null(){conn.execute("DELETE FROM meta WHERE key=?1",[key]).map_err(err)?;}
    else{
        let mut data=json!({});
        for field in ["title","artist","album","version"]{
            data[field]=json!(values[field].as_str().unwrap_or_default().trim().chars().take(300).collect::<String>());
        }
        if data["title"]==""{return Err("Enter a title".into())}
        conn.execute("INSERT OR REPLACE INTO meta SELECT ?1,?2 WHERE EXISTS(SELECT 1 FROM recordings WHERE id=?3)",params![key,data.to_string(),id]).map_err(err)?;
    }
    Ok(())
}
static CANCEL:std::sync::atomic::AtomicBool=std::sync::atomic::AtomicBool::new(false);
fn cancelled()->bool{CANCEL.load(std::sync::atomic::Ordering::Relaxed)}
#[tauri::command]
pub fn cancel_scan(window:WebviewWindow){if window.label()=="main"{CANCEL.store(true,std::sync::atomic::Ordering::Relaxed)}}
const AUDIO: [&str; 8] = ["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus", "webm"];
fn audio(path: &Path) -> bool {
    path.extension().and_then(|x| x.to_str()).is_some_and(|s| AUDIO.contains(&s.to_ascii_lowercase().as_str()))
}
fn stamp(m: &fs::Metadata) -> io::Result<f64> {
    Ok(m.modified()?.duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs_f64() * 1000.)
}
fn path_text(path: &Path) -> Result<&str> { path.to_str().ok_or_else(|| "Unsupported path encoding".into()) }
#[derive(Default, Serialize, Deserialize)]
struct LegacyLibrary { tracks: Vec<LegacyTrack>, folders: Vec<PathBuf> }
#[derive(Serialize, Deserialize)]
struct LegacyTrack { id: String, title: String, sources: Vec<Source> }
#[derive(Serialize, Deserialize, Clone, Debug)]
struct Source { path: PathBuf, size: u64, modified: f64 }
impl Source {
    fn available(&self) -> bool {
        fs::metadata(&self.path).ok().is_some_and(|m|audio(&self.path) && m.is_file() && m.len()==self.size &&
            stamp(&m).ok().is_some_and(|t|(t-self.modified).abs()<2.0))
    }
}
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct MusicState { favorites: Vec<String>, playlists: Vec<Playlist>, recent: Vec<String>, #[serde(default)] saved: Vec<String> }
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Playlist { id: String, name: String, tracks: Vec<String> }
#[derive(Clone,Debug,Serialize,Deserialize,PartialEq,Eq)]
pub struct Wish {id:String,query:String,scope:String}
fn valid_wishes(items:&[Wish])->bool{
    items.len()<=100&&items.iter().all(|w|!w.id.is_empty()&&w.id.len()<=64&&w.id.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-')&&(2..=2048).contains(&w.query.chars().count())&&!w.query.chars().any(char::is_control)&&["all","local","audius","radio"].contains(&w.scope.as_str()))&&items.iter().map(|w|&w.id).collect::<std::collections::HashSet<_>>().len()==items.len()
}
pub struct Database { conn: Mutex<Connection>, scan: Mutex<()> }
impl Database {
    pub fn detect_ids(&self)->Result<Vec<String>>{
        let conn=self.conn.lock().map_err(err)?;
        strings(&conn,"SELECT DISTINCT recording_id FROM sources ORDER BY recording_id")
    }
    pub fn open(root: &Path) -> Result<Self> {
        fs::create_dir_all(root).map_err(err)?;
        let mut conn=Connection::open(root.join("kaisonic.sqlite3")).map_err(err)?;
        conn.busy_timeout(Duration::from_secs(5)).map_err(err)?;
        // Inspect before switching journal mode on a potentially newer database.
        let version:i64=conn.pragma_query_value(None,"user_version",|r|r.get(0)).map_err(err)?;
        if version>2{return Err("Database created by a newer KaiSonic version.".into())}
        // Rollback journal and full synchronization suit the portable exFAT profile.
        conn.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;").map_err(err)?;
        let tx=conn.transaction().map_err(err)?;
        tx.execute_batch(
            "CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
             CREATE TABLE IF NOT EXISTS recordings(id TEXT PRIMARY KEY,title TEXT NOT NULL,placeholder INTEGER NOT NULL DEFAULT 0 CHECK(placeholder IN (0,1)));
             CREATE TABLE IF NOT EXISTS sources(path TEXT PRIMARY KEY,recording_id TEXT NOT NULL REFERENCES recordings(id),size INTEGER NOT NULL CHECK(size>=0),modified REAL NOT NULL);
             CREATE INDEX IF NOT EXISTS sources_recording ON sources(recording_id);
             CREATE TABLE IF NOT EXISTS recording_hashes(hash TEXT PRIMARY KEY,recording_id TEXT NOT NULL REFERENCES recordings(id));
             CREATE INDEX IF NOT EXISTS hashes_recording ON recording_hashes(recording_id);
             CREATE TABLE IF NOT EXISTS folders(path TEXT PRIMARY KEY);
             CREATE TABLE IF NOT EXISTS favorites(recording_id TEXT PRIMARY KEY REFERENCES recordings(id),sort_order INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS playlists(id TEXT PRIMARY KEY,name TEXT NOT NULL,sort_order INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS playlist_tracks(playlist_id TEXT NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,recording_id TEXT NOT NULL REFERENCES recordings(id),sort_order INTEGER NOT NULL,PRIMARY KEY(playlist_id,recording_id));
             CREATE INDEX IF NOT EXISTS playlist_tracks_recording ON playlist_tracks(recording_id);
             CREATE TABLE IF NOT EXISTS listening_history(recording_id TEXT PRIMARY KEY REFERENCES recordings(id),sort_order INTEGER NOT NULL);
             CREATE TABLE IF NOT EXISTS provider_sources(recording_id TEXT PRIMARY KEY REFERENCES recordings(id),provider TEXT NOT NULL,external_id TEXT NOT NULL,UNIQUE(provider,external_id));
             PRAGMA user_version=2;"
        ).map_err(err)?;
        if !has_marker(&tx,"library-import-v1")? {
            // Current index wins on path conflicts. Existing JSON indexes are never modified.
            for name in ["rust-library.json","library.json"] {
                let path=root.join(name);
                if !path.exists(){continue}
                let old:LegacyLibrary=serde_json::from_slice(&fs::read(&path).map_err(err)?).map_err(err)?;
                for folder in old.folders{
                    tx.execute("INSERT OR IGNORE INTO folders(path) VALUES (?1)",[path_text(&folder)?]).map_err(err)?;
                }
                for track in old.tracks{
                    tx.execute("INSERT OR IGNORE INTO recordings(id,title) VALUES (?1,?2)",params![track.id,track.title]).map_err(err)?;
                    if track.id.len()==64&&track.id.bytes().all(|b|b.is_ascii_hexdigit()){
                        tx.execute("INSERT OR IGNORE INTO recording_hashes(hash,recording_id) VALUES (?1,?2)",params![track.id.to_ascii_lowercase(),track.id]).map_err(err)?;
                    }
                    for source in track.sources{
                        tx.execute("INSERT OR IGNORE INTO sources(path,recording_id,size,modified) VALUES (?1,?2,?3,?4)",params![path_text(&source.path)?,track.id,source.size,source.modified]).map_err(err)?;
                    }
                }
            }
            mark(&tx,"library-import-v1")?;
        }
        tx.commit().map_err(err)?;
        Ok(Self{conn:Mutex::new(conn),scan:Mutex::new(())})
    }
    fn wishes(&self,state:Option<Vec<Wish>>)->Result<Vec<Wish>>{
        let conn=self.conn.lock().map_err(err)?;
        if let Some(items)=state{
            if !valid_wishes(&items){return Err("Invalid wishlist. Keep at most 100 saved searches.".into())}
            let encoded=serde_json::to_string(&items).map_err(err)?;
            conn.execute("INSERT INTO meta(key,value) VALUES ('discovery-wishlist-v1',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[encoded]).map_err(err)?;
            return Ok(items)
        }
        let raw:Option<String>=conn.query_row("SELECT value FROM meta WHERE key='discovery-wishlist-v1'",[],|r|r.get(0)).optional().map_err(err)?;
        let items:Vec<Wish>=serde_json::from_str(raw.as_deref().unwrap_or("[]")).map_err(err)?;
        if !valid_wishes(&items){return Err("Unable to read the saved wishlist.".into())}
        Ok(items)
    }
    pub fn register_provider(&self,reference:&crate::providers::ProviderRef,title:&str,detail:&str,duration:f64)->Result<String>{
        let id=format!("{}:{}",reference.provider,reference.external_id);
        let mut conn=self.conn.lock().map_err(err)?;
        let tx=conn.transaction().map_err(err)?;
        tx.execute("INSERT INTO recordings(id,title,placeholder) VALUES (?1,?2,0) ON CONFLICT(id) DO UPDATE SET title=excluded.title,placeholder=0",params![id,title]).map_err(err)?;
        tx.execute("INSERT OR IGNORE INTO provider_sources(recording_id,provider,external_id) VALUES (?1,?2,?3)",params![id,reference.provider,reference.external_id]).map_err(err)?;
        tx.execute("INSERT OR REPLACE INTO meta VALUES(?1,?2)",params![format!("tags:{id}"),json!({"artist":detail,"duration":duration}).to_string()]).map_err(err)?;
        tx.commit().map_err(err)?;
        Ok(id)
    }
    pub fn provider_source(&self,id:&str)->Option<crate::providers::ProviderRef>{
        let conn=self.conn.lock().ok()?;
        conn.query_row("SELECT provider,external_id FROM provider_sources WHERE recording_id=?1",[id],|r|Ok(crate::providers::ProviderRef{provider:r.get(0)?,external_id:r.get(1)?})).ok()
    }
    pub fn playback_path(&self,id:&str)->Option<PathBuf>{
        let sources={
            let conn=self.conn.lock().ok()?;
            let mut stmt=conn.prepare("SELECT path,size,modified FROM sources WHERE recording_id=?1 ORDER BY rowid").ok()?;
            let rows=stmt.query_map([id],source_row).ok()?;
            rows.collect::<rusqlite::Result<Vec<_>>>().ok()?
        };
        sources.into_iter().find(Source::available).map(|s|s.path)
    }
    fn folders(&self)->Result<Vec<String>>{
        let conn=self.conn.lock().map_err(err)?;strings(&conn,"SELECT path FROM folders ORDER BY rowid")
    }
    #[cfg(test)]
    fn snapshot(&self)->Result<Value>{ self.snapshot_with_progress(|_,_|{}) }
    fn snapshot_with_progress(&self,mut progress:impl FnMut(usize,usize))->Result<Value>{
        // Release SQL before potentially slow removable-drive metadata checks.
        let (records,folders,mut tags,mut labels)={
            let conn=self.conn.lock().map_err(err)?;
            let mut stmt=conn.prepare("SELECT r.id,r.title,s.path,s.size,s.modified,p.provider FROM recordings r LEFT JOIN sources s ON r.id=s.recording_id LEFT JOIN provider_sources p ON p.recording_id=r.id ORDER BY r.rowid,s.rowid").map_err(err)?;
            let mut rows=stmt.query([]).map_err(err)?;
            let mut records:Vec<(String,String,Vec<Source>,Option<String>)>=Vec::new();
            while let Some(row)=rows.next().map_err(err)?{
                let id:String=row.get(0).map_err(err)?;
                if records.last().is_none_or(|t|t.0!=id){records.push((id,row.get(1).map_err(err)?,Vec::new(),row.get(5).map_err(err)?));}
                if let Some(path)=row.get::<_,Option<String>>(2).map_err(err)?{
                    records.last_mut().unwrap().2.push(Source{path:PathBuf::from(path),size:row.get(3).map_err(err)?,modified:row.get(4).map_err(err)?});
                }
            }
            let mut stmt2=conn.prepare("SELECT substr(key,6),value FROM meta WHERE key LIKE 'tags:%'").map_err(err)?;
            let tags=stmt2.query_map([],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).map_err(err)?.collect::<rusqlite::Result<std::collections::HashMap<_,_>>>().map_err(err)?;
            let mut stmt3=conn.prepare("SELECT substr(key,7),value FROM meta WHERE key LIKE 'label:%'").map_err(err)?;
            let labels=stmt3.query_map([],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).map_err(err)?.collect::<rusqlite::Result<std::collections::HashMap<_,_>>>().map_err(err)?;
            (records,strings(&conn,"SELECT path FROM folders ORDER BY rowid")?,tags,labels)
        };
        let mut fresh=Vec::new();
        let total=records.len();
        let mut last=std::time::Instant::now();
        let tracks:Vec<_>=records.into_iter().enumerate().map(|(i,(id,title,sources,online))|{
            if last.elapsed()>=Duration::from_secs(1){
                progress(i,total);
                last=std::time::Instant::now();
            }
            let source=sources.iter().find(|s|s.available());
            let mut data=tags.remove(&id).and_then(|s|serde_json::from_str::<Value>(&s).ok()).unwrap_or_else(||{
                let t=source.and_then(|s|crate::tags::probe(&s.path,false));
                if let Some(v)=&t{fresh.push((format!("tags:{id}"),v.to_string()))}
                t.unwrap_or_else(||json!({}))
            });
            if data["title"].is_null(){data["title"]=json!(title)}
            if let Some(values)=labels.remove(&id).and_then(|v|serde_json::from_str::<Value>(&v).ok()){
                for key in ["title","artist","album","version"]{if values[key].is_string(){data[key]=values[key].clone()}}
            }
            data["id"]=json!(id);data["available"]=json!(online.is_some()||source.is_some());data["provider"]=json!(online);
            data
        }).collect();
        if !fresh.is_empty(){
            let mut conn=self.conn.lock().map_err(err)?;let tx=conn.transaction().map_err(err)?;
            for pair in fresh{tx.execute("INSERT OR IGNORE INTO meta VALUES(?1,?2)",pair).map_err(err)?;}
            tx.commit().map_err(err)?;
        }
        Ok(json!({"tracks":tracks,"folders":folders}))
    }
    fn add_folder(&self,folder:&Path)->Result<()>{
        self.conn.lock().map_err(err)?.execute("INSERT OR IGNORE INTO folders(path) VALUES (?1)",[path_text(folder)?]).map_err(err)?;Ok(())
    }
    fn prepare_file(&self,path:PathBuf)->Result<Prepared>{
        self.inspect_file(path,false)
    }
    fn inspect_file(&self,path:PathBuf,verify:bool)->Result<Prepared>{
        if !audio(&path){return Ok(Prepared::Skipped)}
        let m=fs::metadata(&path).map_err(err)?;
        if !m.is_file()||m.len()==0{return Ok(Prepared::Skipped)}
        let modified=stamp(&m).map_err(err)?;
        let same={
            let conn=self.conn.lock().map_err(err)?;
            conn.query_row("SELECT size,modified FROM sources WHERE path=?1",[path_text(&path)?],|r|Ok((r.get::<_,u64>(0)?,r.get::<_,f64>(1)?))).optional().map_err(err)?
                .is_some_and(|(size,old)|size==m.len()&&(old-modified).abs()<0.01)
        };
        if same&&!verify{return Ok(Prepared::Duplicate)}
        let mut hash=Sha256::new();
        io::copy(&mut BufReader::with_capacity(262144,fs::File::open(&path).map_err(err)?),&mut hash).map_err(err)?;
        let after=fs::metadata(&path).map_err(err)?;
        if after.len()!=m.len()||(stamp(&after).map_err(err)?-modified).abs()>=0.01{return Err("File changed while indexing".into())}
        let id=format!("{:x}",hash.finalize());
        let title=path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        Ok(Prepared::Source(id,title,Source{path,size:m.len(),modified}))
    }
    fn reconnect(&self,id:&str,path:PathBuf)->Result<()>{
        let Prepared::Source(hash,title,source)=self.inspect_file(path,true)? else{
            return Err("Choose a supported audio file.".into())
        };
        let matches=self.conn.lock().map_err(err)?.query_row(
            "SELECT EXISTS(SELECT 1 FROM recording_hashes WHERE hash=?1 AND recording_id=?2)",
            params![hash,id],|row|row.get::<_,bool>(0)).map_err(err)?;
        if !matches{return Err("This file does not match the saved recording. Choose the original file or add this version separately.".into())}
        self.commit_batch(&mut vec![(hash,title,source)],&mut [0;4])
    }
    fn commit_batch(&self,batch:&mut Vec<(String,String,Source)>,n:&mut [usize;4])->Result<()>{
        if batch.is_empty(){return Ok(())}
        let mut conn=self.conn.lock().map_err(err)?;
        let tx=conn.transaction().map_err(err)?;
        let mut added=0;
        for (hash,title,source) in batch.iter(){
            let id:String=tx.query_row("SELECT recording_id FROM recording_hashes WHERE hash=?1",[hash],|r|r.get(0)).optional().map_err(err)?.unwrap_or_else(||hash.clone());
            added+=tx.execute("INSERT INTO recordings(id,title,placeholder) VALUES (?1,?2,0)
                ON CONFLICT(id) DO UPDATE SET title=excluded.title,placeholder=0 WHERE recordings.placeholder=1",params![id,title]).map_err(err)?;
            tx.execute("INSERT OR IGNORE INTO recording_hashes(hash,recording_id) VALUES (?1,?2)",params![hash,id]).map_err(err)?;
            // A changed path is reassigned; old recording IDs and their references survive.
            tx.execute("INSERT INTO sources(path,recording_id,size,modified) VALUES (?1,?2,?3,?4)
                ON CONFLICT(path) DO UPDATE SET recording_id=excluded.recording_id,size=excluded.size,modified=excluded.modified",
                params![path_text(&source.path)?,id,source.size,source.modified]).map_err(err)?;
        }
        tx.commit().map_err(err)?;n[0]+=added;n[1]+=batch.len()-added;batch.clear();Ok(())
    }
    fn music(&self,action:&str,state:Option<MusicState>)->Result<MusicState>{
        let mut conn=self.conn.lock().map_err(err)?;
        let tx=conn.transaction().map_err(err)?;
        let imported=has_marker(&tx,"music-import-v1")?;
        match action {
            "load" if !imported=>{
                let seed=state.ok_or("Missing migration seed")?;
                write_music(&tx,&MusicState::default(),&seed)?;mark(&tx,"music-import-v1")?;
            }
            "load"=>{}
            "save" if imported=>{
                let next=state.ok_or("Missing music state")?;
                let old=read_music(&tx)?;write_music(&tx,&old,&next)?;
            }
            _=>return Err("Invalid music state request".into()),
        }
        let result=read_music(&tx)?;tx.commit().map_err(err)?;Ok(result)
    }
}
fn source_row(row:&rusqlite::Row<'_>)->rusqlite::Result<Source>{
    Ok(Source{path:PathBuf::from(row.get::<_,String>(0)?),size:row.get(1)?,modified:row.get(2)?})
}
fn strings(conn:&Connection,sql:&str)->Result<Vec<String>>{
    let mut stmt=conn.prepare(sql).map_err(err)?;let rows=stmt.query_map([],|r|r.get(0)).map_err(err)?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)
}
fn has_marker(conn:&Connection,key:&str)->Result<bool>{
    Ok(conn.query_row("SELECT 1 FROM meta WHERE key=?1",[key],|r|r.get::<_,i64>(0)).optional().map_err(err)?.is_some())
}
fn mark(tx:&Transaction,key:&str)->Result<()>{
    tx.execute("INSERT INTO meta(key,value) VALUES (?1,'complete')",[key]).map_err(err)?;Ok(())
}
fn ensure_recording(tx:&Transaction,id:&str)->Result<()>{
    tx.execute("INSERT OR IGNORE INTO recordings(id,title,placeholder) VALUES (?1,'Unavailable recording',1)",[id]).map_err(err)?;Ok(())
}
fn read_music(conn:&Connection)->Result<MusicState>{
    let favorites=strings(conn,"SELECT recording_id FROM favorites ORDER BY sort_order")?;
    let recent=strings(conn,"SELECT recording_id FROM listening_history ORDER BY sort_order")?;
    let mut stmt=conn.prepare("SELECT id,name FROM playlists ORDER BY sort_order").map_err(err)?;
    let rows=stmt.query_map([],|r|Ok(Playlist{id:r.get(0)?,name:r.get(1)?,tracks:Vec::new()})).map_err(err)?;
    let mut playlists=rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    let mut tracks=conn.prepare("SELECT recording_id FROM playlist_tracks WHERE playlist_id=?1 ORDER BY sort_order").map_err(err)?;
    for p in &mut playlists{
        let rows=tracks.query_map([&p.id],|r|r.get(0)).map_err(err)?;
        p.tracks=rows.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?;
    }
    let raw:Option<String>=conn.query_row("SELECT value FROM meta WHERE key='saved-collection-v1'",[],|r|r.get(0)).optional().map_err(err)?;
    let saved=serde_json::from_str(raw.as_deref().unwrap_or("[]")).map_err(err)?;
    Ok(MusicState{favorites,playlists,recent,saved})
}
fn write_music(tx:&Transaction<'_>,old:&MusicState,next:&MusicState)->Result<()>{
    if old.saved!=next.saved{
        for id in &next.saved{ensure_recording(tx,id)?;}
        tx.execute("INSERT INTO meta(key,value) VALUES ('saved-collection-v1',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[serde_json::to_string(&next.saved).map_err(err)?]).map_err(err)?;
    }
    if old.favorites!=next.favorites{
        tx.execute("DELETE FROM favorites",[]).map_err(err)?;
        for (i,id) in next.favorites.iter().enumerate(){
            ensure_recording(tx,id)?;
            tx.execute("INSERT OR IGNORE INTO favorites(recording_id,sort_order) VALUES (?1,?2)",params![id,i]).map_err(err)?;
        }
    }
    if old.playlists!=next.playlists{
        tx.execute("DELETE FROM playlists",[]).map_err(err)?;
        for (i,p) in next.playlists.iter().enumerate(){
            tx.execute("INSERT OR IGNORE INTO playlists(id,name,sort_order) VALUES (?1,?2,?3)",params![p.id,p.name,i]).map_err(err)?;
            for (j,id) in p.tracks.iter().enumerate(){
                ensure_recording(tx,id)?;
                tx.execute("INSERT OR IGNORE INTO playlist_tracks(playlist_id,recording_id,sort_order) VALUES (?1,?2,?3)",params![p.id,id,j]).map_err(err)?;
            }
        }
    }
    if old.recent!=next.recent{
        let front=next.recent.first().filter(|id|next.recent[1..].iter().eq(old.recent.iter().filter(|old_id|*old_id!=*id)));
        if let Some(id)=front{
            ensure_recording(tx,id)?;
            let first:i64=tx.query_row("SELECT coalesce(min(sort_order),0)-1 FROM listening_history",[],|r|r.get(0)).map_err(err)?;
            tx.execute("INSERT INTO listening_history(recording_id,sort_order) VALUES (?1,?2) ON CONFLICT(recording_id) DO UPDATE SET sort_order=excluded.sort_order",params![id,first]).map_err(err)?;
        }else{
            // Initial migration or explicit replacement preserves the supplied order.
            tx.execute("DELETE FROM listening_history",[]).map_err(err)?;
            for (i,id) in next.recent.iter().enumerate(){
                ensure_recording(tx,id)?;
                tx.execute("INSERT OR IGNORE INTO listening_history(recording_id,sort_order) VALUES (?1,?2)",params![id,i]).map_err(err)?;
            }
        }
    }
    Ok(())
}
enum Prepared{Source(String,String,Source),Duplicate,Skipped}
fn counts(n:[usize;4])->Value{json!({"added":n[0],"duplicate":n[1],"skipped":n[2],"errors":n[3]})}
#[tauri::command]
pub async fn locate_recording(window:WebviewWindow,app:AppHandle,id:String)->Result<bool>{
    if window.label()!="main"{return Err("Main window only".into())}
    tauri::async_runtime::spawn_blocking(move||{
        let Some(path)=rfd::FileDialog::new().add_filter("Audio",&AUDIO).pick_file() else{return Ok(false)};
        let db=app.state::<Database>();
        let _scan=db.scan.lock().map_err(err)?;
        db.reconnect(&id,path)?;
        Ok(true)
    }).await.map_err(err)?
}
#[tauri::command]
pub async fn library(window:WebviewWindow,app:AppHandle,action:String)->Result<Value>{
    if window.label()!="main"{return Err("Main window only".into())}
    tauri::async_runtime::spawn_blocking(move||->Result<Value>{
        let db=app.state::<Database>();
        if action=="snapshot"{
            return db.snapshot_with_progress(|checked,total|{
                let _=app.emit_to("main","library-opening",format!("Opening your library… {checked} of {total} checked"));
            })
        }
        let selection=match action.as_str(){
            "files"=>rfd::FileDialog::new().add_filter("Audio",&AUDIO).pick_files(),
            "folders"=>rfd::FileDialog::new().pick_folders(),
            "sync"=>Some(Vec::new()),
            _=>return Err("Invalid library request".into()),
        };
        let Some(paths)=selection else{return Ok(Value::Null)};
        let _scan=db.scan.lock().map_err(err)?;
        CANCEL.store(false,std::sync::atomic::Ordering::Relaxed);
        let mut n=[0usize;4];let mut files=Vec::new();let mut offline=Vec::new();
        if action=="files"{files=paths;}else{
            let folders=if action=="sync"{db.folders()?.into_iter().map(PathBuf::from).collect()}else{paths};
            for folder in folders{
                if !folder.is_dir(){offline.push(folder);continue}
                if action=="folders"{db.add_folder(&folder)?;}
                for entry in walkdir::WalkDir::new(folder).follow_links(false){
                    if cancelled(){break}
                    match entry{
                        Ok(e) if e.file_type().is_file()&&audio(e.path())=>files.push(e.into_path()),
                        Err(_)=>n[3]+=1,
                        _=>{}
                    }
                }
            }
        }
        let mut batch=Vec::with_capacity(32);
        for (i,file) in files.into_iter().enumerate(){
            if cancelled(){break}
            match db.prepare_file(file){
                Ok(Prepared::Source(id,title,source))=>batch.push((id,title,source)),
                Ok(Prepared::Duplicate)=>n[1]+=1,
                Ok(Prepared::Skipped)=>n[2]+=1,
                Err(_)=>n[3]+=1,
            }
            if batch.len()>=32{db.commit_batch(&mut batch,&mut n)?;}
            if i%32==31{let _=app.emit_to("main","scan",counts(n));}
        }
        db.commit_batch(&mut batch,&mut n)?;
        let mut result=db.snapshot_with_progress(|_,_|{})?;result["offlineFolders"]=json!(offline);result["counts"]=counts(n);result["cancelled"]=json!(cancelled());Ok(result)
    }).await.map_err(err)?
}
#[tauri::command]
pub async fn music_state(window:WebviewWindow,app:AppHandle,action:String,state:Option<MusicState>)->Result<MusicState>{
    if window.label()!="main"{return Err("Main window only".into())}
    tauri::async_runtime::spawn_blocking(move||app.state::<Database>().music(&action,state)).await.map_err(err)?
}
#[tauri::command]
pub async fn wishlist(window:WebviewWindow,app:AppHandle,state:Option<Vec<Wish>>)->Result<Vec<Wish>>{
    if window.label()!="main"{return Err("Main window only".into())}
    tauri::async_runtime::spawn_blocking(move||app.state::<Database>().wishes(state)).await.map_err(err)?
}
#[cfg(test)]
mod tests{
    use super::*;
    pub(super) fn root(label:&str)->PathBuf{
        let path=std::env::temp_dir().join(format!("kaisonic-sqlite-{}-{}-{}",label,std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir(&path).unwrap();path
    }
    fn index(db:&Database,path:PathBuf)->[usize;4]{
        let mut n=[0;4];let mut batch=vec![];
        match db.prepare_file(path).unwrap(){Prepared::Source(id,title,source)=>batch.push((id,title,source)),Prepared::Duplicate=>n[1]+=1,Prepared::Skipped=>n[2]+=1}
        db.commit_batch(&mut batch,&mut n).unwrap();n
    }
    #[test]
    fn incompatible_or_damaged_library_is_not_replaced(){
        let dir=root("unsupported");
        let path=dir.join("kaisonic.sqlite3");
        Connection::open(&path).unwrap().execute_batch("PRAGMA user_version=999;").unwrap();
        let before=fs::read(&path).unwrap();
        assert!(Database::open(&dir).is_err());
        assert_eq!(fs::read(&path).unwrap(),before);
        fs::write(&path,b"damaged library").unwrap();
        assert!(Database::open(&dir).is_err());
        assert_eq!(fs::read(&path).unwrap(),b"damaged library");
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn migration_exact_duplicates_and_source_changes_preserve_identity(){
        let root=root("library");let a=root.join("first.wav");let b=root.join("second.wav");
        fs::write(&a,[0u8;100]).unwrap();fs::write(&b,[0u8;100]).unwrap();
        let id=format!("{:x}",Sha256::digest([0u8;100]));
        let m=fs::metadata(&a).unwrap();
        let old=LegacyLibrary{folders:vec![root.clone()],tracks:vec![LegacyTrack{id:id.clone(),title:"Original".into(),sources:vec![Source{path:a.clone(),size:100,modified:stamp(&m).unwrap()}]}]};
        let original=serde_json::to_vec(&old).unwrap();let old_path=root.join("rust-library.json");
        fs::write(&old_path,&original).unwrap();
        let db=Database::open(&root).unwrap();
        assert_eq!(index(&db,b.clone()),[0,1,0,0]);
        let mut state=MusicState{favorites:vec![id.clone()],playlists:vec![Playlist{id:"p".into(),name:"Saved".into(),tracks:vec![id.clone()]}],recent:vec![id.clone()],saved:vec![]};
        assert_eq!(db.music("load",Some(state.clone())).unwrap(),state);
        fs::write(&a,[2u8;105]).unwrap();fs::write(&b,[3u8;106]).unwrap();
        assert_eq!(index(&db,a.clone()),[1,0,0,0]);
        assert_eq!(index(&db,b.clone()),[1,0,0,0]);
        assert!(db.playback_path(&id).is_none());
        assert!(db.snapshot().unwrap()["tracks"].as_array().unwrap().iter().any(|t|t["id"]==id&&t["available"]==false));
        let recovered=root.join("recovered.wav");fs::write(&recovered,[0u8;100]).unwrap();
        assert_eq!(index(&db,recovered.clone()),[0,1,0,0]);assert_eq!(db.playback_path(&id),Some(recovered));
        assert_eq!(db.music("load",Some(MusicState::default())).unwrap(),state);
        state.favorites.clear();db.music("save",Some(state.clone())).unwrap();drop(db);
        let db=Database::open(&root).unwrap();
        assert_eq!(db.music("load",Some(MusicState::default())).unwrap(),state);
        assert_eq!(fs::read(old_path).unwrap(),original);
        assert_eq!(db.conn.lock().unwrap().query_row("PRAGMA integrity_check",[],|r|r.get::<_,String>(0)).unwrap(),"ok");
        assert_eq!(db.conn.lock().unwrap().query_row("SELECT count(*) FROM pragma_foreign_key_check",[],|r|r.get::<_,i64>(0)).unwrap(),0);
        drop(db);fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn locate_rejects_same_title_and_accepts_renamed_exact_copy(){
        let dir=root("locate");let db=Database::open(&dir).unwrap();
        let original=dir.join("song.wav");let moved=dir.join("moved.wav");
        fs::write(&original,[7u8;128]).unwrap();
        index(&db,original.clone());
        let id=format!("{:x}",Sha256::digest([7u8;128]));
        fs::rename(&original,&moved).unwrap();
        fs::write(&original,[8u8;128]).unwrap();
        assert!(db.reconnect(&id,original.clone()).is_err());
        assert_eq!(db.snapshot().unwrap()["tracks"].as_array().unwrap().len(),1);
        fs::remove_file(original).unwrap();
        db.reconnect(&id,moved.clone()).unwrap();
        assert_eq!(db.playback_path(&id),Some(moved));
        drop(db);fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn unavailable_preference_ids_are_not_lost(){
        let root=root("preferences");let db=Database::open(&root).unwrap();
        let state=MusicState{favorites:vec!["missing".into()],playlists:vec![Playlist{id:"p".into(),name:"Saved".into(),tracks:vec!["missing".into()]}],recent:vec!["missing".into()],saved:vec![]};
        assert_eq!(db.music("load",Some(state.clone())).unwrap(),state);
        assert_eq!(db.snapshot().unwrap()["tracks"][0]["id"],"missing");
        assert!(db.playback_path("missing").is_none());
        drop(db);fs::remove_dir_all(root).unwrap();
    }
    #[test] fn wishlist_survives_restart_without_changing_recording_identity(){
        let root=root("wishlist");let db=Database::open(&root).unwrap();
        let wishes=vec![Wish{id:"wish-1".into(),query:"Unlisted song".into(),scope:"all".into()}];
        assert_eq!(db.wishes(Some(wishes.clone())).unwrap(),wishes);
        assert!(db.wishes(Some(vec![Wish{id:"bad".into(),query:"x".into(),scope:"all".into()}])).is_err());
        drop(db);let db=Database::open(&root).unwrap();assert_eq!(db.wishes(None).unwrap(),wishes);
        assert!(db.snapshot().unwrap()["tracks"].as_array().unwrap().is_empty());
        drop(db);fs::remove_dir_all(root).unwrap();
    }

    #[test] fn explicit_collection_is_separate_from_history_and_survives_restart(){
        let root=root("collection");let db=Database::open(&root).unwrap();
        let mut state=MusicState::default();state.saved=vec!["kept".into()];state.recent=vec!["tried".into()];
        db.music("load",Some(state.clone())).unwrap();drop(db);
        let db=Database::open(&root).unwrap();let loaded=db.music("load",None).unwrap();assert_eq!(loaded.saved,vec!["kept"]);assert_eq!(loaded.recent,vec!["tried"]);
        assert_eq!(db.snapshot().unwrap()["tracks"].as_array().unwrap().len(),2);
        drop(db);fs::remove_dir_all(root).unwrap();
    }

}