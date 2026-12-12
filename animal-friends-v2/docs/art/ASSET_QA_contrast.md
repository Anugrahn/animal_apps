# Asset QA — can a child actually SEE the picture?

Companion to `ASSET_NEEDS_world-objects.md` and `ASSET_NEEDS_learning-pictures.md`.
Same style lock, same way of working. Those two files are about pictures that are
**missing** or **the wrong thing**. This one is about pictures that are **there and
correct but hard to see**, and about which of them are weak *in themselves* rather
than only weak against the grass behind them.

Measured 2026-12-02 on branch `party-naura`. Nothing in the app was changed.

## How it was measured, and what the numbers cannot tell you

Every `.webp` in `art/` (531 files) was decoded in a real browser and measured:

- **Flatness** — how much of the painted area sits inside one ±15° band of hue, and
  how wide its lightness spread is (L\* 10th to 90th percentile). A picture that is
  one hue with a 15-point lightness spread has no internal detail for a child to read;
  all its meaning is in the outline.
- **Its own edge** — the share of silhouette pixels that are dark (L\* < 42, a drawn
  outline) or bright (L\* > 82, a rim light). A picture with neither relies entirely on
  whatever is behind it.
- **Edge contrast on the real screen** — each picture was composited over
  `art/bg-meadow.jpg`, `bg-abc.jpg` and `bg-play.jpg` as the app lays them out
  (`cover`, 390 × 844), and for every silhouette pixel the colour difference (ΔE76)
  was taken against the background 4 px further out. The table below quotes the
  **mean edge ΔE**, lowest of the three backgrounds. The same test was run against
  the white answer card (`#fff`, `.opt-face` in `engines/engines.css`).
- **Silhouette** — each candidate was rendered as a black shape at 82 px and looked at
  by eye. There is no number for "a child recognises this"; the montages are in
  `/private/tmp/.../qa/sil1.png` (not kept) and the verdicts below are mine.
- **Size on screen** — measured live at 390 × 844 by opening real lessons.

**The honest limit:** ΔE is a colour-difference number, not a four-year-old. It says
"these two colours are close", which is why the measurement finds the greens the owner
complained about. It does not know that a coiled snake with two black eyes reads
instantly even at low edge contrast, or that a cream egg on a cream card is lost even
though its outline is technically 22 points away. Every entry below was looked at
before it was ranked. Treat the numbers as the reason a picture got looked at, and the
eye as the reason it is on the list.

### How big a picture actually is, at 390 px wide

| Where | Rendered size |
|---|---|
| big prompt in a lesson / sort question | 137–144 px |
| memory card face | 107 px |
| answer card picture (inside a 174 px card) | 82 px |
| step cards in an "order" game | 53–82 px |
| thing to count in Maths | 61 px |
| item in a sort basket | 44–60 px |
| bubble in a pop game | **29 px** |
| thing in the maze | **23–26 px** |

A weak picture is survivable at 144 px and hopeless at 26 px. Six of the pictures
below are used in pop and maze games.

## Headline counts

| | |
|---|---|
| files in `art/` | 538 (531 paintings + 7 background photos), 11.1 MB |
| paintings in `art/pic/` | 302, 4.5 MB |
| paintings a child can actually reach | 307, used 1,835 times across `content/*.js` |
| **unreachable in this edition** | **78 files, 1.26 MB** (all 78 are in the `sw.js` precache, so every install downloads them) |
| teach the wrong subject | 12 (5 already known, 7 new — see Part 1) |
| lose their edge on grass (mean edge ΔE < 46) | 61 |
| lose their edge on the white answer card (ΔE < 32) | 18 |
| worth redrawing | 18, ranked in Part 2 |

## Part 1 — pictures that teach the WRONG THING

A picture a child cannot see is a nuisance. A picture of the wrong thing teaches the
wrong word, so these come first whatever their contrast.

Already recorded, confirmed again here:

| File | Taught as | What is wrong |
|---|---|---|
| `pic/leg` | leg (`bank`, `phonics`), **and "knee"** (`phonics.js:250`, silent k) | painted as a foot; 0.128 away from `pic/foot` on a 16 × 16 signature — the two really are one picture. Two words now ride on it, not one. |
| `world/flowers` | flower, 14 uses | two leafy bushes on grass |
| `world/house` | house, 14 uses, **and "farm"** (`english.js:173`) | cottage with garden, path and flowers |
| `world/rock` | rock, 7 uses | stone with grass tufts |
| `world/flag` | flag, 1 use | flag on a grass mound |
| `world/palm` | palm tree, **and "a forest"** (`life.js:285`, "What do monkeys need?") | one palm on a sand island with rocks |

New, found by pairing every word in `content/*.js` with the picture the word puts on
screen (287 pairs checked):

| File | Taught as | What is wrong |
|---|---|---|
| `pic/act-touch` | **"ini"** (`bahasa.js:451`, a word to trace) and 👆 "Touch it" (`life.js:155`) | it is a green **thumbs-up**. "Ini" means *this* and needs a pointing finger. |
| `pic/act-jump` | 🤸 "Jump ten times" (`life.js:95`), "Run and play" (`life.js:163`) | it is a **yellow star with a face**. Nothing in it says jumping. |
| `pic/act-walkaway` | **"goodbye" / "bye"** (English Stage 1, 9 uses) | a green dino seen from the side; reads as an animal, not as someone leaving. |
| `pic/act-handup` | **"aku"** (`bahasa.js:472`) and 🙋 "Ask for a turn" (`life.js:50`) | a green **paw**, raised. "Aku" means *me*. |
| `pic/act-stophand` | 🖐️ "Keep away" (`life.js:155`) | a brown **animal paw print**, where 🖐️ is a hand — and `pic/hand` is an orange human hand, so the app has two different "hands". |
| `pic/broom` | **"mop"** (`phonics.js:80`, short o) | a broom. The word is mop. (Cheaper fix: change the word — `pop`, `hop` and `top` are all short-o words with paintings.) |
| `pic/act-wave`, `pic/act-thanks`, `pic/act-talk` | hello (8), thank you, "Talk about it" | each is a whole **animal** (puppy, cat, rabbit) rather than the gesture. Not wrong enough to redraw; listed so the set is not mistaken for consistent. |

One more inconsistency worth knowing before any of these are repainted:
`ASSET_NEEDS_learning-pictures.md` asks for new hands "same warm orange skin as the
waving and clapping hands you made". **There are no orange hands in the act- set.**
`act-clap`, `act-grab`, `act-handup`, `act-touch`, `act-scrub`, `act-hit` are all the
**green dino's paws**; `act-stophand` is a **brown paw**; only the body-part pictures
(`hand`, `arm`, `foot`, `leg`) are orange. Pick one skin and say which in the prompt.

## Part 2 — the ranked redraw list

Ranked by how much it matters: a picture a child must identify to answer, times how
often it appears, times how badly it fails. `u=` is uses in `content/*.js`;
`grass` and `card` are mean edge ΔE (higher is better; below ~40 the outline starts to
disappear, below ~25 it is gone).

| # | File | u | grass | card | Why it is on the list |
|---|---|---|---|---|---|
| 1 | `pic/leg` | 3 | 43 | 58 | **Wrong subject** (a foot), and two words ride on it. Flat too: 99% one hue, 25-point lightness spread, no outline. Repainting it also lets the `ALIKE` guard in `core/icons.js` go. |
| 2 | `world/flowers` | 14 | **34** | 81 | **Wrong subject** (a bush) and the second-worst edge on grass of any picture a child sees. Highest-use defect in the app. |
| 3 | `world/house` | 14 | 63 | 76 | **Wrong subject** (scenery with a garden), 7 subjects use it, and it also stands in for "farm". |
| 4 | `pic/cloud` | 10 | 71 | **19** | **Disappears on the answer card** — pale blue-white, no rim, lowest card contrast of any well-used picture. Great on grass, invisible on the card it already sits on. |
| 5 | `pic/glass-of-milk` | 18 | 60 | **22** | Same trap, more uses: cream milk in a clear glass on a white card. |
| 6 | `pic/egg` | 9 | 53 | **23** | Cream on cream, 25-point lightness spread. On a card it is a faint oval. |
| 7 | `pic/act-walkaway` | 9 | 50 | 71 | **Wrong subject** for "goodbye", a core English Stage 1 answer card. |
| 8 | `world/rock` | 7 | 48 | 57 | **Wrong subject** (grass tufts), faint own edge (0.07), 33-point spread. |
| 9 | `pic/wind` | 12 | 81 | **29** | Abstract swirls: **fails the silhouette test** outright, and is pale on a card. 12 uses across English, Feelings and Discover. |
| 10 | `pic/eye` | 7 | 51 | **14** | Lowest card contrast measured. The white of the eye is the card; only the pupil survives. |
| 11 | `pic/tooth` | 5 | 54 | **15** | Cream on white, 15-point lightness spread — the flattest picture in the set. |
| 12 | `pic/act-touch` | 2 | 37 | 77 | **Wrong subject** (a thumbs-up for "ini"), green, and only 53% of its own box. |
| 13 | `pic/act-jump` | 2 | **32** | 74 | **Wrong subject** (a star), worst edge on grass of any used picture, 9 loose pieces, fills 42% of its box. |
| 14 | `pic/green-leaves` | 4 | 43 | 83 | The only one of the six greens that is weak **on its own merits**: 67% one hue, 27-point spread, almost no rim (0.09), three loose leaves. |
| 15 | `pic/soap` | 7 | 68 | **22** | Pale pink on white; a Healthy-Me word a child has to pick. |
| 16 | `pic/foot` | 12 | 44 | 55 | Correct subject, weak picture: a one-hue paddle, no ankle. Redraw with the leg so the pair reads as two different things. |
| 17 | `pic/rabbit` | 4 | 51 | **22** | Cream rabbit on a white card. (`pic/rabbit-running`, 1 use, ΔE 20, same fix.) |
| 18 | `pic/sheet-of-paper` | 3 | 48 | **17** | Pale cream, 15-point spread; also `pic/plastic-shopping-bag` (2 uses, ΔE 12 — the single worst) and `pic/goal-net` (1 use, ΔE 23). |

Below the line, worth doing if sheets are cheap: `world/flag` and `world/palm`
(both scenery, 1 use each, already specified in `ASSET_NEEDS_world-objects.md`),
`pic/broom` (or change the word), `pic/act-handup`, `pic/act-stophand`,
`pic/newspaper`, `pic/snowman`.

## Part 3 — what NOT to redraw

The card being added behind learning pictures fixes these; they are good toy renders
that only fail against grass. Spending image generations on them would be waste:

| File | u | grass | Why it survives |
|---|---|---|---|
| `pic/snake` | 5 | 35 | The picture the owner named. Low edge contrast on grass, yes — but a clear coiled silhouette, two black eyes, a cream belly and a bright rim light. On any card it reads at ΔE 73. **The card is the fix.** |
| `pic/turtle` | 5 | 41 | Brown shell against a green body; 45-point lightness spread. |
| `pic/caterpillar` | 5 | 44 | Strong dark rim (0.42) and clear segments. |
| `pic/broccoli` | 2 | 40 | 51-point spread, dark stalk. One caution: its **silhouette is nearly the tree's** — do not let a round offer "broccoli" and "tree" together. |
| `pic/green-plant` | 1 | 46 | Decent dark rim (0.25), 46-point spread. |

Also leave alone: the whole `face-*` set (31 faces). They are weak by every number —
at a 16 × 16 signature, `face-scared`, `face-surprised`, `face-worried` and `face-zip`
are the same yellow ball — but the expression *is* the lesson, and a child reads
expression, not shape. The real risk there is **size, not art**: in the pop game
(`feelings/fp1`) a face renders at **29 px**, where no expression is legible. That is a
layout fix, not a repaint.

## Part 4 — the white-card trap (read before the card lands)

The answer card has always been `background: #fff` (`.opt-face`), and the new card
behind prompt pictures will be pale too. 18 pictures a child sees lose their edge on
it, and they are a completely different 18 from the greens that lose their edge on
grass. Fixing one background by hand would break the other.

The way out is not "make the pictures darker" but **give every picture its own edge**,
which the good ones already have: `pic/cat`, `pic/apple`, `pic/frying-pan-with-an-egg`
all carry a dark accent of their own (eyes, a stem, a handle) and a deeper-toned rim on
the shadow side. They read at ΔE 55–85 on *both* grass and card. That is the one
instruction to add to the style lock, and it is in the prompt below.

Full list of pictures that lose their edge on a white card (mean edge ΔE):
`plastic-shopping-bag` 12 · `eye` 14 · `tooth` 15 · `act-talk` 17 · `sheet-of-paper` 17
· `cloud` 20 · `rabbit-running` 20 · `soap` 22 · `glass-of-milk` 22 · `rabbit` 22 ·
`goal-net` 23 · `egg` 23 · `newspaper` 23 · `car-park-sign` 24 · `job-astronaut` 26 ·
`wind` 29 · `bath` 29 · `football` 31.

## Part 5 — the files nothing can reach

The earlier audit put this near 63 files / 1.1 MB and could not prove it. It is
**settled now: 78 files, 1.26 MB**, and every one of them is in the `sw.js` precache,
so each install downloads 1.26 MB it will never show.

Every runtime-built path was expanded before a file was called dead: the friend sprites
(`char/<species>-<pose>` from `SPECIES` × `POSES` in `core/art.js`), the game-kind icons
(`game/<T[type]>` in `Levels.kindIcon`), the island props (the `PROPS` lists in
`core/app.js:64`), `ui/stone-<state>` (`core/levels.js:197`), `ui/<BASKET[key]>`
(`engines/touch.js:30`), the party art map (`content/party.js:63`), and every
`EMOJI` value whose emoji actually appears in a content file.

| Where | Files | Size | What they are |
|---|---|---|---|
| `art/prop/` | 27 | 500K | island scenery from the mock-up sheets. Only 12 props are ever placed (`PROPS` in `core/app.js`); the blackboard, bus, paint pot, scroll, shelf, signpost, lamp, arch, bench, birdhouse, picnic, pond, can, balloon, guitar, maracas, maze, stage, tambourine, two tiles, two spare notes, abacus, gears, pond and tubes are not. |
| `art/ui/` | 23 | 276K | the character maker's tray (`tab-animal`, `tab-colour`, `tab-hat`, `tab-hold`, `tab-voice`, `tab-wear`, `tray`, `card-paw`, `card-star`, `star-btn`, `unlock`, `speech`, `thought`, `coin`) and the painted memory-card faces. Since 2026-12-12 the game uses exactly three of them — `mem-paw` for the back of every card, `mem-front` and `mem-front-glow` for the white front — and the rest (`mem-fish`, `mem-flower`, `mem-heart`, `mem-leaf`, `mem-moon`, `mem-star`, `mem-sun`) are no longer shipped; `mem-front-star` was deleted outright. |
| `art/pic/` | 17 | 247K | 15 are paintings whose emoji appears nowhere in `content/` (🦒 giraffe, 🥝 kiwi, 🍑 peach, 🍐 pear, 🫐 blueberry, 🌫 fog-cloud, ❓ question, 👧 job-girl, 💐 act-flowers, 🤲 act-please, 😐 face-calm, 💙 heart-blue, 🟠 ball-orange, 🕳 hole-in-the-ground, 🌧🏠 scene-bored). **These are finished art waiting for content, not junk** — a word list could pick them up tomorrow. Two are true orphans, in no map at all: `apple2` (0.085 from `apple`) and `dragonfruit`. |
| `art/world/` | 6 | 181K | `blocks`, `pond`, `signpost`, `tree`, `volcano`, `waterfall` — map scenery the party edition's home screen no longer draws. |
| `art/game/` + `art/subj/` + `art/party/` + `art/wear/` | 5 | 83K | `game/numbers`, `game/shapes` (no level type maps to them), `subj/treasure`, `party/party-treats`, `wear/glasses-blue`. |

**Edition caveat, not countable as dead:** the party edition has no character maker, and
`PRESETS` never gives a friend a hat, so the 16 `art/wear/` files the maker feeds
(`crown`, `cap`, `tophat`, `bow`, `explorer`, `glasses`, `sunglasses`, `heart-glasses`,
`scarf`, `bandana`, `bowtie`, `heart`, `apple`, `wand`, `gamepad`, `backpack`) are
code-referenced and unreachable **here**, but live on `main`. Leave them.

**What I could not settle:** nothing in the reachability count, but two judgements are
mine and not measured — whether a silhouette is recognisable (I looked; a parent may
disagree), and whether a word like "jam" → honey jar or "bug" → caterpillar is close
enough for a four-year-old. Those need the owner, not a script.

## The prompts to paste in ChatGPT

Paste the **Style lock** from `ASSET_PROMPTS.md` first, in a new chat, with the
reference images attached as that file describes. Then paste this **addendum**, which
is the whole point of this audit:

```
One more rule for every object in this chat.

Each object must read clearly on BOTH a white card and a photo of bright green
grass. So every object needs its own edge, built into the painting:
- a rim of a deeper tone of the object's own colour along the shadow side
  (bottom right), clearly darker than the middle of the object;
- at least one genuinely dark accent inside it — an eye, a stem, a handle, a
  dark band, a hole — so it is never one flat tone;
- pale objects (white, cream, pale blue) need the strongest version of this: a
  soft grey-blue outline the whole way round.

Still no ground shadow and no scenery under the object. The edge is painted into
the object, not cast onto a floor.

Reply "Ready".
```

**Do the sheet in `ASSET_NEEDS_world-objects.md` first** (leg, flower, house, rock,
flag, palm). It is already written and it covers five of the top ten above. Then these
three.

```
Sheet: actions, as the action and not as an animal.

6 objects, two rows of 3, in this order:

1. A pointing finger: one child's hand seen from the side, the index finger
   pointing forward at something, the other fingers curled. Warm orange skin.
   A POINTING finger, not a thumbs-up.
2. A child jumping: one child seen from the side in mid-air, both feet off the
   ground, arms up, knees bent, hair lifted. Obviously jumping.
3. A child waving goodbye: one child seen from behind and slightly to the side,
   walking away, one arm raised in a wave, looking back over the shoulder,
   smiling. It must say goodbye, not say animal.
4. A child with one hand up: one child from the chest up, one arm raised
   straight, the other down, a hopeful smile — the way a child asks for a turn.
5. A mop: one floor mop, a long wooden handle with a thick head of grey-white
   cotton strands. Not a broom, no bristles.
6. A child hiding: one child from the chest up with both hands covering their
   eyes, peeking between two fingers.

Every object floats with nothing underneath it: no ground, no shadow on the
floor, no scenery. Same slight front-top angle for all six, same size.
```

```
Sheet: pale things that must survive on a white card.

6 objects, two rows of 3, in this order:

1. A cloud: one soft white cloud, three rounded lobes, with a clear grey-blue
   outline all the way round and a cooler grey-blue underside.
2. An egg: one white chicken egg standing upright, with a soft grey-blue
   outline and a shaded underside, so it is not a flat cream oval.
3. A glass of milk: one short clear glass full of white milk, the glass drawn
   with a visible blue-grey rim and base, a bright highlight down one side.
4. The wind: one curved gust of air drawn as three bold blue swirling lines of
   different lengths, with a small white cloud puffing at one end. It must read
   as wind at the size of a thumbnail — bold lines, not wisps.
5. An eye: one friendly cartoon eye, a dark brown iris and black pupil, a white
   that is clearly outlined in grey-blue, one highlight, and eyelashes above.
6. A bar of soap: one pink bar of soap with a few white bubbles, the bar edged
   in a deeper pink so it is not lost on a pale background.

Every object floats with nothing underneath it: no ground, no shadow on the
floor, no scenery. Same slight front-top angle for all six, same size.
```

```
Sheet: more pale things, and leaves.

6 objects, two rows of 3, in this order:

1. A tooth: one friendly white molar with two roots, edged in grey-blue, with a
   shaded underside and a small highlight. Not a flat cream shape.
2. A rabbit: one cute cream rabbit sitting, facing the viewer, long ears up,
   pink inner ears, dark eyes and nose, and a soft grey-brown outline all the
   way round so it does not vanish on white.
3. A sheet of paper: one sheet of white paper seen at a slight angle with a
   curled corner, a few grey ruled lines, edged in grey-blue.
4. A shopping bag: one white plastic carrier bag with two loop handles, edged
   in grey-blue, with grey creases so it is not a blank shape.
5. A goal net: one small football goal, white posts and a white net, with a
   dark grey outline on the posts and dark net shadows, seen from the front.
6. Green leaves: two or three leaves joined on one short stem, deep green with a
   clearly darker green rim and a pale central vein, overlapping so they form
   one shape rather than three loose pieces.

Every object floats with nothing underneath it: no ground, no shadow on the
floor, no scenery. Same slight front-top angle for all six, same size.
```

### The cut table

`tools/art/cut.py` reads the table from a markdown file given as its third argument,
and only matches sheet names starting `need2-`. Keep these rows as they are:

| Sheet | Pos | Emoji | What it is | File | Areas |
|---|---|---|---|---|---|
| `need2-fix-actions-1.png` | 1 | 👆 | pointing finger | `act-touch` | life, literacy |
| `need2-fix-actions-1.png` | 2 | 🤸 | a child jumping | `act-jump` | life |
| `need2-fix-actions-1.png` | 3 | 🚶 | a child waving goodbye | `act-walkaway` | literacy, life |
| `need2-fix-actions-1.png` | 4 | 🙋 | a child with one hand up | `act-handup` | life, literacy |
| `need2-fix-actions-1.png` | 5 | 🧹 | a mop | `mop` | literacy |
| `need2-fix-actions-1.png` | 6 | 🙈 | a child hiding | `act-hide` | life |
| `need2-fix-pale-1.png` | 1 | ☁ | cloud | `cloud` | bank, life, literacy, play, stem |
| `need2-fix-pale-1.png` | 2 | 🥚 | egg | `egg` | bank, life, literacy, stem |
| `need2-fix-pale-1.png` | 3 | 🥛 | glass of milk | `glass-of-milk` | bank, life, literacy |
| `need2-fix-pale-1.png` | 4 | 🌬 | wind | `wind` | life, literacy, stem |
| `need2-fix-pale-1.png` | 5 | 👁 | eye | `eye` | bank, literacy, stem |
| `need2-fix-pale-1.png` | 6 | 🧼 | soap | `soap` | life, play |
| `need2-fix-pale-2.png` | 1 | 🦷 | tooth | `tooth` | bank, life, literacy |
| `need2-fix-pale-2.png` | 2 | 🐰 | rabbit | `rabbit` | bank, play, stem |
| `need2-fix-pale-2.png` | 3 | 📄 | sheet of paper | `sheet-of-paper` | life |
| `need2-fix-pale-2.png` | 4 | 🛍 | plastic shopping bag | `plastic-shopping-bag` | life |
| `need2-fix-pale-2.png` | 5 | 🥅 | goal net | `goal-net` | literacy |
| `need2-fix-pale-2.png` | 6 | 🍃 | green leaves | `green-leaves` | bank, literacy, stem |

## After the sheets come back

1. Save each sheet (transparent PNG) in `interface/assets/sheets/`.
2. Cut it:
   `python3 tools/art/cut.py <sheets dir> animal-friends-v2/art/pic animal-friends-v2/docs/art/ASSET_QA_contrast.md`
   — or ask Claude to cut it, which also checks each piece by eye.
3. The replacements (`cloud`, `egg`, `glass-of-milk`, `wind`, `eye`, `soap`, `tooth`,
   `rabbit`, `sheet-of-paper`, `plastic-shopping-bag`, `goal-net`, `green-leaves`,
   `act-touch`, `act-jump`, `act-walkaway`, `act-handup`, `act-hide`) keep their own
   filenames, so `core/icons.js` needs no change for them. Two new entries are needed:
   ```js
   '🧹': 'pic/mop',          // was pic/broom; broom keeps its own word
   ```
   and, once `pic/leg` is repainted from the world-objects sheet, delete the
   `ALIKE` entry (`core/icons.js`, its comment says so).
4. Add `art/pic/mop.webp` to the precache list in `sw.js` and bump the
   service-worker version as usual. While you are in there, consider dropping the 78
   unreachable files from the precache list (Part 5): 1.26 MB off every install.
5. Re-run the edge test before calling it done: composite each new picture over
   `art/bg-meadow.jpg` and over `#fff` and check the mean edge ΔE is above 45 on both.
   The strong pictures already in the app (`cat`, `apple`, `frying-pan-with-an-egg`)
   sit at 55–85 on both; that is the bar.
