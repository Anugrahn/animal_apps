/* ============================================================
   app.js — screen router and boot
   ------------------------------------------------------------
   Screens: pick -> home (islands) -> area -> map -> play.
   Modules never touch the router; they only ever receive a host
   element and an api object. That is what keeps them swappable.

   On top of v1 this adds what makes it feel like a learning
   platform rather than one game:
     * an island world for a home screen, one island per area
     * the Daily Journey — three picks across the curriculum
     * the Birthday Quest — the party edition's six-stop first run,
       which opens the rest of the app (content/party.js)
     * a grown-up area: progress, time limit, speech settings
     * a how-to-play walkthrough
   ============================================================ */
(function (AF) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const P = AF.Profile, Art = AF.Art, Audio = AF.Audio;

  let current = { module: null, level: null, index: -1, area: null };

  /* ---------- screen router ---------- */

  /* A screen change that waits for a little animation first. Only one
     can wait at a time, and going anywhere else cancels it, so a late
     timer never pulls the child back to a screen they have left. */
  let pending = 0;
  function showSoon(fn, ms) {
    clearTimeout(pending);
    pending = setTimeout(() => { pending = 0; fn(); }, ms);
  }

  function show(id) {
    clearTimeout(pending);
    // The screen being left lingers for a moment and fades back, while
    // the new one grows out of the spot that was touched (motion.css).
    document.querySelectorAll('.screen').forEach(s => {
      const was = s.classList.contains('active');
      s.classList.toggle('active', s.id === id);
      s.classList.remove('leaving');
      if (was && s.id !== id && AF.FX.motionOK()) {
        s.classList.add('leaving');
        setTimeout(() => s.classList.remove('leaving'), 250);
      }
    });
    const sc = $(id);
    if (sc) sc.querySelectorAll('.scroll').forEach(s => { s.scrollTop = 0; });
    fitSigns();

    // The world outside changes with where you are: the open meadow
    // at home, each island's own sky inside it, an island out at sea
    // for a level map. Bird song stops
    // inside a game so it never competes with the voice or the mic.
    const area = current.module ? current.module.area : current.area;
    document.body.dataset.area = area || '';
    document.body.dataset.scene = { home: 'home', journey: 'home', pick: 'calm', map: 'map', area: 'isles' }[id] || area || 'calm';
    // data-scene colours the world; data-screen lays the screen out.
    document.body.dataset.screen = { map: 'subject-map', play: 'game' }[id] || id;
    // each island brings its own painted things into the corners
    const PROPS = {
      literacy: ['abc-books', 'abc-train', 'abc-pencil'], stem: ['stem-microscope', 'stem-rocket', 'stem-telescope'],
      life: ['heart-bush', 'heart-swing', 'heart-butterfly'], play: ['play-xylophone', 'play-drum', 'play-note']
    };
    const set = (id === 'area' || id === 'map' || id === 'play') && PROPS[area];
    const host = $('props');
    if (host.dataset.k !== String(set && area)) {
      host.dataset.k = String(set && area);
      host.innerHTML = set ? set.map(n => `<img src="art/prop/${n}.webp" alt="" draggable="false">`).join('') : '';
      host.onclick = (e) => {
        const img = e.target.closest('img');
        if (!img) return;
        img.classList.remove('wiggle'); void img.offsetWidth; img.classList.add('wiggle');
        Audio.SFX.pop();
      };
    }
    Audio.ambience(id === 'home' || id === 'journey' || id === 'area' || id === 'map' || id === 'pick');
  }

  /* Sheets are dialogs: while one is open, everything behind it is out
     of reach (inert), focus moves into it and comes back to where it was
     when it closes, and Escape closes it if it has a way out ([data-esc]). */
  const openSheets = [];                      // [{ el, back }], newest last
  let lastBack = null;                        // where focus came from, for a sheet that opens as another closes
  function sheet(id, open) {
    const el = $(id);
    if (open === !el.hidden) return;
    el.hidden = !open;
    if (open) {
      const title = el.querySelector('h2');
      if (title) { title.id = title.id || id + '-title'; el.setAttribute('aria-labelledby', title.id); }
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      const from = document.activeElement;
      openSheets.push({ el, back: from && from !== document.body && !from.closest('.sheet[hidden]') ? from : lastBack });
    }
    const i = open ? -1 : openSheets.findIndex(s => s.el === el);
    const gone = i >= 0 ? openSheets.splice(i, 1)[0] : null;
    const top = openSheets.length ? openSheets[openSheets.length - 1].el : null;
    document.querySelectorAll('.screen, .sheet').forEach(x => { x.inert = !!top && x !== top; });
    // Focus goes back where it was, or to the same button if the screen was drawn again meanwhile.
    if (gone) lastBack = gone.back;
    if (gone && gone.back) setTimeout(() => {
      const b = gone.back, act = b.dataset && b.dataset.act;
      const again = document.contains(b) ? b : b.id ? $(b.id) : act ? document.querySelector(`.screen.active [data-act="${act}"]`) : null;
      if (again && (!top || top.contains(again))) again.focus({ preventScroll: true });
    }, 0);
    // (after the caller has filled the sheet in)
    if (open) setTimeout(() => {
      if (el.hidden || el.contains(document.activeElement)) return;
      const first = el.querySelector('button:not([disabled]), [href], summary, [tabindex]:not([tabindex="-1"])');
      if (first) first.focus({ preventScroll: true });
    }, 0);
  }
  document.addEventListener('keydown', (e) => {
    const top = openSheets.length && openSheets[openSheets.length - 1].el;
    const out = top && top.querySelector('[data-esc]');
    if (e.key === 'Escape' && out) { e.preventDefault(); out.click(); }
  });

  /* ============================================================
     1. character picker
     ============================================================ */

  function renderPick() {
    const host = $('pick-row');
    host.innerHTML = '';

    Art.PRESETS.forEach((preset, i) => {
      const spec = Art.normalise(preset);
      const btn = document.createElement('button');
      btn.className = 'pick-card';
      btn.style.setProperty('--i', i + 1);
      btn.innerHTML = `
        <span class="pick-art" data-art></span>
        <span class="pick-name">${spec.name}</span>
        <span class="pick-species">${spec.tag}</span>`;
      const art = btn.querySelector('[data-art]');
      Art.paint(art, spec);
      // the card's rim takes the friend's own colour (Art.paint works it out)
      btn.style.setProperty('--c', art.style.getPropertyValue('--c'));

      btn.addEventListener('click', () => {
        Audio.unlock();
        if (host.dataset.busy) return;
        host.dataset.busy = '1';
        Audio.SFX.pop();
        host.querySelectorAll('.pick-card').forEach(c => c.classList.remove('chosen'));
        btn.classList.add('chosen');
        Art.react(art, 'cheer');
        AF.FX.sparkleAt(btn, 16);
        meet(spec, 1300);
      });

      host.appendChild(btn);
    });
    delete host.dataset.busy;
  }

  /** The chosen friend says hello, then we go home. */
  function meet(spec, wait) {
    P.chooseCharacter(spec);
    Audio.say(`Hi! I am ${spec.name}. Let's play!`);
    showSoon(() => {
      // a party guest goes straight to the Birthday Quest: the how-to-play
      // slides can wait until the world is open
      if (questOn()) { openQuest(); return; }
      renderHome();
      show('home');
      if (!P.seenTutorial) openTutorial();
    }, wait);
  }

  /* ============================================================
     2. home
     ============================================================ */

  /** The level a child should play next in a module. */
  function nextIn(mod) {
    if (mod.soon) return null;
    const i = AF.Levels.nextIndex(mod.id, mod.levels);
    const lv = mod.levels[i];
    return lv && !lv.soon ? { mod: mod, level: lv, index: i } : null;
  }

  /* Today's Study, the way Wink plans a child's day (Danbi FAQ):
       * Monday to Friday, two of the four core subjects each day, in
         turn, so every subject comes round every other day;
       * a lesson left over from the day before comes back first, up
         to four lessons in all;
       * at the weekend nothing new: two lessons already played come
         back for review, the least sure first;
       * and one game from the extras (habits, feelings, science,
         games, stories, songs) to finish, a different area each day.
     Fixed for the day once made. */
  function todayPicks() {
    const t = P.today();
    if (!t.picks) {
      // counted in local days, like the day itself
      const d = new Date();
      const day = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
      const weekend = d.getDay() === 0 || d.getDay() === 6;
      // (`core` is each subject's place in the rotation: Phonics and Math one day, English and Bahasa the next)
      const core = AF.registry.filter(m => m.core && !m.soon).sort((a, b) => a.core - b.core);
      const picks = [];
      const has = (m) => picks.some(p => p.m === m.id);
      const add = (n, kind) => { if (n && !has(n.mod)) picks.push({ m: n.mod.id, l: n.level.id, kind: kind }); };

      if (!weekend) {
        // yesterday's lesson not done yet comes first (still the next one in its subject)
        const last = P.get().lastPlan;
        ((last && last.picks) || []).forEach(p => {
          const mod = AF.module(p.m);
          if (mod && mod.core && p.kind !== 'review' && P.stars(p.m, p.l) === 0 && picks.length < 2) add(nextIn(mod), 'new');
        });
        // two subjects a day, in turn
        const pair = day % 2;
        const order = core.slice(pair * 2).concat(core.slice(0, pair * 2));
        // (a subject carried over that is also today's counts as today's)
        let fresh = 0;
        for (const m of order) {
          if (fresh >= 2 || picks.length >= 4) break;
          if (has(m)) { fresh++; continue; }
          const n = nextIn(m);
          if (n) { add(n, 'new'); fresh++; }
        }
      } else {
        // the weekend: review what is least sure (fewest stars, then most slips)
        const played = [];
        core.forEach(m => m.levels.forEach((l, i) => {
          const s = P.stars(m.id, l.id);
          const r = P.result(m.id, l.id);
          if (s > 0 && !l.review) played.push({ mod: m, level: l, index: i, s: s, miss: r && r.n ? r.mistakes / r.n : 0 });
        }));
        played.sort((a, b) => a.s - b.s || b.miss - a.miss);
        played.forEach(x => { if (picks.length < 2 && !has(x.mod)) add(x, 'review'); });
        // nothing played yet: the first lessons, so the weekend is not empty
        core.forEach(m => { if (picks.length < 2) add(nextIn(m), 'new'); });
      }

      // one extra, from a different area each day
      const extras = AF.registry.filter(m => !m.core && !m.soon);
      for (let k = 0; k < extras.length; k++) {
        const n = nextIn(extras[(day + k) % extras.length]);
        if (n) { add(n, 'fun'); break; }
      }
      t.picks = picks;
      P.save();
    }
    return t.picks.map(p => {
      const mod = AF.module(p.m);
      const index = mod ? mod.levels.findIndex(l => l.id === p.l) : -1;
      return index < 0 ? null : { mod: mod, level: mod.levels[index], index: index, key: p.m + ':' + p.l, kind: p.kind || 'new' };
    }).filter(Boolean);
  }

  /** The shared frame (AF.UI.hud) on a menu screen. */
  function renderHud(screen, o) {
    AF.UI.hud($(screen).querySelector('.hud'), o);
    fitSigns();
  }

  /** Long titles shrink to fit their sign (once the screen is showing,
      and again when the game's picture in the sign has loaded). */
  function fitSigns() {
    requestAnimationFrame(() => document.querySelectorAll('.screen.active .sign').forEach(s => {
      AF.UI.fit(s, 14);
      s.querySelectorAll('img').forEach(i => { if (!i.complete) i.addEventListener('load', () => AF.UI.fit(s, 14), { once: true }); });
    }));
  }

  function hudAction(act) {
    Audio.unlock();
    Audio.SFX.tap();
    if (act === 'grown') gate(renderGrown);
    else if (act === 'help') openTutorial();
    else if (act === 'back') { if ($('map').classList.contains('active')) openArea(current.area); else goHome(); }
    else if (act === 'me') {
      const who = $('home').classList.contains('active') ? $('home-char') : document.querySelector('.screen.active .me-face');
      Art.react(who, 'cheer');
      Audio.say(P.skin().cheer);
      AF.FX.sparkleAt(who, 10);
    }
  }

  /** The area a child should be steered towards: where they last
      played, or the first of today's games still to do. */
  function recommendedArea() {
    const last = AF.module(P.get().lastModule);
    if (last) return last.area;
    const t = P.today(), open = todayPicks().filter(p => t.done.indexOf(p.key) < 0)[0];
    return open ? open.mod.area : AF.AREAS[0].id;
  }

  let lastGreet = 0;
  function renderHome() {
    const skin = P.skin();
    Art.paint($('home-char'));
    renderHud('home', { left: 'settings', help: true, logo: true });
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good morning!' : hour < 18 ? 'Hello!' : 'Good evening!';
    $('home-hello').innerHTML = `${hello} I’m <b>${AF.U.esc(skin.name)}</b>.<br>Where shall we go?`;
    // said too: most of the children here cannot read yet (not every time home is drawn)
    if (Date.now() - lastGreet > 60000) { lastGreet = Date.now(); Audio.say(`${hello} Where shall we go?`); }

    /* ---- Today's Study: one pill that opens today's plan; its stars
       show how many of today's lessons are done ---- */
    const t = P.today();
    const picks = todayPicks();
    const isDone = (p) => t.done.indexOf(p.key) >= 0;
    const done = picks.filter(isDone).length;
    const next = picks.filter(p => !isDone(p))[0];
    const pill = $('jr-open');
    pill.hidden = !picks.length;
    $('today-row').innerHTML = picks.map(p => `<span class="${isDone(p) ? 'on' : ''}" data-ic="star"></span>`).join('');
    pill.classList.toggle('all-done', picks.length > 0 && !next);
    pill.querySelector('.jr-play').dataset.ic = next ? 'play' : 'check';
    pill.setAttribute('aria-label', `Today’s Study: ${done} of ${picks.length} done` + (next ? `. Next: ${next.mod.title}, ${next.level.title}` : ''));
    pill.onclick = () => { Audio.unlock(); Audio.SFX.pop(); openJourney(); };

    /* ---- the party keepsake: once the Birthday Quest is walked, the
       certificate stays one tap away beside Today's Study ---- */
    if (AF.PARTY && P.questFinished()) {
      let again = $('pq-again');
      if (!again) {
        again = document.createElement('button');
        again.id = 'pq-again';
        again.className = 'btn pq-again';
        again.innerHTML = `<img src="art/${AF.PARTY.art.star}.webp" alt="" draggable="false"><span>${AF.U.esc(AF.PARTY.text.certAgain)}</span>`;
        pill.parentElement.appendChild(again);
      }
      again.onclick = () => { Audio.unlock(); Audio.SFX.pop(); showCertificate(); };
    }

    /* ---- one floating island per area of the curriculum ---- */
    const world = $('world');
    world.querySelectorAll('.isl-cell').forEach(c => c.remove());
    const rec = recommendedArea();
    AF.AREAS.forEach((area, i) => {
      const mods = AF.registry.filter(m => m.area === area.id && !m.soon);
      if (!mods.length) return;
      const stars = mods.reduce((n, m) => n + P.totalStars(m.id), 0);
      const cell = document.createElement('div');
      cell.className = 'isl-cell p' + (i + 1);
      cell.innerHTML = `
        <button class="island${area.id === rec ? ' is-rec' : ''}" style="--c:${area.colour};--i:${i}" aria-label="${area.island}: ${area.title}">
          ${AF.World.island(area.id, area.colour)}
          <span class="isl-label">${area.island}</span>
          ${stars ? `<span class="isl-stars"><i data-ic="star"></i>${stars}</span>` : ''}
          ${area.id === rec ? '<span class="isl-marker" data-ic="down" aria-hidden="true"></span>' : ''}
        </button>`;
      cell.querySelector('.island').addEventListener('click', () => { Audio.unlock(); Audio.SFX.pop(); openArea(area.id); });
      world.insertBefore(cell, $('hero'));
    });
  }

  /* ============================================================
     2b. Daily Journey: today's three games
     ============================================================ */

  function openJourney(back) {
    current = { module: null, level: null, index: -1, area: null };
    // (the screen is shared with the party's quest: hand it back)
    $('journey').classList.remove('is-quest');
    delete document.body.dataset.quest;
    const homeBtn = $('journey').querySelector('[data-home]');
    if (homeBtn) homeBtn.hidden = false;
    const d = new Date(), weekend = d.getDay() === 0 || d.getDay() === 6;
    renderHud('journey', { title: 'Today’s Study', crumb: weekend ? 'Review day' : ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][d.getDay()] });
    const t = P.today();
    const picks = todayPicks();
    const firstOpen = picks.findIndex(p => t.done.indexOf(p.key) < 0);
    const list = $('journey-list');
    list.innerHTML = '';
    list.classList.remove('is-back');          // (the quest's: today's three always arrive)
    const TAG = { review: 'Review', fun: 'Fun & Joy' };
    picks.forEach((p, i) => {
      const isDone = t.done.indexOf(p.key) >= 0;
      const b = document.createElement('button');
      b.className = 'card jy-card' + (isDone ? ' is-done' : '') + (i === firstOpen ? ' is-next' : '') + (p.kind === 'fun' ? ' is-fun' : '');
      b.style.setProperty('--i', i);
      const stage = p.mod.core ? AF.Levels.stageName(p.mod, p.level.tier || 0) : '';
      b.setAttribute('aria-label', `${p.mod.title}, ${p.level.title}${stage ? ', ' + stage : ''}${isDone ? ', done' : ''}`);
      // a numbered stop on the day's road; only the next one has a big play button
      b.innerHTML = `
        <span class="jy-stop">${AF.Icon.jelly(p.mod.id, p.mod.colour, '', p.mod.icon)}<i class="jy-num">${i + 1}</i></span>
        <span class="jy-text"><b>${AF.U.esc(p.mod.title)}${TAG[p.kind] ? `<em class="jy-tag">${TAG[p.kind]}</em>` : ''}</b><small>${stage ? AF.U.esc(stage) + ' · ' : ''}${AF.U.esc(p.level.title)}</small></span>
        ${isDone ? '<span class="jy-end" data-ic="check"></span>' : i === firstOpen ? '<span class="jy-end jy-go" data-ic="play"></span>' : ''}`;
      b.addEventListener('click', () => { Audio.unlock(); Audio.SFX.tap(); startLevel(p.mod, p.level, p.index, 'journey'); });
      list.appendChild(b);
    });
    const all = picks.length > 0 && firstOpen < 0;
    Art.paint($('journey-char'), null, all ? 'cheer' : 'idle');
    $('journey-chest').innerHTML = AF.World.chest(all);
    show('journey');
    // (said on the way in, not each time a lesson comes back here)
    if (!back || all) Audio.say(all ? 'You did it all today! Well done!' : weekend ? 'It is review day! Let’s play what we learned.' : 'Here is today’s study. Let’s start!');
  }

  /* ============================================================
     2a. the Birthday Quest — the party edition's first run
     ------------------------------------------------------------
     A party guest has never seen this app. So before the world
     opens they walk one short road of six stops (content/party.js),
     and finishing it opens everything.

     It is the Daily Journey above with a different plan: the same
     screen, the same stop cards, the same startLevel(..., from) and
     the same road back through finishLevel. What differs is that
     the plan is fixed rather than made each morning, that a guest
     is steered here until it is done, and that it ends in a cake
     and a certificate instead of tomorrow.
     ============================================================ */

  /** The six stops, shaped like the journey's picks: [{ mod, level, index, key, label }]. */
  function questStops() {
    const party = AF.PARTY;
    if (!party || !Array.isArray(party.stops)) return [];
    return party.stops.map(s => {
      const mod = AF.module(s.m);
      const index = mod ? mod.levels.findIndex(l => l.id === s.l) : -1;
      return index < 0 ? null : {
        mod: mod, level: mod.levels[index], index: index,
        key: s.m + ':' + s.l, label: s.label || mod.levels[index].title
      };
    }).filter(Boolean);
  }

  /** True while a guest still owes the quest: everything steers there. */
  function questOn() {
    return !!AF.PARTY && !P.questFinished() && questStops().length > 0;
  }

  /** The party talks Bahasa Indonesia, in the device's Indonesian voice. */
  const partySay = (line) => { if (line) Audio.say(line, { lang: 'id' }); };

  function openQuest(back) {
    const party = AF.PARTY, stops = questStops();
    if (!stops.length) { renderHome(); show('home'); return; }   // no party data: the ordinary app
    const T = party.text, q = P.quest();
    // The stop just walked, so coming back SHOWS it being finished
    // instead of finding it already done. backToMap leaves it on
    // current; goHome clears current first, so it is only ever the
    // stop a guest has this moment come back from.
    const won = back && current.module && current.justPlayed ? current.module.id + ':' + current.justPlayed : '';
    current = { module: null, level: null, index: -1, area: null };
    const isDone = (s) => q.done.indexOf(s.key) >= 0;
    const left = stops.filter(s => !isDone(s)).length;
    const first = stops.findIndex(s => !isDone(s));

    // The quest borrows Today's Study's screen; .is-quest and
    // body[data-quest] are what the party's own styling hangs on.
    const screen = $('journey');
    screen.classList.add('is-quest');
    document.body.dataset.quest = left ? 'on' : 'done';
    renderHud('journey', { left: 'settings', title: T.title, crumb: T.crumb });
    // until the quest is walked there is nowhere else to go
    const home = screen.querySelector('[data-home]');
    if (home) home.hidden = left > 0;

    const list = $('journey-list');
    list.innerHTML = '';
    // Coming back, the road does not arrive all over again: the one
    // stop that changed is the only thing that moves (screens.css).
    list.classList.toggle('is-back', !!back);
    stops.forEach((s, i) => {
      const done = isDone(s);
      const stars = P.stars(s.mod.id, s.level.id);
      const b = document.createElement('button');
      // done (ticked, with its stars) · next (the big play button) · still to come
      b.className = 'card jy-card pq-stop' + (done ? ' is-done' : '') + (i === first ? ' is-next' : '')
        + (left && s.key === won ? ' is-won' : '');
      b.style.setProperty('--i', i);
      // A stop whose game is laid out sideways wears a small phone-turning
      // glyph, so a parent can see which one to turn before they start it
      // rather than being told once by a tip that is gone by stop five.
      const sideways = AF.Fit && AF.Fit.sideways ? AF.Fit.sideways(s.level) : false;
      b.setAttribute('aria-label', `${i + 1}. ${s.label}${done ? `, selesai, ${stars} bintang` : ''}${sideways ? ', lebih enak dimiringkan' : ''}`);
      b.innerHTML = `
        <span class="jy-stop">${AF.Icon.jelly(s.mod.id, s.mod.colour, '', s.mod.icon)}<i class="jy-num">${i + 1}</i></span>
        <span class="jy-text"><b>${AF.U.esc(s.label)}</b><small>${AF.U.esc(s.mod.title)}</small></span>
        ${done ? AF.UI.stars(stars, 'jy-stars') : i === first ? '<span class="jy-end jy-go" data-ic="play"></span>' : ''}
        ${sideways ? `<span class="pq-turn" title="${AF.U.esc(T.turnHint)}">${AF.Icon.svg('rotate')}</span>` : ''}`;
      // Any stop that is not done can be tapped: a party is not the
      // place to tell a guest they are in the wrong order. The road
      // answers the finger before the game is even asked for — the
      // bright note every other choice in the app makes, a sparkle
      // where the tap landed, and the stop dipping under it.
      b.addEventListener('click', () => {
        Audio.unlock();
        Audio.SFX.pop();
        AF.FX.sparkleAt(b, 12);
        b.classList.add('is-picked');
        startLevel(s.mod, s.level, s.index, 'quest');
      });
      list.appendChild(b);
    });

    // The friend waits by the cake, and the cake is the way on once
    // every stop is walked (where Today's Study has its treasure chest).
    Art.paint($('journey-char'), null, left ? 'idle' : 'cheer');
    const foot = $('journey-chest');
    foot.innerHTML = `
      <button class="pq-cake${left ? '' : ' is-ready'}"${left ? ' tabindex="-1" aria-hidden="true"' : ` aria-label="${AF.U.esc(T.seeCake)}"`}>
        <img src="art/${party.art.cake}.webp" alt="" draggable="false">
        <span class="pq-cake-label">${AF.U.esc(left ? T.stopsLeft(left) : T.seeCake)}</span>
      </button>`;
    const cake = foot.querySelector('.pq-cake');
    cake.onclick = () => {
      if (left) return;
      Audio.SFX.pop();
      showCertificate();
    };

    show('journey');

    /* ---- what a guest comes back to ----
       The stop just walked turns gold and takes its stars, the road
       behind it fills towards the next one, the cake jumps because it
       is one stop closer, and the friend cheers — after the screen has
       grown in, so only one thing moves at a time. The classes do the
       motion (screens.css); it is off with "Bubbles, confetti & wiggles".
       (After show(), so the road can be measured: a hidden screen has
       no height to compare.) */
    const wonCard = won && left ? list.querySelector('.is-won') : null;
    if (wonCard) {
      cake.classList.add('is-bump');
      setTimeout(() => {
        if (!wonCard.isConnected) return;
        AF.FX.sparkleAt(wonCard, 14);
        Art.react($('journey-char'), 'cheer');
      }, 280);
    }
    // a road longer than the screen (a short phone, a phone on its side)
    // brings the next stop into view rather than leaving it below the fold
    const aim = list.querySelector('.is-next') || wonCard;
    if (aim && list.scrollHeight > list.clientHeight) {
      const smooth = AF.FX.motionOK();
      setTimeout(() => {
        if (aim.isConnected) aim.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
      }, smooth ? 380 : 0);
    }

    partySay(left ? (back ? party.say.back : party.say.start) : party.say.done);
  }

  /** The cake, then the certificate: the end of the quest. */
  function questFinale() {
    const party = AF.PARTY, T = party.text;
    Audio.stop();
    // the whole app opens here, before the cake: a guest who closes the
    // page mid-celebration must not come back to a locked door
    P.finishQuest();
    // AF.FX.party speaks in whatever language is current, and the party
    // speaks Indonesian (put back to English when the certificate closes)
    Audio.setLang('id');
    AF.FX.party(T.cakeTitle, T.cakeSub, showCertificate, party.art.cake, party.say.cake);
  }

  /** The certificate sheet, built the first time it is needed. */
  function certSheet() {
    let el = $('party-cert');
    if (el) return el;
    const T = AF.PARTY.text, art = AF.PARTY.art;
    el = document.createElement('div');
    el.id = 'party-cert';
    el.className = 'sheet full pq-sheet';
    el.hidden = true;
    el.innerHTML = `
      <div class="sheet-card pq-cert">
        <img class="pq-cert-banner" src="art/${art.thanks}.webp" alt="" draggable="false">
        <h2 class="pq-cert-title">${AF.U.esc(T.certTitle)}</h2>
        <p class="pq-cert-host" id="pq-host"></p>
        <div class="pq-cert-hero">
          <img class="pq-cert-wand" src="art/${art.wand}.webp" alt="" draggable="false">
          <div class="pq-cert-char" id="pq-char"></div>
          <img class="pq-cert-gift" src="art/${art.gift}.webp" alt="" draggable="false">
        </div>
        <p class="pq-cert-who"><b id="pq-who"></b><small id="pq-kind"></small></p>
        <p class="pq-cert-did">${AF.U.esc(T.certDid)}</p>
        <p class="pq-cert-score"><img src="art/${art.star}.webp" alt="" draggable="false"><b id="pq-stars">0</b><span>${AF.U.esc(T.certStars)}</span></p>
        <ol class="pq-cert-road" id="pq-road"></ol>
        <p class="pq-cert-foot"><span id="pq-date"></span> · ${AF.U.esc(T.certBy)}</p>
        <button class="pill-go pq-cert-go" id="pq-go">${AF.U.esc(T.certGo)}</button>
        <p class="pq-cert-next">${AF.U.esc(T.certNext)}
          <button class="pq-cert-next-go" id="pq-next">${AF.U.esc(T.certNextGo)}</button></p>
      </div>`;
    document.body.appendChild(el);
    $('pq-go').onclick = () => {
      Audio.SFX.tap();
      Audio.stop();
      Audio.setLang('en');
      sheet('party-cert', false);
      goHome();
    };
    /* Hands the phone to the next child: everything this guest did is
       cleared and the party starts again at the friend picker. It is
       armed by one tap first, the way "Start over" is, so a small hand
       resting on it cannot wipe a sibling's stars. */
    $('pq-next').onclick = function () {
      Audio.SFX.tap();
      if (!this.dataset.armed) {
        this.dataset.armed = '1';
        this.textContent = AF.PARTY.text.certNextSure;
        return;
      }
      Audio.stop();
      Audio.setLang('en');
      sheet('party-cert', false);
      P.reset();
      applyWorld();
      renderPick();
      show('pick');
    };
    return el;
  }

  /** The keepsake: the friend who played and the stars they collected. */
  function showCertificate() {
    const party = AF.PARTY;
    if (!party) return;
    const stops = questStops(), skin = P.skin();
    // the stars are the levels' own stars, so the certificate can never
    // claim more (or fewer) than the child actually has
    const stars = stops.reduce((n, s) => n + P.stars(s.mod.id, s.level.id), 0);
    certSheet();
    $('pq-host').textContent = `${party.text.certFor} ${party.host} ke-${party.age}`;
    $('pq-who').textContent = skin.name;
    // the friend's own title ("The Star Prince"), not its species id
    $('pq-kind').textContent = (P.character && P.character.tag) || '';
    $('pq-stars').textContent = stars;
    $('pq-road').innerHTML = stops.map(s => `
      <li class="pq-road-stop"><img src="art/${AF.Levels.kindIcon(s.level, s.mod)}.webp" alt="" draggable="false"><span>${AF.U.esc(s.label)}</span></li>`).join('');
    $('pq-date').textContent = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    sheet('party-cert', true);
    Art.paint($('pq-char'), null, 'cheer');
    AF.FX.confetti(70);
    setTimeout(() => partySay(party.say.cert), 600);
  }

  /* ============================================================
     2c. one island: its subjects as landmarks along a path
     ============================================================ */

  /** Stages finished in a subject (0–3): its stars on the island. */
  function stagesDone(mod) {
    const L = AF.Levels;
    let n = 0;
    for (let t = 0; t < L.tierCount(mod.levels); t++) {
      const mine = mod.levels.filter(l => (l.tier || 0) === t && !l.soon);
      if (mine.length && mine.every(l => P.stars(mod.id, l.id) > 0)) n++;
    }
    return n;
  }

  function openArea(id) {
    const area = AF.AREAS.filter(a => a.id === id)[0] || AF.AREAS[0];
    current = { module: null, level: null, index: -1, area: area.id };
    const mods = AF.registry.filter(m => m.area === area.id && !m.soon);
    renderHud('area', { title: area.island });
    Audio.say(`${area.island}!`);

    // The friend waits by the subject last played here, else the first not finished.
    const last = AF.module(P.get().lastModule);
    const rec = last && last.area === area.id ? last.id
      : (mods.filter(m => stagesDone(m) < AF.Levels.tierCount(m.levels))[0] || mods[0]).id;

    AF.World.areaPath($('area-path'), area, mods.map(m => ({
      mod: m, done: stagesDone(m), of: AF.Levels.tierCount(m.levels), rec: m.id === rec,
      started: m.levels.some(l => P.stars(m.id, l.id) > 0)
    })), (mod) => { Audio.unlock(); Audio.SFX.pop(); openMap(mod); Audio.say(`${mod.title}! Let’s go!`); });
    show('area');
  }

  /* ============================================================
     3. level map
     ============================================================ */

  /* A subject has three stages — Basic, Intermediate, Advanced —
     each with its own island and its own treasure. The map opens on
     the stage the child has reached; the pills above it switch. */
  function openMap(mod, tier) {
    const L = AF.Levels, levels = mod.levels;
    const count = L.tierCount(levels);
    if (tier == null) {
      tier = current.module === mod && current.tier != null ? current.tier
        : (levels[L.nextIndex(mod.id, levels)].tier || 0);
    }
    tier = Math.max(0, Math.min(count - 1, tier));
    current.module = mod;
    current.area = mod.area;
    current.tier = tier;
    const area = AF.AREAS.filter(a => a.id === mod.area)[0];
    renderHud('map', { title: mod.title, crumb: mod.stageCrumbs ? mod.stageCrumbs[tier] : area ? area.island : '' });

    const tabs = $('map-tiers');
    const names = AF.stageNames(mod);
    tabs.hidden = count < 2;
    tabs.classList.toggle('many', count > 3);
    tabs.innerHTML = AF.UI.tabs(names.slice(0, count), tier, Array.from({ length: count }, (_, t) => {
      const mine = levels.filter(l => (l.tier || 0) === t && !l.soon);
      return { open: L.tierOpen(mod.id, levels, t), total: mine.length, done: mine.filter(l => P.stars(mod.id, l.id) > 0).length };
    }));
    tabs.querySelectorAll('.tab').forEach(b => b.onclick = () => {
      const t = +b.dataset.t;
      if (b.classList.contains('locked')) {
        Audio.SFX.wrong();
        b.classList.add('shake');
        setTimeout(() => b.classList.remove('shake'), 500);
        Audio.say(`Finish ${names[t - 1]} first.`);
        return;
      }
      Audio.SFX.pop();
      if (t !== current.tier) openMap(mod, t);
    });

    // Back from a level: the friend walks on from the stone just played.
    const from = current.justPlayed;
    current.justPlayed = null;
    L.renderMap($('map-path'), mod, (level, index) => startLevel(mod, level, index), tier, () => {
      // The open treasure chest is the door to the next stage.
      Audio.SFX.win();
      AF.FX.sparkleAt($('map-path').querySelector('.lv-chest'), 18);
      if (tier < count - 1) { Audio.say('Treasure! Off we go to the next one!'); showSoon(() => openMap(mod, tier + 1), 1200); }
      else Audio.say('You found all the treasure!');
    }, from);
    show('map');
  }

  /* ============================================================
     4. play
     ============================================================ */

  /** A speaking game, or a lesson with a speaking step in it. */
  const speaks = (level) => level.type === 'speak' || (level.steps || []).some(s => s.type === 'speak');

  /** What every game says after an answer or at its end (AF.STR, the friend's cheer). */
  function praiseLines() {
    const cheer = P.skin().cheer, str = (AF.STR && AF.STR.en) || {};
    return [cheer, cheer + ' Three stars!', 'Well done!', 'Good try!', 'Great!', 'Yay! Well done!']
      .concat(Object.keys(str).map(k => str[k]).filter(v => typeof v === 'string' && /[.!?]$/.test(v)));
  }

  function startLevel(mod, level, index, from) {
    if (P.overLimit()) { openLimit(); return; }
    // The first speaking game stops to let a grown-up choose how it listens.
    if (speaks(level) && P.setting('speech') === 'ask') {
      askSpeech(() => startLevel(mod, level, index, from));
      return;
    }
    // "Play again" and "Next" keep coming back to the same place
    if (from == null && current.level && current.from) from = current.from;
    // A party guest plays a stop once, so the quest plays a shorter copy
    // of the level (content/party.js caps). Same id, same scoring, same
    // stars; the level itself, and the ordinary lesson, are untouched.
    if (from === 'quest' && AF.PARTY) level = AF.Levels.shorten(level, AF.PARTY.caps);

    current = { module: mod, level: level, index: index, area: mod.area, tier: level.tier || 0, from: from || 'map' };
    /* The one place a child really starts playing, so it is the one place
       that counts as "played" rather than "opened". Sent as a page view
       because named events need a paid Vercel plan; the subject's id is
       used and nothing else, so the list of paths stays short and carries
       nothing about the child. It sits after the two returns above on
       purpose: a level that stops for the play limit or for the speech
       question was not played. */
    if (window.va) window.va('pageview', { path: '/main/' + mod.id });
    P.noteAttempt(mod.id, level.id);
    P.get().lastModule = mod.id;
    // a Bahasa Indonesia lesson is spoken in Indonesian
    Audio.setLang(level.lang || mod.lang);
    // its lines got ready now, so none waits to load when it is said:
    // the first few of the level, the praise every game uses, then the rest
    const lines = AF.Engines.linesOf ? AF.Engines.linesOf(level) : [];
    Audio.preload(lines.slice(0, 8).concat(praiseLines(), lines.slice(8)));

    // the game's own painted icon beside its name, and a short "ready"
    // card so every game opens the same way (tap it, or it goes by itself);
    // a lesson opens on the road of its steps instead (engines/lesson.js)
    const kind = AF.Levels.kindIcon(level, mod);
    $('play-title').innerHTML = `<img class="sign-ic" src="art/${kind}.webp" alt="" draggable="false">${AF.U.esc(level.title)}`;
    const host = $('play-host');
    host.innerHTML = '';
    drawSteps(null);

    const api = {
      character: P.character,
      help: AF.Levels.helpLevel(mod.id, level.id),
      stretch: AF.Levels.stretch(mod.id, level.id),
      say: (t) => Audio.say(t),
      exit: () => backToMap(),
      steps: drawSteps,
      finish: (mistakes, avgMs) => finishLevel(mistakes, avgMs)
    };

    show('play');
    // the game starts once its "ready" card has gone, so the first question,
    // or the memory cards' first look, is never hidden under it
    const go = () => { if (current.level === level && $('play').classList.contains('active')) mod.play(host, level, api); };
    if (level.type === 'lesson') go(); else readyCard(mod, level, kind, go);
  }

  /* A lesson's steps above the game, the one being played lit up. */
  function drawSteps(list, at) {
    const el = $('play-steps');
    el.hidden = !list;
    el.innerHTML = list ? AF.UI.steps(list, at) : '';
  }

  function finishLevel(mistakes, avgMs) {
    const mod = current.module, level = current.level, index = current.index;
    Audio.setLang('en');
    drawSteps(null);
    const stars = AF.Levels.starsFor(mistakes || 0, level);
    const res = P.setStars(mod.id, level.id, stars);
    P.noteResult(mod.id, level.id, mistakes || 0, avgMs || 0);
    if (mod.stop) mod.stop();

    // Today's adventure
    const t = P.today();
    const key = mod.id + ':' + level.id;
    const picks = todayPicks();
    if (picks.some(p => p.key === key) && t.done.indexOf(key) < 0) { t.done.push(key); P.save(); }
    const dayDone = picks.length > 0 && picks.every(p => t.done.indexOf(p.key) >= 0) && !t.cheered;

    // The party's Birthday Quest, kept the same way: which stops are
    // walked, which one is next, and whether the road is finished.
    const quest = current.from === 'quest' && !!AF.PARTY;
    const stops = quest ? questStops() : [];
    if (quest) P.noteQuestStop(key);
    const walked = (s) => P.quest().done.indexOf(s.key) >= 0;
    const questDone = quest && stops.length > 0 && stops.every(walked);
    const nextStop = quest ? stops.filter(s => !walked(s))[0] : null;

    let nextIdx = index + 1;
    while (mod.levels[nextIdx] && mod.levels[nextIdx].soon) nextIdx++;
    const nextLv = mod.levels[nextIdx];
    const fromJourney = current.from === 'journey';
    const nextPick = fromJourney ? picks.filter(p => t.done.indexOf(p.key) < 0)[0] : null;

    let title = 'Well done!';
    if (stars === 3) title = 'Perfect!';
    else if (res.improved && !res.first) title = 'Even better!';

    // Finishing the last open level in a module earns a big moment.
    const playable = mod.levels.filter(l => !l.soon);
    const moduleDone = res.first && playable.every(l => P.stars(mod.id, l.id) > 0);

    // ...and so does finishing a stage: the next one opens.
    const tier = level.tier || 0;
    const tierDone = res.first && !moduleDone &&
      playable.filter(l => (l.tier || 0) === tier).every(l => P.stars(mod.id, l.id) > 0);

    const names = AF.stageNames(mod);
    const leave = (then) => {
      // the sixth stop: the cake and the certificate take it from here
      if (questDone) {
        if (dayDone) { t.cheered = true; P.save(); }
        questFinale();
      } else if (dayDone) {
        t.cheered = true; P.save();
        AF.FX.party('Today’s study done!', 'You finished everything for today', then, 'ui/medal', 'You did all of today’s study! Hooray!');
      } else if (moduleDone) {
        AF.FX.party('All done!', `You finished ${mod.title}`, then, 'ui/trophy', 'You finished it all! You are a star!');
      } else if (tierDone) {
        AF.FX.party(`${names[tier]} done!`, `${names[tier + 1] || 'The next stage'} is open`, then, 'world/chest-open', 'You opened the treasure! The next one is open!');
      } else then();
    };

    // The sixth stop ends the quest, and the cake IS the result. Showing a
    // result sheet first would make a child tap past one celebration to
    // reach another, so the cake comes straight away.
    if (questDone) { leave(null); return; }

    AF.Levels.showResult({
      title: title,
      stars: stars,
      hasNext: quest ? !!nextStop : fromJourney ? !!nextPick : !!nextLv,
      from: current.from,
      // a lesson ends on its whole road, every step ticked
      steps: level.steps ? level.steps.map(st => AF.Engines.stepInfo(st, level.lang)) : null,
      // A real-life idea for the grown-up, the first time a level is finished.
      tip: res.first && mod.tip ? mod.tip : '',
      spoken: stars === 3 ? P.skin().cheer + ' Three stars!' : 'Well done!',
      onRetry: () => startLevel(mod, level, index),
      onNext:  () => leave(() => quest ? startLevel(nextStop.mod, nextStop.level, nextStop.index, 'quest')
        : fromJourney ? startLevel(nextPick.mod, nextPick.level, nextPick.index, 'journey') : startLevel(mod, nextLv, nextIdx)),
      onMap:   () => leave(() => {
        // a stage just finished: the map opens on the new stage
        if (tierDone && current.from !== 'journey') { current.justPlayed = null; Audio.stop(); openMap(mod, tier + 1); }
        else backToMap();
      })
    });
  }

  /** Back from a game: to the party's quest or the Daily Journey if it
      was started there, otherwise to the subject's map, where the
      friend walks on. */
  function backToMap() {
    const mod = current.module;
    current.justPlayed = current.level ? current.level.id : null;
    if (mod && mod.stop) mod.stop();
    Audio.stop();
    Audio.setLang('en');
    if (current.from === 'quest') { openQuest(true); return; }
    if (current.from === 'journey') { openJourney(true); return; }
    if (mod) openMap(mod, current.level ? current.level.tier || 0 : null);
    else goHome();
  }

  /* The "ready" card: what kind of game this is and its name, for a
     moment, over the game while it sets up. */
  const KIND_NAME = { trace: 'Trace', pop: 'Pop!', code: 'Coding', speak: 'Say it', story: 'Story', memory: 'Memory',
    maze: 'Maze', match: 'Match', sort: 'Sort', song: 'Sing', puzzle: 'Build', path: 'In order', treasure: 'Breathe',
    numbers: 'Numbers', shapes: 'Shapes', coin: 'Quiz', intro: 'Listen' };
  let readyTurn = 0;
  function readyCard(mod, level, kind, then) {
    const old = $('ready'); if (old) old.remove();
    const turn = ++readyTurn;                 // (an older card's timer must not start this game again)
    if (!AF.FX.motionOK()) { then(); return; }
    const el = document.createElement('button');
    el.id = 'ready';
    el.className = 'ready-card';  // (not 'ready': the result buttons use that)
    el.style.setProperty('--c', mod.colour || '#3D8BF2');
    el.innerHTML = `<img src="art/${kind}.webp" alt="" draggable="false"><span class="ready-kind">${KIND_NAME[kind.split('/')[1]] || mod.title}</span><b>${AF.U.esc(level.title)}</b>`;
    let gone = false;
    const close = () => {
      if (gone) return;
      gone = true;
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
      setTimeout(() => { if (turn === readyTurn) then(); }, 220);
    };
    el.onclick = close;
    $('play').appendChild(el);
    setTimeout(close, 1200);
  }

  function goHome() {
    const mod = current.module;
    if (mod && mod.stop) mod.stop();
    Audio.stop();
    Audio.setLang('en');
    current = { module: null, level: null, index: -1, area: null };
    // the party edition: until the Birthday Quest is walked, it is home
    if (questOn()) { openQuest(true); return; }
    renderHome();
    show('home');
  }

  /* ============================================================
     how to play
     ============================================================ */

  /* One idea per slide, one sentence each (UI_REDESIGN_SPEC.md, Level 0),
     and only four: a child who can't read yet follows the pictures and the
     friend's voice, so each slide is a big picture and one spoken line.
     (Grown-ups find everything else behind the cog.) */
  const SLIDES = [
    { pose: 'cheer', logo: true, demo: [], text: 'Meet your friend and play!',
      say: 'Hello! Welcome to Naura’s party. Let’s play and learn together!' },
    { pose: 'idle', title: 'Pick an island', demo: [['literacy', '#F28A2E', 'ABC', 'world/island-literacy'], ['stem', '#F2B618', 'Math', 'world/island-stem'], ['life', '#E5535A', 'Habits', 'world/island-life'], ['playtime', '#3E9BF0', 'Play', 'world/island-play']],
      text: 'Tap an island to play.', say: 'Tap an island to play.' },
    { pose: 'point', title: 'Little steps', demo: [['sound', '#3E9BF0', 'Listen', 'ui/sound'], ['edit', '#F28A2E', 'Trace', 'game/trace'], ['playtime', '#A45CE0', 'Play', 'game/puzzle'], ['star', '#FFC93C', 'Quiz', 'game/coin']],
      text: 'Every lesson has little steps.', say: 'Every lesson has little steps. Listen, trace, play, and then a quiz!' },
    { pose: 'idle', title: 'Listen, then tap', demo: [['sound', '#3E9BF0', 'Listen'], ['check', '#3CCB7F', 'Tap'], ['hint', '#FFC93C', 'Help']],
      text: 'Listen to me, then tap the answer.', say: 'Listen to me, then tap the answer. I will help you!' },
    { pose: 'cheer', title: 'Win stars', demo: [['star', '#FFC93C', ''], ['star', '#FFC93C', ''], ['star', '#FFC93C', '']],
      text: 'Every game gives you stars!', say: 'Every game gives you stars. Can you get three?' }
  ];

  function openTutorial() {
    let i = 0;
    sheet('tutor', true);

    function draw() {
      const s = SLIDES[i];
      Art.paint($('tutor-char'), null, s.pose);
      $('tutor-demo').innerHTML = s.demo.map((d, k) =>
        `<span class="demo" style="--i:${k}">${d[3] ? `<img class="demo-pic" src="art/${d[3]}.webp" alt="" draggable="false">` : AF.Icon.jelly(d[0], d[1])}${d[2] ? `<span class="pill">${d[2]}</span>` : ''}</span>`).join('');
      $('tutor-title').innerHTML = s.logo ? '<span class="tutor-welcome">Welcome to</span>' + AF.UI.logo() : AF.U.esc(s.title);
      $('tutor-text').textContent = s.text;
      $('tutor-dots').innerHTML = SLIDES.map((x, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('');
      $('tutor-next').innerHTML = i === SLIDES.length - 1 ? 'Start playing' : 'Next <i data-ic="right"></i>';
      Art.react($('tutor-char'), 'talk');
      Audio.say(s.say);
    }
    function close() {
      Audio.stop();
      P.markTutorial();
      sheet('tutor', false);
    }
    $('tutor-next').onclick = () => {
      Audio.unlock(); Audio.SFX.tap();
      if (++i >= SLIDES.length) close(); else draw();
    };
    $('tutor-skip').onclick = () => { Audio.SFX.tap(); close(); };
    draw();
  }

  /* ============================================================
     grown-up gate, speech choice, break time
     ============================================================ */

  /** A sum a small child cannot do, typed on a number pad: tapping at
      random gets it right about once in a hundred tries (three answers to
      pick from let one in three through). A wrong answer just closes it. */
  function gate(then) {
    const a = 3 + AF.U.rand(6), b = 3 + AF.U.rand(6), answer = a * b;
    let typed = '';
    $('gate-q').textContent = `What is ${a} × ${b}?`;
    $('gate-opts').innerHTML = '<output class="gate-typed" aria-live="polite">?</output>' +
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'].map(k => k === 'del'
        ? '<button class="btn gate-key" data-k="del" data-ic="back" aria-label="Delete"></button>'
        : `<button class="btn gate-key${k === 'ok' ? ' go' : ''}" data-k="${k}">${k === 'ok' ? 'OK' : k}</button>`).join('');
    const shown = $('gate-opts').querySelector('.gate-typed');
    $('gate-opts').querySelectorAll('button').forEach(btn => btn.onclick = () => {
      const k = btn.dataset.k;
      if (k === 'ok') {
        sheet('gate', false);
        if (+typed === answer) { Audio.SFX.tap(); then(); }
        else Audio.SFX.wrong();
        return;
      }
      typed = k === 'del' ? typed.slice(0, -1) : (typed + k).slice(0, 2);
      shown.textContent = typed || '?';
      Audio.SFX.tap();
    });
    $('gate-close').onclick = () => sheet('gate', false);
    sheet('gate', true);
  }

  function askSpeech(then) {
    sheet('ask', true);
    // the friend asks for a grown-up, out loud: the child cannot read the choices
    const card = $('ask').querySelector('.sheet-card');
    let who = card.querySelector('.ask-friend');
    if (!who) { who = document.createElement('div'); who.className = 'ask-friend'; card.prepend(who); }
    Art.paint(who, null, 'wave');
    Audio.say('Let’s ask a grown-up!');
    $('ask').querySelectorAll('[data-speech]').forEach(btn => {
      const mode = btn.dataset.speech;
      btn.disabled = (mode === 'check' && !AF.Speech.canCheck) || (mode === 'echo' && !AF.Speech.canEcho);
      btn.onclick = () => {
        const set = () => { P.setSetting('speech', mode); sheet('ask', false); then(); };
        // Only the option that sends audio off the device needs a grown-up.
        if (mode === 'check') gate(set); else set();
      };
    });
  }

  function openLimit() {
    Art.paint($('limit-char'));
    sheet('limit', true);
    Audio.say('Time for a break! See you tomorrow.');
    $('limit-ok').onclick = () => { sheet('limit', false); goHome(); };
    $('limit-more').onclick = () => gate(() => { P.extend(10); sheet('limit', false); });
  }

  /* ============================================================
     grown-up area
     ============================================================ */

  function renderGrown() {
    const g = $('grown');
    sheet('grown', true);
    Art.paint($('grown-char'), null, 'idle');

    /* ---- headline numbers ---- */
    const core = AF.registry.filter(m => m.core && !m.soon).sort((a, b) => a.core - b.core);
    let total = 0, cleared = 0;
    core.forEach(m => m.levels.forEach(l => {
      if (l.soon) return;
      total++;
      if (P.stars(m.id, l.id) > 0) cleared++;
    }));
    const limit = P.setting('limit');
    $('grown-stats').innerHTML = [
      ['⭐', P.allStars(), 'stars'],
      ['✅', `${cleared}/${total}`, 'lessons'],
      ['🔥', P.streak(), 'day streak'],
      ['⏱️', P.minutesToday() + (limit ? '/' + limit : ''), 'min today']
    ].map(s => `<div class="stat"><em>${s[0]}</em><b>${s[1]}</b><span>${s[2]}</span></div>`).join('');

    /* ---- this week: minutes a day (Wink suggests 10 to 20) ---- */
    const week = P.week(7), most = Math.max(20, ...week.map(d => d.min));
    const DAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
    $('grown-week').innerHTML = week.map((d, i) => `
      <span class="wk-day${i === 6 ? ' today' : ''}" aria-label="${DAY[d.day]}: ${d.min} minutes">
        <span class="wk-bar"><i style="height:${Math.round(d.min / most * 100)}%"></i></span><b>${d.min || ''}</b><small>${DAY[d.day]}</small>
      </span>`).join('') + `<span class="wk-goal" style="--g:${(15 / most).toFixed(3)}" title="15 minutes"></span>`;

    /* ---- the four core subjects: where the child is, stage by stage,
       and (in Math, Phonics...) which topics are sure and which need practice ---- */
    const practise = [];
    $('grown-core').innerHTML = '<p class="topic-key"><span class="topic sure">sure</span><span class="topic going">learning</span><span class="topic help">needs practice</span><span class="topic not">not yet</span></p>' + core.map(m => {
      const L = AF.Levels, names = AF.stageNames(m), count = L.tierCount(m.levels);
      const nextLv = m.levels[L.nextIndex(m.id, m.levels)];
      const lv = m.levels.filter(l => !l.soon);
      const done = lv.filter(l => P.stars(m.id, l.id) > 0).length;
      const now = done === lv.length ? 'All done!' : `Now: ${names[nextLv.tier || 0]}${m.stageCrumbs ? ' · ' + m.stageCrumbs[nextLv.tier || 0] : ''} · ${nextLv.title}`;
      const segs = Array.from({ length: count }, (_, t) => {
        const mine = lv.filter(l => (l.tier || 0) === t), got = mine.filter(l => P.stars(m.id, l.id) > 0).length;
        return `<span class="seg-bar" title="${names[t]}: ${got}/${mine.length}"><i style="width:${mine.length ? got / mine.length * 100 : 0}%"></i><small>${t + 1}</small></span>`;
      }).join('');
      let topics = '';
      if (m.topics) {
        topics = '<div class="topics">' + Object.keys(m.topics).map(k => {
          const mine = lv.filter(l => l.topic === k && !l.review);
          if (!mine.length) return '';
          const st = mine.map(l => P.stars(m.id, l.id));
          const played = st.filter(s => s > 0);
          const cls = !played.length ? 'not' : played.length === st.length && played.every(s => s === 3) ? 'sure' : played.some(s => s < 2) ? 'help' : 'going';
          if (cls === 'help') practise.push(m.topics[k]);
          return `<span class="topic ${cls}">${AF.U.esc(m.topics[k])}</span>`;
        }).join('') + '</div>';
      }
      return `<div class="core-row" style="--c:${m.colour}">
        <div class="core-head">${AF.Icon.jelly(m.id, m.colour, 'core-ic', m.icon)}<b>${AF.U.esc(m.title)}</b><span class="prog-num">${done}/${lv.length}</span></div>
        <div class="core-now">${AF.U.esc(now)}</div>
        <div class="core-segs">${segs}</div>${topics}
      </div>`;
    }).join('');

    /* ---- what a busy grown-up wants first: the week, what is next, what to practise ---- */
    const played = week.filter(d => d.min > 0).length, minutes = week.reduce((a, d) => a + d.min, 0);
    const t = P.today(), next = todayPicks().find(p => t.done.indexOf(p.key) < 0);
    const esc = AF.U.esc;
    $('grown-sum').innerHTML = `
      <p><b>This week</b>${minutes} min on ${played} ${played === 1 ? 'day' : 'days'} <small>(10–20 minutes a day is plenty)</small></p>
      <p><b>Next</b>${next ? `${esc(next.mod.title)}${next.mod.core ? ' · ' + esc(AF.Levels.stageName(next.mod, next.level.tier || 0)) : ''} · ${esc(next.level.title)}` : 'Today’s Study is all done'}</p>
      ${practise.length ? `<p><b>Practise</b>${practise.slice(0, 3).map(esc).join(', ')}</p>` : ''}`;

    /* ---- how a lesson goes, from the lessons themselves (the road most of a subject's lessons take) ---- */
    g.querySelectorAll('[data-how]').forEach(el => {
      const m = AF.module(el.dataset.how), seen = {};
      let road = [];
      (m ? m.levels : []).filter(l => l.steps && !l.review).forEach(l => {
        const r = l.steps.map(st => AF.Engines.stepInfo(st, l.lang || m.lang)), k = r.map(x => x.name).join('>');
        seen[k] = (seen[k] || 0) + 1;
        if (!road.length || seen[k] > seen[road.map(x => x.name).join('>')]) road = r;
      });
      el.innerHTML = road.map(s => `<span class="how-step"><img src="art/${s.pic}.webp" alt="" draggable="false">${esc(s.name)}</span>`).join('<i class="how-arrow">→</i>');
    });

    /* ---- the extras: one bar per subject ---- */
    $('grown-progress').innerHTML = AF.AREAS.map(area => {
      const mods = AF.registry.filter(m => m.area === area.id && !m.soon && !m.core);
      if (!mods.length) return '';
      return `<div class="prog-area"><div class="prog-head">${area.icon} ${area.island}</div>${mods.map(m => {
        const lv = m.levels.filter(l => !l.soon);
        const done = lv.filter(l => P.stars(m.id, l.id) > 0).length;
        return `<div class="prog-row">
          <span class="prog-name">${AF.Icon.jelly(m.id, m.colour, 'prog-ic', m.icon)}<span>${m.title}<small>${m.skill || ''}</small></span></span>
          <span class="prog-bar" style="--c:${m.colour}"><i style="width:${lv.length ? done / lv.length * 100 : 0}%"></i></span>
          <span class="prog-num">${done}/${lv.length}</span>
        </div>`;
      }).join('')}</div>`;
    }).join('');

    /* ---- levels that took several tries ---- */
    const hard = [];
    AF.registry.forEach(m => m.levels.forEach(l => {
      const tries = P.attempts(m.id, l.id), stars = P.stars(m.id, l.id), r = P.result(m.id, l.id);
      const avgMiss = r && r.n ? r.mistakes / r.n : 0;
      if (!l.soon && tries && stars < 3 && (tries >= 3 || avgMiss >= 3)) hard.push({ m: m, l: l, tries: tries, stars: stars, miss: avgMiss });
    }));
    hard.sort((a, b) => b.tries - a.tries);
    $('grown-practice').innerHTML = hard.length
      ? hard.slice(0, 4).map(h => `<div class="prac">${h.m.icon} <b>${h.m.title}</b> · ${h.l.title}
          <span>${h.tries} tries ${AF.UI.stars(h.stars, 'prac-stars')}</span></div>`).join('')
      : '<p class="grown-none">Nothing is proving tricky yet. Levels that take several tries will show up here.</p>';

    /* ---- a real-life idea, from what was played last ---- */
    const last = AF.module(P.get().lastModule) || AF.registry[new Date().getDate() % AF.registry.length];
    $('grown-tip').innerHTML = `<b>${last.icon} ${last.title}</b> ${last.tip || ''}`;

    /* ---- settings ---- */
    g.querySelectorAll('[data-toggle]').forEach(btn => {
      const key = btn.getAttribute('data-toggle');
      const on = P.setting(key);
      btn.classList.toggle('on', !!on);
      btn.setAttribute('role', 'switch');
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.querySelector('.sw-state').textContent = on ? 'On' : 'Off';
      btn.onclick = () => { P.setSetting(key, !P.setting(key)); Audio.SFX.tap(); applyWorld(); renderGrown(); };
    });
    g.querySelectorAll('[data-seg]').forEach(seg => {
      const key = seg.getAttribute('data-seg');
      let value = String(P.setting(key));
      if (key === 'speech' && value === 'ask') value = '';
      seg.querySelectorAll('button').forEach(b => {
        b.classList.toggle('on', b.dataset.v === value);
        b.setAttribute('aria-pressed', b.dataset.v === value ? 'true' : 'false');
        if (key === 'speech') b.disabled = (b.dataset.v === 'check' && !AF.Speech.canCheck) || (b.dataset.v === 'echo' && !AF.Speech.canEcho);
        b.onclick = () => {
          P.setSetting(key, key === 'limit' ? +b.dataset.v : b.dataset.v);
          Audio.SFX.tap();
          renderGrown();
        };
      });
    });
    $('speech-note').textContent = {
      check: 'The browser does the listening, so the audio goes to its maker — Google, Apple or Microsoft.',
      echo: 'Records a moment and plays it back. Nothing leaves this device.',
      tap: 'The microphone is never used.'
    }[P.setting('speech')] || 'Not chosen yet — Say It! will ask the first time.';

    /* One line at the top of the group, so a grown-up can see where things
       stand without reading six rows. (The same idea as the sentence under
       a phone's own section headings.) */
    const limitNow = P.setting('limit');
    const onOff = (k) => P.setting(k) ? 1 : 0;
    const sounds = onOff('sound') + onOff('nature');
    $('g-sum').textContent = [
      sounds === 2 ? 'Sound and nature sounds are on' : sounds === 1 ? (P.setting('sound') ? 'Sound is on, nature sounds off' : 'Only nature sounds are on') : 'Sound is off',
      limitNow ? `play stops after ${limitNow} min` : 'no play limit',
      P.setting('open') ? 'every level open' : null
    ].filter(Boolean).join(' · ') + '.';

    $('voice-name').textContent = Audio.hasVoice() ? Audio.voiceName() : 'No English voice found on this device';
    $('voice-id').textContent = Audio.hasVoice('id') ? Audio.voiceName('id')
      : 'None found. Add the Indonesian voice in the device’s text-to-speech settings for Bahasa Indonesia.';
    $('stat-char').textContent = P.skin().name + ' the ' + P.skin().species;
    $('stat-offline').textContent = navigator.serviceWorker && navigator.serviceWorker.controller ? 'Yes'
      : location.protocol === 'file:' ? 'Yes (opened from a file)' : 'After the next visit';
  }

  /** Motion off (here, or "reduce motion" on the device) stills the
      bubbles and clouds; sound off stops the birds. */
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function applyWorld() {
    document.body.classList.toggle('still', !P.setting('motion') || reduceMotion.matches);
    Audio.ambience(false);
    Audio.ambience(!$('play').classList.contains('active'));
  }

  /* ============================================================
     wiring
     ============================================================ */

  /* If a script file failed to arrive (a flaky connection, a server
     hiccup), parts of the app would be silently missing. Check that
     everything is here; reload once if not, and say so if it still is not. */
  function allLoaded() {
    const E = AF.Engines || {};
    return !!(AF.Icon && AF.World && AF.Art && AF.Profile && AF.Audio && AF.Speech && AF.FX && AF.Levels && AF.Gen &&
      E.choose && E.order && E.build && E.memory && E.maze && E.speak && E.story && E.song && E.breathe &&
      E.sort && E.match && E.trace && E.pop && E.code && E.lesson && E.intro && AF.Drag &&
      // (12 since the party edition left Story Time out of content/play.js)
      ['phonics', 'english', 'bahasa', 'math'].every(id => AF.module(id)) && AF.registry && AF.registry.length >= 12);
  }

  function boot() {
    if (!allLoaded()) {
      let tried = false;
      try { tried = sessionStorage.getItem('af.reload') === '1'; sessionStorage.setItem('af.reload', '1'); } catch (e) { tried = true; }
      if (!tried) { location.reload(); return; }
      document.body.insertAdjacentHTML('beforeend',
        '<div class="sheet"><div class="sheet-card"><h2>Something did not load</h2><p class="sheet-sub">Please check the connection, then close and open the app again.</p></div></div>');
      return;
    }
    try { sessionStorage.removeItem('af.reload'); } catch (e) { /* no-op */ }

    // Any first touch unlocks audio on phones.
    document.addEventListener('pointerdown', () => Audio.unlock(), { once: true });
    // a modest device skips the costliest drawing (screens.css: body.lite)
    const mem = navigator.deviceMemory, cores = navigator.hardwareConcurrency;
    document.body.classList.toggle('lite', mem ? mem <= 4 : !!cores && cores <= 4);
    // Every touch gets an answer: a ring where the finger lands, and
    // the next screen opens out from that spot.
    document.addEventListener('pointerdown', (e) => {
      const root = document.documentElement;
      root.style.setProperty('--ox', (e.clientX / window.innerWidth * 100).toFixed(1) + '%');
      root.style.setProperty('--oy', (e.clientY / window.innerHeight * 100).toFixed(1) + '%');
      if (!e.target.closest('input')) AF.FX.ripple(e.clientX, e.clientY);
    }, true);

    document.querySelectorAll('[data-home]').forEach(b =>
      b.addEventListener('click', () => { Audio.SFX.tap(); goHome(); }));
    $('play-back').addEventListener('click', () => { Audio.SFX.tap(); backToMap(); });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('.hud [data-act]');
      if (b) hudAction(b.dataset.act);
    });

    $('home-char').addEventListener('click', () => {
      Audio.unlock();
      Art.react($('home-char'), 'cheer');
      Audio.say(P.skin().cheer);
      AF.FX.sparkleAt($('home-char'), 10);
    });
    $('grown-close').addEventListener('click', () => {
      Audio.SFX.tap();
      sheet('grown', false);
      const on = (document.querySelector('.screen.active') || {}).id;      // settings may have changed what shows
      if (on === 'home') renderHome();
    });

    $('btn-tutor').addEventListener('click', () => { sheet('grown', false); openTutorial(); });
    $('btn-reset').addEventListener('click', function () {
      if (this.dataset.armed) {
        P.reset();
        applyWorld();                      // the settings are back to their defaults
        this.removeAttribute('data-armed');
        this.textContent = 'Start over';
        sheet('grown', false);
        renderPick();
        show('pick');
      } else {
        this.dataset.armed = '1';
        this.textContent = 'Tap again to erase everything';
        setTimeout(() => {
          this.removeAttribute('data-armed');
          this.textContent = 'Start over';
        }, 4000);
      }
    });

    // Count time played, a quarter-minute at a time, only while on screen.
    setInterval(() => {
      if (document.visibilityState !== 'visible' || !P.character) return;
      if ($('pick').classList.contains('active')) return;
      if (!$('grown').hidden) return;
      P.addPlay(15000);
    }, 15000);

    // Leaving the app mid-level must not leave the microphone or the voice running.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { Audio.stop(); AF.Speech.cancel(); }
    });

    // Offline support. Needs http(s); from a file:// it simply is not used.
    // Registered only once the page has finished loading, so storing the
    // app for offline use never competes with loading it.
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      const reg = () => navigator.serviceWorker.register('sw.js').catch(() => {});
      if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
    }

    applyWorld();
    reduceMotion.addEventListener('change', applyWorld);
    // The level map is laid out for the screen's shape, so redraw it if that changes.
    let turning = 0;
    if (document.fonts) document.fonts.ready.then(fitSigns);
    window.addEventListener('resize', () => {
      fitSigns();
      clearTimeout(turning);
      turning = setTimeout(() => {
        if ($('map').classList.contains('active') && current.module) openMap(current.module, current.tier);
        else if ($('area').classList.contains('active')) openArea(current.area);
      }, 250);
    });

    // First time: pick one of the party friends. A guest who has one
    // already lands back on the quest until it is walked.
    if (!P.character) { renderPick(); show('pick'); }
    else if (questOn()) openQuest();
    else { renderHome(); show('home'); }

    /* The phone's own Back — the Android button, and the swipe in from the
       left edge on an iPhone — is the one gesture a four-year-old reliably
       finds. The app is the first page in the tab (a guest opens it from the
       QR code or a message), so without this it leaves the app altogether
       and a grown-up has to find the link again. One spare history entry is
       kept ahead of us; Back spends it, we put it straight back, and the
       press is spent on the app's own way out instead: the sheet on top if
       there is one, otherwise this screen's Back. On the picker, the quest
       and Home there is nowhere to go, so the press does nothing, which is
       what a child expects from the first screen. */
    history.pushState({ af: 1 }, '');
    addEventListener('popstate', () => {
      history.pushState({ af: 1 }, '');
      const top = openSheets.length && openSheets[openSheets.length - 1].el;
      const out = top && top.querySelector('[data-esc]');
      if (out) { out.click(); return; }
      const back = document.querySelector('.screen.active [data-act="back"], .screen.active #play-back');
      if (back) back.click();
    });

    deepLink();
  }

  /* A way to jump straight to a screen, for testing and demos:
       ?go=home | parents | tutorial | journey | quest | area:stem | map:math | map:math:4 | play:phonics:ph1-1 | play:maze:m3
     Add &friend=2 to start as the third party friend (only before one is chosen).
     A link can't get past the grown-up check: ?go=parents and &speech=check still ask the sum. */
  function deepLink() {
    const q = new URLSearchParams(location.search);
    const go = q.get('go');
    if (!go) return;
    /* A guest must never be jumped past the party. Any `?go=` on the link —
       a leftover from testing, a typo, a retired level id — ends up at
       show('home'), which would hand them Pinkfong with no choice, the
       tutorial marked as seen, and no Petualangan Pesta, no cake and no
       certificate, with nothing looking broken. The quest comes first. */
    if (questOn() && go !== 'quest') return;
    if (!P.character) P.chooseCharacter(Art.PRESETS[+q.get('friend') || 0]);
    P.markTutorial();
    const part = go.split(':');
    const mod = AF.module(part[1]);
    renderHome();
    show('home');
    if (part[0] === 'pick') { renderPick(); show('pick'); }
    else if (part[0] === 'parents') gate(renderGrown);
    else if (part[0] === 'tutorial') openTutorial();
    else if (part[0] === 'area') openArea(part[1]);
    else if (part[0] === 'journey') openJourney();
    else if (part[0] === 'quest') openQuest();
    else if (part[0] === 'map' && mod) {
      const stage = parseInt(part[2], 10);
      openMap(mod, Number.isFinite(stage) ? stage : null);
    }
    else if (part[0] === 'play' && mod) {
      const i = Math.max(0, mod.levels.findIndex(l => l.id === part[2]));
      const play = () => startLevel(mod, mod.levels[i], i);
      const speech = ['check', 'echo', 'tap'].indexOf(q.get('speech')) >= 0 ? q.get('speech') : 'tap';
      if (P.setting('speech') !== 'ask') play();
      // Sending audio off the device needs a grown-up, as it does in the Say It! question.
      else if (speech === 'check') gate(() => { P.setSetting('speech', speech); play(); });
      else { P.setSetting('speech', speech); play(); }
    }
  }

  AF.App = { goHome: goHome, openArea: openArea, openMap: openMap, startLevel: startLevel,
    openQuest: openQuest, showCertificate: showCertificate,
    finishLevel: finishLevel };   // (finishLevel: for testing a level's ending)

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.AF = window.AF || {});
