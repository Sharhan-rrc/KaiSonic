use super::*;
use std::time::{SystemTime,UNIX_EPOCH};

fn save(conn:&Connection,root:&Path,prefs:&Value)->Result<String>{
    let id=SystemTime::now().duration_since(UNIX_EPOCH).map_err(err)?.as_millis().to_string();
    fs::create_dir_all(root).map_err(err)?;
    let temp=root.join(format!("{id}.partial"));
    conn.execute("VACUUM INTO ?1",[path_text(&temp)?]).map_err(err)?;
    let copy=Connection::open(&temp).map_err(err)?;
    copy.execute("INSERT OR REPLACE INTO meta VALUES('appearance-copy',?1)",[prefs.to_string()]).map_err(err)?;
    drop(copy);
    fs::rename(temp,root.join(format!("{id}.sqlite3"))).map_err(err)?;
    Ok(id)
}
fn restore(conn:&mut Connection,root:&Path,id:&str,prefs:&Value)->Result<Value>{
    if id.len()!=13||!id.bytes().all(|c|c.is_ascii_digit()){return Err("Invalid backup".into())}
    let file=root.join(format!("{id}.sqlite3"));
    if !file.is_file(){return Err("Backup missing".into())}
    save(conn,root,prefs)?;
    conn.execute("ATTACH DATABASE ?1 AS previous",[path_text(&file)?]).map_err(err)?;
    let result=(||{
        let tx=conn.transaction().map_err(err)?;
        let version:i64=tx.query_row("PRAGMA previous.user_version",[],|r|r.get(0)).map_err(err)?;
        if version>2{return Err("This backup requires a newer version of KaiSonic.".into())}
        let check:String=tx.query_row("PRAGMA previous.integrity_check",[],|r|r.get(0)).map_err(err)?;
        if check!="ok"{return Err("Backup integrity check failed".into())}
        if tx.prepare("PRAGMA previous.foreign_key_check").map_err(err)?.exists([]).map_err(err)? {
            return Err("Incomplete backup. Your current library has been preserved.".into());
        }
        let raw:String=tx.query_row("SELECT value FROM previous.meta WHERE key='appearance-copy'",[],|r|r.get(0)).map_err(err)?;
        let appearance:std::collections::HashMap<String,String>=serde_json::from_str(&raw).map_err(err)?;
        tx.execute_batch("INSERT OR IGNORE INTO main.recordings SELECT * FROM previous.recordings;
            INSERT OR IGNORE INTO main.sources SELECT * FROM previous.sources;
            INSERT OR IGNORE INTO main.recording_hashes SELECT * FROM previous.recording_hashes;
            INSERT OR IGNORE INTO main.provider_sources SELECT * FROM previous.provider_sources;
            INSERT OR IGNORE INTO main.folders SELECT * FROM previous.folders;
            DELETE FROM main.playlists;
            DELETE FROM main.favorites;
            DELETE FROM main.listening_history;
            INSERT INTO main.playlists SELECT * FROM previous.playlists;
            INSERT INTO main.playlist_tracks SELECT * FROM previous.playlist_tracks;
            INSERT INTO main.favorites SELECT * FROM previous.favorites;
            INSERT INTO main.listening_history SELECT * FROM previous.listening_history;
            DELETE FROM main.meta WHERE key LIKE 'label:%';
            INSERT INTO main.meta SELECT * FROM previous.meta WHERE key LIKE 'label:%';
            DELETE FROM main.meta WHERE key IN ('discovery-wishlist-v1','saved-collection-v1');
            INSERT INTO main.meta SELECT * FROM previous.meta WHERE key IN ('discovery-wishlist-v1','saved-collection-v1');
            INSERT OR IGNORE INTO main.meta SELECT * FROM previous.meta WHERE key LIKE 'tags:%';").map_err(err)?;
        read_music(&tx)?;
        if let Some(raw)=tx.query_row("SELECT value FROM main.meta WHERE key='discovery-wishlist-v1'",[],|r|r.get::<_,String>(0)).optional().map_err(err)? {
            let wishes:Vec<Wish>=serde_json::from_str(&raw).map_err(err)?;
            if !valid_wishes(&wishes){return Err("Invalid wishlist in backup.".into())}
        }
        tx.commit().map_err(err)?;
        Ok(json!(appearance))
    })();
    conn.execute_batch("DETACH DATABASE previous").map_err(err)?;
    result
}
#[tauri::command]
pub async fn backups(window:WebviewWindow,app:AppHandle,action:String,id:String,prefs:Value)->Result<Value>{
    if window.label()!="main"{return Err("Main window only".into())}
    tauri::async_runtime::spawn_blocking(move||{
        let root=app.state::<crate::Session>().root.join("backups");
        let db=app.state::<Database>();
        let _scan=db.scan.lock().map_err(err)?;
        let mut conn=db.conn.lock().map_err(err)?;
        match action.as_str(){
            "save"=>Ok(json!(save(&conn,&root,&prefs)?)),
            "restore"=>restore(&mut conn,&root,&id,&prefs),
            "list"=>{
                fs::create_dir_all(&root).map_err(err)?;
                let mut ids=Vec::new();
                for f in fs::read_dir(root).map_err(err)?.flatten(){
                    if let Some(s)=f.file_name().to_string_lossy().strip_suffix(".sqlite3"){
                        if s.len()==13&&s.bytes().all(|b|b.is_ascii_digit()){ids.push(s.to_owned())}
                    }
                }
                ids.sort();ids.reverse();Ok(json!(ids))
            }
            _=>Err("Unknown backup operation".into())
        }
    }).await.map_err(err)?
}
#[test]
fn restore_preserves_new_recordings(){
    let root=std::env::temp_dir().join(format!("kai-restore-{}",std::process::id()));
    let db=Database::open(&root).unwrap();
    let mut c=db.conn.lock().unwrap();
    c.execute_batch("INSERT OR IGNORE INTO recordings VALUES('a','First',0); INSERT OR REPLACE INTO favorites VALUES('a',0);").unwrap();
    let id=save(&c,&root,&json!({"theme":"night"})).unwrap();
    c.execute_batch("DELETE FROM favorites; INSERT OR IGNORE INTO recordings VALUES('b','Later',0);").unwrap();
    assert_eq!(restore(&mut c,&root,&id,&json!({})).unwrap()["theme"],"night");
    assert_eq!(read_music(&c).unwrap().favorites,vec!["a"]);
    assert_eq!(strings(&c,"SELECT id FROM recordings ORDER BY id").unwrap(),vec!["a","b"]);
}

#[test]
fn invalid_backup_leaves_current_favorites_and_wishlist_intact(){
    let root=super::tests::root("invalid-backup");
    let db=Database::open(&root).unwrap();
    {
        let mut conn=db.conn.lock().unwrap();
        let id=save(&conn,&root,&json!({})).unwrap();
        conn.execute_batch("INSERT INTO recordings VALUES('new','Current',0);
            INSERT INTO favorites VALUES('new',0);
            INSERT INTO meta VALUES('discovery-wishlist-v1','[]');").unwrap();
        let file=root.join(format!("{id}.sqlite3"));
        Connection::open(&file).unwrap().execute_batch("PRAGMA user_version=999;").unwrap();
        assert!(restore(&mut conn,&root,&id,&json!({})).unwrap_err().contains("newer"));
        Connection::open(&file).unwrap().execute_batch("PRAGMA user_version=2;
            INSERT OR REPLACE INTO meta VALUES('discovery-wishlist-v1','bad json');").unwrap();
        assert!(restore(&mut conn,&root,&id,&json!({})).is_err());
        assert_eq!(read_music(&conn).unwrap().favorites,vec!["new"]);
        assert_eq!(strings(&conn,"SELECT value FROM meta WHERE key='discovery-wishlist-v1'").unwrap(),vec!["[]"]);
    }
    drop(db);
    fs::remove_dir_all(root).unwrap();
}
