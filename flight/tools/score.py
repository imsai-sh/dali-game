"""Render two original seamless miniatures and two ambience stems.
Requires ffmpeg and the Salamander Grand Piano samples (see credits).
"""

import random, math, subprocess, functools
from pathlib import Path
import numpy as np
import scipy.signal as sig
import soundfile as sf

out = Path("public/sound")
out.mkdir(exist_ok=True)
cache = Path(".cache/city")
cache.mkdir(exist_ok=True, parents=True)
rate = 32000
g = np.random.default_rng(2305)
r = random.Random(19)


def new(seconds):
    return np.zeros((round(rate * seconds), 2), np.float32)


def clock(seconds):
    return np.arange(int(rate * seconds), dtype=np.float32) / rate


def put(target, sound, sec, amp, pan=0):
    k = round(sec * rate) % len(target)
    if sound.ndim == 1:
        sound = sound[:, None]
    v = sound * amp * np.sqrt(np.array([[1 - pan, 1 + pan]], np.float32))
    m = min(len(target) - k, len(v))
    target[k : k + m] += v[:m]
    target[: len(v) - m] += v[m:]


def smooth(x, f, kind="lowpass", order=2):
    return sig.sosfilt(
        sig.butter(order, f, kind, fs=rate, output="sos"), x, axis=0
    ).astype("float32")


def reverb(sound, length, amount):
    t = clock(length)
    for i in range(2):
        ir = smooth(
            g.standard_normal(len(t), dtype="float32") * np.exp(-t * 5 / length), 3700
        )
        ir[: int(rate * 0.062)] = 0
        ir /= np.linalg.norm(ir)
        trail = sig.oaconvolve(sound[:, i], ir)
        sound[:, i] += trail[: len(sound)] * amount
        sound[: len(ir) - 1, i] += trail[len(sound) :] * amount


def save(name, sound, vol):
    sound = smooth(sound, 48, "highpass")
    sound = np.tanh(
        sound * min(0.88 / np.max(abs(sound)), vol / np.sqrt((sound**2).mean()))
    )
    print(
        name,
        len(sound) / rate,
        "rms",
        np.sqrt((sound**2).mean()),
        "peak",
        abs(sound).max(),
        flush=True,
    )
    subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "f32le",
            "-ar",
            str(rate),
            "-ac",
            "2",
            "-i",
            "-",
            "-codec:a",
            "libmp3lame",
            "-b:a",
            "128k",
            "-y",
            str(out / (name + ".mp3")),
        ],
        input=sound.astype("<f4").tobytes(),
        check=True,
    )


@functools.lru_cache(None)
def key(n):
    base = round(n / 3) * 3
    name = ["C", "Ds", "Fs", "A"][base % 12 // 3] + str(base // 12 - 1) + ".mp3"
    fn = cache / name
    if not fn.exists():
        subprocess.run(
            [
                "curl",
                "-fsSL",
                "--retry",
                "2",
                "https://tonejs.github.io/audio/salamander/" + name,
                "-o",
                str(fn),
            ],
            check=True,
        )
    raw, sr = sf.read(fn, dtype="float32")
    raw = raw[: 7 * sr]
    length = round(len(raw) * rate / sr * 2 ** ((base - n) / 12))
    v = sig.resample(raw, length)
    v = smooth(v, 1950 + max(0, n - 60) * 36)
    v = v / (np.sqrt(np.mean(v[:rate] ** 2)) + 0.00005)
    return v


def phrase(bpm, chords, notes, name, shift, harp=False):
    beat = 60 / bpm
    seconds = len(chords) * 4 * beat
    music = new(seconds)

    def play(n, time, dur, amp, pan):
        n += shift
        t = beat * time + r.uniform(-0.021, 0.021)
        v = key(n)
        x = np.arange(len(v), dtype="float32") / rate
        env = (1 - np.exp(-x * 130)) * np.exp(-np.maximum(x - dur * beat, 0) * 3.6)
        put(music, v * env[:, None], t, amp * r.uniform(0.86, 1.08), pan)

    for j, ch in enumerate(chords):
        bar = 4 * j
        play(ch[0], bar, 4.08, 0.55, -0.24)
        mov = j // 8
        pattern = [(1, 0.84), (2, 1.47), (3, 2.03), (2, 3.32)]
        if mov == 1:
            pattern = [(1, 0.57), (2, 1.21), (3, 1.89), (4, 2.57), (3, 3.41)]
        if mov == 2:
            pattern = [(1, 0.75), (2, 1.46), (3, 2.12), (4, 2.8), (2, 3.5)]
        if mov == 3 or j < 2:
            pattern = [(1, 0.82), (2, 1.68), (3, 2.53)]
        if j == len(chords) - 1:
            pattern = [(1, 0.17), (2, 0.31)]
        for i, off in pattern:
            play(
                ch[i],
                bar + off,
                3.8 - off,
                0.28 if i < 3 else 0.215,
                r.uniform(-0.32, 0.05),
            )
        # Very soft stereo string harmonic swells between the piano phrases.
        for n in ch[1:4]:
            t = clock(beat * 6)
            f = 440 * 2 ** ((n + shift - 69) / 12)
            env = np.sin(np.pi * t / (6 * beat)) ** 2
            for side in [-0.67, 0.67]:
                phase = t * (f * math.tau) * (1 + 0.0014 * side) + 0.09 * np.sin(t * 26)
                v = np.sin(phase) + 0.23 * np.sin(phase * 2) + 0.096 * np.sin(phase * 3)
                put(
                    music,
                    v * env,
                    bar * beat - 0.3,
                    0.083 if mov in [1, 2] else 0.048,
                    side,
                )
        for off, n, dur in notes[j]:
            play(n, bar + off, dur, 0.66 if dur >= 0.83 else 0.49, 0.16)
            if harp and j >= 5:
                t = clock(2.78)
                ph = t * (math.tau * 440 * 2 ** ((n + shift - 69) / 12))
                env = (1 - np.exp(-t * 43)) * np.exp(-t * 2.8)
                put(
                    music,
                    (
                        np.sin(ph * 2)
                        + 0.24 * np.sin(ph * 4.002)
                        + 0.102 * np.sin(ph * 6.01)
                    )
                    * env,
                    (bar + off) * beat + 0.035,
                    0.34,
                    -0.41,
                )
    reverb(music, 3.85, 0.52)
    save(name, music, 0.103)


# Scale degrees are voiced explicitly to avoid a metronomic chord loop.
C = [36, 43, 52, 59, 62]
G = [31, 43, 50, 57, 59]
Am = [33, 45, 52, 55, 60]
Em = [40, 47, 55, 59, 62]
F = [29, 41, 48, 57, 60]
Dm = [38, 45, 53, 60, 64]
F9 = [41, 48, 55, 57, 60]
CG = [43, 48, 52, 60, 64]


def line(s):
    out = []
    for bar in s.split("|"):
        notes = []
        for p in bar.split():
            t, n, d = p.split(",")
            notes.append((float(t), int(n), float(d)))
        out.append(notes)
    return out


a = line(
    "0,67,2 2.5,69,.47 3,72,.91|0,71,1.45 1.5,67,2|.45,64,1.1 1.5,67,.9 3,69,1|0,67,2.6|.5,64,1 1.5,62,.6 2,60,1.91|0,62,1.6 2,64,1 3,67,1|0,69,1.8 2.5,67,.5 3,64,.9|.2,62,2.8"
)
b = line(
    "0,72,1.65 1.85,74,.57 2.5,76,1.47|.1,74,1.4 1.62,71,.78 2.5,67,1.5|0,69,2 2,72,.91 3,76,.83|0,79,2.6 3,76,.87|0,74,1.32 1.5,72,.47 2,69,1.78|0,67,1.5 2,64,1.4|0,62,.86 1,64,.8 2,67,1.4|0,62,2.1 3,67,.65"
)
c = line(
    "0,69,1.8 2,67,1.57|.4,72,2.8|.3,71,.72 1,69,.87 2,67,.85 3,64,.9|0,67,2.73|.5,60,.7 1.5,62,.45 2,64,1.68|0,67,1.55 2,69,1.73|0,67,1.8 2,62,1.78|.09,64,2.44"
)
d = line(
    "0,76,2.21 2.7,74,.48 3.2,72,.78|0,69,1.62 1.6,67,1.86|.43,64,.78 1.5,67,1.2 3,72,.9|0,71,1.52 2,67,1.96|0,69,2.38 2.78,72,1.08|0,67,1.63 2,64,1.55|0,62,2.35 3,67,.8|0,60,2.67"
)
A = [C, G, Am, Em, F9, CG, Dm, G]
B = [F9, Em, Am, C, Dm, CG, F9, G]
D = [F9, C, G, Am, F9, Dm, G, C]
E = [Am, F9, C, G, Dm, Am, G, C]
phrase(68, A + B + D + A[:-1] + [C], a + b + c + a[:-1] + [[(0, 60, 3)]], "street", 2)
phrase(59, E + D + B + E, d + c + b + d, "water", -3, True)
# Location-dependent stereo beds. Loop boundaries have overlapping tails.
for lake in [False, True]:
    v = new(47)
    t = clock(47)
    for k in [0, 1]:
        wash = smooth(
            g.standard_normal(len(t)),
            [260 if lake else 420, 3400 if lake else 2600],
            "bandpass",
        )
        v[:, k] = wash * (0.093 + 0.041 * np.sin(t * math.tau * (2 + k) / 47))
    for j in range(31 if lake else 11):
        t = clock(r.uniform(1.8, 4.5))
        surf = smooth(
            g.standard_normal(len(t)), [160 if lake else 620, 4800], "bandpass"
        )
        env = np.sin(math.pi * t / t[-1]) ** 2 * np.exp(-t * 0.52)
        put(
            v,
            surf * env,
            r.uniform(0, 47),
            r.uniform(0.34, 0.71) if lake else 0.21,
            r.uniform(-0.88, 0.88),
        )
    if not lake:
        for j in range(10):
            s = r.uniform(0, 47)
            f = r.uniform(1810, 3040)
            pan = r.uniform(-0.88, 0.88)
            for a in range(r.randint(2, 5)):
                t = clock(r.uniform(0.071, 0.223))
                freq = f * (
                    0.89 + 0.16 * np.sin(3.78 * t / t[-1]) + 0.032 * np.sin(t * 94)
                )
                chirp = (
                    np.sin(np.cumsum(freq) * math.tau / rate)
                    * np.sin(t / t[-1] * math.pi) ** 2
                )
                put(v, chirp, s, r.uniform(0.095, 0.226), pan)
                f *= r.uniform(0.87, 1.12)
                s += t[-1] + r.uniform(0.036, 0.173)
        reverb(v, 1.1, 0.22)
    # Smooth the seam of the underlying noise without fading the whole bed.
    v[:480] *= np.linspace(0, 1, 480)[:, None]
    v[-480:] *= np.linspace(1, 0, 480)[:, None]
    save("ripples" if lake else "garden", v, 0.048)
