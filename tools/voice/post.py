"""Makes each take easy for a three-year-old to follow:
   .venv/bin/python post.py <jobs.json>
jobs.json: [{"in": raw wav, "out": wav to write, "text": line, "kind": "say" | "sound",
             "parts": [raw wav, ...] (a blend: one take per sound)}]
The numbers come from animal-friends-v2/docs/research/kids-audio.md (section 9).

* slower: each line is stretched in time (WSOLA, so the pitch stays the
  same) towards about 125 words a minute, never more than 60% longer, so
  the voice stays natural; then a breath between sentences, a pause at
  natural breaks and a beat before the last word. (The research says to
  stretch 35% at most, but these takes are so quick that 35% leaves half
  the lines above 150 words a minute. The real cure is calmer takes.)
* pure letter sounds: /t/ /p/ /k/ /h/ are the puff of air only (no "uh"),
  /b/ /d/ /g/ keep only a tiny "uh", and /s/ /m/ /a/ ... are held long
  enough to hear
* blends ("buh … uh … guh") are built from those sounds the way a
  teacher blends them: each sound on its own, a breath, then the sounds
  run together ("b · u · g ... buuug"), instead of read out by the voice
* clearer and even: low rumble removed, every line at the same loudness
  (-16 LUFS), loud peaks held down (-1 dBTP) without turning the whole
  line down, and a little quiet before and after so nothing is clipped
Each line's pace goes in .wav-final/rates.json; gen.mjs lists the lines
still faster than 150 words a minute in too-fast.txt, the takes worth
recording again.
"""
import json, os, re, sys
import numpy as np
import librosa, soundfile as sf
import pyloudnorm
from scipy.signal import butter, sosfilt, resample_poly
from scipy.ndimage import maximum_filter1d, minimum_filter1d, uniform_filter1d
from audiotsm import wsola
from audiotsm.io.array import ArrayReader, ArrayWriter

TARGET_WPM = 125
MAX_STRETCH = 1.6
SHORT_STRETCH = 1.15          # one or two words ("Yay!", "Find blue.")

SENTENCE_GAP = 0.65           # seconds between sentences
PHRASE_GAP = 0.30             # at a comma or other natural break (a gap of 150 ms or more)
LAST_WORD_GAP = 0.35          # before the last word, which is usually the one to learn
KEEP_GAP = 0.10               # gaps shorter than this are inside a phrase: left alone

LUFS = -16.0
PEAK_DBTP = -1.0

# Letter sounds (content/bank.js AF.PHONICS), by how they are made.
BURST = {'tuh', 'puh', 'kuh', 'huh'}   # no voice: just the puff of air
SHORT = {'buh', 'duh', 'guh'}           # can't be said without a tiny "uh": keep 120 ms
VOWEL = {'aaah', 'ih', 'eh', 'uh', 'awh'}
BREATH = {'ssss', 'ffff', 'shhh', 'chh', 'thh', 'ks'}   # breath only: no voice in them
HOLD = 0.9                    # /s/ /m/ ... held on their own (seconds)
HOLD_VOWEL = 0.65             # short vowels, held a little less so they stay short vowels
HOLD_APART = 0.45             # a blend, first time through: each held sound on its own...
APART_GAP = 0.3               # ...with this much quiet between the sounds
BLEND_GAP = 0.5               # then a breath
HOLD_IN_BLEND = 0.35          # then the sounds run together, each held this long
SAID_ONCE = 0.05              # quiet longer than this ends the sound (a letter sound has no pause in it)
VOICE_RUN = 0.06              # voice this long inside a breath sound is the voice's own invention
WORD_TAIL = 0.18              # a last word is at least this long, and has a vowel in it


def stretch(y, mult):
    if mult <= 1.01:
        return y
    r = ArrayReader(y[np.newaxis, :])
    w = ArrayWriter(channels=1)
    wsola(channels=1, speed=1 / mult, frame_length=1024, synthesis_hop=256).run(r, w)
    return w.data[0].astype(np.float32)


def fade(y, sr, a=0.01, b=0.02):
    y = y.copy()
    na, nb = min(len(y) // 2, int(sr * a)), min(len(y) // 2, int(sr * b))
    if na: y[:na] *= np.linspace(0, 1, na)
    if nb: y[-nb:] *= np.linspace(1, 0, nb)
    return y


def hold(y, sr, secs):
    """Holds a sound for `secs`: only the steady middle is stretched, so
    the start and end of the sound stay natural. A longer take is cut
    short (the sound is steady, so its end can go)."""
    if len(y) > sr * secs * 1.1:
        return y[:int(sr * secs)]
    if len(y) >= sr * secs:
        return y
    a, b = len(y) // 4, len(y) * 3 // 4
    mid = y[a:b]
    want = sr * secs - (len(y) - len(mid))
    return np.concatenate([y[:a], stretch(mid, min(5.0, want / max(1, len(mid)))), y[b:]])


def burst(y, sr):
    """/t/ /p/ /k/ /h/: the part before the voice starts (the "uh")."""
    _, voiced, _ = librosa.pyin(y, fmin=70, fmax=500, sr=sr, frame_length=1024, hop_length=128)
    on = np.flatnonzero(voiced)
    cut = on[0] * 128 if len(on) else int(sr * 0.15)
    cut = int(np.clip(cut, sr * 0.06, sr * 0.18))
    return fade(y[:cut], sr, 0.003, 0.015)


def sound_runs(y, sr):
    """The stretches of sound in a take, with a stop's own closure left
    inside one (quiet shorter than SAID_ONCE is part of the sound)."""
    runs = []
    for a, b in librosa.effects.split(y, top_db=35, frame_length=1024, hop_length=128):
        if runs and a - runs[-1][1] < sr * SAID_ONCE:
            runs[-1][1] = b
        else:
            runs.append([a, b])
    return runs


def once(y, sr):
    """A letter sound is said once. Chatterbox sometimes says it, stops, and
    then adds something of its own: another try, a word, a gasp. Keeps the
    first stretch long enough to be the sound and drops whatever follows."""
    runs = sound_runs(y, sr)
    if len(runs) < 2:
        return y
    for a, b in runs:
        if b - a >= sr * 0.12:
            return y[a:b]
    return y[runs[0][0]:runs[0][1]]


def breath(y, sr):
    """/s/ /f/ /sh/ are breath: there is no voice in them. Chatterbox cannot
    read "ssss", so it reaches for the letter's name instead and leaves a
    vowel beside the hiss — the loud "haa" a parent heard after the letter.
    Keeps the breath (more energy above 3 kHz than below 1.5 kHz) and cuts
    out any voice lasting VOICE_RUN or more."""
    hop = 128
    S = np.abs(librosa.stft(y, n_fft=1024, hop_length=hop))
    f = librosa.fft_frequencies(sr=sr, n_fft=1024)
    voiced = S[f > 3000].sum(axis=0) <= S[f < 1500].sum(axis=0)
    keep, last, i = [], 0, 0
    while i < len(voiced):
        if not voiced[i]:
            i += 1
            continue
        k = i
        while k < len(voiced) and voiced[k]:
            k += 1
        if (k - i) * hop >= sr * VOICE_RUN:
            keep.append(y[last:min(len(y), i * hop)])
            last = min(len(y), k * hop)
        i = k
    keep.append(y[last:])
    keep = [p for p in keep if len(p) >= int(sr * 0.02)]
    if not keep:
        return y
    out = keep[0]
    for p in keep[1:]:                      # join the breath over a 5 ms crossfade
        n = min(int(sr * 0.005), len(out), len(p))
        out = np.concatenate([out[:-n], out[-n:] * np.linspace(1, 0, n) + p[:n] * np.linspace(0, 1, n), p[n:]])
    return out


def letter(y, sr, text, held):
    """A pure letter sound from a take of e.g. "tuh" or "ssss"."""
    y, _ = librosa.effects.trim(y, top_db=40)
    y = once(y, sr)
    if text in BURST:
        return burst(y, sr)
    if text in SHORT:
        return fade(y[:int(sr * 0.12)], sr, 0.003, 0.03)
    if text in BREATH:
        y = breath(y, sr)
    return fade(hold(y, sr, min(held, HOLD_VOWEL) if text in VOWEL else held), sr)


def blend(parts, names, sr):
    """Each sound on its own, a breath, then the sounds run together."""
    quiet = lambda secs: np.zeros(int(sr * secs), np.float32)
    apart = [x for y, name in zip(parts, names) for x in (quiet(APART_GAP), letter(y, sr, name, HOLD_APART))][1:]
    return np.concatenate(apart + [quiet(BLEND_GAP), together(parts, names, sr)])


def together(parts, names, sr):
    """The sounds run together ("bbuuug"): held sounds overlap a little,
    and a stop gets the short silence it has in real speech."""
    out = np.zeros(0, np.float32)
    x = int(sr * 0.025)
    for y, name in zip(parts, names):
        s = letter(y, sr, name, HOLD_IN_BLEND)
        if not len(out):
            out = s
        elif name in BURST or name in SHORT:
            out = np.concatenate([out, np.zeros(int(sr * 0.05), np.float32), s])
        else:
            n = min(x, len(out), len(s))
            out = np.concatenate([out[:-n], out[-n:] * np.linspace(1, 0, n) + s[:n] * np.linspace(0, 1, n), s[n:]])
    return out


def is_word(y, sr):
    """Is this stretch of sound a word? A word lasts WORD_TAIL or more and
    has a vowel in it: more energy low down than high up."""
    if len(y) < sr * WORD_TAIL:
        return False
    S = np.abs(librosa.stft(y, n_fft=1024, hop_length=128))
    f = librosa.fft_frequencies(sr=sr, n_fft=1024)
    return bool(S[f < 1200].sum() > S[f > 3000].sum())


def breathe(y, sr, text):
    """Longer pauses: between sentences, at natural breaks and before the
    last word. Gaps inside a phrase are left as they are."""
    parts = librosa.effects.split(y, top_db=32, frame_length=1024, hop_length=128)
    if len(parts) < 2:
        return y
    gaps = [(parts[i][1], parts[i + 1][0]) for i in range(len(parts) - 1)]
    secs = [(b - a) / sr for a, b in gaps]
    want = [PHRASE_GAP if s >= 0.15 else 0 for s in secs]
    # The take's last quiet is often a stop's own closure, not a pause before
    # the last word: "box" is said "bo", a moment, "x". A pause put there
    # leaves the end of the word hanging on its own, a hiss after the line.
    # So the last gap only grows when what follows it is really a word.
    last_is_word = is_word(y[parts[-1][0]:parts[-1][1]], sr)
    if not last_is_word:
        want[-1] = 0
    elif secs[-1] >= KEEP_GAP:
        want[-1] = max(want[-1], LAST_WORD_GAP)
    sentences = len(re.findall(r'[.!?]["\')]*\s+\S', text))
    order = [i for i in sorted(range(len(gaps)), key=lambda i: -secs[i]) if last_is_word or i < len(gaps) - 1]
    for i in order[:sentences]:
        want[i] = SENTENCE_GAP
    out, last = [], 0
    for (a, b), s, w in zip(gaps, secs, want):
        out.append(y[last:a])
        if w > s:
            out.append(np.zeros(int((w - s) * sr), np.float32))
        last = a
    out.append(y[last:])
    return np.concatenate(out)


def loudness(y, sr):
    """-16 LUFS, then a limiter that holds peaks under -1 dBTP (measured
    on a 4x copy, so peaks between samples count too)."""
    m = pyloudnorm.Meter(sr)
    pad = np.concatenate([y, np.zeros(max(0, int(sr * 0.45) - len(y)), np.float32)])
    with np.errstate(divide='ignore'):
        lufs = m.integrated_loudness(pad)
    if np.isfinite(lufs):
        y = y * 10 ** ((LUFS - lufs) / 20)
    ceiling = 10 ** (PEAK_DBTP / 20)
    w = max(1, int(sr * 0.005))
    peak = maximum_filter1d(np.abs(resample_poly(y, 4, 1)), size=4 * w)[::4][:len(y)]
    gain = minimum_filter1d(np.minimum(1.0, ceiling / (peak + 1e-9)), size=w)
    y = y * uniform_filter1d(gain, size=w)
    tp = np.max(np.abs(resample_poly(y, 4, 1))) + 1e-9
    if tp > ceiling:
        y = y * (ceiling / tp)
    return y.astype(np.float32)


def process(job):
    sr = None
    if job.get('parts'):
        takes = []
        for f in job['parts']:
            t, sr = sf.read(f, dtype='float32')
            takes.append(t.mean(axis=1) if t.ndim > 1 else t)
        y, mult = blend(takes, job['text'].split(' … '), sr), 1.0
    else:
        y, sr = sf.read(job['in'], dtype='float32')
        if y.ndim > 1:
            y = y.mean(axis=1)
        y, _ = librosa.effects.trim(y, top_db=40)
        words = len(job['text'].split())
        if job['kind'] == 'sound':
            mult = 1.0
            y = letter(y, sr, job['text'], HOLD)
        else:
            secs = max(0.2, len(y) / sr)
            mult = SHORT_STRETCH if words <= 2 else min(MAX_STRETCH, max(1.0, (words / secs * 60) / TARGET_WPM))
            y = breathe(stretch(y, mult), sr, job['text'])
    y = sosfilt(butter(2, 100, 'highpass', fs=sr, output='sos'), y).astype(np.float32)
    y = loudness(y, sr)
    wpm = 0
    if job['kind'] != 'sound' and len(job['text'].split()) >= 3:
        wpm = len(job['text'].split()) / (len(y) / sr) * 60
    y = np.concatenate([np.zeros(int(sr * 0.08), np.float32), y, np.zeros(int(sr * 0.15), np.float32)])
    sf.write(job['out'], y, sr, subtype='PCM_16')
    return mult, wpm


jobs = json.load(open(sys.argv[1]))
done = [process(j) for j in jobs]
if done:
    path = os.path.join(os.path.dirname(jobs[0]['out']), 'rates.json')
    rates = json.load(open(path)) if os.path.exists(path) else {}
    rates.update({os.path.basename(j['out'])[:-4]: round(w) for (m, w), j in zip(done, jobs) if w})
    json.dump(rates, open(path, 'w'))
    wpm = [w for m, w in done if w]
    print(f'post: {len(done)} lines, stretched {np.mean([m for m, w in done]):.2f}x on average'
          + (f', median {np.median(wpm):.0f} words a minute' if wpm else ''), flush=True)
