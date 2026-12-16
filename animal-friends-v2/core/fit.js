/* ============================================================
   fit.js — which way round the screen should be (v4.2)
   ------------------------------------------------------------
   A tablet plays sideways, everywhere in the app. A phone turns
   sideways only for coding, where the board goes from 331x83 to
   384x96 — a third more room — and the six controls stop sitting in
   two muddled rows (screens.css, engines.css). The maze is NOT in
   that list, measured 2026-12-02: sideways its board stays 331px, the
   same as upright, while the arrow buttons shrink 70px to 62px. Its
   only gain is the pad moving under the right thumb, which is not
   worth asking a parent to turn the phone for. Memory stays as it is
   held too: on a phone its cards come out 134% bigger upright.

   Browsers let a page lock the screen only in fullscreen or as an
   installed app (the manifest asks for fullscreen), and iOS Safari
   never does — it has no screen.orientation.lock at all — so every
   lock is a polite try and a refusal is swallowed: the layout works
   both ways round anyway. Because the turn usually cannot be taken,
   the app asks for it instead: a menu screen that wants landscape and
   is still held upright gets one small tip, before a game rather than
   over one. It never blocks the child, it goes by itself, and a tap
   puts it away for good. Whether it is needed is judged by where the
   screen actually is, never by the lock's answer: Chrome resolves
   lock() in a window it cannot rotate, so the promise proves nothing.

   It only watches: body[data-screen] (set by core/app.js) and the
   game on the stage (#play-host). No other file calls it.
   ============================================================ */
(function (AF) {
  'use strict';

  const SIDEWAYS_GAMES = '.stage-code';
  const HINT_KEY = 'af-turn-tip';
  const so = window.screen && screen.orientation;
  const portrait = window.matchMedia('(orientation: portrait)');
  const coarse = window.matchMedia('(pointer: coarse)');

  // The device, not the window: a tablet is a touch screen whose shorter side is 600 CSS px or more.
  const touch = () => coarse.matches || navigator.maxTouchPoints > 0;
  const shortSide = () => Math.min(screen.width || innerWidth, screen.height || innerHeight);
  const kind = () => !touch() ? 'desktop' : shortSide() >= 600 ? 'tablet' : 'phone';

  let want = null;      // 'landscape' or null (free)
  let locked = null;    // what the browser actually agreed to
  let turn = 0;         // so a late answer to an old request is ignored

  function wanted() {
    const k = kind();
    if (k === 'tablet') return 'landscape';
    if (k !== 'phone' || document.body.dataset.screen !== 'game') return null;
    const host = document.getElementById('play-host');
    return host && host.querySelector(SIDEWAYS_GAMES) ? 'landscape' : null;
  }

  function lock(w) {
    const mine = ++turn;
    try {
      Promise.resolve(so.lock(w)).then(() => {
        if (mine === turn) { locked = w; hint(); return; }
        // the answer came after the child had moved on: let the screen go again
        if (want !== w) { try { so.unlock(); } catch (e) { /* nothing to undo */ } }
      }, () => { if (mine === turn) { locked = null; hint(); } });
    } catch (e) { locked = null; hint(); }
  }

  function unlock() {
    turn++;
    if (locked) { try { so.unlock(); } catch (e) { /* nothing to undo */ } }
    locked = null;
  }

  /** Asks again whenever where the child is (or fullscreen) changes. */
  function apply(again) {
    const w = wanted();
    if (!again && w === want) { hint(); return; }
    want = w;
    if (so && typeof so.lock === 'function') { if (w) lock(w); else unlock(); }
    hint();
  }

  /* ---------- the tip: a tablet held upright that could not be turned ---------- */
  let tip = null, tipShown = false, tipTimer = 0;
  const tipOff = () => { try { return localStorage.getItem(HINT_KEY) === 'off'; } catch (e) { return false; } };

  function hideTip(forGood) {
    clearTimeout(tipTimer);
    if (tip) tip.classList.remove('on');
    if (forGood) { try { localStorage.setItem(HINT_KEY, 'off'); } catch (e) { /* private window: just this time */ } }
  }

  /* The app ASKS, because it so often cannot TURN. The tip comes up
     wherever the layout wants landscape and the screen is still upright:
     a tablet on any screen, a phone that has just opened the maze or
     coding. What decides is where the screen actually IS, never what the
     lock promise said — Chrome resolves lock() in a window it cannot
     rotate (so the old `locked !== 'landscape'` test silently swallowed
     the tip), and iOS has no lock() to call. It is only a suggestion:
     nothing is blocked, the game is already playable as held, it goes by
     itself after a few seconds, and a tap puts it away for good.
     It stands down for a sheet or the cake, which own the screen, and
     never comes up over a game in play: a phone's game screen upright
     has no room left (the band under Back and Home is the friend's
     bubble and his Say-it-again button, which nothing may cover), and
     a banner across the task the friend has just set is the wrong
     moment to ask. So the ask lands before the game, not inside it. */
  const tipWanted = () => want === 'landscape' && portrait.matches && !tipOff()
    && document.body.dataset.screen !== 'game'
    && !document.querySelector('.sheet:not([hidden]), .party.is-on');

  function hint() {
    // it goes (or never comes) once the tablet is turned, the lock works, or the child moves on from Home
    if (!tipWanted()) { hideTip(false); return; }
    if (tipShown) return;
    tipShown = true;                                   // (once a visit, and never once put away)
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'fit-hint';
      tip.setAttribute('role', 'status');
      tip.innerHTML = `
        <svg class="fit-hint-ic" viewBox="0 0 48 48" aria-hidden="true">
          <rect x="15" y="6" width="18" height="28" rx="4" class="a"/><rect x="8" y="22" width="32" height="20" rx="4"/>
          <path d="M38 8a12 12 0 0 1 4 9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M39 18l3.5 0.5 1-3.6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <span>Turn sideways for bigger games</span>
        <button class="fit-hint-x" aria-label="Hide this tip">×</button>`;
      tip.addEventListener('click', () => hideTip(true));
      document.body.appendChild(tip);
    }
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => {
      if (!tipWanted()) return;
      tip.classList.add('on');
      tipTimer = setTimeout(() => hideTip(false), 8000);
    }, 1200);
  }

  /* ---------- the whole screen ---------- */
  /* Installed, the manifest asks for fullscreen and the app simply opens
     that way. Opened as a link -- which is how a party guest opens it --
     only a tap can ask, so the child's very first tap asks once.

     Once, and never again: if a grown-up presses Escape or swipes the bars
     back, the app takes that as the answer and stops asking. Asking on
     every tap would turn a child's game into a fight with the browser.

     On an iPhone there is nothing to call: Safari gives a page no
     fullscreen at all there (only a video gets it). Added to the Home
     Screen it still opens without the browser's bars, which is as close
     as that device comes, and `apple-mobile-web-app-capable` in the page
     already asks for that. A refusal anywhere else is swallowed: the
     layout has always worked inside a tab and still does. */
  let askDone = false;
  const whole = () => document.fullscreenElement || document.webkitFullscreenElement;

  function askWhole() {
    if (askDone || whole()) return;
    const el = document.documentElement;
    const go = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!go) { askDone = true; return; }             // iPhone: nothing to ask
    askDone = true;
    try { Promise.resolve(go.call(el, { navigationUI: 'hide' })).catch(() => {}); }
    catch (e) { /* a browser that refuses outright: stay in the tab */ }
  }

  /* ---------- watching ---------- */
  let queued = false;
  const soon = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; apply(false); }); } };

  function start() {
    new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ['data-screen'] });
    const host = document.getElementById('play-host');
    if (host) new MutationObserver(soon).observe(host, { childList: true });
    // the first tap asks for the whole screen; a grown-up leaving it ends the asking
    document.addEventListener('click', askWhole, { once: true });
    // fullscreen or an installed app may allow what a tab did not
    document.addEventListener('fullscreenchange', () => apply(true));
    document.addEventListener('webkitfullscreenchange', () => apply(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) apply(true); });
    const onTurn = () => { if (!portrait.matches) hideTip(false); soon(); };
    if (portrait.addEventListener) portrait.addEventListener('change', onTurn); else portrait.addListener(onTurn);
    apply(true);
  }

  /* Is this level's game one of the ones laid out sideways? Asked by the
     quest road, so the glyph on a card and the turn the app asks for can
     never drift apart: both read SIDEWAYS_GAMES, and a game's stage class
     is `stage-` plus its own type. */
  const sideways = (level) => !!(level && level.type && SIDEWAYS_GAMES.split(',')
    .some(sel => sel.trim() === '.stage-' + level.type));

  AF.Fit = { kind: kind, wanted: wanted, sideways: sideways,
    state: () => ({ kind: kind(), want: want, locked: locked }) };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window.AF = window.AF || {});
