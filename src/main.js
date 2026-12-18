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
  // S is what applies right now: the global settings, plus whatever was saved for the channel being watched.
  let global = null, own = {}, S = null;
  try { S = global = JSON.parse(localStorage.getItem(CACHE)); } catch { /* storage blocked in some embeds */ }

  // Toggled from the buttons for this tab only; null means "follow the settings".
  const live = { wide: null, cinema: null, cards: null, comments: null, related: null, filters: null, boost: null };
  const on = (name, key) => live[name] ?? !!S?.[key];
  // Comments: hidden, with the collapsible header, or as usual. Hiding wins. The shortcut hides them for now, or shows them if they're hidden.
  const commentsMode = () => (on('comments', 'hidecomments') ? 'hide' : S.collapsecomments ? 'collapse' : 'show');
  // Open or closed from the Comments header. null until you use it on this video: then it starts as Start comments collapsed says.
  let commentsOpen = null;
  const commentsShown = () => commentsOpen ?? !S.commentscollapsed;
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
    const tokens = Object.keys(S).filter((k) => S[k] === true && !['wideplayer', 'hidecomments', 'collapsecomments', 'commentscollapsed', 'hiderelated', 'hidecardsendscreens'].includes(k));
    if (on('wide', 'wideplayer')) tokens.push('wideplayer');
    const comments = commentsMode();
    if (comments === 'hide') tokens.push('hidecomments');
    if (comments === 'collapse') tokens.push('collapsecomments', ...(commentsShown() ? [] : ['commentsclosed']));
    if (on('related', 'hiderelated')) tokens.push('hiderelated');
    if (on('cards', 'hidecardsendscreens')) tokens.push('hidecardsendscreens');
    if (S.theme === 'colors') tokens.push('themecolors', ...(S.preset === 'Cyberdyne' ? ['cyberdyne'] : []), ...S.bar.tokens);
    if (S.gridvideos || S.gridchannelvideos || S.blocks) tokens.push('customrows');
    if (POPUP) tokens.push('popup');
    if (Array.isArray(S.logo)) tokens.push(...S.logo);
    root.setAttribute('cat', tokens.join(' '));
    if (comments === 'collapse') mountCommentsHead(); // so the header is there the moment the comments close

    if (S.theme !== 'off') root.setAttribute('dark', '');
    for (const k of ['accent', 'background', 'second', 'hover', 'text', 'dim']) root.style.setProperty('--cat-' + k, S['color' + k]);
    for (const k of ['solid', 'left', 'right', 'dot']) root.style.setProperty('--cat-bar-' + k, S.bar[k]);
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
  let boost = null, quietRate = null; // the speed boost (below): { code, from, to } while its key is held, and the speed it just put back
  const round = (n) => Math.round(n * 100) / 100;
  const fmt = (n) => `${round(n)}×`;

  // YouTube resets custom speeds on every new stream; live streams must stay at 1. A boost being held is kept the same way.
  function keepSpeed() {
    const want = boost ? boost.to : speed;
    if (want === null || getVideo()?.playbackRate === want || getPlayer()?.getVideoData?.().isLive) return;
    if (boost) rateOnly(want); else setSpeed(speed, true);
  }
  let volumeBefore = null; // from before a channel's own volume, to go back to afterwards
  function startVolume() {
    const p = getPlayer();
    if (S.defaultvolume) {
      if (!global.defaultvolume) volumeBefore ??= p?.getVolume?.() ?? null;
      p?.setVolume?.(S.volume);
    } else if (volumeBefore !== null) { p?.setVolume?.(volumeBefore); volumeBefore = null; }
  }
  function setSpeed(n, quiet) {
    const p = getPlayer(), v = getVideo();
    if (!p || !v || isAd(p)) return;
    boost = null; // a speed you choose while holding the boost key is the one that stays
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

  // ---------------------------------------------------------------- temporary speed boost

  // While the hold key is down the video plays at the boost speed, and letting go puts back exactly the speed it had.
  // Only the video's own rate changes, so the speed kept for this tab, a channel's speed and YouTube's own stay as they were.
  // Anything that could swallow the key's release ends the boost: leaving the tab or window, a menu, full screen, the next video, an ad.
  const rateOnly = (n) => { const v = getVideo(); if (!v || v.playbackRate === n) return false; v.playbackRate = n; return true; };
  // Places where a key press is for something else: typing, YouTube's menus and dialogs, the Channel settings panel.
  const BUSY = 'input, textarea, select, [role="textbox"], [role="menu"], [role="menuitem"], [role="listbox"], [role="dialog"], tp-yt-paper-dialog, .ytp-popup, .cat-channel';
  // YouTube's own keys, by what they type. The options page refuses these, but a keyboard layout can change after choosing.
  const YOUTUBE_TYPES = /^[kjlftimcowasd0-9,.<>+\-=[\]\/? ]$/i;
  function endBoost(putBack = true) {
    if (!boost) return;
    const { from } = boost;
    boost = null;
    if (putBack && !isAd(getPlayer()) && rateOnly(from)) { quietRate = from; toast('Speed ' + fmt(from)); }
    refreshToolbar();
  }
  document.addEventListener('keydown', (e) => {
    if (!S?.speedboost || !S.speedboostkey || e.code !== S.speedboostkey) return;
    if (boost) { e.preventDefault(); e.stopPropagation(); return; } // the key repeating while it's held, or a second press with no release between
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing || YOUTUBE_TYPES.test(e.key) || !(isWatch() || EMBED)) return;
    if (e.composedPath().some((n) => n.isContentEditable || n.matches?.(BUSY))) return;
    const p = getPlayer(), v = getVideo();
    if (!p || !v || isAd(p) || timeless(p, v)) return; // ads and live streams keep their speed
    e.preventDefault();
    e.stopPropagation();
    boost = { code: e.code, from: round(v.playbackRate), to: S.speedboostspeed };
    rateOnly(boost.to);
    toast('Boost ' + fmt(boost.to));
    refreshToolbar();
  }, true);
  document.addEventListener('keyup', (e) => { if (boost && e.code === boost.code) { e.preventDefault(); e.stopPropagation(); endBoost(); } }, true);
  addEventListener('blur', () => endBoost());
  document.addEventListener('visibilitychange', () => { if (document.hidden) endBoost(); });
  document.addEventListener('fullscreenchange', () => endBoost());
  document.addEventListener('contextmenu', () => endBoost(), true);
  addEventListener('pagehide', () => endBoost());

  // ---------------------------------------------------------------- seek keys

  const SEEK_KEYS = { 37: -1, 39: 1, 74: -1, 76: 1 }; // ← → J L. YouTube goes by these numbers too, so it works on every keyboard layout.
  // Places where the arrows already mean something else. YouTube doesn't seek there either.
  const OWN_ARROWS = '[role="menu"], [role="listbox"], [role="tab"], [role="radio"], [role="slider"]:not(.ytp-progress-bar)';
  document.addEventListener('keydown', (e) => {
    const dir = SEEK_KEYS[e.keyCode];
    if (!dir || !S?.customseek || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !(isWatch() || EMBED)) return;
    const at = e.composedPath()[0];
    if (at.isContentEditable || at.closest?.('input, textarea, select, [role="textbox"], .cat-channel') || (e.keyCode < 40 && at.closest?.(OWN_ARROWS))) return;
    const p = getPlayer(), v = getVideo();
    // During ads and live streams, or before there's anything to seek in, the key stays YouTube's.
    if (!p?.seekTo || !v || isAd(p) || timeless(p, v) || !(v.duration > 0) || !v.seekable.length) return;
    e.preventDefault();
    e.stopPropagation(); // YouTube listens further down, so it never hears this one
    const now = p.getCurrentTime(), end = p.getDuration(), ended = p.getPlayerState() === 0;
    let to = Math.min(end, Math.max(0, now + dir * (dir > 0 ? S.seekforward : S.seekbackward)));
    // Reaching the end finishes a video and can start the next one. A paused video stops half a second before that, and stays paused.
    if (v.paused && !ended) to = Math.min(to, Math.max(now, end - 0.5));
    if (dir < 0 || !ended) p.seekTo(to, true);
    p.wakeUpControls?.();
    toast(`${dir > 0 ? '+' + S.seekforward : '−' + S.seekbackward}s · ${clock(to)}`);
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
  function pickQuality() {
    if (qualityDone || isAd(getPlayer())) return;
    const want = S.selectquality ? wantedQuality(S.selectqualityfullscreenon && !!document.fullscreenElement) : lent('quality');
    if (want && S.selectquality) lendQuality();
    qualityDone = !want || setQuality(want);
    if (want && qualityDone) { calmAt = Date.now() + 500; setTimeout(resume, 520); }
    if (want && qualityDone && !S.selectquality) giveBack('quality');
  }
  function lendQuality() {
    if (global.selectquality || own.selectquality === undefined && own.selectqualityfullscreenon === undefined) return;
    let was = 'auto';
    try { was = QUALITY_OF[JSON.parse(JSON.parse(localStorage.getItem('yt-player-quality')).data).quality] || was; } catch { /* nothing remembered */ }
    lend('quality', was);
  }
  const QUALITY_OF = { 4320: 'highres', 2880: 'hd2880', 2160: 'hd2160', 1440: 'hd1440', 1080: 'hd1080', 720: 'hd720', 480: 'large', 360: 'medium', 240: 'small', 144: 'tiny' };
  let beforeFull = null;
  document.addEventListener('fullscreenchange', () => {
    if (!S) return;
    const full = !!document.fullscreenElement;
    if (S.selectqualityfullscreenon) {
      if (full) { beforeFull = getPlayer()?.getPlaybackQuality?.(); lendQuality(); setQuality(wantedQuality(true)); }
      else if (S.selectqualityfullscreenoff && beforeFull) { setQuality(beforeFull); beforeFull = null; }
    }
    updateCinema();
    updateMini();
  });

  // ---------------------------------------------------------------- settings saved for a channel

  // Whose video this is, or null. The player's own data is used only when it belongs to the video that's loaded, so it's never a guess.
  let channel = null, owner = null; // owner: the channel that `own` belongs to
  function findChannel() {
    const p = getPlayer();
    const id = p?.getVideoData?.().video_id || (isWatch() && new URLSearchParams(location.search).get('v'));
    if (!id) return;
    const d = [p?.getPlayerResponse?.(), window.ytInitialPlayerResponse].map((r) => r?.videoDetails).find((x) => x?.videoId === id);
    const next = d && /^UC[\w-]{22}$/.test(d.channelId) ? { id: d.channelId, name: String(d.author || '') } : null;
    if (next?.id === channel?.id) return;
    channel = next;
    // bridge.js has the list. It answers before this returns, with the saved values of this channel only.
    let answered = false;
    const heard = () => { answered = true; };
    document.addEventListener('ctrl-alt-tube-settings', heard, { once: true });
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-channel', { detail: JSON.stringify(channel) }));
    document.removeEventListener('ctrl-alt-tube-settings', heard);
    if (!answered && S) { owner = null; use(global, {}, true); }
  }

  // Switch to these settings. An option that changed starts over from its setting; a change made just for now stays otherwise.
  function use(nextGlobal, nextOwn, moved) {
    const was = S || {}, wasOwn = own;
    global = nextGlobal;
    own = nextOwn;
    S = { ...global, ...own };
    const changed = new Set(Object.keys({ ...S, ...was }).filter((k) => JSON.stringify(S[k]) !== JSON.stringify(was[k]) || (k in own) !== (k in wasOwn) || (moved && k in own)));
    const has = (...keys) => keys.some((k) => changed.has(k));
    for (const [name, key] of Object.entries({ wide: 'wideplayer', cinema: 'cinemamode', cards: 'hidecardsendscreens', comments: 'hidecomments', related: 'hiderelated', filters: 'applyvideofilters' })) if (has(key)) live[name] = null;
    if (has('theatermode', 'wideplayer')) theaterDone = false;
    if (has('newestcomments')) sorted = false;
    if (has('hidecomments', 'collapsecomments', 'commentscollapsed')) commentsOpen = null;
    if (has('expanddescription')) expanded = false;
    if (has('miniplayer', 'miniplayersize', 'miniplayerposition')) root.removeAttribute('cat-mini');
    if (has('disableautoplay')) autoplayTries = 8;
    if (Object.keys(S).some((k) => /^(select)?quality/.test(k) && changed.has(k))) qualityDone = false;
    if (boost && (!S.speedboost || S.speedboostkey !== boost.code)) endBoost();
    else if (boost && has('speedboostspeed')) { boost.to = S.speedboostspeed; rateOnly(boost.to); }
    if (!firstVideo) {
      if (has('speed')) { speed = S.speed; keepSpeed(); }
      if (has('volume', 'defaultvolume')) startVolume();
      if (has('boostvolume') || (live.boost && has('volumemultiplier'))) setBoost(S.boostvolume || (live.boost && !has('boostvolume')));
      if (!moved) pickQuality();
    }
    apply(); // tick() does the clicking soon after, never while a video is just starting
  }

  // YouTube remembers theater mode, autoplay and the quality by itself, for every video after this one.
  // So when only a channel's saved value changes one of them, keep what it was, and put it back on the next video it doesn't apply to.
  const LENT = 'ctrl-alt-tube-lent';
  const lentHere = {};
  const readLent = () => { try { return JSON.parse(localStorage.getItem(LENT)) || {}; } catch { return {}; } };
  const writeLent = (o) => { try { if (Object.keys(o).length) localStorage.setItem(LENT, JSON.stringify(o)); else localStorage.removeItem(LENT); } catch { /* storage blocked */ } };
  const lent = (k) => lentHere[k] ?? readLent()[k];
  function lend(k, v) { lentHere[k] ??= readLent()[k] ?? v; writeLent({ ...readLent(), [k]: lentHere[k] }); }
  function giveBack(k) { delete lentHere[k]; const o = readLent(); if (k in o) { delete o[k]; writeLent(o); } }

  // What the Channel settings panel shows as the values in use.
  document.addEventListener('ctrl-alt-tube-ask', () => {
    if (!S) return;
    findChannel();
    const p = getPlayer(), v = getVideo();
    const now = { ...S, wideplayer: on('wide', 'wideplayer'), cinemamode: on('cinema', 'cinemamode'), hidecardsendscreens: on('cards', 'hidecardsendscreens'), hidecomments: on('comments', 'hidecomments'),
      hiderelated: on('related', 'hiderelated'), applyvideofilters: on('filters', 'applyvideofilters'), boostvolume: live.boost ?? S.boostvolume,
      speed: isAd(p) || !v ? speed ?? S.speed : boost ? boost.from : round(v.playbackRate), volume: Math.round(p?.getVolume?.() ?? S.volume) };
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-now', { detail: JSON.stringify(now) }));
  });

  // ---------------------------------------------------------------- Remember My Place

  // place: where this video is saved, or null. resumeAt: a jump still to make, at most once each time a video is opened.
  // calmAt: a new quality can restart the stream from the beginning just after it's chosen, which would undo a jump made before then.
  let place = null, resumeAt = null, asking = false, leftPage = false, cameBack = 0, calmAt = 0, later = false;
  function askPlace() {
    place = resumeAt = null;
    later = false;
    asking = true;
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-video', { detail: videoId }));
  }
  function linkHasTime() {
    const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
    return (EMBED || q.get('v') === videoId) && ['t', 'start', 'time_continue'].some((k) => q.has(k) || h.has(k));
  }
  document.addEventListener('ctrl-alt-tube-place', (e) => {
    const { id, at, progress, later: saved } = JSON.parse(e.detail);
    if (!S || id !== videoId) return;
    place = at;
    later = !!saved;
    // Only the first answer can lead to a jump. Later ones are changes made while watching.
    if (asking && S.rememberplace && S.resumeplace && (progress || !linkHasTime())) resumeAt = at;
    asking = false;
    resume();
    refreshToolbar();
  });
  const timeless = (p, v) => p.getVideoData?.().isLive || v.duration === Infinity;
  function resume() {
    const p = getPlayer(), v = getVideo();
    if (resumeAt === null || !v || !qualityDone || Date.now() < calmAt || v.readyState < 2 || isAd(p) || p.getVideoData?.().video_id !== videoId) return;
    if (holdPlay && S.stopvideos) return; // stopping the video would lose it again
    const at = resumeAt;
    resumeAt = null;
    if (Date.now() - loadedAt > 5000) return; // it has been playing for a while, in YouTube's mini player for example
    if (timeless(p, v) || !(at < v.duration - 1)) return; // live, or shorter than it used to be
    // Setting the time, unlike YouTube's own seek, never starts a paused video.
    if (Math.abs(v.currentTime - at) > 1) v.currentTime = at;
    toast(`Back at ${clock(at)}`);
  }
  function savePlace(clear) {
    const p = getPlayer(), v = getVideo();
    if (!v || !videoId) return;
    if (!S.rememberplace) return toast('Remember My Place is off');
    if (!clear && isAd(p)) return toast('Wait for the ad to end, then save your place');
    if (!clear && timeless(p, v)) return toast("Live streams can't be saved");
    if (!clear && !v.duration) return toast('Wait for the video to load, then save your place');
    resumeAt = null;
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-save-place', { detail: JSON.stringify({ id: videoId, at: clear ? null : v.currentTime }) }));
  }
  document.addEventListener('ctrl-alt-tube-place-done', (e) => {
    const { done, at } = JSON.parse(e.detail);
    toast({ saved: `Place saved at ${clock(at)}`, updated: `Place updated to ${clock(at)}`, cleared: 'Saved place cleared', none: 'No place saved in this video',
      full: 'No room for more places. Clear some first' }[done] || "Couldn't save your place");
  });

  // ---------------------------------------------------------------- Watch Later

  // Click to save the video, click again to remove it. Nothing else is ever added or taken away.
  function toggleLater() {
    const p = getPlayer();
    if (!p || !videoId) return toast('Open a video first');
    if (!later && isAd(p)) return toast('Wait for the ad to end, then save the video');
    const d = p.getVideoData?.() || {};
    const mine = d.video_id === videoId;
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-save-later', { detail: JSON.stringify({ id: videoId, save: !later, title: mine ? d.title : '', author: mine ? d.author : '' }) }));
  }
  document.addEventListener('ctrl-alt-tube-later-done', (e) => {
    const { done } = JSON.parse(e.detail);
    toast({ saved: 'Saved to Watch Later', already: 'Already in Watch Later', removed: 'Removed from Watch Later', none: 'Not in Watch Later',
      full: 'Watch Later is full. Remove some videos first' }[done] || "Couldn't change Watch Later. Chrome's storage may be full");
  });
  // The toolbar popup asks which video this is.
  document.addEventListener('ctrl-alt-tube-ask-video', () => {
    const d = getPlayer()?.getVideoData?.() || {};
    const mine = !!videoId && d.video_id === videoId;
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-video-info', { detail: JSON.stringify({ id: videoId, title: mine ? d.title : '', author: mine ? d.author : '' }) }));
  });

  // ---------------------------------------------------------------- video lifecycle
  // Media events don't bubble but do pass through the capture phase, which makes the
  // document a stable place to watch YouTube's player from.

  let missed = false, loadedAt = 0;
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
    if (!p) return;
    if (e.type === 'loadeddata' && !isAd(p)) loadedAt = Date.now();
    // YouTube can load a video before its address changes. onPage comes back to it.
    if (!isWatch() && !EMBED) { missed = e.type === 'loadeddata' || missed; return; }
    missed = false;

    const id = p.getVideoData?.().video_id;
    if (id && id !== videoId) newVideo(p, id);

    if ((e.type === 'play' || e.type === 'playing') && holdPlay) {
      // YouTube may try again when the tab comes forward, so hold until the viewer does something.
      if (S.stopvideos) p.stopVideo(); else p.pauseVideo();
      return;
    }
    if (isAd(p)) { endBoost(false); return; } // the ad is left alone; the video's own speed comes back after it
    if (e.type === 'loadeddata' || e.type === 'playing') {
      // The same video, opened again after visiting another page.
      if (leftPage && e.type === 'loadeddata') { leftPage = false; askPlace(); }
      if (qualityDone && e.type === 'loadeddata') calmAt = 0; // that was the restart
      pickQuality();
      resume();
      keepSpeed();
      mountToolbar();
    }
    if (e.type === 'ratechange') {
      const r = round(v.playbackRate);
      if (boost) {
        // Not the boost: a reset while a stream loads, which keepSpeed puts right, or a speed you chose in YouTube's menu, which ends the boost.
        if (r === boost.to || v.readyState < 3) return refreshToolbar();
        boost = null;
      } else if (r === quietRate) { quietRate = null; return refreshToolbar(); }
      // Follow changes made in YouTube's own menu, but not resets while a stream loads.
      if (!v.paused && v.readyState >= 3) { speed = r; refreshToolbar(); }
    }
    if (e.type === 'playing' && S.pausevideos && !document.hidden) bus?.postMessage('pause');
  }
  for (const t of ['loadeddata', 'play', 'playing', 'ratechange']) document.addEventListener(t, onMedia, true);

  for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => { holdPlay = false; }, true);

  function newVideo(p, id) {
    endBoost();
    if (commentsOpen !== null) { commentsOpen = null; applyPage(); }
    videoId = id;
    qualityDone = false;
    findChannel();
    loop.start = loop.end = null;
    if (S.blockautoplay && !POPUP && !EMBED && !(S.ignoreplaylists && inPlaylist())) holdPlay = openedHidden || S.pauseforegroundtab;
    openedHidden = false;
    if (firstVideo) {
      firstVideo = false;
      startVolume();
      if (S.speed !== 1 || 'speed' in own) speed = S.speed;
      if (S.boostvolume) setBoost(true);
    }
    autoplayTries = 8;
    if (loop.on) p.setLoopVideo?.(true);
    leftPage = false;
    askPlace();
    applyFilters();
    refreshToolbar();
  }

  // The switch arrives late and ignores early clicks, so keep checking for the first few
  // seconds of each video. After that it's the viewer's to change.
  let autoplayTries = 0, autoplayClick = 0;
  function autoplayOff() {
    const t = $('#movie_player .ytp-autonav-toggle-button');
    const here = 'disableautoplay' in own;
    // A channel can keep autoplay on while it's off everywhere else.
    const want = S.disableautoplay ? false : here ? true : lent('autoplay');
    // Only count checks once the switch is there, and leave a gap so a slow click isn't undone by a second one.
    if (want === undefined || autoplayTries <= 0 || !t?.offsetParent || isAd(getPlayer())) return;
    autoplayTries--;
    if (Date.now() - autoplayClick < 2000) return;
    if (t.getAttribute('aria-checked') === String(want)) { if (!here) giveBack('autoplay'); return; }
    if (here && !global.disableautoplay) lend('autoplay', !want);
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
    if (!isWatch()) { leftPage = true; cameBack = 0; return; }
    if (leftPage) cameBack = Date.now();
    const v = getVideo();
    if (missed && v && Date.now() - loadedAt < 5000) for (const type of v.paused ? ['loadeddata'] : ['loadeddata', 'playing']) onMedia({ type, target: v });
    missed = false;
    if (pageUrl !== location.href) {
      pageUrl = location.href;
      sorted = expanded = false;
    }
    tick();
  }
  document.addEventListener('yt-navigate-start', handleShorts);
  // Leaving another page counts as well: you can come back before it ever finished loading.
  document.addEventListener('yt-navigate-start', () => { if (!isWatch()) { leftPage = true; cameBack = 0; } });
  document.addEventListener('yt-navigate-finish', onPage);

  let sorted = false, expanded = false;
  function tick() {
    if (!S || !isWatch()) return;
    findChannel();
    const flexy = $('ytd-watch-flexy');
    if (!theaterDone && flexy && getPlayer()?.getVideoData) {
      const here = 'theatermode' in own || own.wideplayer;
      // Theater mode saved as off beats an expanded player that's only inherited, though expanding needs theater mode.
      const off = own.theatermode === false && !own.wideplayer && !POPUP;
      const want = !off && (S.theatermode || S.wideplayer || POPUP || lent('theater'));
      const is = () => flexy.hasAttribute('theater');
      if (want !== undefined && want !== is() && !flexy.hasAttribute('fullscreen')) {
        if (here && !global.theatermode && !global.wideplayer && !POPUP) lend('theater', is());
        $('#movie_player .ytp-size-button')?.click();
      }
      theaterDone = want === undefined || want === is();
      if (theaterDone) { if (!here) giveBack('theater'); relayout(); }
    }
    mountToolbar();
    mountCommentsHead();
    // YouTube takes any click, ours too, as a reason to close an open menu. These can wait until it's closed.
    if ([...document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown')].some((e) => e.offsetHeight)) return;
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
    closeChat();
  }
  // Cheap poll: these parts arrive lazily and YouTube fires no event for them.
  if (!CHAT) setInterval(() => { if (!document.hidden) tick(); }, 700);

  // Collapse: a Comments header above YouTube's own comments, which stay as they are underneath.
  // Each video starts open or closed as Start comments collapsed says. After a click it stays how you leave it until the next one.
  let commentsHead = null;
  function mountCommentsHead() {
    const box = $('ytd-watch-flexy ytd-comments');
    if (!box || commentsMode() !== 'collapse') return;
    if (!commentsHead) {
      commentsHead = document.createElement('button');
      commentsHead.type = 'button';
      commentsHead.className = 'cat-comments-head';
      const span = (text, className = '') => Object.assign(document.createElement('span'), { textContent: text, className });
      commentsHead.append(span('Comments'), span('', 'cat-comments-do')); // no innerHTML: YouTube enforces Trusted Types
      commentsHead.onclick = () => {
        commentsOpen = !commentsShown();
        applyPage();
        if (!commentsOpen && commentsHead.getBoundingClientRect().top < 0) commentsHead.scrollIntoView({ block: 'start' });
      };
    }
    if (commentsHead.nextElementSibling !== box) box.before(commentsHead);
    commentsHead.hidden = box.hidden;
    commentsHead.setAttribute('aria-expanded', commentsShown());
    commentsHead.lastChild.textContent = commentsShown() ? 'Collapse' : 'Show';
  }

  // YouTube takes Space for play and pause before the header sees it. This runs first, since this script starts before YouTube's,
  // and keeps Space and Enter for the header, which then works like any button.
  for (const t of ['keydown', 'keyup']) {
    addEventListener(t, (e) => { if ((e.key === ' ' || e.key === 'Enter') && commentsHead && e.target === commentsHead) e.stopImmediatePropagation(); }, true);
  }

  // Hide chat: when a stream opens with its chat panel open, close it once with YouTube's own Show/Hide chat toggle,
  // so YouTube's Open panel brings it back. The chat can arrive late, so keep looking for a while,
  // but stop for this video as soon as you click or press a key outside the player: whatever chat does then is yours.
  let chatFor = null, chatTries = 0;
  function closeChat() {
    const flexy = $('ytd-watch-flexy');
    const id = flexy?.getAttribute('video-id');
    if (!id) return;
    if (id !== chatFor) { chatFor = id; chatTries = 25; }
    if (!S.hidechat || chatTries <= 0 || flexy.hasAttribute('fullscreen')) return;
    chatTries--;
    const frame = $('ytd-live-chat-frame', flexy), toggle = frame && $('#show-hide-button button', frame);
    // The toggle opens chat as well as closing it, so only ever press it while chat is open.
    if (!toggle || frame.hasAttribute('collapsed') || !flexy.hasAttribute('live-chat-present-and-expanded') || !frame.offsetHeight) return;
    chatTries = 0;
    toggle.click();
  }
  for (const t of ['pointerdown', 'keydown']) {
    document.addEventListener(t, (e) => {
      if (e.isTrusted && (t === 'pointerdown' || e.key === 'Enter' || e.key === ' ') && !e.composedPath().some((n) => n.id === 'movie_player')) chatTries = 0;
    }, true);
  }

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
  const two = (n) => String(Math.floor(n)).padStart(2, '0');
  const clock = (t) => (t >= 3600 ? `${Math.floor(t / 3600)}:${two((t % 3600) / 60)}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`);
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
    // It kept playing in YouTube's mini player, so it wasn't opened again. Right after coming back it may still be about to reload.
    if (leftPage && cameBack && Date.now() - cameBack > 2000 && !v.paused && v.readyState >= 3) leftPage = false;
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
    'remember-place': () => savePlace(),
    'forget-place': () => savePlace(true),
    'watch-later': toggleLater,
    'channel-settings': () => (EMBED ? toast('Open the video on YouTube to change its channel settings') : request('channel-settings')),
    'block-channel': () => (EMBED ? toast('Open the video on YouTube to block its channel') : request('block-channel')),
    'custom-script': () => request('custom-script'),
    experiments: () => request('experiments'),
    options: () => request('options'),
    'focus-player': () => getPlayer()?.focus(),
    comments: () => toggleLive('comments', 'hidecomments'),
    related: () => toggleLive('related', 'hiderelated'),
  };
  const ALT = { loop: markLoop, 'remember-place': () => savePlace(true), speed: () => setSpeed(1), size: centerPlayer, 'video-filters': () => request('options') };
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
    'remember-place': ['Remember My Place', 'M6 3h12v18l-6-4-6 4zm2 2v12.300l4-2.700 4 2.700V5z'],
    'watch-later': ['Watch Later', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm-1 2h2v4.600l3.200 1.900-1 1.700L11 12.700z'],
    'channel-settings': ['Channel settings. Lit when this channel has its own', 'M12 3a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zm0 2a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM3 20c0-3.700 3.300-6 8-6v2c-3.400 0-5.600 1.300-5.950 3H11v2H3zm10-5h3.200a2 2 0 0 1 3.600 0H22v2h-2.200a2 2 0 0 1-3.600 0H13zm0 4h1.200a2 2 0 0 1 3.600 0H22v2h-4.200a2 2 0 0 1-3.600 0H13z'],
    'block-channel': ['Block this channel', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 2a7 7 0 0 1 4.200 1.400l-9.800 9.800A7 7 0 0 1 12 5zm0 14a7 7 0 0 1-4.200-1.400l9.800-9.800A7 7 0 0 1 12 19z'],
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

  // quick: the buttons chosen to sit beside ••• in YouTube's own control bar.
  let bar = null, quick = null, more = null, builtFor = '', open = false;
  const shown = (key = 'controls') => (S[key] || []).filter((id) => id !== 'remember-place' || S.rememberplace);
  function build(ids, name) {
    const bar = document.createElement('div');
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', name);
    for (const id of ids) {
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
    return bar;
  }

  function mountToolbar() {
    const p = getPlayer();
    if (!S || !p || CHAT || !(isWatch() || EMBED)) return;
    const separate = S.controlbaractive && !EMBED && !POPUP;
    const key = JSON.stringify([shown(), shown('quickcontrols'), separate]);
    if (key !== builtFor) {
      builtFor = key;
      bar?.remove();
      quick?.remove();
      bar = build(shown(), 'CTRL-ALT-TUBE');
      quick = build(shown('quickcontrols'), 'CTRL-ALT-TUBE quick buttons');
      quick.className = 'cat-quick';
    }
    const right = $('.ytp-right-controls-left', p) || $('.ytp-right-controls', p);
    mountQuick(p, right);
    if (p !== watched) { resized.disconnect(); resized.observe(watched = p); }
    // Only what really shows beside ••• is left out here, so a button that didn't fit there is never lost.
    const there = S.hidepinned && quick.isConnected ? [...quick.children].filter((b) => b.offsetWidth).map((b) => b.dataset.id) : [];
    for (const b of bar.children) b.hidden = there.includes(b.dataset.id);
    if (![...bar.children].some((b) => !b.hidden)) { open = false; bar.remove(); more?.remove(); refreshToolbar(); return; }

    if (separate) {
      more?.remove();
      bar.className = `cat-bar cat-${S.controlbarposition}${S.controlbarcentered ? ' cat-centered' : ''}${S.controlbarautohide ? ' cat-autohide' : ''}`;
      const host = S.controlbarposition === 'fixed' ? document.body : $('ytd-watch-flexy #below');
      if (host && bar.parentNode !== host) host.prepend(bar);
    } else {
      bar.className = 'cat-panel' + (open || S.controlsvisible ? ' cat-open' : '');
      if (bar.parentNode !== p) p.append(bar);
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
        if (more.parentNode !== right) { if (quick.parentNode === right) quick.after(more); else right.prepend(more); }
        more.setAttribute('aria-expanded', String(open));
      }
    }
    refreshToolbar();
  }
  let watched = null;
  const resized = new ResizeObserver(() => mountToolbar());
  // Shows as many as fit, the first ones first, and leaves the room YouTube's own buttons need. In full screen it has one in the middle too.
  function mountQuick(p, right) {
    const w = p.offsetWidth, chapter = $('.ytp-chapter-container', p);
    // A chapter's title gets what it needs, up to the quarter of the player that YouTube allows it.
    const title = chapter?.offsetWidth ? Math.min(w / 4, 56 + ($('.ytp-chapter-title-content', chapter)?.scrollWidth || 0)) : 0;
    const fit = Math.max(0, Math.floor(Math.min(w - 560 - title, document.fullscreenElement ? w / 2 - 400 : w) / 44));
    [...quick.children].forEach((b, i) => { b.hidden = i >= fit; });
    if (!fit || !right || !quick.children.length) quick.remove();
    else if (quick.parentNode !== right) right.prepend(quick);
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
      'flip-horizontally': flip.h, 'flip-vertically': flip.v, 'channel-settings': Object.keys(own).length > 0, 'remember-place': place !== null, 'watch-later': later,
    };
    for (const b of [...bar.children, ...quick.children]) {
      const id = b.dataset.id;
      if (id in state) b.setAttribute('aria-pressed', String(state[id]));
      if (id === 'remember-place') {
        const t = place === null ? 'Remember My Place' : `Saved position: ${clock(place)}. Click to update it, right-click to clear it`;
        if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); }
      }
      if (id === 'watch-later') {
        const t = later ? 'Saved to Watch Later. Click to remove it' : 'Watch Later';
        if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); }
      }
      if (id === 'speed') { const t = fmt(getVideo()?.playbackRate ?? 1); if (b.textContent !== t) b.textContent = t; }
    }
  }

  // ---------------------------------------------------------------- wiring

  document.addEventListener('ctrl-alt-tube-settings', (e) => {
    const first = !S;
    // Only the global settings are kept in YouTube's storage. A channel's saved values stay in memory.
    const { channel: from, ...next } = JSON.parse(e.detail);
    const mine = from && from.id === channel?.id;
    const moved = owner !== (mine ? from.id : null);
    owner = mine ? from.id : null;
    try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* storage blocked */ }
    use(next, mine ? from.set : {}, moved);
    if (first) onPage(); else handleShorts();
  });
  document.addEventListener('ctrl-alt-tube-command', (e) => run(JSON.parse(e.detail)));

  if (S) { applyPage(); handleShorts(); }
  document.addEventListener('DOMContentLoaded', () => { applyPage(); onPage(); });
})();
