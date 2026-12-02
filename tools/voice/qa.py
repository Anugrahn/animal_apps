"""Checks every recording says what it should, and nothing else.

    .venv/bin/python qa.py [--only "Roar!,Yay!"] [--only-file redo.txt] [--limit 50] [--out qa.json]

For each line in animal-friends-v2/voice/index.js (and each name line for
the ready-made friends) it:
  * transcribes the clip with Whisper (openai/whisper-base.en, on this
    computer; downloaded once, ~300 MB),
  * compares the words with the line (a share of words that match, 0-1),
  * looks at the sound itself: far too long for its words (a mumble or a
    growl tacked on), clipping, very quiet takes,
  * looks at the end of the clip: something left hanging after a pause
    (`tail`) and voice inside a sound that is breath only (`voice`).
Short lines go first: they are the ones the voice garbles most.
Writes qa.json (every clip) and prints the worst ones. Letter sounds
("ssss", "tuh") are not transcribed — Whisper cannot read them — but the
`tail` and `voice` checks do read them, and they are the checks that catch
a gasp or a mumble stuck to a letter.
Nothing is sent anywhere.
"""
import argparse, difflib, json, os, re, sys
import numpy as np
import librosa

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, '..', '..', 'animal-friends-v2')
VOICE = os.path.join(APP, 'voice')

ap = argparse.ArgumentParser()
ap.add_argument('--only', default='')
ap.add_argument('--only-file', default='', help='only the lines in this file, one a line ({name} lines: every name)')
ap.add_argument('--limit', type=int, default=0)
ap.add_argument('--out', default=os.path.join(HERE, 'qa.json'))
ap.add_argument('--model', default='openai/whisper-base.en')
ap.add_argument('--max-words', type=int, default=0, help='only lines this short (a quick first pass)')
ap.add_argument('--resume', action='store_true', help='keep what --out already holds and check the rest')
args = ap.parse_args()

src = open(os.path.join(VOICE, 'index.js'), encoding='utf8').read()
body = src[src.index('.VOICE =') + len('.VOICE ='):]
data = json.loads(body[:body.rindex('}') + 1])
phrases = json.load(open(os.path.join(HERE, 'phrases.json'), encoding='utf8'))

jobs = []                     # (text as spoken, file id, kind)
for text, fid in data['clips'].items():
    jobs.append((text, fid, phrases.get(text, 'say')))
for tpl, by in data.get('named', {}).items():
    for name, fid in by.items():
        jobs.append((tpl.replace('{name}', name), fid, 'say'))
if args.only:
    want = set(t.strip() for t in args.only.split(','))
    jobs = [j for j in jobs if j[0] in want]
if args.only_file:
    lines = [l.strip() for l in open(args.only_file, encoding='utf8') if l.strip()]
    plain = set(l for l in lines if '{name}' not in l)
    tpls = [l.split('{name}', 1) for l in lines if '{name}' in l]
    jobs = [j for j in jobs if j[0] in plain or any(j[0].startswith(a) and j[0].endswith(b) for a, b in tpls)]
if args.limit:
    jobs = jobs[:args.limit]

from asrcheck import words, match      # (the same forgiving comparison gen_cb.py uses)

print(f'loading {args.model} …', file=sys.stderr)
from transformers import pipeline
asr = pipeline('automatic-speech-recognition', model=args.model, device='cpu')

# short lines first: they are the ones Chatterbox garbles most ("Cool!" -> "Koogle")
jobs.sort(key=lambda j: len(words(j[0])))
if args.max_words:
    jobs = [j for j in jobs if len(words(j[0])) <= args.max_words]

def plausible_max(text):
    return max(0.6, len(text) / 14.0) * 2.4 + 0.8      # (gen_cb.py's limit for a take)


SR = 16000
HOP = 160                                   # 10 ms
# post.py's letter sounds made of breath alone: no voice belongs in them.
BREATH = {'ssss', 'ffff', 'shhh', 'chh', 'thh', 'ks'}


def sounds(y):
    """The stretches of sound in a clip (40 ms or more, within 35 dB of the
    loudest), as (first frame, last frame, loudest frame)."""
    rms = librosa.feature.rms(y=y, frame_length=400, hop_length=HOP)[0]
    if not len(rms) or rms.max() <= 0:
        return []
    on = rms > rms.max() * 10 ** (-35 / 20)
    out, i = [], 0
    while i < len(on):
        if not on[i]:
            i += 1
            continue
        k = i
        while k < len(on) and on[k]:
            k += 1
        if k - i >= 4:
            out.append((i, k, float(rms[i:k].max())))
        i = k
    return out


def band(y, lo, hi):
    if len(y) < 64:
        return 0.0
    S = np.abs(np.fft.rfft(y))
    f = np.fft.rfftfreq(len(y), 1 / SR)
    return float(S[(f >= lo) & (f < hi)].sum())


def trailing(y):
    """What a clip ends with, after a pause: (the pause, how long the last
    sound lasts, how far below the loudest sound it is in dB, whether it
    looks like a word — long enough and with a vowel in it). A quiet hiss
    or gasp hanging after a pause is either something the voice added or a
    word's own ending that a pause has cut adrift ("under the bo … x")."""
    isl = sounds(y)
    if len(isl) < 2:
        return None
    a, b, peak = isl[-1]
    loud = max(p for _, _, p in isl)
    seg = y[a * HOP:b * HOP]
    word = len(seg) >= SR * 0.18 and band(seg, 0, 1200) > band(seg, 3000, SR // 2)
    return (round((a - isl[-2][1]) * HOP / SR, 2), round(len(seg) / SR, 2),
            round(20 * np.log10(peak / loud + 1e-9), 1), word)


def voice_in(y):
    """The longest run of voice in a clip, in seconds: loud frames with
    more energy below 1.5 kHz than above 3 kHz (a vowel, a hum), which is
    what a hallucinated "haa" beside a letter sound looks like."""
    S = np.abs(librosa.stft(y, n_fft=512, hop_length=HOP))
    f = librosa.fft_frequencies(sr=SR, n_fft=512)
    rms = librosa.feature.rms(S=S, frame_length=512)[0]
    if not len(rms) or rms.max() <= 0:
        return 0.0
    v = (S[f < 1500].sum(axis=0) > S[f > 3000].sum(axis=0)) & (rms > rms.max() * 10 ** (-10 / 20))
    best = run = 0
    for x in v:
        run = run + 1 if x else 0
        best = max(best, run)
    return round(best * HOP / SR, 2)

out = []
if args.resume and os.path.exists(args.out):
    out = json.load(open(args.out))
    seen = set((r['text'], r['file']) for r in out)
    jobs = [j for j in jobs if (j[0], j[1]) not in seen]
    print(f'resuming: {len(out)} done, {len(jobs)} to go', file=sys.stderr)
B = 16
for start in range(0, len(jobs), B):
    batch = []
    for text, fid, kind in jobs[start:start + B]:
        path = os.path.join(VOICE, fid + '.mp3')
        if not os.path.exists(path):
            continue
        y, sr = librosa.load(path, sr=16000, mono=True)
        batch.append((text, fid, kind, y))
    said = [b for b in batch if b[2] != 'sound']
    heard = asr([{'raw': b[3], 'sampling_rate': 16000} for b in said], batch_size=B) if said else []
    heard = {b[1]: h['text'].strip() for b, h in zip(said, heard)}
    for text, fid, kind, y in batch:
        dur = len(y) / 16000
        peak = float(np.max(np.abs(y))) if len(y) else 0.0
        rms = librosa.feature.rms(y=y, frame_length=400, hop_length=160)[0]
        loud = rms > max(0.02, 0.18 * (rms.max() if len(rms) else 0))
        idx = np.nonzero(loud)[0]
        t0 = (idx[0] * 160 / 16000) if len(idx) else 0.0
        t1 = (idx[-1] * 160 / 16000) if len(idx) else 0.0
        rec = {'text': text, 'file': fid, 'kind': kind, 'dur': round(dur, 2), 'peak': round(peak, 3), 'speech': round(t1 - t0, 2)}
        flags = []
        if kind != 'sound':
            h = heard.get(fid, '')
            score, extra = match(text, h)
            rec.update({'heard': h, 'score': round(score, 2), 'extra': extra})
            n = len(words(text))
            if score < (0.8 if n > 2 else 0.99): flags.append('words')
            if extra > (1 if n > 5 else 0): flags.append('extra')
            # post.py slows takes down for small children, so allow for that (x1.6)
            if t1 - t0 > plausible_max(text) * 1.6: flags.append('long')
        # Something left hanging at the end, and voice inside a breath sound.
        # (A blend is built from the letters' own takes with pauses on
        # purpose, so its pauses are not a fault: post.py put them there.)
        t = trailing(y)
        rec['tail'] = list(t) if t else None
        if kind == 'sound' and ' … ' not in text:
            if t and t[0] >= 0.05: flags.append('tail')          # a letter sound is one sound (post.py SAID_ONCE)
            rec['voice'] = voice_in(y)
            if text in BREATH and rec['voice'] >= 0.12: flags.append('voice')
        elif t and t[0] >= 0.25 and t[2] <= -6 and 0.06 <= t[1] <= 0.7 and not t[3]:
            flags.append('tail')
        if peak > 0.99: flags.append('clip')
        if peak < 0.1: flags.append('quiet')
        rec['flags'] = flags
        out.append(rec)
    print(f'{min(start + B, len(jobs))}/{len(jobs)}', file=sys.stderr, flush=True)
    json.dump(out, open(args.out, 'w'), indent=1)

json.dump(out, open(args.out, 'w'), indent=1)
bad = [r for r in out if r['flags']]
bad.sort(key=lambda r: (r.get('score', 1), -len(r['flags'])))
print(f'{len(out)} clips checked, {len(bad)} flagged')
for r in bad[:80]:
    end = ''
    if 'tail' in r['flags']:
        g, s, db, _ = r['tail']
        end = f"  tail {s}s, {db} dB, after a {g}s pause"
    if 'voice' in r['flags']:
        end += f"  voice {r['voice']}s"
    print(f"{','.join(r['flags']):14} {r.get('score', '-')!s:5} {r['text'][:60]!r:64} heard {r.get('heard', '')[:60]!r}{end}")
