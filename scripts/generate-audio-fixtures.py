"""Generate a few seconds of digital silence, without any music or external data."""
from pathlib import Path
from fractions import Fraction
import numpy as np
import soundfile as sf
import av

root = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "audio"
root.mkdir(parents=True, exist_ok=True)
rate = 48_000
samples = np.zeros((rate * 8, 2), dtype=np.float32)
for name, fmt, subtype in [
    ("silent.mp3", "MP3", "MPEG_LAYER_III"),
    ("silent.flac", "FLAC", "PCM_16"),
    ("silent.ogg", "OGG", "VORBIS"),
    ("silent.opus", "OGG", "OPUS"),
]:
    sf.write(root / name, samples, rate, format=fmt, subtype=subtype)
for name, fmt, codec in [
    ("silent.m4a", "mp4", "aac"),
    ("silent.aac", "adts", "aac"),
    ("silent.webm", "webm", "libopus"),
]:
    with av.open(str(root / name), "w", format=fmt) as out:
        stream = out.add_stream(codec, rate=rate)
        stream.layout = "stereo"
        stream.bit_rate = 96000
        for offset in range(0, len(samples), 1024):
            chunk = np.zeros((2, min(1024, len(samples)-offset)), dtype=np.float32)
            frame = av.AudioFrame.from_ndarray(chunk, format="fltp", layout="stereo")
            frame.sample_rate = rate
            frame.pts = offset
            frame.time_base = Fraction(1,rate)
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)
