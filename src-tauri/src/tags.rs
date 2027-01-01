use serde_json::{json,Value};
use std::{fs::File,path::Path};
use symphonia::core::{io::MediaSourceStream,meta::{MetadataRevision,StandardTagKey},probe::Hint};
use base64::{Engine,engine::general_purpose::STANDARD};

fn read_revision(rev:&MetadataRevision,out:&mut Value,art:bool){
    for tag in rev.tags(){
        let field=match tag.std_key{
            Some(StandardTagKey::TrackTitle)=>"title",
            Some(StandardTagKey::Artist)=>"artist",
            Some(StandardTagKey::Album)=>"album",
            Some(StandardTagKey::TrackNumber)=>"number",
            Some(StandardTagKey::DiscNumber)=>"disc",
            Some(StandardTagKey::Version)=>"version",
            _=>continue
        };
        let value=tag.value.to_string();
        if !value.trim().is_empty(){out[field]=json!(value.trim().chars().take(300).collect::<String>())}
    }
    for v in rev.visuals(){
        if v.data.len()>3_000_000{continue}
        let mime=if v.data.starts_with(&[255,216,255]){"image/jpeg"}else if v.data.starts_with(b"\x89PNG"){"image/png"}else{continue};
        out["cover"]=json!(true);
        if art{out["image"]=json!(format!("data:{mime};base64,{}",STANDARD.encode(&v.data)))}
        break
    }
}
pub fn probe(path:&Path,art:bool)->Option<Value>{
    let mut hint=Hint::new();
    if let Some(ext)=path.extension().and_then(|s|s.to_str()){hint.with_extension(ext);}
    let stream=MediaSourceStream::new(Box::new(File::open(path).ok()?),Default::default());
    let mut p=symphonia::default::get_probe().format(&hint,stream,&Default::default(),&Default::default()).ok()?;
    let mut data=json!({});
    if let Some(m)=p.metadata.get(){if let Some(r)=m.current(){read_revision(r,&mut data,art)}}
    if let Some(r)=p.format.metadata().current(){read_revision(r,&mut data,art)}
    if let Some(track)=p.format.default_track(){
        let c=&track.codec_params;
        if let (Some(n),Some(tb))=(c.n_frames,c.time_base){
            let t=tb.calc_time(n);
            data["duration"]=json!(t.seconds as f64+t.frac);
        }
    }
    Some(data)
}
#[tauri::command]
pub async fn cover(window:tauri::WebviewWindow,app:tauri::AppHandle,id:String)->Option<String>{
    use tauri::Manager;
    if window.label()!="main"{return None}
    tauri::async_runtime::spawn_blocking(move||{
        let path=app.state::<crate::library::Database>().playback_path(&id)?;
        Some(probe(&path,true)?["image"].as_str()?.to_owned())
    }).await.ok().flatten()
}
