
use reqwest::{blocking::{Client, Response}, redirect::Policy, Url};
use serde::Serialize;
use serde_json::Value;
use std::{io::{Read, Seek, SeekFrom, self}, net::{IpAddr, ToSocketAddrs}, sync::{mpsc, Arc, atomic::{AtomicU64, Ordering}, Mutex}, time::{Duration,Instant}};
use rodio::{Decoder, Source};
use tauri::{AppHandle, Manager, WebviewWindow};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProviderRef { pub provider: String, pub external_id: String }
#[derive(Clone, Serialize, Debug)]
#[serde(rename_all="camelCase")]
pub struct ResultItem { pub id: String, pub provider: String, pub title: String, pub detail: String, pub duration:f64, pub playable: bool, pub reason: String }

fn mock_origin() -> Option<String> {
    if !crate::test_mode() { return None; }
    let s=std::env::var("KAISONIC_PROVIDER_TEST_ORIGIN").ok()?;
    let u=Url::parse(&s).ok()?;
    (u.scheme()=="http" && u.host_str()==Some("127.0.0.1") && u.port().is_some()).then_some(s)
}
fn base(provider:&str)->Result<String,String>{
    let prefix=match provider { "audius"=>"/v1", "radio"=>"/json", _=>return Err("Unknown provider".into()) };
    if let Some(origin)=mock_origin(){return Ok(format!("{origin}{prefix}"))}
    Ok(match provider{"audius"=>"https://api.audius.co/v1","radio"=>"https://all.api.radio-browser.info/json",_=>unreachable!()}.into())
}
pub(crate) fn safe_id(provider:&str,id:&str)->bool{
    if provider=="audius"{ !id.is_empty() && id.len()<=32 && id.bytes().all(|b|b.is_ascii_alphanumeric()) }
    else if provider=="radio"{id.len()==36&&id.bytes().enumerate().all(|(i,b)|if [8,13,18,23].contains(&i){b==b'-'}else{b.is_ascii_hexdigit()})}
    else{false}
}
fn public_ip(ip:IpAddr)->bool{
    match ip {
        IpAddr::V4(v)=>{let [a,b,c,_]=v.octets(); !v.is_private()&&!v.is_loopback()&&!v.is_link_local()&&!v.is_multicast()&&!v.is_unspecified()&&!v.is_broadcast()&&a>0&&a<224&&!(a==100&&(64..=127).contains(&b))&&!(a==192&&b==0)&&!(a==198&&(b==18||b==19))&&!(a==192&&b==0&&c==2)}
        IpAddr::V6(v)=>v.to_ipv4_mapped().map(|x|public_ip(x.into())).unwrap_or_else(||{let s=v.segments(); (s[0]&0xe000)==0x2000 && !(s[0]==0x2001&&s[1]==0xdb8)})
    }
}
fn allowed_url(url:&Url)->bool{
    if !url.username().is_empty()||url.password().is_some()||url.fragment().is_some(){return false}
    if let Some(origin)=mock_origin(){ if url.origin().ascii_serialization()==origin{return true} }
    url.scheme()=="https" && url.port_or_known_default()==Some(443) && url.host_str().is_some_and(|x|x.contains('.')&&!x.ends_with(".local")&&!x.ends_with(".localhost"))
}
// Follow redirects ourselves, pin a validated public DNS resolution for each hop,
// disallow private networks, plaintext, embedded credentials, and proxy tunneling.
#[derive(Clone,Debug,Serialize)]
#[serde(rename_all="camelCase")]
pub struct ProviderError {pub code:&'static str,pub message:String,pub retry_after_seconds:Option<u64>}
impl ProviderError {fn new(code:&'static str,message:impl Into<String>)->Self{Self{code,message:message.into(),retry_after_seconds:None}}}
fn network_error(e:reqwest::Error)->ProviderError{
    if e.is_timeout(){ProviderError::new("timeout","The provider took too long. Try again later.")}
    else if e.is_connect(){ProviderError::new("connection","Unable to connect. Check your internet connection.")}
    else{ProviderError::new("connection","The provider connection was interrupted.")}
}
fn fetch(url:Url)->Result<Response,ProviderError>{request(url,false)}
fn request(mut url:Url,radio:bool)->Result<Response,ProviderError>{
    for _ in 0..6 {
        if !allowed_url(&url){return Err(ProviderError::new("unsupported","Provider returned an unsupported or unsafe HTTPS address."))}
        let host=url.host_str().ok_or_else(||ProviderError::new("unsupported","Missing provider host"))?.to_owned();
        let port=url.port_or_known_default().ok_or_else(||ProviderError::new("unsupported","Missing provider port"))?;
        let addrs:Vec<_>=(host.as_str(),port).to_socket_addrs().map_err(|_|ProviderError::new("connection","Provider DNS unavailable. Check your connection."))?.collect();
        let mock=mock_origin().is_some_and(|o|url.origin().ascii_serialization()==o);
        if addrs.is_empty()||(!mock&&addrs.iter().any(|a|!public_ip(a.ip()))){return Err(ProviderError::new("unsupported","Provider address is not public."))}
        let client=Client::builder().redirect(Policy::none()).no_proxy().resolve_to_addrs(&host,&addrs)
            .user_agent("KaiSonic/0.2 (public audio player)").connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(12)).build().map_err(|_|ProviderError::new("connection","Network setup failed"))?;
        let mut builder=client.get(url.clone());
        if radio{builder=builder.header("Icy-MetaData","1");}
        let response=builder.send().map_err(network_error)?;
        if response.status().is_redirection(){
            let next=response.headers().get("location").and_then(|x|x.to_str().ok()).ok_or_else(||ProviderError::new("response","Invalid provider redirect"))?;
            url=url.join(next).map_err(|_|ProviderError::new("response","Invalid provider redirect"))?;continue;
        }
        let status=response.status().as_u16();
        if !(200..300).contains(&status){return Err(http_error(status,response.headers().get("retry-after").and_then(|v|v.to_str().ok())))}
        return Ok(response)
    }
    Err(ProviderError::new("response","Too many provider redirects."))
}
fn http_error(status:u16,retry:Option<&str>)->ProviderError{
    match status{
        404|410=>ProviderError::new("missing","This recording or station is no longer listed."),
        401|403=>ProviderError::new("restricted","The provider refused access. This source cannot be played."),
        429=>ProviderError{code:"rate_limit",message:"Provider rate limit reached. Wait before retrying.".into(),retry_after_seconds:Some(retry.and_then(|v|v.parse::<u64>().ok()).unwrap_or(60).clamp(1,86400))},
        500..=599=>ProviderError::new("temporary","The provider is temporarily unavailable. Try again later."),
        _=>ProviderError::new("response",format!("Provider refused the request ({status})."))
    }
}

fn metadata(url:Url)->Result<Value,ProviderError>{
    let response=fetch(url)?;
    if !response.headers().get("content-type").and_then(|v|v.to_str().ok()).is_some_and(|v|v.split(';').next().is_some_and(|v|v.trim().eq_ignore_ascii_case("application/json"))){return Err(ProviderError::new("response","Provider did not return JSON metadata."))}
    let mut bytes=Vec::new();
    response.take(2*1024*1024+1).read_to_end(&mut bytes).map_err(|_|ProviderError::new("connection","Provider response interrupted"))?;
    if bytes.len()>2*1024*1024{return Err(ProviderError::new("response","Provider response too large"))}
    serde_json::from_slice(&bytes).map_err(|_|ProviderError::new("response","Invalid provider response"))
}
fn json(url:Url)->Result<Value,String>{metadata(url).map_err(|e|e.message)}
fn empty(value:&Value)->bool{value.is_null()||value.as_array().is_some_and(|a|a.is_empty())||value.as_object().is_some_and(|a|a.is_empty())}
fn string(value:&Value)->String{value.as_str().unwrap_or("").chars().take(200).collect()}
fn parse(provider:&str,v:&Value)->Option<ResultItem>{
    let id=string(&v[if provider=="audius"{"id"}else{"stationuuid"}]);
    if !safe_id(provider,&id){return None}
    let (title,detail,playable,reason)=if provider=="audius"{
        let allowed=v["is_streamable"]==true&&v["is_stream_gated"]==false&&v["is_available"]==true&&v["is_unlisted"]==false&&v["is_delete"]!=true&&v["is_scheduled_release"]!=true&&empty(&v["access_authorities"])&&empty(&v["stream_conditions"])&&empty(&v["allowed_api_keys"]);
        (string(&v["title"]),string(&v["user"]["name"]),allowed,if allowed{""}else{"Unavailable or restricted"})
    }else{
        let allowed=v["lastcheckok"]==1&&v["ssl_error"]==0&&v["hls"]==0&&v["codec"].as_str().is_some_and(|s|s.eq_ignore_ascii_case("mp3"))&&v["url_resolved"].as_str().and_then(|u|Url::parse(u).ok()).is_some_and(|u|allowed_url(&u));
        (string(&v["name"]),format!("{} · Live radio",["country","language","tags"].iter().map(|k|string(&v[*k])).filter(|s|!s.is_empty()).collect::<Vec<_>>().join(" / ")),allowed,if allowed{""}else{"No verified direct HTTPS MP3 stream"})
    };
    if title.trim().is_empty(){return None}
    Some(ResultItem{id,provider:provider.into(),title,detail,duration:v["duration"].as_f64().unwrap_or_default(),playable,reason:reason.into()})
}
fn lookup(reference:&ProviderRef)->Result<(ResultItem,Value),String>{
    inspect(reference,false)
}
#[tauri::command]
pub async fn check_source(window:WebviewWindow,app:AppHandle,id:String)->Result<(),String>{
    if window.label()!="main"{return Err("Main window only".into())}
    let permit=DiscoveryPermit::acquire().map_err(|e|e.message)?;
    tauri::async_runtime::spawn_blocking(move||{
        let _permit=permit;
        let reference=app.state::<crate::library::Database>().provider_source(&id).ok_or("Unknown online source")?;
        inspect(&reference,true).map(|_|())
    }).await.map_err(|_|"Source check failed")?
}
fn inspect(reference:&ProviderRef,health:bool)->Result<(ResultItem,Value),String>{
    let p=reference.provider.as_str();let id=&reference.external_id;
    if !safe_id(p,id){return Err("Invalid provider recording ID".into())}
    let mut url=Url::parse(&format!("{}{}",base(p)?,if p=="audius"{format!("/tracks/{id}")}else{format!("/stations/byuuid/{id}")})).map_err(|_|"Provider configuration invalid")?;
    if p=="audius"{url.query_pairs_mut().append_pair("app_name","KaiSonic");}
    let value=if health{discovery_metadata(p,url).map_err(|e|e.message)?}else{json(url)?};
    let data=if p=="audius"{&value["data"]}else{value.as_array().and_then(|a|a.first()).ok_or("Station unavailable")?};
    let item=parse(p,data).filter(|item|item.id==*id&&item.playable).ok_or("This source is unavailable, gated, or unsupported. No access restrictions will be bypassed.")?;
    Ok((item,data.clone()))
}
static DISCOVERY_COOLDOWNS:Mutex<Vec<(String,Instant,Option<ProviderError>)>>=Mutex::new(Vec::new());
fn discovery_metadata(provider:&str,url:Url)->Result<Value,ProviderError>{
    {
        let mut slots=DISCOVERY_COOLDOWNS.lock().map_err(|_|ProviderError::new("temporary","Provider state unavailable"))?;
        let now=Instant::now();
        if let Some((_,until,previous))=slots.iter_mut().find(|(id,_,_)|id==provider){
            if *until>now{let mut e=previous.clone().unwrap_or_else(||ProviderError::new("busy","Please wait a second before querying this provider again."));e.retry_after_seconds=Some(until.duration_since(now).as_secs()+1);return Err(e)}
            *until=now+Duration::from_secs(1);*previous=None;
        }else{slots.push((provider.into(),now+Duration::from_secs(1),None));}
    }
    let result=metadata(url);
    if let Err(e)=&result{if e.code=="rate_limit"{if let Ok(mut slots)=DISCOVERY_COOLDOWNS.lock(){if let Some((_,until,previous))=slots.iter_mut().find(|(id,_,_)|id==provider){*until=Instant::now()+Duration::from_secs(e.retry_after_seconds.unwrap_or(60));*previous=Some(e.clone());}}}}
    result
}
// Only expose public catalog labels and numeric IDs. Never pass media URLs to the player.
#[tauri::command]
pub async fn song_suggestions(window:WebviewWindow,query:String)->Result<Vec<Value>,ProviderError>{
    if window.label()!="main" || !(2..=100).contains(&query.chars().count()) || query.contains("://"){
        return Err(ProviderError::new("invalid","Enter a song title or artist."))
    }
    let permit=DiscoveryPermit::acquire()?;
    tauri::async_runtime::spawn_blocking(move||{
        let _permit=permit;
        let origin=mock_origin().unwrap_or_else(||"https://api.deezer.com".into());
        let mut url=Url::parse(&format!("{origin}/search")).map_err(|_|ProviderError::new("invalid","Invalid catalog address"))?;
        url.query_pairs_mut().append_pair("q",&query).append_pair("limit","15");
        let data=discovery_metadata("deezer",url)?;
        let rows=data["data"].as_array().ok_or_else(||ProviderError::new("response","Song suggestions unavailable"))?;
        Ok(rows.iter().take(15).filter_map(|row|{
            let id=row["id"].as_u64()?;
            let title=string(&row["title"]);
            let artist=string(&row["artist"]["name"]);
            if id==0||title.trim().is_empty()||artist.trim().is_empty(){return None}
            Some(serde_json::json!({"id":id.to_string(),"title":title,"artist":artist,"album":string(&row["album"]["title"]),"rank":row["rank"].as_u64().unwrap_or_default()}))
        }).collect())
    }).await.map_err(|_|ProviderError::new("temporary","Catalog lookup failed"))?
}

#[tauri::command]
pub fn open_catalog(window:WebviewWindow,id:String)->Result<(),String>{
    if window.label()!="main"{return Err("Main window only".into())}
    let number=id.parse::<u64>().map_err(|_|"Invalid catalog track")?;
    let url=format!("https://www.deezer.com/track/{number}");
    #[cfg(windows)]
    let opener="explorer.exe";
    #[cfg(not(windows))]
    let opener="open";
    std::process::Command::new(opener).arg(url).spawn().map(|_|()).map_err(|_|"Could not open the song page.".into())
}

fn search_sync(provider:&str,query:&str)->Result<Vec<ResultItem>,ProviderError>{
    if !(2..=100).contains(&query.chars().count()){return Err(ProviderError::new("invalid","Enter 2-100 search characters."))}
    let suffix=if provider=="audius"{"/tracks/search"}else{"/stations/search"};
    let mut url=Url::parse(&format!("{}{suffix}",base(provider).map_err(|e|ProviderError::new("unsupported",e))?)).map_err(|_|ProviderError::new("response","Provider configuration invalid"))?;
    {let mut pair=url.query_pairs_mut(); if provider=="audius"{pair.append_pair("query",query).append_pair("app_name","KaiSonic");}else{let (field,term)=query.split_once(':').filter(|(k,_)|matches!(*k,"country"|"language"|"tag")).unwrap_or(("name",query));pair.append_pair(field,term).append_pair("hidebroken","true").append_pair("order","clickcount").append_pair("reverse","true");}pair.append_pair("limit","30");}
    let data=discovery_metadata(provider,url)?;
    let items=if provider=="audius"{data["data"].as_array()}else{data.as_array()}.ok_or_else(||ProviderError::new("response","Unexpected provider response"))?;
    let mut seen=std::collections::HashSet::new();
    let out:Vec<_>=items.iter().filter_map(|v|parse(provider,v)).filter(|v|seen.insert(v.id.clone())).take(30).collect();
    if !items.is_empty()&&out.is_empty(){return Err(ProviderError::new("response","Provider returned no usable recording metadata."))}
    Ok(out)
}
// Bound discovery work independently of the audio worker and database locks.
static DISCOVERY_REQUESTS:std::sync::atomic::AtomicUsize=std::sync::atomic::AtomicUsize::new(0);
struct DiscoveryPermit;
impl DiscoveryPermit{fn acquire()->Result<Self,ProviderError>{
    let mut n=DISCOVERY_REQUESTS.load(Ordering::Relaxed);
    loop{if n>=4{return Err(ProviderError::new("busy","Other searches are finishing. Try again shortly."))}
        match DISCOVERY_REQUESTS.compare_exchange_weak(n,n+1,Ordering::Relaxed,Ordering::Relaxed){Ok(_)=>return Ok(Self),Err(actual)=>n=actual}
    }
}}
impl Drop for DiscoveryPermit{fn drop(&mut self){DISCOVERY_REQUESTS.fetch_sub(1,Ordering::Relaxed);}}
#[tauri::command]
pub async fn provider_search(window:WebviewWindow,provider:String,query:String)->Result<Vec<ResultItem>,ProviderError>{
    if window.label()!="main"{return Err(ProviderError::new("restricted","Main window only"))}
    let permit=DiscoveryPermit::acquire()?;
    tauri::async_runtime::spawn_blocking(move||{let _permit=permit;search_sync(&provider,query.trim())}).await.map_err(|_|ProviderError::new("temporary","Provider search worker failed"))?
}
#[derive(Clone,Debug,PartialEq,Eq)]
enum Link {AudiusId(String),AudiusPath(String),Radio(String)}
fn parse_link(input:&str)->Result<Link,ProviderError>{
    let invalid=||ProviderError::new("unsupported","Use an Audius song link or a Radio Browser station link. Other links cannot be played here.");
    if input.len()>2048||input.chars().any(char::is_control){return Err(invalid())}
    let u=Url::parse(input).map_err(|_|invalid())?;
    if u.scheme()!="https"||!u.username().is_empty()||u.password().is_some()||u.port_or_known_default()!=Some(443){return Err(invalid())}
    // Tracking parameters are ignored, but hidden/private access tokens are never forwarded.
    if u.query_pairs().any(|(k,_)|["share_key","token","key","access_token","api_key"].contains(&k.to_ascii_lowercase().as_str())){return Err(ProviderError::new("restricted","Private or access-token links are not supported."))}
    let host=u.host_str().unwrap_or("");let path=u.path().trim_end_matches('/');
    if host=="api.audius.co"{
        if let Some(id)=path.strip_prefix("/v1/tracks/").filter(|id|safe_id("audius",id)){return Ok(Link::AudiusId(id.into()))}
    }
    if host=="audius.co"||host=="www.audius.co"{
        let parts:Vec<_>=path.trim_start_matches('/').split('/').collect();
        if parts.len()==2&&parts.iter().all(|s|!s.is_empty()&&s.len()<=200&&s.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_.".contains(&b)))&&!["playlist","album","playlists","albums"].contains(&parts[0]){return Ok(Link::AudiusPath(path.into()))}
    }
    if host=="radio-browser.info"||host=="www.radio-browser.info"||host.ends_with(".api.radio-browser.info"){
        let route=if host.ends_with(".api.radio-browser.info"){path}else{u.fragment().unwrap_or(path)};
        for prefix in ["/history/","/stations/","/json/stations/byuuid/"]{
            if let Some(id)=route.strip_prefix(prefix).filter(|id|safe_id("radio",id)){return Ok(Link::Radio(id.to_ascii_lowercase()))}
        }
    }
    Err(invalid())
}
fn resolve_sync(input:&str)->Result<Vec<ResultItem>,ProviderError>{
    let link=parse_link(input)?;
    let (provider,mut url)=match &link{
        Link::AudiusId(id)=>("audius",Url::parse(&format!("{}/tracks/{id}",base("audius").unwrap())).unwrap()),
        Link::AudiusPath(path)=>{let mut u=Url::parse(&format!("{}/tracks",base("audius").unwrap())).unwrap();u.query_pairs_mut().append_pair("permalink",path);("audius",u)},
        Link::Radio(id)=>("radio",Url::parse(&format!("{}/stations/byuuid/{id}",base("radio").unwrap())).unwrap())
    };
    if provider=="audius"{url.query_pairs_mut().append_pair("app_name","KaiSonic");}
    let data=discovery_metadata(provider,url)?;
    let values:Vec<&Value>=if matches!(link,Link::AudiusId(_)){vec![&data["data"]]}else if provider=="audius"{data["data"].as_array().ok_or_else(||ProviderError::new("response","Unexpected link response"))?.iter().collect()}else{data.as_array().ok_or_else(||ProviderError::new("response","Unexpected station response"))?.iter().collect()};
    let mut out=Vec::new();
    for v in values {
        let exact=match &link{Link::AudiusId(id)=>v["id"].as_str()==Some(id),Link::Radio(id)=>v["stationuuid"].as_str().is_some_and(|s|s.eq_ignore_ascii_case(id)),Link::AudiusPath(path)=>v["permalink"].as_str().is_some_and(|s|s.trim_end_matches('/')==path)};
        if exact{if let Some(item)=parse(provider,v){out.push(item)}}
    }
    if out.len()!=1{return Err(ProviderError::new("missing","No single verified recording was found for this link. Try its song or station name."))}
    Ok(out)
}
#[tauri::command]
pub async fn provider_resolve(window:WebviewWindow,url:String)->Result<Vec<ResultItem>,ProviderError>{
    if window.label()!="main"{return Err(ProviderError::new("restricted","Main window only"))}
    let permit=DiscoveryPermit::acquire()?;
    tauri::async_runtime::spawn_blocking(move||{let _permit=permit;resolve_sync(url.trim())}).await.map_err(|_|ProviderError::new("temporary","Link lookup worker failed"))?
}
#[tauri::command]
pub async fn provider_register(app:AppHandle,window:WebviewWindow,provider:String,id:String)->Result<String,String>{
    if window.label()!="main"{return Err("Main window only".into())}
    tauri::async_runtime::spawn_blocking(move||{
        let reference=ProviderRef{provider,external_id:id};
        let (item,_)=lookup(&reference)?;
        app.state::<crate::library::Database>().register_provider(&reference,&item.title,&item.detail,item.duration)
    }).await.map_err(|_|"Provider selection worker failed")?
}
fn stream_url(reference:&ProviderRef)->Result<(Url,f64),String>{
    let (_,v)=lookup(reference)?;
    let mut url=if reference.provider=="audius"{Url::parse(&format!("{}/tracks/{}/stream",base("audius")?,reference.external_id))}
    else{Url::parse(v["url_resolved"].as_str().ok_or("Station has no stream")?)}.map_err(|_|"Invalid stream URL")?;
    if reference.provider=="audius"{url.query_pairs_mut().append_pair("app_name","KaiSonic");}
    let duration=if reference.provider=="audius"{v["duration"].as_f64().filter(|n|n.is_finite()&&*n>0.0&&*n<=86400.0).unwrap_or(0.0)}else{0.0};
    Ok((url,duration))
}
// A forward-only stream. Symphonia buffers the probe window; no audio is
// written to disk, downloaded ahead of playback, or made available offline.
struct Icy<R>{inner:R,interval:usize,left:usize,title:Arc<Mutex<String>>}
impl<R:Read> Read for Icy<R>{
    fn read(&mut self,buf:&mut[u8])->io::Result<usize>{
        if self.interval==0||buf.is_empty(){return self.inner.read(buf)}
        if self.left==0{
            let mut size=[0u8];self.inner.read_exact(&mut size)?;
            let mut bytes=vec![0;size[0] as usize*16];self.inner.read_exact(&mut bytes)?;
            if let Some((_,rest))=String::from_utf8_lossy(&bytes).split_once("StreamTitle='"){
                if let Some((name,_))=rest.split_once("';"){
                    if let Ok(mut t)=self.title.lock(){*t=name.chars().filter(|c|!c.is_control()).take(240).collect();}
                }
            }
            self.left=self.interval;
        }
        let len=buf.len().min(self.left);
        let n=self.inner.read(&mut buf[..len])?;self.left-=n;Ok(n)
    }
}
#[test]
fn icy_separates_program_from_samples(){
    let mut source=Icy{inner:&b"abcd\x01StreamTitle='A';efgh"[..],interval:4,left:4,title:Default::default()};
    let mut data=[0;8];source.read_exact(&mut data).unwrap();
    assert_eq!(&data,b"abcdefgh");assert_eq!(*source.title.lock().unwrap(),"A");
}
struct Forward { response: Icy<Response>, at:u64, error:Arc<Mutex<Option<String>>> }
impl Read for Forward {
    fn read(&mut self,b:&mut [u8])->io::Result<usize>{match self.response.read(b){Ok(n)=>{self.at+=n as u64;Ok(n)},Err(e)=>{if let Ok(mut slot)=self.error.lock(){*slot=Some("Online audio interrupted. Retry playback.".into())}Err(e)}}}
}
impl Seek for Forward {
    fn seek(&mut self,to:SeekFrom)->io::Result<u64>{
        if matches!(to,SeekFrom::Current(0))||matches!(to,SeekFrom::Start(n) if n==self.at){Ok(self.at)}
        else{Err(io::Error::new(io::ErrorKind::Unsupported,"Live/progressive source is not seekable"))}
    }
}
pub struct RemoteProgress { pub program:Arc<Mutex<String>>, pub consumed:AtomicU64, pub error:Mutex<Option<String>>, pub rate:u32, pub channels:u16, pub duration:f64 }
impl RemoteProgress{pub fn seconds(&self)->f64{self.consumed.load(Ordering::Relaxed) as f64/(self.rate as f64*self.channels as f64)}}
struct RemoteSource {
    receiver:mpsc::Receiver<Vec<f32>>, block:std::vec::IntoIter<f32>, progress:Arc<RemoteProgress>,
}
impl Iterator for RemoteSource {
    type Item=f32;
    fn next(&mut self)->Option<f32>{
        loop{
            if let Some(sample)=self.block.next(){self.progress.consumed.fetch_add(1,Ordering::Relaxed);return Some(sample)}
            match self.receiver.try_recv(){Ok(block)=>self.block=block.into_iter(),Err(mpsc::TryRecvError::Empty)=>return Some(0.),Err(mpsc::TryRecvError::Disconnected)=>return None}
        }
    }
}
impl Source for RemoteSource {
    fn current_span_len(&self)->Option<usize>{None}
    fn channels(&self)->u16{self.progress.channels}
    fn sample_rate(&self)->u32{self.progress.rate}
    fn total_duration(&self)->Option<Duration>{None}
}
pub type Opened=(Box<dyn Source+Send>,Arc<RemoteProgress>);
pub struct Pending { ready:mpsc::Receiver<Result<Arc<RemoteProgress>,String>>, samples:Option<mpsc::Receiver<Vec<f32>>>, deadline:Instant }
impl Pending{
    pub fn poll(&mut self)->Option<Result<Opened,String>>{
        match self.ready.try_recv(){
            Ok(Ok(progress))=>Some(Ok((Box::new(RemoteSource{receiver:self.samples.take().unwrap(),block:Vec::new().into_iter(),progress:progress.clone()}),progress))),
            Ok(Err(error))=>Some(Err(error)),
            Err(mpsc::TryRecvError::Disconnected)=>Some(Err("Online decoder stopped".into())),
            Err(mpsc::TryRecvError::Empty) if Instant::now()>self.deadline=>Some(Err("Online audio connection timed out".into())),
            Err(mpsc::TryRecvError::Empty)=>None
        }
    }
}
pub fn open(reference:ProviderRef)->Result<Pending,String>{
    let (ready_tx,ready_rx)=mpsc::sync_channel(1);
    let (tx,rx)=mpsc::sync_channel(8);
    std::thread::Builder::new().name("kaisonic-provider-decoder".into()).spawn(move||{
        let init=(||{
            let (url,duration)=stream_url(&reference)?;
            let response=request(url,reference.provider=="radio").map_err(|e|e.message)?;
            let kind=response.headers().get("content-type").and_then(|v|v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
            if !(kind.starts_with("audio/")||kind.starts_with("application/octet-stream")){return Err("Provider did not return a direct audio stream.".into())}
            let error=Arc::new(Mutex::new(None));
            let interval=response.headers().get("icy-metaint").and_then(|v|v.to_str().ok()?.parse::<usize>().ok()).unwrap_or(0);
            let program=Arc::new(Mutex::new(String::new()));
            let response=Icy{inner:response,interval,left:interval,title:program.clone()};
            let reader=Forward{response,at:0,error:error.clone()};
            let hint=if kind.contains("wav"){"wav"}else{"mp3"};
            let decoder=Decoder::builder().with_data(std::io::BufReader::with_capacity(32*1024,reader)).with_hint(hint).with_seekable(false).build().map_err(|e|format!("Online audio format unsupported: {e}"))?;
            let progress=Arc::new(RemoteProgress{program,consumed:AtomicU64::new(0),error:Mutex::new(None),rate:decoder.sample_rate(),channels:decoder.channels(),duration});
            Ok::<_,String>((decoder,progress,error))
        })();
        match init{
            Err(e)=>{let _=ready_tx.send(Err(e));}
            Ok((mut decoder,progress,error))=>{
                if ready_tx.send(Ok(progress.clone())).is_err(){return}
                loop{
                    let block:Vec<f32>=decoder.by_ref().take(4096).collect();
                    if block.is_empty(){break}
                    if tx.send(block).is_err(){return}
                }
                if let Ok(mut slot)=progress.error.lock(){*slot=error.lock().ok().and_then(|v|v.clone());}
            }
        }
    }).map_err(|_|"Unable to start online decoder")?;
    Ok(Pending{ready:ready_rx,samples:Some(rx),deadline:Instant::now()+Duration::from_secs(28)})
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test] fn authorization_is_fail_closed(){
    let mut v=serde_json::json!({"id":"abc","title":"Test","is_streamable":true,"is_stream_gated":false,"is_available":true,"is_unlisted":false});
    assert!(parse("audius",&v).unwrap().playable);
    v["is_stream_gated"]=Value::Bool(true);assert!(!parse("audius",&v).unwrap().playable);
    v["is_stream_gated"]=Value::Bool(false);v["access_authorities"]=serde_json::json!(["wallet"]);assert!(!parse("audius",&v).unwrap().playable);
    v["access_authorities"]=Value::Null;v["is_available"]=Value::Null;assert!(!parse("audius",&v).unwrap().playable);
 }
 #[test] fn private_addresses_rejected(){
    for ip in ["127.0.0.1","10.0.0.1","169.254.0.1","100.64.0.1","::1","::ffff:127.0.0.1","fc00::1"]{assert!(!public_ip(ip.parse().unwrap()))}
    assert!(!allowed_url(&Url::parse("https://user:secret@example.org/a").unwrap()));
    assert!(!allowed_url(&Url::parse("http://example.org/a").unwrap()));
 }
 #[test] fn links_are_allowlisted_without_fetching_the_pasted_host(){
    assert_eq!(parse_link("https://audius.co/artist/song?utm_source=test").unwrap(),Link::AudiusPath("/artist/song".into()));
    assert_eq!(parse_link("https://api.audius.co/v1/tracks/abc").unwrap(),Link::AudiusId("abc".into()));
    assert_eq!(parse_link("https://www.radio-browser.info/history/12345678-1234-1234-1234-123456789abc").unwrap(),Link::Radio("12345678-1234-1234-1234-123456789abc".into()));
    for value in ["http://audius.co/artist/song","https://audius.co.evil.test/artist/song","https://user:pass@audius.co/artist/song","https://audius.co:444/artist/song","https://127.0.0.1/audio.mp3","file:///D:/song.mp3","https://audius.co/artist/song?share_key=secret","https://api.audius.co/v1/tracks/abc/stream","https://audius.co/artist/album/one"]{assert!(parse_link(value).is_err(),"{value}");}
 }
 #[test] fn provider_errors_distinguish_absence_access_quota_and_outages(){
    assert_eq!(http_error(404,None).code,"missing");assert_eq!(http_error(403,None).code,"restricted");assert_eq!(http_error(503,None).code,"temporary");
    let e=http_error(429,Some("120"));assert_eq!(e.code,"rate_limit");assert_eq!(e.retry_after_seconds,Some(120));assert_eq!(http_error(429,Some("-2")).retry_after_seconds,Some(60));
 }

}
