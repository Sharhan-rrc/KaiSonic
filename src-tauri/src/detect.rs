use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use rusqlite::{Connection, OptionalExtension};
use std::{
    path::Path,
    sync::{
        atomic::{AtomicU8, Ordering::SeqCst},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

type Result<T> = std::result::Result<T, String>;
const RATE: usize = 4096;
const N: usize = 256;
const HOP: usize = 128;
const LIMIT: usize = 600;
static JOB: AtomicU8 = AtomicU8::new(0);
struct Guard;
impl Drop for Guard {
    fn drop(&mut self) {
        JOB.store(0, SeqCst)
    }
}
fn check() -> Result<()> {
    if JOB.load(SeqCst) == 2 {
        Err("Detection cancelled.".into())
    } else {
        Ok(())
    }
}

// Each 32 ms step stores the strongest spectral peaks in 32 Hz bands.
struct Spectrum {
    hann: [f32; N],
    roots: [(f32, f32); N],
}
impl Spectrum {
    fn new() -> Self {
        let roots =
            std::array::from_fn(|i| (std::f32::consts::TAU * i as f32 / N as f32).sin_cos());
        Self {
            hann: roots.map(|(_, c)| 0.5 - 0.5 * c),
            roots,
        }
    }
    fn peaks(&self, x: &[f32]) -> u64 {
        let mut a = [(0., 0.); N];
        for i in 0..N {
            a[(i as u8).reverse_bits() as usize] = (x[i] * self.hann[i], 0.);
        }
        let mut len = 2;
        while len <= N {
            for chunk in a.chunks_exact_mut(len) {
                for i in 0..len / 2 {
                    let (s, c) = self.roots[i * N / len];
                    let (r, j) = chunk[i + len / 2];
                    let (u, v) = (r * c - j * s, r * s + j * c);
                    let (p, q) = chunk[i];
                    chunk[i] = (p + u, q + v);
                    chunk[i + len / 2] = (p - u, q - v);
                }
            }
            len *= 2;
        }
        let power: [f32; 128] = std::array::from_fn(|i| a[i].0 * a[i].0 + a[i].1 * a[i].1);
        let mut mask = 0;
        let mut floor = 0.00001;
        for _ in 0..5 {
            let mut best = floor;
            let mut bit = 0;
            for i in 5..127 {
                let b = 1u64 << (i / 2);
                if mask & b == 0
                    && power[i] > best
                    && power[i] >= power[i - 1]
                    && power[i] > power[i + 1]
                {
                    best = power[i];
                    bit = b;
                }
            }
            if bit == 0 {
                break;
            }
            if mask == 0 {
                floor = best * 0.035;
            }
            mask |= bit;
        }
        mask
    }
}
fn fingerprint(
    samples: impl Iterator<Item = f32>,
    rate: usize,
    channels: usize,
    seconds: usize,
) -> Result<Vec<u64>> {
    if !(RATE..=384000).contains(&rate) || !(1..=32).contains(&channels) {
        return Err("Unsupported audio format.".into());
    }
    let fft = Spectrum::new();
    let mut frames = Vec::new();
    let mut buf = [0.; N];
    let (mut pos, mut phase, mut count, mut sum) = (0, 0, 0, 0.);
    for (i, v) in samples.take(rate * channels * seconds).enumerate() {
        sum += v;
        count += 1;
        if (i + 1) % channels != 0 {
            continue;
        }
        phase += RATE;
        if phase < rate {
            continue;
        }
        phase -= rate;
        buf[pos] = sum / count as f32;
        pos += 1;
        sum = 0.;
        count = 0;
        if pos == N {
            check()?;
            frames.push(fft.peaks(&buf));
            buf.copy_within(HOP.., 0);
            pos = N - HOP;
        }
    }
    Ok(frames)
}
fn file(path: &Path, seconds: usize) -> Result<Vec<u64>> {
    let source = crate::audio::open_decoder(path)?;
    let rate = source.sample_rate() as usize;
    let channels = source.channels() as usize;
    fingerprint(source, rate, channels, seconds)
}
fn validate(q: &[u64]) -> Result<()> {
    if q.len() < 47 {
        return Err("Choose a longer clip of at least 1.5 seconds.".into());
    }
    if q.iter().filter(|m| **m != 0).count() < 32
        || q.iter().fold(0u64, |a, b| a | b).count_ones() < 5
        || q.windows(2).filter(|p| p[0] != p[1]).count() < 5
    {
        return Err("Too little distinct sound. Try a clearer section.".into());
    }
    Ok(())
}
fn alignment(q: &[u64], song: &[u64]) -> Result<(f32, usize)> {
    let total: u32 = q.iter().map(|x| x.count_ones()).sum();
    let mut best = (0., 0);
    if song.len() < q.len() {
        return Ok(best);
    }
    let mut weight: u32 = song[..q.len()].iter().map(|x| x.count_ones()).sum();
    for (offset, segment) in song.windows(q.len()).enumerate() {
        if offset % 512 == 0 {
            check()?
        }
        if offset > 0 {
            weight = weight - song[offset - 1].count_ones() + segment.last().unwrap().count_ones()
        }
        let hits: u32 = segment
            .iter()
            .zip(q)
            .map(|(a, b)| (a & b).count_ones())
            .sum();
        let score = 2. * hits as f32 / (total + weight).max(1) as f32;
        if score > best.0 {
            best = (score, offset)
        }
    }
    Ok(best)
}

fn capture(mic: bool) -> Result<Vec<u64>> {
    let host = cpal::default_host();
    let device = if mic {
        host.default_input_device()
    } else {
        host.default_output_device()
    }
    .ok_or("No default audio device available.")?;
    let cfg = if mic {
        device.default_input_config()
    } else {
        device.default_output_config()
    }
    .map_err(|_| "Cannot read audio device settings.")?;
    let rate = cfg.sample_rate().0 as usize;
    let channels = cfg.channels() as usize;
    if !(RATE..=384000).contains(&rate) || channels == 0 {
        return Err("Unsupported capture format.".into());
    }
    let audio = Arc::new(Mutex::new(Vec::<f32>::with_capacity(rate * 8)));
    let failed = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let data = audio.clone();
    let error = failed.clone();
    macro_rules! stream {
        ($t:ty) => {
            device.build_input_stream(
                &cfg.config(),
                move |buf: &[$t], _| {
                    use cpal::Sample;
                    if let Ok(mut values) = data.lock() {
                        let remaining = rate * 8 - values.len();
                        for frame in buf.chunks_exact(channels).take(remaining) {
                            values.push(
                                frame.iter().map(|v| v.to_sample::<f32>()).sum::<f32>()
                                    / channels as f32,
                            );
                        }
                    }
                },
                move |_| error.store(true, SeqCst),
                None,
            )
        };
    }
    let stream = match cfg.sample_format() {
        cpal::SampleFormat::F32 => stream!(f32),
        cpal::SampleFormat::I16 => stream!(i16),
        cpal::SampleFormat::U16 => stream!(u16),
        cpal::SampleFormat::I32 => stream!(i32),
        _ => return Err("Unsupported device format. Choose a clip instead.".into()),
    }
    .map_err(|_| "Cannot open device. Check audio permissions and try again.")?;
    check()?;
    stream.play().map_err(|_| "Cannot start recording.")?;
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(8) {
        check()?;
        if failed.load(SeqCst) {
            return Err("Recording interrupted. Check your device.".into());
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    drop(stream);
    let samples = std::mem::take(&mut *audio.lock().map_err(|_| "Recording interrupted.")?);
    fingerprint(samples.into_iter(), rate, 1, 8)
}

fn compare(app: &AppHandle, mode: &str) -> Result<serde_json::Value> {
    let db = app.state::<crate::library::Database>();
    let ids = db.detect_ids()?;
    if ids.is_empty() {
        return Err("Import local music before trying Smart Detect.".into());
    }
    let root = &app.state::<crate::Session>().root;
    let test = crate::test_mode();
    check()?;
    let q = match mode {
        "file" => {
            let path = if test {
                root.join("detect-test.wav")
            } else {
                rfd::FileDialog::new()
                    .add_filter(
                        "Audio clip",
                        &[
                            "wav", "mp3", "flac", "ogg", "opus", "m4a", "aac", "aiff", "webm",
                        ],
                    )
                    .pick_file()
                    .ok_or("Detection cancelled.")?
            };
            check()?;
            file(&path, 12).map_err(|_| {
                check()
                    .err()
                    .unwrap_or("Can't read that clip. Try a different audio file.".into())
            })?
        }
        "mic" | "system" if !test && (mode == "mic" || cfg!(windows)) => capture(mode == "mic")?,
        _ => return Err("Capture unavailable on this device.".into()),
    };
    check()?;
    validate(&q)?;
    let cache = Connection::open(root.join("detect-v1.sqlite3"))
        .ok()
        .filter(|c| {
            let _ = c.busy_timeout(Duration::from_millis(100));
            c.execute_batch(
                "CREATE TABLE IF NOT EXISTS prints(id TEXT PRIMARY KEY, data BLOB NOT NULL)",
            )
            .is_ok()
        });
    let mut best = (0., String::new(), 0);
    let mut second = 0f32;
    let mut skipped = 0;
    let mut announced = Instant::now();
    for (i, id) in ids.iter().enumerate() {
        check()?;
        // Avoid flooding the WebView and screen readers on warm scans.
        if i == 0 || i + 1 == ids.len() || announced.elapsed() >= Duration::from_secs(1) {
            announced = Instant::now();
            let _ = app.emit_to(
                "main",
                "detect-progress",
                format!("Checking track {} of {}", i + 1, ids.len()),
            );
        }
        let Some(path) = db.playback_path(id) else {
            skipped += 1;
            continue;
        };
        let saved: Option<Vec<u8>> = cache.as_ref().and_then(|c| {
            c.query_row(
                "SELECT data FROM prints WHERE id=? AND length(data) BETWEEN 8 AND 153600 AND length(data)%8=0",
                [id],
                |r| r.get(0),
            )
            .optional()
            .ok()
            .flatten()
        });
        let song = if let Some(bytes) = saved {
            bytes
                .chunks_exact(8)
                .map(|b| u64::from_le_bytes(b.try_into().unwrap()))
                .collect()
        } else {
            let Ok(frames) = file(&path, LIMIT) else {
                check()?;
                skipped += 1;
                continue;
            };
            if let Some(c) = &cache {
                let bytes: Vec<u8> = frames.iter().flat_map(|m| m.to_le_bytes()).collect();
                let _ = c.execute(
                    "INSERT OR REPLACE INTO prints VALUES(?,?)",
                    rusqlite::params![id, bytes],
                );
            }
            frames
        };
        let (score, offset) = alignment(&q, &song)?;
        if score > best.0 {
            second = best.0;
            best = (score, id.clone(), offset)
        } else {
            second = second.max(score)
        }
    }
    check()?;
    if skipped == ids.len() {
        return Err("No readable recordings. Reconnect or import your music.".into());
    }
    let status = if best.0 < 0.58 {
        "none"
    } else if best.0 - second < 0.07 {
        "ambiguous"
    } else {
        "match"
    };
    Ok(
        serde_json::json!({"status":status,"id":if status=="match"{Some(best.1)}else{None},"seconds":best.2/32,"skipped":skipped}),
    )
}
#[tauri::command]
pub async fn identify(
    window: WebviewWindow,
    app: AppHandle,
    mode: String,
) -> Result<serde_json::Value> {
    if window.label() != "main"
        || !window.is_visible().unwrap_or(false)
        || window.is_minimized().unwrap_or(true)
    {
        return Err("Open Smart Detect in the main window.".into());
    }
    JOB.compare_exchange(0, 1, SeqCst, SeqCst)
        .map_err(|_| "Detection already in progress.")?;
    let guard = Guard;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        compare(&app, &mode)
    })
    .await
    .map_err(|_| "Detection interrupted.")?
}
#[tauri::command]
pub fn cancel_identify(window: WebviewWindow) {
    if window.label() == "main" {
        cancel()
    }
}
pub fn cancel() {
    let _ = JOB.compare_exchange(1, 2, SeqCst, SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;
    fn signal(rate: usize, start: f32, duration: f32, noise: f32, seed: usize) -> Vec<u64> {
        let mut state = 23u32;
        let samples = (0..(rate as f32 * duration) as usize).map(|i| {
            let t = start + i as f32 / rate as f32;
            let k = (t * 7.) as usize;
            let hz = 200 + ((k * k * 37 + seed * (k + 1) * 17) % 1450);
            state = state.wrapping_mul(1664525).wrapping_add(1013904223);
            (std::f32::consts::TAU * t * hz as f32).sin() * 0.5
                + noise * (state as f32 / u32::MAX as f32 - 0.5)
        });
        fingerprint(samples, rate, 1, 12).unwrap()
    }
    #[test]
    fn short_noisy_resampled_clip_matches_at_offset() {
        let song = signal(44100, 0., 9., 0., 11);
        let q = signal(16000, 3.137, 1.7, 0.35, 11);
        validate(&q).unwrap();
        let (score, offset) = alignment(&q, &song).unwrap();
        assert!(
            score >= 0.58 && offset.abs_diff(100) <= 1,
            "{score} at {offset}"
        );
        assert!(alignment(&q, &signal(44100, 0., 9., 0., 23)).unwrap().0 < 0.58);
    }
    #[test]
    fn silence_constant_sound_and_tiny_clips_are_rejected() {
        assert!(validate(&[0; 120]).is_err());
        assert!(validate(&[16; 120]).is_err());
        assert!(validate(&signal(16000, 0., 1., 0., 11)).is_err());
    }
}
