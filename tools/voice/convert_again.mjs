// Puts clips the app already has through post.py again, keeping their names.
//   node convert_again.mjs <app dir> --sounds                every letter sound
//   node convert_again.mjs <app dir> --only-file lines.txt   the lines in that file
//   node convert_again.mjs <app dir> --all                   every English clip
//   ... [--dry-run]                                          says what would change
//
// What it is for: a change to post.py that should reach clips already made.
// gen.mjs only ever makes a clip that is missing, so `--convert-only` alone
// does nothing after a post.py change unless POST is bumped — and bumping
// POST renames all 4,000-odd clips and rewrites voice/index.js, which drops
// the Indonesian lines record_id.mjs put there. This writes the same file
// names, touches nothing but the MP3s it is asked for, and never reads or
// writes index.js or files.js, so the Indonesian clips cannot be disturbed.
// Phones get the new sound from the service worker: **bump VERSION in sw.js**
// afterwards (it fetches every clip with `cache: 'reload'`, so a clip with
// the same name is still fetched again).
//
// A clip is only touched when its name can be built again from its line the
// way gen.mjs builds it — proof that it is one of gen.mjs's English clips.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { toMp3 } from './mp3.mjs';
import { readWav } from './wav.mjs';

const HERE = new URL('./', import.meta.url);
const WAVS = new URL('.wav-cache/', HERE);          // Chatterbox's own takes
const FINAL = new URL('.wav-final/', HERE);         // what post.py made of them
const POST = 'kids-125-v3';                         // must match gen.mjs
const SOUND_SPEED = 0.75;
const VOICES = ['chatterbox-lively', 'chatterbox-calm'];

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const APP = process.argv[2] && !process.argv[2].startsWith('--') ? new URL(process.argv[2].replace(/\/?$/, '/'), 'file://' + process.cwd() + '/') : null;
const DRY = process.argv.includes('--dry-run');
const WHICH = process.argv.includes('--sounds') ? 'sounds' : process.argv.includes('--all') ? 'all' : 'file';
const ONLY = arg('only-file', '');
if (!APP || (WHICH === 'file' && !ONLY)) {
  console.error('usage: node convert_again.mjs <app dir> (--sounds | --all | --only-file lines.txt) [--dry-run]');
  process.exit(1);
}

const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const spoken = (t) => t.replace(/<[^>]+>/g, '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const phrases = JSON.parse(fs.readFileSync(new URL('phrases.json', HERE), 'utf8'));
const OUT = new URL('voice/', APP);

// Every line the app plays, and the clip it plays (voice/index.js).
const V = {};
new Function('window', fs.readFileSync(new URL('index.js', OUT), 'utf8'))(V);
const VOICE = (V.AF && V.AF.VOICE) || {};
const lines = Object.entries(VOICE.clips || {});
for (const [tpl, by] of Object.entries(VOICE.named || {})) {
  for (const [name, f] of Object.entries(by)) lines.push([tpl.split('{name}').join(name), f, tpl]);
}

const wanted = WHICH === 'file'
  ? new Set(fs.readFileSync(ONLY, 'utf8').split('\n').map(l => l.trim()).filter(Boolean))
  : null;

const jobs = [];
let foreign = 0, missing = 0;
for (const [text, clip, tpl] of lines) {
  const kind = phrases[tpl || text] === 'sound' ? 'sound' : 'say';
  if (WHICH === 'sounds' && kind !== 'sound') continue;
  if (wanted && !wanted.has(tpl || text)) continue;
  // The name of a take, as gen.mjs makes it: sha1("<voice>|<speed>|<line>"),
  // over the line as it is written — only the text post.py is handed has its
  // curly quotes straightened.
  let raw = null;
  for (const voice of VOICES) {
    for (const speed of [SOUND_SPEED, 1]) {
      const f = sha(`${voice}|${speed}|${text}`);
      if (sha(`${f}|${POST}`) === clip) raw = f;
    }
  }
  if (!raw) { foreign++; continue; }                // an Indonesian clip, or made another way: left alone
  // A blend is built from the letters' own takes, not read out (post.py).
  const bits = text.split(' … ');
  const parts = kind === 'sound' && bits.length > 1 && bits.every(b => phrases[b] === 'sound')
    ? bits.map(b => new URL(sha(`${VOICES[0]}|${SOUND_SPEED}|${b}`) + '.wav', WAVS))
    : null;
  const have = (parts || [new URL(raw + '.wav', WAVS)]).every(u => fs.existsSync(u));
  if (!have) { missing++; continue; }               // no take kept for it: nothing to make again
  jobs.push({ text: spoken(text), kind, clip, in: new URL(raw + '.wav', WAVS).pathname,
    out: new URL(clip + '.wav', FINAL).pathname, parts: parts && parts.map(u => u.pathname) });
}
console.log(`${lines.length} lines in voice/index.js; ${jobs.length} to put through post.py again`
  + ` (${foreign} not gen.mjs's, ${missing} with no take kept)`);
if (!jobs.length) process.exit(0);

// What post.py made of them last time, so the change can be reported.
const before = new Map(jobs.map(j => [j.clip, fs.existsSync(j.out) ? fs.readFileSync(j.out) : null]));
const tmp = DRY ? new URL('.again/', HERE) : FINAL;
if (DRY) fs.mkdirSync(tmp, { recursive: true });
const list = new URL('.again.json', HERE);
fs.writeFileSync(list, JSON.stringify(jobs.map(j => Object.assign({}, j,
  { out: DRY ? new URL(j.clip + '.wav', tmp).pathname : j.out }))));
const py = spawnSync(new URL('.venv/bin/python', HERE).pathname, [new URL('post.py', HERE).pathname, list.pathname],
  { stdio: ['ignore', 'inherit', 'inherit'] });
if (py.status !== 0) { console.error('post.py failed'); process.exit(1); }

/* Every clip asked for is written again, not only the ones post.py now
   makes differently: the MP3 encoder gives the same bytes for the same
   sound, so a clip that has not changed is written back as it was (git
   sees nothing), and no clip can be left behind with an older sound than
   .wav-final has. */
let changed = 0, same = 0;
for (const j of jobs) {
  const made = fs.readFileSync(new URL(j.clip + '.wav', tmp).pathname);
  const was = before.get(j.clip);
  if (was && was.equals(made)) same++;
  else {
    changed++;
    if (changed <= 40) console.log(`  ${j.clip}  ${j.text.slice(0, 60)}`);
  }
  if (!DRY) {
    const w = readWav(new URL(j.clip + '.wav', FINAL).pathname);
    fs.writeFileSync(new URL(j.clip + '.mp3', OUT), toMp3(w.samples, w.rate, 64));
  }
}
if (changed > 40) console.log(`  … and ${changed - 40} more`);
console.log(DRY
  ? `dry run: ${changed} clips would change, ${same} would stay the same (nothing written)`
  : `${changed} clips written again, ${same} unchanged. Now bump VERSION in sw.js.`);
