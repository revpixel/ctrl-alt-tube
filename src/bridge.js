// Isolated world: reads the settings from extension storage, hands them to main.js,
// labels shelves so the stylesheet can hide them, relays keyboard shortcuts, and shows the Channel settings panel.
(() => {
  const root = document.documentElement;
  const send = (name, data) => document.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(data) }));
  let customStyle, S = null, blocked = null, channel = null, video = '', progressLink = '', forPage = null;
  const logoStyle = document.createElement('style');

  function push(raw) {
    // main.js keeps a copy of what it gets in YouTube's storage, so the custom code, logo, block lists, saved channels and places stay on this side.
    const s = CAT.clean(raw);
    const { customcss, customscript, customtheme, logotext, logoimage, blockedchannels, blockedkeywords, channels, places, later, controlsorder, quickorder, ...rest } = s;
    S = s;
    blocked = CAT.blocker(s);
    const parts = CAT.logoParts(s);
    logoStyle.textContent = [['text', logotext], ['image', logoimage]].filter(([k]) => parts.includes('logo-' + k)).map(([k, v]) => {
      const { url, ratio } = CAT.readArt(v);
      return `:root{--cat-logo-${k}:url("${url}");--cat-logo-${k}-ratio:${ratio}}`;
    }).join('');
    if (logoStyle.textContent && !logoStyle.isConnected) (document.head || root).append(logoStyle);
    rest.controls = CAT.inOrder(rest.controls, controlsorder);
    rest.quickcontrols = CAT.inOrder(rest.quickcontrols, quickorder);
    forPage = { ...rest, logo: parts, bar: CAT.bar(s), blocks: !!blocked };
    tell();
    tellPlace();
    if (window === top) { blockAll(); showPanel(); }
    customStyle?.remove();
    if (customtheme && customcss) {
      customStyle = document.createElement('style');
      customStyle.textContent = customcss;
      (document.head || root).append(customStyle);
    }
  }

  // The page hears only what was saved for the channel it's showing, never which channels there are.
  function tell() {
    const c = channel && Object.hasOwn(S.channels, channel.id) && S.channels[channel.id];
    send('ctrl-alt-tube-settings', { ...forPage, channel: c ? { id: channel.id, set: c.set } : null });
  }
  document.addEventListener('ctrl-alt-tube-channel', (e) => {
    const c = JSON.parse(e.detail);
    channel = c && CAT.CHANNEL_ID.test(c.id) ? { id: c.id, name: String(c.name) } : null;
    if (S) tell();
    if (window === top) showPanel();
  });

  // Likewise, it hears the saved place of the video it's showing, and whether that one is in Watch Later. No others.
  function tellPlace(more) {
    if (video) send('ctrl-alt-tube-place', { id: video, at: Object.hasOwn(S.places, video) ? S.places[video] : null, later: Object.hasOwn(S.later, video), ...more });
  }
  document.addEventListener('ctrl-alt-tube-video', (e) => {
    video = CAT.VIDEO_ID.test(e.detail) ? e.detail : '';
    if (S) tellPlace({ progress: progressLink === video });
    progressLink = '';
  });
  document.addEventListener('ctrl-alt-tube-save-place', (e) => {
    const { id, at } = JSON.parse(e.detail);
    const place = CAT.cleanPlace(at);
    if (id !== video || !video || (at !== null && place === undefined)) return;
    let done = '';
    edit((s) => {
      const { [id]: before, ...places } = s.places;
      if (at === null) { done = before === undefined ? 'none' : 'cleared'; return before !== undefined && { places }; }
      if (before === undefined && Object.keys(places).length >= CAT.MAX_PLACES) { done = 'full'; return; }
      done = before === undefined ? 'saved' : 'updated';
      return { places: { ...places, [id]: place } };
    }).then(() => send('ctrl-alt-tube-place-done', { done, at: place }));
  });

  // Watch Later, from the player button. The page gives the title and channel it shows, and the list keeps only those.
  document.addEventListener('ctrl-alt-tube-save-later', (e) => {
    const { id, title, author, save } = JSON.parse(e.detail);
    if (id !== video || !video) return;
    let done = '';
    edit((s) => {
      const r = CAT.laterChange(s.later, id, save ? { title, channel: author || (channel?.name ?? '') } : null);
      done = r.done;
      return r.later && { later: r.later };
    }).then(() => send('ctrl-alt-tube-later-done', { done }), () => send('ctrl-alt-tube-later-done', { done: 'error' }));
  });

  // The video this tab shows, for the toolbar popup. Only on a watch page, and only what the player itself shows.
  function nowPlaying() {
    if (location.pathname !== '/watch' || !video) return null;
    let d = {};
    const hear = (e) => { d = JSON.parse(e.detail); };
    document.addEventListener('ctrl-alt-tube-video-info', hear, { once: true });
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-ask-video'));
    document.removeEventListener('ctrl-alt-tube-video-info', hear);
    if (d.id !== video) return null;
    // For blocking, the channel must have an address and be the one the player says is playing. Otherwise the popup offers no Block.
    const owner = ownerChannel();
    const sure = !!owner?.id && !!d.author && owner.name.toLowerCase() === d.author.trim().replace(/\s+/g, ' ').toLowerCase();
    return { id: video, title: d.title || '', channel: d.author || channel?.name || '', channelId: channel?.id || '', owner: sure ? owner : null };
  }

  // When the extension is updated or reloaded, pages that were already open are cut off from it until they're refreshed.
  function connected() {
    if (chrome.runtime?.id) return true;
    say('CTRL-ALT-TUBE was updated. Refresh this page to keep using it', 'Refresh', () => location.reload());
    return false;
  }
  function ask(request) { if (connected()) chrome.runtime.sendMessage({ request }).catch(() => {}); }

  // Every change reads the stored settings first and waits for the one before it, so none overwrites another.
  let saving = Promise.resolve();
  function edit(change) {
    if (!connected()) return new Promise(() => {}); // nothing was saved, so nothing that waits for it may run
    return (saving = saving.catch(() => {}).then(async () => {
      const s = CAT.clean((await chrome.storage.local.get('settings')).settings);
      const changes = change(s);
      if (changes) await chrome.storage.local.set({ settings: { ...s, ...changes } });
    }));
  }

  chrome.storage.local.get('settings').then(({ settings }) => push(settings));
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) push(c.settings.newValue); });

  // The page can fire this event too, so only these harmless requests are honoured.
  document.addEventListener('ctrl-alt-tube-request', (e) => {
    if (['options', 'experiments', 'custom-script'].includes(e.detail)) ask(e.detail);
  });

  // ---------------------------------------------------------------- the Channel settings panel

  const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  let panel = null, panelTimer, opener;
  function togglePanel() {
    if (panel) return closePanel();
    if (!channel || !document.querySelector('ytd-watch-flexy:not([hidden])')) return say('Open a video first, then choose settings for its channel');
    opener = document.activeElement;
    const close = make('button', { type: 'button', className: 'cat-channel-close', textContent: '✕', title: 'Close' });
    close.setAttribute('aria-label', 'Close');
    close.onclick = closePanel;
    panel = { el: make('div', { className: 'cat-channel', tabIndex: -1 }), name: make('strong'), body: make('div', { className: 'cat-channel-body' }), clear: make('button', { type: 'button', textContent: 'Clear this channel' }), id: '', editor: null };
    const all = make('button', { type: 'button', textContent: 'All channels' });
    all.onclick = () => ask('channels');
    panel.clear.onclick = () => {
      const { id, name, set } = { ...S.channels[panel.id], id: panel.id };
      edit((s) => { const { [id]: _, ...channels } = s.channels; return { channels }; });
      say(`Cleared the settings for ${name}`, 'Undo', () => edit((s) => ({ channels: { ...s.channels, [id]: { name, set } } })));
    };
    panel.el.append(make('div', { className: 'cat-channel-head' }, make('div', {}, make('span', { textContent: 'Channel settings' }), panel.name), close),
      make('p', { textContent: 'Tick a setting to save it for this channel. Everything else follows your global settings.' }), panel.body, make('div', { className: 'cat-channel-foot' }, panel.clear, all));
    panel.el.setAttribute('role', 'dialog');
    panel.el.setAttribute('aria-label', 'Channel settings');
    // YouTube's own shortcuts must not react to keys meant for the panel.
    for (const t of ['keydown', 'keyup', 'keypress']) panel.el.addEventListener(t, (e) => { if (e.key === 'Escape' && t === 'keydown') closePanel(); e.stopPropagation(); });
    showPanel();
    panel.el.focus();
    panelTimer = setInterval(showPanel, 500); // the speed, volume and buttons can change while it's open
  }
  function closePanel() {
    clearInterval(panelTimer);
    panel?.el.remove();
    panel = null;
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }
  function showPanel() {
    if (!panel || !S) return;
    if (!channel || location.pathname !== '/watch') return closePanel();
    if (panel.id !== channel.id) {
      // Each editor belongs to one channel, so a change can't land on the next video's channel.
      const { id, name } = channel;
      panel.id = id;
      panel.name.textContent = name || id;
      panel.editor = CAT.channelEditor((changes) => edit((s) => ({ channels: CAT.saveForChannel(s.channels, id, name, changes) })));
      panel.body.replaceChildren(panel.editor.el);
    }
    let now = S;
    document.addEventListener('ctrl-alt-tube-now', (e) => { now = CAT.clean({ ...S, ...JSON.parse(e.detail) }); }, { once: true });
    document.dispatchEvent(new CustomEvent('ctrl-alt-tube-ask'));
    const saved = S.channels[panel.id]?.set || {};
    panel.editor.update({ saved, now, base: S });
    panel.clear.disabled = !Object.keys(saved).length;
    const host = document.fullscreenElement || document.body;
    if (panel.el.parentNode !== host) host.append(panel.el);
  }
  document.addEventListener('ctrl-alt-tube-request', (e) => { if (window === top && e.detail === 'channel-settings' && connected()) togglePanel(); });

  if (window !== top) return;
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m?.command) send('ctrl-alt-tube-command', m.command);
    else if (m?.request === 'now-playing') reply(nowPlaying());
    // The popup's Block and Unblock, for the channel it was shown. It checks again that this is still the channel playing.
    else if (m?.request === 'block-channel') {
      const c = nowPlaying()?.owner;
      if (!c || c.id !== m.id) return reply({ done: 'changed' });
      (m.block ? blockChannel(c.name, c.id) : unblockChannel(c.name, c.id)).then(() => reply({ done: 'ok' }), () => reply({ done: 'error' }));
      return true;
    }
  });

  // Shelf titles are the only thing that tells these sections apart.
  const SEARCH = [
    ['newchannels', /channels new to you/i], ['latestposts', /^latest posts? from/i], ['latestvideos', /^latest (videos? )?from/i],
    ['watched', /previously watched|^watch(ed)? (it )?again/i], ['foryou', /^for you$/i], ['alsowatched', /people also watched/i],
    ['related', /from related searches/i], ['alsosearch', /people also search(ed)? for/i], ['exploremore', /^explore more/i],
    ['ai', /\bAI[- ](overview|generated|summary|summari[sz]ed)\b/i], ['topic', /\p{Extended_Pictographic}/u],
  ];
  const SHELVES = 'ytd-shelf-renderer, grid-shelf-view-model, ytd-rich-shelf-renderer, ytd-horizontal-card-list-renderer, ytd-reel-shelf-renderer';
  const TITLE = '#title, h2, .ytShelfHeaderLayoutTitle, yt-section-header-view-model';

  function label() {
    for (const el of document.querySelectorAll(SHELVES)) {
      // A card list inside a single result is that video's chapters, not a shelf.
      if (el.closest('ytd-video-renderer')) continue;
      let t = '';
      for (const c of el.querySelectorAll(TITLE)) if ((t = c.textContent.trim().split('\n')[0].trim())) break;
      let kind = '';
      if (el.closest('ytd-search')) kind = SEARCH.find(([, re]) => re.test(t))?.[0] || '';
      else if (el.closest('ytd-browse[page-subtype="channels"]')) kind = /^for you$/i.test(t) ? 'channelforyou' : '';
      else if (/^(breaking|top|latest)? ?news$|^covid-19 news/i.test(t)) kind = 'news';
      const host = (kind === 'news' && el.closest('ytd-rich-section-renderer')) || el;
      if ((host.getAttribute('cat-kind') || '') !== kind) {
        if (kind) host.setAttribute('cat-kind', kind); else host.removeAttribute('cat-kind');
      }
    }
    if (root.getAttribute('cat')?.split(' ').includes('removePopups')) {
      // Dismiss rather than hide, so the page isn't left behind an invisible backdrop.
      document.querySelector('ytd-popup-container tp-yt-paper-dialog:not([aria-hidden="true"]) yt-upsell-dialog-renderer #dismiss-button button')?.click();
    }
  }

  // ---------------------------------------------------------------- blocked channels and keywords

  const CARDS = 'ytd-universal-watch-card-renderer, ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-channel-renderer, '
    + 'ytd-playlist-renderer, ytd-radio-renderer, ytd-compact-playlist-renderer, ytd-compact-radio-renderer, yt-lockup-view-model, '
    + 'ytd-watch-card-compact-video-renderer, ytm-shorts-lockup-view-model, .ytGridShelfViewModelGridShelfItem, ytd-reel-item-renderer, ytd-post-renderer, '
    + '.ytp-videowall-still, .ytp-modern-videowall-still';
  const TITLES = '#video-title, #video-title-link, .ytLockupMetadataViewModelTitle, h3, #content-text, .ytp-videowall-still-info-title, .ytp-modern-videowall-still-info-title';
  const NAMES = 'ytd-channel-name #text, #author-text, .ytp-videowall-still-info-author, .ytp-modern-videowall-still-info-author';
  const LINKS = ':is(ytd-channel-name, yt-lockup-metadata-view-model, #author-text, #author-thumbnail) a[href], a:is(#channel-thumbnail, #avatar-link, #author-text, .channel-link)[href]';
  const PANEL = 'ytd-universal-watch-card-renderer'; // a channel's own panel beside the search results
  // Places you chose yourself: a channel's own page, playlists and your history.
  const MINE = ['channels', 'history', 'playlist', 'playlists', 'library', 'you', 'downloads'].map((p) => `ytd-browse[page-subtype="${p}"]`).join();

  const text = (e) => e?.textContent.trim().replace(/\s+/g, ' ') || '';
  function describe(card) {
    if (card.matches(PANEL)) {
      const head = card.querySelector('ytd-watch-card-rich-header-renderer');
      return { title: '', names: [text(head?.querySelector('ytd-channel-name #text'))].filter(Boolean), ids: [text(head?.querySelector('#watch-card-subtitle')), head?.querySelector('#avatar-endpoint')?.getAttribute('href') || ''].map(CAT.channelId).filter(Boolean) };
    }
    const names = [...card.querySelectorAll(NAMES)].map((e) => text(e).split(' • ')[0]);
    // The newer cards have no element of their own for the channel: it's the first thing under the title.
    // A mix has no channel. Its link has list=RD, but so do many single music videos, so look for its stack of covers too.
    const row = card.querySelector('yt-lockup-metadata-view-model yt-content-metadata-view-model');
    if (row && !(card.querySelector('a[href*="list=RD"]') && card.querySelector('yt-collection-thumbnail-view-model'))) names.push(text(row.querySelector('a[href^="/@"], a[href^="/channel/"]') || row.querySelector('.ytContentMetadataViewModelMetadataText')));
    const ids = [...card.querySelectorAll(LINKS)].map((a) => CAT.channelId(a.getAttribute('href')));
    return { title: text(card.querySelector(TITLES)), names: names.filter(Boolean), ids: ids.filter(Boolean) };
  }
  function block(card) {
    const hide = !!blocked && location.pathname !== '/feed/playlists' && !card.closest(MINE) && (S.blocksubscriptions || !card.closest('ytd-browse[page-subtype="subscriptions"]')) && blocked(describe(card));
    if (hide !== card.hasAttribute('cat-blocked')) card.toggleAttribute('cat-blocked', hide);
  }
  function blockAll() {
    for (const c of document.querySelectorAll(blocked ? CARDS : '[cat-blocked]')) block(c);
  }
  // Runs before the new cards are painted, so nothing blocked flashes past. YouTube also reuses old cards for new videos.
  function blockChanged(records) {
    const cards = new Set();
    for (const { target, addedNodes } of records) {
      for (let c = target.closest?.(CARDS); c; c = c.parentElement?.closest(CARDS)) cards.add(c);
      for (const n of addedNodes) if (n.nodeType === 1) { if (n.matches(CARDS)) cards.add(n); if (n.firstElementChild) for (const c of n.querySelectorAll(CARDS)) cards.add(c); }
    }
    cards.forEach(block);
  }

  // ---------------------------------------------------------------- "Block this channel"

  let note, noteTimer;
  function say(words, action, run) {
    note ||= Object.assign(document.createElement('div'), { className: 'cat-note' });
    note.setAttribute('role', 'status');
    note.replaceChildren(Object.assign(document.createElement('span'), { textContent: words }));
    if (action) {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: action });
      b.addEventListener('click', () => { note.remove(); run(); });
      note.append(b);
    }
    (document.fullscreenElement || document.body).append(note);
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => note.remove(), 8000);
  }
  async function saveChannels(change) {
    await edit((s) => {
      const before = s.blockedchannels.split('\n').filter(Boolean);
      const after = change(before);
      return after !== before && { blocking: true, blockedchannels: after.join('\n') };
    });
  }
  async function blockChannel(name, id) {
    const line = [name, id].filter(Boolean).join(' ');
    const same = (l) => CAT.sameChannel({ name, id }, l);
    let already = false;
    await saveChannels((all) => ((already = all.some(same)) ? all : [...all, line]));
    say(`${name || id} is ${already ? 'already ' : ''}blocked`, already ? 'Unblock' : 'Undo', () => unblockChannel(name, id));
  }
  async function unblockChannel(name, id) {
    await saveChannels((all) => all.filter((l) => !CAT.sameChannel({ name, id }, l)));
    say(`${name || id} is no longer blocked`);
  }
  // The channel of the video on this watch page, from the link under the video.
  function ownerChannel() {
    const link = document.querySelector('ytd-watch-flexy:not([hidden]) ytd-video-owner-renderer ytd-channel-name a[href]');
    const name = text(link);
    return name ? { name, id: CAT.channelId(link.getAttribute('href')) } : null;
  }
  document.addEventListener('ctrl-alt-tube-request', (e) => {
    if (e.detail !== 'block-channel') return;
    const c = ownerChannel();
    if (c) blockChannel(c.name, c.id); else say('Open a video first, then block its channel');
  });

  // ---------------------------------------------------------------- YouTube's own progress in links

  // Once you've watched part of a video, YouTube can put its own progress in the links to it, as if they were timestamped links.
  // That isn't a time anyone chose, so for a video with a saved place it's dropped. Chapters and key moments are left alone.
  const PROGRESS = 'ytd-thumbnail-overlay-resume-playback-renderer, yt-thumbnail-overlay-progress-bar-view-model, [class*="WatchedProgressBar"]';
  const MOMENTS = 'ytd-horizontal-card-list-renderer, ytd-macro-markers-list-item-renderer, ytd-expandable-metadata-renderer, #description, #description-text, #content-text';
  function dropProgress(e) {
    progressLink = '';
    const a = S?.rememberplace && S.resumeplace && e.target.closest?.('a[href*="/watch?"]');
    const href = a && a.getAttribute('href');
    if (!a || !(/[?&]t=/.test(href) || a.getAttribute('cat-progress') === href) || a.closest(MOMENTS) || !a.closest(CARDS)?.querySelector(PROGRESS)) return;
    const url = new URL(a.href);
    const id = url.searchParams.get('v');
    if (!Object.hasOwn(S.places, id)) return;
    progressLink = id; // YouTube follows a plain click from its own data, so main.js is told too
    url.searchParams.delete('t');
    a.setAttribute('href', url.pathname + url.search);
    a.setAttribute('cat-progress', url.pathname + url.search);
  }
  let pressed = false; // the press already cleaned the link, so the click that follows must not forget it
  document.addEventListener('pointerdown', (e) => { dropProgress(e); pressed = !!progressLink; }, true);
  document.addEventListener('click', (e) => { if (!pressed) dropProgress(e); pressed = false; }, true);

  // YouTube keeps one menu and refills it, so our entry is added each time it opens.
  let entry, menuTimer;
  const MENU = 'ytd-popup-container tp-yt-iron-dropdown :is(yt-list-view-model, ytd-menu-popup-renderer #items)';
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || e.target.closest?.('ytd-popup-container')) return;
    entry?.remove();
    clearInterval(menuTimer);
    let card = e.target.closest?.('button') && e.target.closest(CARDS);
    if (!card || !S?.blocking || !S.blockmenu) return;
    for (let c = card; c && !c.matches(PANEL); c = c.parentElement?.closest(CARDS)) card = c;
    const { names: [name], ids: [id] } = describe(card);
    if (!name) return;
    let tries = 40;
    menuTimer = setInterval(() => {
      const menu = [...document.querySelectorAll(MENU)].find((m) => m.offsetHeight && m.children.length);
      if (!menu && --tries) return;
      clearInterval(menuTimer);
      if (!menu) return;
      entry = document.createElement('button');
      entry.type = 'button';
      entry.className = 'cat-menu-entry';
      entry.setAttribute('role', 'menuitem');
      entry.textContent = 'Block this channel';
      entry.title = name;
      entry.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setTimeout(() => { document.body.click(); blockChannel(name, id); }); // a click elsewhere closes YouTube's menu, once this one is over
      });
      menu.append(entry);
      window.dispatchEvent(new Event('resize')); // the menu measured itself without our entry
    }, 50);
  }, true);

  let queued = 0;
  const queue = () => { queued ||= setTimeout(() => { queued = 0; label(); if (blocked) blockAll(); }, 150); };
  new MutationObserver((records) => { if (blocked) blockChanged(records); queue(); }).observe(root, { childList: true, subtree: true });
  queue();
})();
