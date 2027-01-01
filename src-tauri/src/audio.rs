use cpal::traits::{HostTrait,DeviceTrait};
#[tauri::command]
pub fn outputs(window:WebviewWindow)->Result<Vec<String>,String>{
    if window.label()!="main"{return Err("Main window only".into())}
    Ok(cpal::default_host().output_devices().map_err(|e|e.to_string())?.filter_map(|d|d.name().ok()).collect())
}
use rodio::{Decoder, OutputStream, OutputStreamBuilder, Sink, Source};
use serde::Serialize;
use std::{
    fs::File,
    path::{Path, PathBuf},
    sync::{mpsc, Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, WebviewWindow};

#[derive(Clone, Default, Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AudioState {
    program:String,
    track_id: Option<String>,
    position: f64,
    duration: f64,
    playing: bool,
    ended: bool,
    error: Option<String>,
    revision: u64,
    gain: f32,
}

#[derive(Clone,Debug,PartialEq,Eq)]
enum Input { Local(PathBuf), Online(crate::providers::ProviderRef) }
fn resolve(db:&crate::library::Database,id:&str)->Option<Input>{
    db.playback_path(id).map(Input::Local).or_else(||db.provider_source(id).map(Input::Online))
}
enum Command {
    Configure { id: Option<String>, path: Option<Input>, playing: bool },
    Seek { id: String, position: f64 },
    Restart { id: String, path: Option<Input> },
    Volume(f32), Output(String), Effects(u8),
}

pub struct AudioEngine {
    sender: mpsc::Sender<Command>,
    state: Arc<Mutex<AudioState>>,
}

impl AudioEngine {
    pub fn spawn(app: AppHandle) -> Self {
        let (sender, receiver) = mpsc::channel();
        let state = Arc::new(Mutex::new(AudioState::default()));
        let shared = state.clone();
        std::thread::Builder::new()
            .name("kaisonic-audio".into())
            .spawn(move || {
                let mut worker = Worker::new(app, shared);
                loop {
                    let next = if worker.state.playing || worker.pending.is_some() {
                        match receiver.recv_timeout(Duration::from_millis(if worker.fading.is_some(){30}else{200})) {
                            Ok(command) => Some(command),
                            Err(mpsc::RecvTimeoutError::Timeout) => None,
                            Err(mpsc::RecvTimeoutError::Disconnected) => break,
                        }
                    } else if worker.output.is_some() {
                        match receiver.recv_timeout(Duration::from_secs(8)) {
                            Ok(command) => Some(command),
                            Err(mpsc::RecvTimeoutError::Timeout) => {
                                worker.stop_source();
                                worker.output = None;
                                continue;
                            }
                            Err(mpsc::RecvTimeoutError::Disconnected) => break,
                        }
                    } else {
                        match receiver.recv() {
                            Ok(command) => Some(command),
                            Err(_) => break,
                        }
                    };
                    if let Some(command) = next {
                        worker.handle(command);
                    } else {
                        worker.tick();
                    }
                    worker.publish();
                }
            })
            .expect("Start audio worker");
        Self { sender, state }
    }
}

struct Worker {
    app: AppHandle,
    shared: Arc<Mutex<AudioState>>,
    state: AudioState,
    output: Option<OutputStream>,
    sink: Option<Sink>,
    path: Option<Input>,
    device:String,
    disconnected:Arc<std::sync::atomic::AtomicBool>,
    effects:u8,
    fading:Option<(Sink,std::time::Instant,f32)>,
    gain: f32,
    remote: Option<Arc<crate::providers::RemoteProgress>>,
    pending: Option<crate::providers::Pending>,
}

impl Worker {
    fn new(app: AppHandle, shared: Arc<Mutex<AudioState>>) -> Self {
        Self { app, shared, state: AudioState::default(), output: None, sink: None, path: None, gain: 0.75, device:String::new(), disconnected:Default::default(),effects:0,fading:None, remote: None, pending: None }
    }
    fn publish(&mut self) {
        self.state.revision = self.state.revision.wrapping_add(1);
        if let Ok(mut state) = self.shared.lock() { *state = self.state.clone(); }
        let _ = self.app.emit_to("main", "audio-state", &self.state);
    }
    fn stop_source(&mut self) {
        if let Some(sink) = self.sink.take() { sink.stop(); }
        self.state.program.clear();self.remote=None;
        self.pending=None;
    }
    fn fail(&mut self, error: String) {
        self.stop_source();
        self.state.playing = false;
        self.state.ended = false;
        self.fading=None;self.state.error = Some(error);
        self.output = None;
    }
    fn open(&mut self, position: f64, playing: bool) -> Result<(), String> {
        self.stop_source();
        let path = self.path.as_ref().ok_or("Track unavailable. Reconnect its drive or sync the library.")?;
        let decoder=match path{
            Input::Local(path)=>open_decoder(path)?,
            Input::Online(reference)=>{
                if !playing{return Ok(())}
                self.pending=Some(crate::providers::open(reference.clone())?);
                self.state.position=0.0;self.state.duration=0.0;self.state.playing=false;self.state.ended=false;self.state.error=None;
                return Ok(())
            }
        };
        self.attach(decoder,position,playing)
    }
    fn attach(&mut self,decoder:Box<dyn Source+Send>,position:f64,playing:bool)->Result<(),String>{
        let duration = self.remote.as_ref().map(|r|r.duration).unwrap_or_else(||decoder.total_duration().map(|d|d.as_secs_f64()).unwrap_or(0.0));
        if self.output.is_none() {
            let host=cpal::default_host();
            let device=if self.device.is_empty(){host.default_output_device()}else{
                host.output_devices().map_err(|e|e.to_string())?.find(|d|d.name().ok().as_ref()==Some(&self.device))
            }.ok_or("Output unavailable. Select another device in Settings.")?;
            self.disconnected=Default::default();
            let flag=self.disconnected.clone();
            let mut stream = OutputStreamBuilder::from_device(device).map_err(|e|e.to_string())?
                .with_error_callback(move |_|flag.store(true,std::sync::atomic::Ordering::Relaxed)).open_stream_or_fallback()
                .map_err(|e| format!("No usable audio output device: {e}"))?;
            stream.log_on_drop(false);
            self.output = Some(stream);
        }
        let sink = Sink::connect_new(self.output.as_ref().unwrap().mixer());
        sink.pause();
        sink.set_volume(self.gain);
        let mut source=decoder;
        if self.effects&1!=0{source=Box::new(source.automatic_gain_control(0.15,0.05,1.0,1.8));}
        if self.effects&2!=0{source=Box::new(source.high_pass(120));}
        if self.effects&4!=0{source=Box::new(source.low_pass(6000));}
        if self.fading.is_some(){sink.set_volume(0.0);}
        sink.append(source);
        let position = if self.remote.is_some(){0.0}else{clamp_position(position, duration)};
        if position > 0.0 {
            sink.try_seek(Duration::from_secs_f64(position)).map_err(|e| format!("Unable to seek: {e}"))?;
        }
        if playing { sink.play(); }
        self.sink = Some(sink);
        self.state.duration = duration;
        self.state.position = position;
        self.state.playing = playing;
        self.state.ended = false;
        self.state.error = None;
        Ok(())
    }
    fn configure(&mut self, id: Option<String>, path: Option<Input>, playing: bool) -> Result<(), String> {
        let changed = self.state.track_id != id;
        let source_changed = self.path != path;
        if !playing || changed {
                if self.fading.take().is_some(){if let Some(s)=&self.sink{s.set_volume(self.gain);}}
            }
        if changed {
            let left=self.state.duration-self.state.position;
            if self.effects&8!=0 && playing && self.state.playing && left>0.0 && left<=3.2 && matches!(path,Some(Input::Local(_))) && matches!(self.path,Some(Input::Local(_))){
                self.fading=self.sink.take().map(|s|(s,std::time::Instant::now(),left as f32));
            }
            self.stop_source();
            self.state.track_id = id;
            self.state.position = 0.0;
            self.state.duration = 0.0;
            self.state.playing = false;
            self.state.ended = false;
            self.state.error = None;
        }
        self.path = path;
        if self.pending.is_some()&&!changed&&!source_changed{
            if !playing{self.stop_source();self.state.playing=false;}
            return Ok(())
        }
        if self.state.track_id.is_none() {
            self.stop_source();
            self.output = None;
            return Ok(());
        }
        if playing && self.path.is_none(){return Err("Track unavailable. Reconnect its drive or sync the library.".into())}
        if source_changed && !changed && !playing { self.stop_source();self.state.playing=false;return Ok(()); }
        if changed || (playing && (source_changed || self.sink.as_ref().is_none_or(|sink| sink.empty()))) {
            let resume = if !changed && self.state.position < self.state.duration && !self.state.ended {self.state.position} else {0.0};
            return self.open(resume, playing);
        }
        if let Some(sink) = self.sink.as_ref() {
            if playing {
                sink.play();
            } else {
                sink.pause();
                if self.state.playing { self.state.position = self.remote.as_ref().map(|r|r.seconds()).unwrap_or_else(||sink.get_pos().as_secs_f64()); }
            }
            self.state.playing = playing;
            self.state.ended = false;
            self.state.error = None;
        }
        Ok(())
    }
    fn seek(&mut self, position: f64) -> Result<(), String> {
        if matches!(&self.path,Some(Input::Online(_))){return Ok(())}
        let position = clamp_position(position, self.state.duration);
        if self.state.duration > 0.0 && position >= self.state.duration {
            let was_playing = self.state.playing;
            self.stop_source();
            self.state.position = self.state.duration;
            self.state.playing = false;
            self.state.ended = was_playing;
            self.state.error = None;
            return Ok(());
        }
        if self.sink.as_ref().is_none_or(|sink| sink.empty()) {
            if !self.state.playing {
                self.state.position = position;
                self.state.ended = false;
                self.state.error = None;
                return Ok(());
            }
            return self.open(position, true);
        }
        let sink = self.sink.as_ref().unwrap();
        sink.try_seek(Duration::from_secs_f64(position)).map_err(|e| format!("Unable to seek: {e}"))?;
        self.state.position = position;
        self.state.ended = false;
        self.state.error = None;
        Ok(())
    }
    fn handle(&mut self, command: Command) {
        let result = match command {
            Command::Configure { id, path, playing } => self.configure(id, path, playing),
            Command::Seek { id, position } if self.state.track_id.as_deref() == Some(&id) => self.seek(position),
            Command::Restart { id,path } if self.state.track_id.as_deref() == Some(&id) => {self.path=path;self.open(0.0,true)},
            Command::Effects(flags)=>{self.effects=flags;Ok(())},
            Command::Output(name)=>{
                self.device=name;self.fading=None;self.stop_source();self.output=None;
                if self.state.playing{self.open(self.state.position,true)}else{Ok(())}
            },
            Command::Volume(gain) => {
                if let Some((s,_,_))=&self.fading{s.set_volume(gain.min(s.volume()))}
                self.gain = gain;
                self.state.gain = gain;
                if let Some(sink) = self.sink.as_ref() { sink.set_volume(gain); }
                Ok(())
            }
            _ => Ok(()), // A stale command for a previously selected track.
        };
        if let Err(error) = result { self.fail(error); }
    }
    fn tick(&mut self) {
        if self.disconnected.swap(false,std::sync::atomic::Ordering::Relaxed){
            self.fail("Audio device disconnected. Choose an output in Settings and press Play.".into());return
        }
        if let Some((old,start,len))=&self.fading{
            let f=(start.elapsed().as_secs_f32()/len).min(1.0);
            old.set_volume(self.gain*(1.0-f));
            if let Some(new)=&self.sink{new.set_volume(self.gain*f)}
            if f>=1.0{self.fading=None;}
        }
        if let Some(mut pending)=self.pending.take(){
            match pending.poll(){
                None=>self.pending=Some(pending),
                Some(Err(error))=>self.fail(error),
                Some(Ok((decoder,progress)))=>{self.remote=Some(progress);if let Err(error)=self.attach(decoder,0.0,true){self.fail(error)}}
            }
            return;
        }
        if let Some(remote)=self.remote.as_ref(){
            if let Ok(program)=remote.program.lock(){self.state.program.clone_from(&program)}
            let error=remote.error.lock().ok().and_then(|e|e.clone());
            if let Some(error)=error{self.fail(error);return}
            self.state.position=clamp_position(remote.seconds(), self.state.duration);
        }
        if let Some(sink) = self.sink.as_ref() {
            if sink.empty() {
                if matches!(&self.path,Some(Input::Online(p)) if p.provider=="radio"){
                    self.fail("Live station disconnected. Retry playback.".into());return
                }
                self.state.position = if self.state.duration > 0.0 {self.state.duration} else {self.state.position};
                self.state.playing = false;
                self.state.ended = true;
            } else {
                if self.remote.is_none(){self.state.position = clamp_position(sink.get_pos().as_secs_f64(), self.state.duration);}
            }
        }
    }
}

fn clamp_position(position: f64, duration: f64) -> f64 {
    if !position.is_finite() { return 0.0; }
    position.max(0.0).min(if duration > 0.0 { duration } else { 1e9 })
}

pub(crate) fn open_decoder(path: &Path) -> Result<Box<dyn Source + Send>, String> {
    let file = File::open(path).map_err(|_| "Track unavailable. Reconnect its drive or sync the library.".to_string())?;
    let byte_len = file.metadata().map_err(|e| e.to_string())?.len();
    let hint = path.extension().and_then(|s| s.to_str()).unwrap_or_default();
    match Decoder::builder()
        .with_data(std::io::BufReader::with_capacity(64 * 1024, file))
        .with_byte_len(byte_len)
        .with_hint(hint)
        .with_seekable(true)
        .build() {
            Ok(decoder) => Ok(Box::new(decoder)),
            Err(error) => match crate::opus_source::OpusSource::open(path) {
                Ok(decoder) => Ok(Box::new(decoder)),
                Err(_) => Err(format!("The native audio decoder could not open this format: {error}")),
            },
        }
}

#[tauri::command]
pub fn audio_status(window: WebviewWindow, engine: tauri::State<'_, AudioEngine>) -> Result<AudioState, String> {
    if window.label() != "main" { return Err("Main window only".into()); }
    Ok(engine.state.lock().map_err(|_| "Audio state unavailable")?.clone())
}

#[tauri::command]
pub fn audio_control(
    window: WebviewWindow,
    engine: tauri::State<'_, AudioEngine>,
    db: tauri::State<'_, crate::library::Database>,
    action: String,
    id: Option<String>,
    playing: Option<bool>,
    value: Option<f64>,
) -> Result<(), String> {
    if window.label() != "main" { return Err("Main window only".into()); }
    let command = match action.as_str() {
        "configure" => {
            let path = id.as_deref().and_then(|id| resolve(&db,id));
            Command::Configure { id, path, playing: playing.unwrap_or(false) }
        }
        "seek" => Command::Seek { id: id.ok_or("Missing recording ID")?, position: value.filter(|v| v.is_finite()).ok_or("Invalid seek")? },
        "restart" => {let id=id.ok_or("Missing recording ID")?;let path=resolve(&db,&id);Command::Restart {id,path}},
        "output"=>Command::Output(id.unwrap_or_default()),
        "effects"=>Command::Effects(value.unwrap_or_default() as u8),
        "volume" => Command::Volume(value.filter(|v| v.is_finite()).ok_or("Invalid volume")?.clamp(0.0, 1.0) as f32),
        _ => return Err("Invalid audio transport command".into()),
    };
    engine.sender.send(command).map_err(|_| "Audio worker unavailable".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn seek_range_is_bounded() {
        assert_eq!(clamp_position(-5.0, 90.0), 0.0);
        assert_eq!(clamp_position(200.0, 90.0), 90.0);
        assert_eq!(clamp_position(f64::NAN, 90.0), 0.0);
    }
}
