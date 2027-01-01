use opus_decoder::{OpusDecoder, OpusMultistreamDecoder};
use rodio::{source::SeekError, Source};
use std::{fs::File, path::Path, time::Duration};
use symphonia::core::{
    codecs::CODEC_TYPE_OPUS,
    formats::{FormatOptions, FormatReader, SeekMode, SeekTo},
    io::{MediaSourceStream, MediaSourceStreamOptions},
    meta::MetadataOptions,
    probe::Hint,
    units::{Time, TimeBase},
};

const RATE: u32 = 48_000;
enum Codec {
    Single(OpusDecoder),
    Multi(OpusMultistreamDecoder),
}
impl Codec {
    fn reset(&mut self) {
        match self { Self::Single(d) => d.reset(), Self::Multi(d) => d.reset() }
    }
    fn decode(&mut self, data: &[u8], pcm: &mut [f32]) -> Result<usize, String> {
        match self {
            Self::Single(d) => d.decode_float(data, pcm, false),
            Self::Multi(d) => d.decode_float(data, pcm, false),
        }.map_err(|e| e.to_string())
    }
}

/// Bounded PCM buffering for Ogg Opus and Matroska/WebM Opus. Audio still goes
/// through the same Rodio sink and CPAL output as every other codec.
pub struct OpusSource {
    format: Box<dyn FormatReader>,
    decoder: Codec,
    track_id: u32,
    channels: u16,
    time_base: TimeBase,
    duration: Option<Duration>,
    pcm: Vec<f32>,
    start: usize,
    end: usize,
    skip_to: Option<f64>,
    gain: f32,
    initial_skip: usize,
    initial_skip_remaining: usize,
}

impl OpusSource {
    pub fn open(path: &Path) -> Result<Self, String> {
        let file = File::open(path).map_err(|e| e.to_string())?;
        let mss = MediaSourceStream::new(Box::new(file), MediaSourceStreamOptions::default());
        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|s|s.to_str()) { hint.with_extension(ext); }
        let probed = symphonia::default::get_probe().format(
            &hint, mss,
            &FormatOptions { enable_gapless: true, ..Default::default() },
            &MetadataOptions::default(),
        ).map_err(|e|e.to_string())?;
        let format = probed.format;
        let track = format.tracks().iter().find(|t|t.codec_params.codec == CODEC_TYPE_OPUS).ok_or("No Opus track")?;
        let params = &track.codec_params;
        let header = params.extra_data.as_deref().filter(|h|h.len()>=19 && &h[..8]==b"OpusHead").ok_or("Missing Opus header")?;
        let channels = header[9] as u16;
        if !(1..=8).contains(&channels) {return Err("Unsupported Opus channel count".into())}
        let gain_db = i16::from_le_bytes([header[16],header[17]]) as f32 / 256.0;
        let decoder = match header[18] {
            0 if channels<=2 => Codec::Single(OpusDecoder::new(RATE,channels as usize).map_err(|e|e.to_string())?),
            1 if header.len()>=21+channels as usize => Codec::Multi(OpusMultistreamDecoder::new(
                RATE,channels as usize,header[19] as usize,header[20] as usize,&header[21..21+channels as usize],
            ).map_err(|e|e.to_string())?),
            _=>return Err("Unsupported Opus channel mapping".into()),
        };
        let time_base = params.time_base.unwrap_or(TimeBase::new(1,RATE));
        let duration = params.n_frames.map(|frames| {
            let t=time_base.calc_time(frames);
            Duration::from_secs(t.seconds)+Duration::from_secs_f64(t.frac)
        });
        let track_id=track.id;
        // Ogg's gapless demuxer provides per-packet trim values; Matroska may
        // leave initial codec delay in the header instead.
        let initial_skip=if params.delay.is_none(){u16::from_le_bytes([header[10],header[11]]) as usize}else{0};
        Ok(Self {
            format,decoder,track_id,channels,time_base,duration,
            pcm:vec![0.0;OpusDecoder::MAX_FRAME_SIZE_48K*channels as usize],
            start:0,end:0,skip_to:None,gain:10f32.powf(gain_db/20.0),initial_skip,initial_skip_remaining:initial_skip,
        })
    }
    fn fill(&mut self) -> Result<bool,String> {
        let channels=self.channels as usize;
        loop {
            let packet=match self.format.next_packet(){
                Ok(packet)=>packet,
                Err(symphonia::core::errors::Error::IoError(e)) if e.kind()==std::io::ErrorKind::UnexpectedEof=>return Ok(false),
                Err(e)=>return Err(e.to_string()),
            };
            if packet.track_id()!=self.track_id{continue}
            let decoded=self.decoder.decode(packet.data.as_ref(),&mut self.pcm)?;
            let leading=(packet.trim_start() as usize).min(decoded);
            let trailing=(packet.trim_end() as usize).min(decoded-leading);
            let mut first=leading;
            let end=decoded-trailing;
            let pending=self.initial_skip_remaining.min(end.saturating_sub(first));
            first+=pending;self.initial_skip_remaining-=pending;
            if let Some(target)=self.skip_to {
                let time=self.time_base.calc_time(packet.ts());
                let start=time.seconds as f64+time.frac;
                let skip=((target-start).max(0.0)*RATE as f64).round() as usize;
                first=first.max(skip.min(end));
                if first<end{self.skip_to=None}
            }
            if first>=end{continue}
            self.start=first*channels;
            self.end=end*channels;
            return Ok(true);
        }
    }
}
impl Iterator for OpusSource {
    type Item=f32;
    fn next(&mut self)->Option<f32>{
        if self.start>=self.end && !self.fill().ok()?{return None}
        let sample=(self.pcm[self.start]*self.gain).clamp(-1.0,1.0);
        self.start+=1;
        Some(sample)
    }
}
impl Source for OpusSource {
    fn current_span_len(&self)->Option<usize>{None}
    fn channels(&self)->u16{self.channels}
    fn sample_rate(&self)->u32{RATE}
    fn total_duration(&self)->Option<Duration>{self.duration}
    fn try_seek(&mut self,pos:Duration)->Result<(),SeekError>{
        let target=pos.as_secs_f64();
        let preroll=(target-0.12).max(0.0);
        self.format.seek(SeekMode::Accurate,SeekTo::Time{time:Time::from(preroll),track_id:Some(self.track_id)})
            .map_err(|e|SeekError::Other(Box::new(std::io::Error::other(e.to_string()))))?;
        self.decoder.reset();
        self.start=0;self.end=0;
        self.initial_skip_remaining=if preroll==0.0{self.initial_skip}else{0};
        self.skip_to=Some(target);
        Ok(())
    }
}
