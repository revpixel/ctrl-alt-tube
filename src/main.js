// Page world: everything that needs YouTube's own player object.
(() => {
  const CACHE = 'ctrl-alt-tube';
  const root = document.documentElement;
  const $ = (q, el = document) => el.querySelector(q);
  const EMBED = location.pathname.startsWith('/embed/');
  const CHAT = location.pathname.startsWith('/live_chat');
  const POPUP = window === top && window.name === 'ctrl-alt-tube-popup';
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

  // Extension storage is async, but the format and experiment switches must be in place before
  // YouTube's scripts run. So the last known settings are cached here and read synchronously.
  let S = null;
  try { S = JSON.parse(localStorage.getItem(CACHE)); } catch { /* storage blocked in some embeds */ }

  // Toggled from the buttons for this tab only; null means "follow the settings".
  const live = { wide: null, cinema: null, cards: null, comments: null, related: null, filters: null, boost: null };
  const on = (name, key) => live[name] ?? !!S?.[key];
  const getPlayer = () => $('#movie_player');
  const getVideo = () => $('#movie_player video.html5-main-video') || $('#movie_player video');
  const isAd = (p) => p?.classList.contains('ad-showing');
  const isWatch = () => location.pathname === '/watch';
  const inPlaylist = () => new URLSearchParams(location.search).has('list');

  // ---------------------------------------------------------------- early hooks

  const blockedType = (type) => {
    if (!S || typeof type !== 'string') return false;
    if (S.blockwebmformats && /webm|vp0?9|av01/i.test(type)) return true;
    const fps = /framerate=(\d+)/i.exec(type);
    return S.blockhfrformats && !!fps && +fps[1] > 30;
  };
  for (const C of [window.MediaSource, window.ManagedMediaSource]) {
    if (!C) continue;
    const orig = C.isTypeSupported;
    C.isTypeSupported = function (type) { return !blockedType(type) && orig.call(C, type); };
  }
  if (navigator.mediaCapabilities) {
    const orig = MediaCapabilities.prototype.decodingInfo;
    MediaCapabilities.prototype.decodingInfo = function (cfg) {
      const v = cfg?.video;
      if (v && (blockedType(v.contentType) || (S?.blockhfrformats && v.framerate > 31))) {
        return Promise.resolve({ supported: false, smooth: false, powerEfficient: false, configuration: cfg });
      }
      return orig.apply(this, arguments);
    };
  }

  if (S?.blockmodernplayer || S?.blockultrawide) {
    const names = [];
    if (S.blockmodernplayer) names.push('delhi_modern_web_player\\w*');
    if (S.blockultrawide) names.push('kevlar_watch_max_player_width');
    const re = new RegExp(`^(${names.join('|')})$`);
    const strip = (cfg) => {
      for (const k of Object.keys(cfg?.EXPERIMENT_FLAGS || {})) if (re.test(k)) cfg.EXPERIMENT_FLAGS[k] = false;
      for (const c of Object.values(cfg?.WEB_PLAYER_CONTEXT_CONFIGS || {})) {
        if (c?.serializedExperimentFlags) c.serializedExperimentFlags = c.serializedExperimentFlags.split('&').filter((f) => !re.test(f.split('=')[0])).join('&');
      }
    };
    let ytcfg;
    Object.defineProperty(window, 'ytcfg', {
      configurable: true,
      get: () => ytcfg,
      set(v) {
        ytcfg = v;
        if (typeof v?.set !== 'function') return;
        const orig = v.set;
        v.set = function (a, value) {
          try { strip(typeof a === 'object' ? a : { [a]: value }); } catch { /* never break the page */ }
          return orig.apply(this, arguments);
        };
      },
    });
  }

  // ---------------------------------------------------------------- settings -> page

  const rowStyle = document.createElement('style');

  function applyPage() {
    if (!S) return;
    const tokens = Object.keys(S).filter((k) => S[k] === true && !['wideplayer', 'hidecomments', 'hiderelated', 'hidecardsendscreens'].includes(k));
    if (on('wide', 'wideplayer')) tokens.push('wideplayer');
    if (on('comments', 'hidecomments')) tokens.push('hidecomments');
    if (on('related', 'hiderelated')) tokens.push('hiderelated');
    if (on('cards', 'hidecardsendscreens')) tokens.push('hidecardsendscreens');
    if (S.theme === 'colors') tokens.push('themecolors', ...(S.preset === 'Cyberdyne' ? ['cyberdyne'] : []));
    if (S.gridvideos || S.gridchannelvideos) tokens.push('customrows');
    if (POPUP) tokens.push('popup');
    if (Array.isArray(S.logo)) tokens.push(...S.logo);
    root.setAttribute('cat', tokens.join(' '));

    if (S.theme !== 'off') root.setAttribute('dark', '');
    for (const k of ['accent', 'background', 'second', 'hover', 'text', 'dim']) root.style.setProperty('--cat-' + k, S['color' + k]);
    root.style.setProperty('--cat-logo-color', S.logocustomcolor);
    root.style.setProperty('--cat-logo-size', (S.logosize || 100) / 100);

    const rule = (sel, prop, n) => (n ? `${sel}{--ytd-rich-grid-${prop}:${n} !important}` : '');
    const notCh = 'ytd-browse:not([page-subtype="channels"]) ytd-rich-grid-renderer';
    const ch = 'ytd-browse[page-subtype="channels"] ytd-rich-grid-renderer';
    rowStyle.textContent = [
      rule(notCh, 'items-per-row', S.gridvideos), rule(notCh, 'slim-items-per-row', S.gridshorts), rule(notCh, 'posts-per-row', S.gridposts),
      rule(ch, 'items-per-row', S.gridchannelvideos), rule(ch, 'slim-items-per-row', S.gridchannelshorts), rule(ch, 'posts-per-row', S.gridposts),
    ].join('');
    if (!rowStyle.isConnected) (document.head || root).append(rowStyle);
    paint();
  }

  // YouTube's colours live in variables with generated names that change over time, and its
  // experiments can outrank its own dark theme. So find its dark palette at run time, swap in
  // our colours by value, and re-declare the lot where nothing can outrank it.
  const themeStyle = document.createElement('style');
  const SWAP = { '#0f0f0f': '--cat-background', '#212121': '--cat-second', '#282828': '--cat-second', '#181818': '--cat-second', '#272727': '--cat-hover', '#3f3f3f': '--cat-hover',
    '#f1f1f1': '--cat-text', '#aaa': '--cat-dim', '#aaaaaa': '--cat-dim', '#3ea6ff': '--cat-accent', '#65b8ff': '--cat-accent' };
  let painted = '';
  function paint() {
    if (!S || S.theme === 'off') { painted = ''; themeStyle.remove(); return; }
    const vars = new Map();
    const walk = (rules) => {
      for (const r of rules) {
        if (r.selectorText && /^(html)?\[dark\]$/.test(r.selectorText)) for (const n of r.style) { if (n.startsWith('--')) vars.set(n, r.style.getPropertyValue(n).trim()); }
        else if (!r.selectorText && r.cssRules) walk(r.cssRules);
      }
    };
    for (const s of [...document.styleSheets, ...document.adoptedStyleSheets]) {
      if (s.ownerNode === themeStyle) continue;
      try { walk(s.cssRules); } catch { /* another site's stylesheet */ }
    }
    const key = S.theme + vars.size;
    if (key === painted && themeStyle.isConnected) return;
    painted = key;
    const colors = S.theme === 'colors';
    const value = (v) => (colors && SWAP[v.toLowerCase()] ? `var(${SWAP[v.toLowerCase()]})` : v);
    themeStyle.textContent = `html[dark], html [dark] {${[...vars].map(([n, v]) => `${n}:${value(v)} !important`).join(';')}}`;
    (document.head || root).append(themeStyle);
  }
  addEventListener('load', paint);

  function apply() {
    applyPage();
    if (CHAT) return;
    applyFilters();
    mountToolbar();
    updateCinema();
    updateMini();
    relayout();
  }

  // ---------------------------------------------------------------- Shorts

  // Asked for once, since a second request cancels the first, then again if the page is still here.
  let left = 0;
  function leave(url) {
    if (Date.now() - left < 1500) return;
    left = Date.now();
    location.replace(url);
    setTimeout(handleShorts, 1600);
  }
  function handleShorts() {
    const id = /^\/shorts\/([\w-]+)/.exec(location.pathname)?.[1];
    if (!S || window !== top || !location.pathname.startsWith('/shorts')) return;
    if (S.preventShorts) leave('/');
    else if (S.convertshorts && id) leave('/watch?v=' + id);
  }
  document.addEventListener('click', (e) => {
    if (!S?.convertshorts || S.preventShorts || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const a = e.target.closest?.('a[href^="/shorts/"]');
    const id = a && /^\/shorts\/([\w-]{6,})/.exec(a.getAttribute('href'))?.[1];
    if (!id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    location.href = '/watch?v=' + id;
  }, true);

  // ---------------------------------------------------------------- on-screen message

  let toastTimer;
  function toast(text) {
    const p = getPlayer();
    if (!p) return;
    let t = $('.cat-toast', p);
    if (!t) { t = document.createElement('div'); t.className = 'cat-toast'; t.setAttribute('role', 'status'); p.append(t); }
    t.textContent = text;
    t.classList.add('cat-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('cat-show'), 900);
  }

  // ---------------------------------------------------------------- speed and volume

  let speed = null; // what we last chose; survives moving between videos in this tab
  const round = (n) => Math.round(n * 100) / 100;
  const fmt = (n) => `${round(n)}×`;

  function setSpeed(n, quiet) {
    const p = getPlayer(), v = getVideo();
    if (!p || !v || isAd(p)) return;
    speed = round(Math.min(16, Math.max(0.07, n)));
    if (p.getAvailablePlaybackRates?.().includes(speed)) p.setPlaybackRate(speed);
    if (v.playbackRate !== speed) v.playbackRate = speed;
    if (!quiet) toast('Speed ' + fmt(speed));
    refreshToolbar();
  }
  function stepSpeed(dir) {
    const v = getVideo();
    if (!v) return;
    if (S.overridespeeds) return setSpeed(v.playbackRate + dir * S.speedvariation);
    const rates = getPlayer().getAvailablePlaybackRates?.() || [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    const next = dir > 0 ? rates.find((r) => r > v.playbackRate + 0.001) : rates.findLast((r) => r < v.playbackRate - 0.001);
    setSpeed(next ?? v.playbackRate);
  }
  function stepVolume(dir) {
    const p = getPlayer();
    const vol = Math.min(100, Math.max(0, p.getVolume() + dir * S.volumevariation));
    if (vol > 0 && p.isMuted?.()) p.unMute();
    p.setVolume(vol);
    toast(`Volume ${vol}%`);
  }

  let swallowMenu = false;
  document.addEventListener('wheel', (e) => {
    if (!S || !e.deltaY || !e.target.closest?.('#movie_player') || e.target.closest('.ytp-popup, .ytp-fullscreen-grid, .cat-panel')) return;
    const right = !!(e.buttons & 2);
    const wantSpeed = S.controlspeed && (S.controlspeedmousebutton ? right : e.ctrlKey);
    const wantVolume = !wantSpeed && S.controlvolume && !e.ctrlKey && (!S.controlvolumemousebutton || right);
    if (!wantSpeed && !wantVolume) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (right) swallowMenu = true;
    const dir = (e.deltaY < 0 ? 1 : -1) * (S.reversemousewheeldirection ? -1 : 1);
    if (wantSpeed) stepSpeed(dir); else stepVolume(dir);
  }, { capture: true, passive: false });
  document.addEventListener('mousedown', () => { swallowMenu = false; }, true);
  document.addEventListener('contextmenu', (e) => {
    if (swallowMenu) { swallowMenu = false; e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (!S?.overridespeeds || (e.key !== '<' && e.key !== '>') || e.ctrlKey || e.metaKey || e.altKey || !getVideo()) return;
    if (!isWatch() && !EMBED) return;
    if (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    stepSpeed(e.key === '>' ? 1 : -1);
  }, true);

  // ---------------------------------------------------------------- quality

  const LEVELS = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  function setQuality(want) {
    const p = getPlayer();
    const have = p?.getAvailableQualityLevels?.() || [];
    if (!have.length) return false;
    // Best level that doesn't exceed the one asked for; otherwise the lowest there is.
    const q = want === 'auto' ? 'auto' : LEVELS.slice(LEVELS.indexOf(want)).find((l) => have.includes(l)) || LEVELS.findLast((l) => have.includes(l));
    if (!q) return false;
    p.setPlaybackQualityRange(q, q);
    return true;
  }
  function wantedQuality(full) {
    const kind = EMBED || POPUP ? 'embeds' : inPlaylist() ? 'playlists' : 'videos';
    return S['quality' + kind + (full ? 'fullscreen' : '')];
  }
  let beforeFull = null;
  document.addEventListener('fullscreenchange', () => {
    if (!S) return;
    const full = !!document.fullscreenElement;
    if (S.selectqualityfullscreenon) {
      if (full) { beforeFull = getPlayer()?.getPlaybackQuality?.(); setQuality(wantedQuality(true)); }
      else if (S.selectqualityfullscreenoff && beforeFull) { setQuality(beforeFull); beforeFull = null; }
    }
    updateCinema();
    updateMini();
  });

  // ---------------------------------------------------------------- video lifecycle
  // Media events don't bubble but do pass through the capture phase, which makes the
  // document a stable place to watch YouTube's player from.

  let videoId = null, qualityDone = false, firstVideo = true, theaterDone = false;
  // Prerendered pages report "hidden" too, but they were opened in the foreground.
  let openedHidden = document.hidden && !document.prerendering;
  let holdPlay = false;
  const bus = window.BroadcastChannel ? new BroadcastChannel('ctrl-alt-tube') : null;
  if (bus) bus.onmessage = () => {
    if (!S?.pausevideos || (POPUP && S.ignorepopupplayer)) return;
    const v = getVideo();
    if (v && !v.paused) getPlayer().pauseVideo?.();
  };

  function onMedia(e) {
    const v = e.target;
    if (!S || !(v instanceof HTMLVideoElement)) return;
    if (S.removeShortsPlayback && location.pathname.startsWith('/shorts') && v.closest('ytd-shorts') && (e.type === 'play' || e.type === 'playing')) { v.pause(); return; }
    const p = v.closest('#movie_player');
    if (!p || !(isWatch() || EMBED)) return;

    const id = p.getVideoData?.().video_id;
    if (id && id !== videoId) newVideo(p, id);

    if ((e.type === 'play' || e.type === 'playing') && holdPlay) {
      // YouTube may try again when the tab comes forward, so hold until the viewer does something.
      if (S.stopvideos) p.stopVideo(); else p.pauseVideo();
      return;
    }
    if (isAd(p)) return;
    if (!qualityDone && (e.type === 'loadeddata' || e.type === 'playing')) {
      qualityDone = !S.selectquality || setQuality(wantedQuality(S.selectqualityfullscreenon && !!document.fullscreenElement));
    }
    if (e.type === 'loadeddata' || e.type === 'playing') {
      // YouTube resets custom speeds on every new stream; live streams must stay at 1.
      if (speed !== null && v.playbackRate !== speed && !p.getVideoData?.().isLive) setSpeed(speed, true);
      mountToolbar();
    }
    if (e.type === 'ratechange') {
      // Follow changes made in YouTube's own menu, but not resets while a stream loads.
      if (!v.paused && v.readyState >= 3) { speed = round(v.playbackRate); refreshToolbar(); }
    }
    if (e.type === 'playing' && S.pausevideos && !document.hidden) bus?.postMessage('pause');
  }
  for (const t of ['loadeddata', 'play', 'playing', 'ratechange']) document.addEventListener(t, onMedia, true);

  for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => { holdPlay = false; }, true);

  function newVideo(p, id) {
    videoId = id;
    qualityDone = false;
    loop.start = loop.end = null;
    if (S.blockautoplay && !POPUP && !EMBED && !(S.ignoreplaylists && inPlaylist())) holdPlay = openedHidden || S.pauseforegroundtab;
    openedHidden = false;
    if (firstVideo) {
      firstVideo = false;
      if (S.defaultvolume) p.setVolume?.(S.volume);
      if (S.speed !== 1) speed = S.speed;
      if (S.boostvolume) setBoost(true);
    }
    autoplayTries = 8;
    if (loop.on) p.setLoopVideo?.(true);
    applyFilters();
    refreshToolbar();
  }

  // The switch arrives late and ignores early clicks, so keep checking for the first few
  // seconds of each video. After that it's the viewer's to change.
  let autoplayTries = 0, autoplayClick = 0;
  function autoplayOff() {
    const t = $('#movie_player .ytp-autonav-toggle-button');
    // Only count checks once the switch is there, and leave a gap so a slow click isn't undone by a second one.
    if (!S.disableautoplay || autoplayTries <= 0 || !t?.offsetParent || isAd(getPlayer())) return;
    autoplayTries--;
    if (t.getAttribute('aria-checked') !== 'true' || Date.now() - autoplayClick < 2000) return;
    autoplayClick = Date.now();
    (t.closest('button') || t).click();
  }

  // ---------------------------------------------------------------- watch page

  let pageUrl = '';
  function onPage() {
    handleShorts();
    if (!S || CHAT) return;
    if (S.theme !== 'off' && !root.hasAttribute('dark')) root.setAttribute('dark', '');
    paint();
    updateCinema();
    updateMini();
    if (!isWatch()) return;
    if (pageUrl !== location.href) {
      pageUrl = location.href;
      sorted = expanded = false;
    }
    tick();
  }
  document.addEventListener('yt-navigate-start', handleShorts);
  document.addEventListener('yt-navigate-finish', onPage);

  let sorted = false, expanded = false;
  function tick() {
    if (!S || !isWatch()) return;
    const flexy = $('ytd-watch-flexy');
    if (!theaterDone && flexy && getPlayer()?.getVideoData) {
      if ((S.theatermode || S.wideplayer || POPUP) && !flexy.hasAttribute('theater') && !flexy.hasAttribute('fullscreen')) {
        $('#movie_player .ytp-size-button')?.click();
      }
      theaterDone = flexy.hasAttribute('theater') || !(S.theatermode || S.wideplayer || POPUP);
      if (theaterDone) relayout();
    }
    if (S.newestcomments && !sorted) {
      const menu = $('ytd-comments ytd-comments-header-renderer yt-sort-filter-sub-menu-renderer');
      const items = menu && menu.querySelectorAll('tp-yt-paper-listbox a');
      if (items?.length === 2) { sorted = true; items[1].click(); }
    }
    if (S.expanddescription && !expanded) {
      const btn = $('ytd-watch-metadata ytd-text-inline-expander #expand');
      if (btn && btn.offsetParent) { expanded = true; btn.click(); }
    }
    autoplayOff();
    mountToolbar();
  }
  // Cheap poll: these parts arrive lazily and YouTube fires no event for them.
  if (!CHAT) setInterval(() => { if (!document.hidden) tick(); }, 700);

  const relayout = () => requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));

  function toggleWide() {
    const flexy = $('ytd-watch-flexy');
    const next = !(on('wide', 'wideplayer') && flexy?.hasAttribute('theater'));
    live.wide = next;
    if (flexy && next !== flexy.hasAttribute('theater') && (next || !S.theatermode)) $('#movie_player .ytp-size-button')?.click();
    applyPage();
    relayout();
    refreshToolbar();
  }

  function centerPlayer() {
    const r = getPlayer()?.getBoundingClientRect();
    if (r) window.scrollTo({ top: scrollY + r.top - (innerHeight - r.height) / 2, behavior: REDUCED.matches ? 'auto' : 'smooth' });
  }

  // ---------------------------------------------------------------- cinema mode
  // Four panels around the player: no z-index fights with YouTube's own layers.

  let cinema = null, cinemaFrame = 0;
  function updateCinema() {
    const show = S && on('cinema', 'cinemamode') && isWatch() && !POPUP && !document.fullscreenElement;
    if (!show) { cancelAnimationFrame(cinemaFrame); cinemaFrame = 0; cinema?.remove(); refreshToolbar(); return; }
    if (!cinema) {
      cinema = document.createElement('div');
      cinema.className = 'cat-cinema';
      for (let i = 0; i < 4; i++) cinema.append(document.createElement('div'));
    }
    cinema.style.setProperty('--c', S.backdropcolor);
    cinema.style.opacity = S.backdropopacity / 100;
    if (!cinema.isConnected) document.body.append(cinema);
    if (!cinemaFrame) {
      const draw = () => {
        const r = getPlayer()?.getBoundingClientRect();
        if (r) {
          const box = (i, l, t, w, h) => { cinema.children[i].style.cssText = `left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`; };
          const top = Math.max(0, r.top), bottom = Math.max(0, r.bottom);
          box(0, 0, 0, innerWidth, top);
          box(1, 0, bottom, innerWidth, innerHeight - bottom);
          box(2, 0, top, r.left, bottom - top);
          box(3, r.right, top, innerWidth - r.right, bottom - top);
        }
        cinemaFrame = requestAnimationFrame(draw);
      };
      draw();
    }
    refreshToolbar();
  }
  function toggleCinema() {
    live.cinema = !on('cinema', 'cinemamode');
    if (S.cinemamodewideplayer && on('wide', 'wideplayer') !== live.cinema) toggleWide();
    updateCinema();
  }

  // ---------------------------------------------------------------- mini player

  function updateMini() {
    if (!S || CHAT || EMBED) return;
    const flexy = $('ytd-watch-flexy');
    const holder = flexy && (flexy.hasAttribute('theater') ? $('#full-bleed-container', flexy) : $('#player', flexy));
    const show = S.miniplayer && isWatch() && !POPUP && !document.fullscreenElement && holder && holder.offsetHeight > 0 && holder.getBoundingClientRect().bottom < 60;
    if (!!show === root.hasAttribute('cat-mini')) return;
    if (show) {
      const [w, h] = S.miniplayersize.split('x').map(Number);
      const k = Math.min(1, (innerWidth * 0.9) / w, (innerHeight * 0.9) / h);
      root.style.setProperty('--cat-mini-w', Math.round(w * k) + 'px');
      root.style.setProperty('--cat-mini-h', Math.round(h * k) + 'px');
      root.setAttribute('cat-mini', S.miniplayerposition);
    } else root.removeAttribute('cat-mini');
    relayout();
  }
  addEventListener('scroll', updateMini, { passive: true });

  // ---------------------------------------------------------------- button actions

  function popup() {
    const p = getPlayer();
    const id = p?.getVideoData?.().video_id;
    if (!id) return;
    const [w, h] = S.popuplayersize.split('x').map(Number);
    const q = new URLSearchParams({ v: id, t: Math.floor(p.getCurrentTime()) + 's' });
    const list = new URLSearchParams(location.search).get('list');
    if (list) q.set('list', list);
    p.pauseVideo();
    window.open('/watch?' + q, 'ctrl-alt-tube-popup', `popup,width=${w},height=${h},left=${Math.max(0, screen.availWidth - w - 40)},top=40`);
  }

  function screenshot() {
    const v = getVideo();
    if (!v?.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    c.toBlob((blob) => {
      if (!blob) return toast("Couldn't take a screenshot");
      const a = document.createElement('a');
      const title = (getPlayer().getVideoData?.().title || 'YouTube').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 100);
      a.href = URL.createObjectURL(blob);
      a.download = `${title} ${new Date(v.currentTime * 1000).toISOString().slice(11, 19).replace(/:/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast('Screenshot saved');
    }, 'image/png');
  }

  const flip = { h: false, v: false };
  function applyFilters() {
    const v = getVideo();
    if (!S || !v) return;
    const set = (k, val) => (val ? v.style.setProperty(k, val, 'important') : v.style.removeProperty(k));
    set('filter', on('filters', 'applyvideofilters') && `brightness(${S.filterbrightness}%) contrast(${S.filtercontrast}%) saturate(${S.filtersaturation}%) grayscale(${S.filtergrayscale}%) sepia(${S.filtersepia}%) invert(${S.filterinversion}%) hue-rotate(${S.filterrotation}deg) blur(${S.filterblur}px)`);
    set('scale', (flip.h || flip.v) && `${flip.h ? -1 : 1} ${flip.v ? -1 : 1}`);
  }

  // Routing a video through Web Audio can't be undone, and it's silent until the audio
  // context runs. So connect only once the context is really running.
  let audio = null;
  const wired = new WeakSet();
  function setBoost(want) {
    live.boost = want;
    if (want || audio) {
      audio ||= (() => { const ctx = new AudioContext(); const gain = ctx.createGain(); gain.connect(ctx.destination); return { ctx, gain }; })();
      audio.ctx.resume();
      const connect = () => {
        const v = getVideo();
        if (audio.ctx.state !== 'running' || !v) return;
        if (!wired.has(v)) { audio.ctx.createMediaElementSource(v).connect(audio.gain); wired.add(v); }
        audio.gain.gain.value = live.boost ? S.volumemultiplier : 1;
      };
      audio.ctx.onstatechange = connect;
      connect();
    }
    refreshToolbar();
  }
  for (const t of ['pointerdown', 'keydown']) {
    document.addEventListener(t, () => { if (audio && audio.ctx.state === 'suspended') audio.ctx.resume(); }, { capture: true, passive: true });
  }

  const loop = { on: false, start: null, end: null };
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function toggleLoop(want = !loop.on) {
    loop.on = want;
    if (!want) loop.start = loop.end = null;
    getPlayer()?.setLoopVideo?.(want);
    toast(want ? 'Loop on' : 'Loop off');
    refreshToolbar();
  }
  function markLoop() {
    const t = getVideo()?.currentTime ?? 0;
    if (loop.start === null || loop.end !== null) {
      if (!loop.on) toggleLoop(true);
      loop.start = t; loop.end = null;
      toast(`Loop from ${clock(t)}. Right-click again to set the end.`);
    } else if (t > loop.start + 0.5) {
      loop.end = t;
      toast(`Looping ${clock(loop.start)} to ${clock(t)}`);
    }
    refreshToolbar();
  }

  let reversed = false;
  function playlistItem(offset) {
    const items = [...document.querySelectorAll('ytd-watch-flexy ytd-playlist-panel-renderer ytd-playlist-panel-video-renderer')];
    const i = items.findIndex((x) => x.hasAttribute('selected'));
    return i < 0 ? null : items[i + offset]?.querySelector('a#wc-endpoint, a');
  }
  function toggleReverse() {
    if (!playlistItem(0)) return toast('Open a playlist first');
    reversed = !reversed;
    root.toggleAttribute('cat-reversed', reversed);
    toast(reversed ? 'Playlist reversed' : 'Playlist in normal order');
    refreshToolbar();
  }
  document.addEventListener('click', (e) => {
    const b = reversed && e.target.closest?.('.ytp-next-button, .ytp-prev-button');
    if (!b || !inPlaylist()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    playlistItem(b.classList.contains('ytp-next-button') ? -1 : 1)?.click();
  }, true);

  let advancedFrom = null;
  document.addEventListener('timeupdate', (e) => {
    const v = e.target;
    if (v !== getVideo() || isAd(getPlayer())) return;
    if (loop.on && loop.start !== null) {
      if (loop.end !== null && v.currentTime >= loop.end) v.currentTime = loop.start;
      else if (loop.end === null && v.duration - v.currentTime < 0.4) v.currentTime = loop.start;
    } else if (reversed && !loop.on && inPlaylist() && v.duration > 2 && v.duration - v.currentTime < 0.6 && advancedFrom !== videoId) {
      // Move just before the end, or YouTube moves forward by itself.
      advancedFrom = videoId;
      const prev = playlistItem(-1);
      if (prev) prev.click(); else getPlayer().pauseVideo();
    }
  }, true);

  const request = (what) => document.dispatchEvent(new CustomEvent('ctrl-alt-tube-request', { detail: what }));
  const toggleLive = (name, key) => { live[name] = !on(name, key); applyPage(); refreshToolbar(); };

  const ACTIONS = {
    loop: () => toggleLoop(),
    stop: () => getPlayer()?.stopVideo(),
    'reverse-playlist': toggleReverse,
    'volume-booster': () => { setBoost(!live.boost); toast(live.boost ? `Volume boosted ${S.volumemultiplier}×` : 'Volume booster off'); },
    'cards-end-screens': () => { toggleLive('cards', 'hidecardsendscreens'); toast(live.cards ? 'Cards and end screens hidden' : 'Cards and end screens shown'); },
    'cinema-mode': toggleCinema,
    size: toggleWide,
    'center-player': centerPlayer,
    'pop-up-player': popup,
    'picture-in-picture': () => (document.pictureInPictureElement ? document.exitPictureInPicture() : getVideo()?.requestPictureInPicture())?.catch(() => toast('Picture-in-Picture needs a click on the page first')),
    'speed-minus': () => stepSpeed(-1),
    'speed-plus': () => stepSpeed(1),
    speed: () => setSpeed(S.speed),
    'speed-default': () => setSpeed(S.speed),
    'speed-normal': () => setSpeed(1),
    'video-filters': () => { live.filters = !on('filters', 'applyvideofilters'); applyFilters(); toast(live.filters ? 'Filters on' : 'Filters off'); refreshToolbar(); },
    'flip-horizontally': () => { flip.h = !flip.h; applyFilters(); refreshToolbar(); },
    'flip-vertically': () => { flip.v = !flip.v; applyFilters(); refreshToolbar(); },
    screenshot,
    'keyboard-shortcuts': () => window.open('https://support.google.com/youtube/answer/7631406', '_blank', 'noopener'),
    'custom-script': () => request('custom-script'),
    experiments: () => request('experiments'),
    options: () => request('options'),
    'focus-player': () => getPlayer()?.focus(),
    comments: () => toggleLive('comments', 'hidecomments'),
    related: () => toggleLive('related', 'hiderelated'),
  };
  const ALT = { loop: markLoop, speed: () => setSpeed(1), size: centerPlayer, 'video-filters': () => request('options') };
  function run(id) {
    if (!S) return;
    if (id.startsWith('quality-')) { if (setQuality(id.slice(8))) toast('Quality changed'); }
    else ACTIONS[id]?.();
  }

  // ---------------------------------------------------------------- buttons

  const BUTTONS = {
    loop: ['Loop. Right-click to set the start, then the end', 'M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z'],
    stop: ['Stop', 'M6 6h12v12H6z'],
    'reverse-playlist': ['Reverse playlist', 'M3 6h10v2H3zm0 5h10v2H3zm0 5h7v2H3zM17 20V9l-3 3-1.4-1.4L18 5.200l5.400 5.400L22 12l-3-3v11z'],
    'volume-booster': ['Volume booster', 'M3 9v6h4l5 5V4L7 9zm11 2h3V8h2v3h3v2h-3v3h-2v-3h-3z'],
    'cards-end-screens': ['Show or hide info cards and end screens', 'M3 5h18v14H3zm2 2v10h14V7zm1.500 1.500h5v3.500h-5zm6.500 0h5v3.500h-5z'],
    'cinema-mode': ['Cinema mode', 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z'],
    size: ['Expand or shrink the player. Right-click to centre it', 'M3 5h7v2H6.400l4 4L9 12.400l-4-4V12H3zm18 14h-7v-2h3.600l-4-4 1.400-1.400 4 4V12h2z'],
    'pop-up-player': ['Pop-up player', 'M14 3h7v7h-2V6.400l-8.300 8.300-1.400-1.400L17.600 5H14zM5 5h5v2H5v12h12v-5h2v7H3V5z'],
    'picture-in-picture': ['Picture-in-Picture', 'M3 5h18v14H3zm2 2v10h14V7zm6 4h7v5h-7z'],
    'speed-minus': ['Slower', 'M5 11h14v2H5z'],
    speed: ['Default speed. Right-click for normal speed, or use the wheel', null],
    'speed-plus': ['Faster', 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z'],
    'video-filters': ['Video filters. Right-click to adjust', 'M4 7h9v2H4zm13 0h3v2h-3zm-3-2h2v6h-2zM4 15h3v2H4zm7 0h9v2h-9zm-3-2h2v6H8z'],
    'flip-horizontally': ['Flip horizontally', 'M11 3h2v18h-2zM9 6v12H2zm6 0v12h7zm2 5.500 1.700 4.500H17z'],
    'flip-vertically': ['Flip vertically', 'M3 11h18v2H3zM6 9h12V2zm0 6h12v7zm5.500 2 4.500 1.700V17z'],
    screenshot: ['Screenshot', 'M9 4 7.500 6H3v14h18V6h-4.500L15 4zm3 4.500a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9zm0 2a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z'],
    'keyboard-shortcuts': ["YouTube's keyboard shortcuts", 'M2 6h20v12H2zm2 2v8h16V8zm1.500 1.500h2v2h-2zm3.500 0h2v2H9zm3.500 0h2v2h-2zm3.500 0h2v2h-2zM8 13h8v2H8z'],
    'custom-script': ['Run the custom script', 'M8.600 7 10 8.400 6.400 12l3.600 3.600L8.600 17l-5-5zm6.800 0-1.400 1.400 3.600 3.600-3.600 3.600 1.400 1.400 5-5z'],
    experiments: ['Experiments', 'M9 3h6v2h-1v4.500L19.500 19a1.500 1.500 0 0 1-1.300 2H5.800a1.500 1.500 0 0 1-1.300-2L10 9.500V5H9zm2.500 7-2.300 4h5.600l-2.300-4z'],
    options: ['CTRL-ALT-TUBE options', 'M10 3h4l.5 2.500 1.700 1L18.700 5.600l2 3.500-2 1.700v2.400l2 1.700-2 3.500-2.500-.9-1.700 1L14 21h-4l-.5-2.500-1.700-1-2.500.9-2-3.500 2-1.700v-2.400l-2-1.700 2-3.500 2.500.9 1.700-1zm2 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  };
  // YouTube enforces Trusted Types, so everything is built as DOM nodes.
  function icon(d) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill-rule', 'evenodd');
    svg.append(path);
    return svg;
  }

  let bar = null, more = null, builtFor = '', open = false;
  function build() {
    bar?.remove();
    bar = document.createElement('div');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'CTRL-ALT-TUBE');
    for (const id of S.controls) {
      const [label, d] = BUTTONS[id];
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.id = id;
      b.title = label;
      b.setAttribute('aria-label', label);
      if (d) b.append(icon(d)); else b.className = 'cat-speed';
      bar.append(b);
    }
    bar.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('button');
      if (b) run(b.dataset.id);
    });
    bar.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ALT[e.target.closest('button')?.dataset.id]?.();
    });
    bar.addEventListener('wheel', (e) => {
      if (!/^speed/.test(e.target.closest('button')?.dataset.id || '')) return;
      e.preventDefault();
      stepSpeed((e.deltaY < 0 ? 1 : -1) * (S.reversemousewheeldirection ? -1 : 1));
    }, { passive: false });
    // Keep the player from treating these as clicks on the video, or Space as play/pause.
    for (const t of ['dblclick', 'mousedown', 'pointerdown', 'keydown']) bar.addEventListener(t, (e) => { if (t !== 'keydown' || e.key === ' ' || e.key === 'Enter') e.stopPropagation(); });
  }

  function mountToolbar() {
    const p = getPlayer();
    if (!S || !p || CHAT || !(isWatch() || EMBED)) return;
    const separate = S.controlbaractive && !EMBED && !POPUP;
    const key = JSON.stringify([S.controls, separate]);
    if (key !== builtFor) { builtFor = key; build(); }
    if (!S.controls.length) { bar.remove(); more?.remove(); return; }

    if (separate) {
      more?.remove();
      bar.className = `cat-bar cat-${S.controlbarposition}${S.controlbarcentered ? ' cat-centered' : ''}${S.controlbarautohide ? ' cat-autohide' : ''}`;
      const host = S.controlbarposition === 'fixed' ? document.body : $('ytd-watch-flexy #below');
      if (host && bar.parentNode !== host) host.prepend(bar);
    } else {
      bar.className = 'cat-panel' + (open || S.controlsvisible ? ' cat-open' : '');
      if (bar.parentNode !== p) p.append(bar);
      const right = $('.ytp-right-controls-left', p) || $('.ytp-right-controls', p);
      if (S.controlsvisible) more?.remove();
      else if (right) {
        if (!more) {
          more = document.createElement('button');
          more.type = 'button';
          more.className = 'ytp-button cat-more';
          more.title = 'CTRL-ALT-TUBE controls';
          more.setAttribute('aria-label', 'CTRL-ALT-TUBE controls');
          more.append(icon('M6 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm6 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'));
          more.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!open); });
        }
        if (more.parentNode !== right) right.prepend(more);
        more.setAttribute('aria-expanded', String(open));
      }
    }
    refreshToolbar();
  }
  function setOpen(v) { open = v; mountToolbar(); }

  // "Show the bar only on hover": stay while the mouse is near the bar, and fade like YouTube's controls over the video.
  let barTimer = 0;
  function showBar(v) { clearTimeout(barTimer); bar?.toggleAttribute('data-show', v); }
  document.addEventListener('pointermove', (e) => {
    if (!S?.controlbaractive || !S.controlbarautohide || !bar?.classList.contains('cat-bar')) return;
    const r = bar.getBoundingClientRect();
    const near = e.clientY > r.top - 60 && e.clientY < r.bottom + 60;
    const overVideo = !!e.target.closest?.('#movie_player');
    showBar(near || overVideo);
    if (!near && overVideo) barTimer = setTimeout(showBar, 2500, false);
  }, { capture: true, passive: true });
  root.addEventListener('pointerleave', () => showBar(false));
  document.addEventListener('pointerdown', (e) => { if (open && !e.target.closest?.('.cat-panel, .cat-more')) setOpen(false); }, true);
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') { setOpen(false); more?.focus(); } }, true);

  function refreshToolbar() {
    if (!bar || !S) return;
    const state = {
      loop: loop.on, 'reverse-playlist': reversed, 'volume-booster': !!live.boost, 'cards-end-screens': on('cards', 'hidecardsendscreens'),
      'cinema-mode': on('cinema', 'cinemamode'), size: on('wide', 'wideplayer'), 'video-filters': on('filters', 'applyvideofilters'),
      'flip-horizontally': flip.h, 'flip-vertically': flip.v,
    };
    for (const b of bar.children) {
      const id = b.dataset.id;
      if (id in state) b.setAttribute('aria-pressed', String(state[id]));
      if (id === 'speed') { const t = fmt(getVideo()?.playbackRate ?? 1); if (b.textContent !== t) b.textContent = t; }
    }
  }

  // ---------------------------------------------------------------- wiring

  document.addEventListener('ctrl-alt-tube-settings', (e) => {
    const first = !S;
    S = JSON.parse(e.detail);
    try { localStorage.setItem(CACHE, e.detail); } catch { /* storage blocked */ }
    apply();
    if (first) onPage(); else handleShorts();
  });
  document.addEventListener('ctrl-alt-tube-command', (e) => run(JSON.parse(e.detail)));

  if (S) { applyPage(); handleShorts(); }
  document.addEventListener('DOMContentLoaded', () => { applyPage(); onPage(); });
})();
