// Single source of truth for every option: the options page is generated from this,
// and the content scripts and service worker read their defaults from it.
// The defaults are the author's own everyday settings, with the Cyberdyne look.
(() => {
  const b = (key, label, def, help, extra) => ({ type: 'bool', key, label, def, help, ...extra });
  const num = (key, label, def, min, max, step = 1, extra) => ({ type: 'number', key, label, def, min, max, step, ...extra });
  const sel = (key, label, def, options, extra) => ({ type: 'select', key, label, def, options, ...extra });
  const color = (key, label, def) => ({ type: 'color', key, label, def });
  const sub = (parent, when) => ({ parent, when });
  const art = (key, label, from, help, extra) => ({ type: 'art', key, label, from, def: '', help, ...extra });

  const QUALITY = [['highres', 'Highest available'], ['hd2880', '2880p (5K)'], ['hd2160', '2160p (4K)'], ['hd1440', '1440p'],
    ['hd1080', '1080p'], ['hd720', '720p'], ['large', '480p'], ['medium', '360p'], ['small', '240p'], ['tiny', '144p'], ['auto', 'Auto']];
  const SIZES = ['320x180', '400x225', '480x270', '640x360', '854x480', '1280x720', '1920x1080'].map((s) => [s, s.replace('x', ' × ')]);
  const PER_ROW = [[0, "YouTube's default"], ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => [n, String(n)])];

  const CONTROLS = [
    ['loop', 'Loop'], ['stop', 'Stop'], ['reverse-playlist', 'Reverse playlist'], ['volume-booster', 'Volume booster'],
    ['cards-end-screens', 'Cards and end screens'], ['cinema-mode', 'Cinema mode'], ['size', 'Expand or shrink player'],
    ['pop-up-player', 'Pop-up player'], ['picture-in-picture', 'Picture-in-Picture'], ['speed-minus', 'Slower'], ['speed', 'Speed'],
    ['speed-plus', 'Faster'], ['video-filters', 'Video filters'], ['flip-horizontally', 'Flip horizontally'],
    ['flip-vertically', 'Flip vertically'], ['screenshot', 'Screenshot'], ['keyboard-shortcuts', 'YouTube keyboard shortcuts'],
    ['custom-script', 'Custom script'], ['experiments', 'Experiments'], ['options', 'Options'],
  ];

  const SECTIONS = [
    { id: 'feed', title: 'Feed and pages', groups: [
      { title: 'Clutter', items: [
        b('removeAdsFromRecommendations', 'Remove ads from recommendations', true, 'Home and search only. Ads that play inside videos are not blocked.'),
        b('removeFeaturedBanners', 'Remove featured banners', true, 'Promotional banners at the top of the homepage and search.'),
        b('removePopups', 'Remove popups', true, 'Promotional popups, upsells and surveys.'),
        b('removeAdCompanionSlots', 'Remove ad companions', true, 'Small clickable ads beside videos.'),
        b('removeNews', 'Remove news sections', true, 'News shelves on the homepage.'),
        b('removeForYouFromChannel', 'Remove “For You” from channel pages', false),
        b('removeAIsummaries', 'Remove AI summaries', true, 'In search results and under the description.'),
      ] },
      { title: 'Items per row', items: [
        sel('gridvideos', 'Videos', 5, PER_ROW),
        sel('gridshorts', 'Shorts', 0, PER_ROW),
        sel('gridposts', 'Posts', 0, PER_ROW),
        sel('gridchannelvideos', 'Videos on channel pages', 0, PER_ROW),
        sel('gridchannelshorts', 'Shorts on channel pages', 0, PER_ROW),
      ] },
    ] },
    { id: 'shorts', title: 'Shorts', groups: [
      { title: 'Hide Shorts', items: [
        b('removeShortsFromSite', 'Hide Shorts everywhere', false, 'Overrides the choices below.'),
        b('removeShortsFromHomepage', 'On the homepage, subscriptions and other feeds', true),
        b('removeShortsFromSearch', 'In search results', true),
        b('removeShortsWhileWatching', 'In recommendations beside a video', true),
        b('removeShortsFromSidebar', 'In the sidebar menu', true),
        b('removeShortsFromChannel', 'On channel pages', false),
        b('removeShortsRemixingThisVideo', 'In “Shorts remixing this video”', false),
      ] },
      { title: 'Opening a Short', items: [
        b('convertshorts', 'Open Shorts as regular videos', false, 'Uses the normal player, with all its controls.'),
        b('preventShorts', 'Block Shorts', false, 'Sends you to the homepage instead.'),
        b('removeShortsPlayback', 'Stop Shorts from playing', false, 'The page opens, but the video stays paused.'),
      ] },
    ] },
    { id: 'search', title: 'Search results', groups: [
      { title: 'Remove these shelves', note: 'Shelves are recognised by their English titles.', items: [
        b('removeNewChannelsFromSearch', 'Channels new to you', true),
        b('removeLatestPostsFromSearch', 'Latest posts from …', false),
        b('removeLatestVideosFromSearch', 'Latest videos from …', false),
        b('removePreviouslyWatchedFromSearch', 'Previously watched', true),
        b('removeForYouFromSearch', 'For you', true),
        b('removePeopleAlsoWatchedFromSearch', 'People also watched', true),
        b('removeFromRelatedSearches', 'From related searches', true),
        b('removePeopleAlsoSearchFor', 'People also search for', true),
        b('removeRecommendedTopicsFromSearch', 'Recommended topics', true, 'For example “Christmas lofi hip hop ✨”.'),
        b('removeExploreMoreFromSearch', 'Explore more', true),
      ] },
    ] },
    { id: 'watch', title: 'Watch page', groups: [
      { title: 'Page', items: [
        b('hiderelated', 'Hide related videos', false),
        b('hidecomments', 'Hide comments', false),
        b('hidechat', 'Hide chat', false),
        b('hidecardsendscreens', 'Hide info cards and end screens', false),
        b('expanddescription', 'Expand the description automatically', false),
        b('newestcomments', 'Sort comments from newest to oldest', true),
      ] },
      { title: 'Player size', items: [
        b('theatermode', 'Start in theater mode', true),
        b('wideplayer', 'Expand the player', true, 'Uses the full window width, taller than theater mode.'),
        b('wideplayerviewport', 'Fill the whole window', false, 'The player takes all the space in the browser window.', sub('wideplayer')),
      ] },
      { title: 'Mini player', items: [
        b('miniplayer', 'Show a mini player when scrolling to the comments', false),
        sel('miniplayersize', 'Size', '1280x720', SIZES, sub('miniplayer')),
        sel('miniplayerposition', 'Position', 'top-left', [['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']], sub('miniplayer')),
      ] },
      { title: 'Pop-up player', items: [sel('popuplayersize', 'Size', '1280x720', SIZES)] },
      { title: 'Cinema mode', items: [
        b('cinemamode', 'Turn on cinema mode automatically', false, 'Dims everything around the player.'),
        b('cinemamodewideplayer', 'Expand or shrink the player with cinema mode', false),
        color('backdropcolor', 'Colour', '#000000'),
        num('backdropopacity', 'Opacity (%)', 95, 0, 100, 5),
      ] },
    ] },
    { id: 'playback', title: 'Playback', groups: [
      { title: 'Autoplay', items: [
        b('disableautoplay', "Turn off YouTube's autoplay", true, 'Stops the next video from starting by itself.'),
        b('blockautoplay', "Don't start videos opened in background tabs", true),
        b('pauseforegroundtab', "Don't start videos in the current tab either", false, '', sub('blockautoplay')),
        b('ignoreplaylists', 'Let playlists play', false, '', sub('blockautoplay')),
        b('stopvideos', 'Stop the video fully instead of pausing it', false, '', sub('blockautoplay')),
        b('pausevideos', 'Pause videos in other tabs when one starts here', false),
        b('ignorepopupplayer', 'Leave the pop-up player alone', true, '', sub('pausevideos')),
      ] },
      { title: 'Quality', items: [
        b('selectquality', 'Choose the quality automatically', true),
        sel('qualityvideos', 'Videos', 'highres', QUALITY, sub('selectquality')),
        sel('qualityplaylists', 'Playlists', 'highres', QUALITY, sub('selectquality')),
        sel('qualityembeds', 'Pop-up player and embedded videos', 'highres', QUALITY, sub('selectquality')),
        b('selectqualityfullscreenon', 'Use a different quality in full screen', false),
        sel('qualityvideosfullscreen', 'Videos', 'hd1080', QUALITY, sub('selectqualityfullscreenon')),
        sel('qualityplaylistsfullscreen', 'Playlists', 'hd1080', QUALITY, sub('selectqualityfullscreenon')),
        sel('qualityembedsfullscreen', 'Pop-up player and embedded videos', 'hd1080', QUALITY, sub('selectqualityfullscreenon')),
        b('selectqualityfullscreenoff', 'Switch back when leaving full screen', false, '', sub('selectqualityfullscreenon')),
      ] },
      { title: 'Speed', items: [
        num('speed', 'Default speed', 1, 0.07, 16, 0.01),
        num('speedvariation', 'Step for the mouse wheel and speed buttons', 0.02, 0.01, 1, 0.01),
        b('overridespeeds', "Go beyond YouTube's preset speeds", true, 'Any speed from 0.07× to 16×, using your step. Applies to the < and > keys too.'),
      ] },
      { title: 'Volume', items: [
        b('defaultvolume', 'Start at a set volume', true),
        num('volume', 'Volume (%)', 100, 0, 100, 1, sub('defaultvolume')),
        b('boostvolume', 'Boost the volume automatically', false, 'Starts after your first click or key press on the page.'),
        num('volumemultiplier', 'Booster level (×)', 2, 1, 10, 0.5),
      ] },
      { title: 'Mouse wheel over the player', items: [
        b('controlspeed', 'Ctrl + wheel changes the speed', true),
        b('controlspeedmousebutton', 'Hold the right mouse button instead of Ctrl', false, '', sub('controlspeed')),
        b('controlvolume', 'Wheel changes the volume', false),
        b('controlvolumemousebutton', 'Only while holding the right mouse button', false, '', sub('controlvolume')),
        num('volumevariation', 'Volume step (%)', 5, 1, 50, 1, sub('controlvolume')),
        b('reversemousewheeldirection', 'Reverse the wheel direction', false),
      ] },
      { title: 'Video formats', note: 'Reload YouTube after changing these.', items: [
        b('blockhfrformats', 'Use 30 fps instead of 60 fps', false),
        b('blockwebmformats', 'Use H.264 instead of VP9 and AV1', false, 'Limits most videos to 1080p.'),
      ] },
    ] },
    { id: 'controls', title: 'Control buttons', groups: [
      { title: 'Placement', items: [
        b('controlsvisible', 'Keep the buttons open', false, 'Otherwise they open from the ••• button in the player.'),
        b('controlbaractive', 'Put the buttons in a separate bar', false),
        sel('controlbarposition', 'Location', 'absolute', [['absolute', 'Below the player'], ['fixed', 'Bottom of the window']], sub('controlbaractive')),
        b('controlbarcentered', 'Centre the bar', true, '', sub('controlbaractive')),
        b('controlbarautohide', 'Show the bar only on hover', false, 'Move the mouse over the video or near the bar to see it.', sub('controlbaractive')),
      ] },
      { title: 'Buttons', items: [
        { type: 'controls', key: 'controls', label: 'Buttons to show', def: ['loop', 'stop', 'reverse-playlist', 'volume-booster', 'cards-end-screens', 'cinema-mode', 'size', 'pop-up-player', 'speed-minus', 'speed', 'flip-horizontally', 'flip-vertically', 'screenshot', 'experiments', 'options'] },
      ] },
    ] },
    { id: 'look', title: 'Theme and filters', groups: [
      { title: 'Theme', items: [
        sel('theme', 'Theme', 'colors', [['off', "YouTube's own"], ['dark', 'Always dark'], ['colors', 'Dark with my colours']]),
        { type: 'preset', key: 'preset', label: 'Start from a palette', def: 'Cyberdyne' },
        color('coloraccent', 'Accent', '#38bdf8'),
        color('colorbackground', 'Background', '#070a14'),
        color('colorsecond', 'Panels and menus', '#111628'),
        color('colorhover', 'Hover', '#1e2642'),
        color('colortext', 'Text', '#e8ebfa'),
        color('colordim', 'Dimmed text', '#8f98bd'),
        b('blackbars', 'Keep the bars around videos black', true),
      ] },
      { title: 'Logo', note: 'Replaces the YouTube logo at the top of the page. It still takes you to the homepage.', items: [
        sel('logo', 'Show', 'auto', [['auto', 'Match the theme'], ['youtube', "YouTube's own"], ['full', 'CTRL-ALT-TUBE'], ['icon', 'Icon only'],
          ['text', 'My text'], ['icontext', 'Icon and my text'], ['image', 'My image'], ['imagetext', 'My image and my text'], ['hidden', 'Nothing']],
          { help: 'Match the theme shows CTRL-ALT-TUBE with the Cyberdyne palette, and YouTube’s own logo otherwise.' }),
        art('logotext', 'My text', 'text', 'Up to 20 characters.', sub('logo', ['text', 'icontext', 'imagetext'])),
        art('logoimage', 'My image', 'file', 'Best as a PNG, SVG or WebP with a transparent background. Recommended size: 160 × 160 px for an icon, or 160 px tall and up to 640 px wide for a logo. Larger images are shrunk to fit. It never leaves your computer.', sub('logo', ['image', 'imagetext'])),
        sel('logocolor', 'Colour', 'theme', [['theme', 'From the theme'], ['custom', 'My colour']], sub('logo', ['auto', 'full', 'icon', 'text', 'icontext', 'imagetext'])),
        { ...color('logocustomcolor', 'My colour', '#38bdf8'), ...sub('logocolor', ['custom']) },
        num('logosize', 'Size (%)', 100, 60, 150, 5, sub('logo', ['auto', 'full', 'icon', 'text', 'icontext', 'image', 'imagetext'])),
      ] },
      { title: 'Custom CSS', items: [
        b('customtheme', 'Apply my CSS', false),
        { type: 'code', key: 'customcss', label: 'CSS', def: '' },
      ] },
      { title: 'Video filters', items: [
        b('applyvideofilters', 'Apply the filters automatically', false),
        num('filterbrightness', 'Brightness (%)', 100, 0, 300, 5), num('filtercontrast', 'Contrast (%)', 100, 0, 300, 5),
        num('filtersaturation', 'Saturation (%)', 100, 0, 300, 5), num('filtergrayscale', 'Grayscale (%)', 0, 0, 100, 5),
        num('filtersepia', 'Sepia (%)', 0, 0, 100, 5), num('filterinversion', 'Inversion (%)', 0, 0, 100, 5),
        num('filterrotation', 'Hue rotation (°)', 0, 0, 360, 5), num('filterblur', 'Blur (px)', 0, 0, 50, 1),
      ] },
    ] },
    { id: 'advanced', title: 'Advanced', groups: [
      { title: 'Experiments', note: 'These switch off YouTube tests, so they can stop working whenever YouTube ends a test. Reload YouTube after changing them.', items: [
        b('blockmodernplayer', 'Use the previous player design', false),
        b('blockultrawide', 'Turn off the ultra-wide player', false),
      ] },
      { title: 'Custom script', note: 'Runs with full access to YouTube, including your account there. Only use code you trust. Chrome also needs “Allow User Scripts” switched on in this extension’s details page.', items: [
        b('executescript', 'Run the script when YouTube loads', false),
        { type: 'code', key: 'customscript', label: 'JavaScript', def: '' },
      ] },
    ] },
  ];

  const PALETTE_KEYS = ['coloraccent', 'colorbackground', 'colorsecond', 'colorhover', 'colortext', 'colordim'];
  const PALETTES = {
    Cyberdyne: ['#38bdf8', '#070a14', '#111628', '#1e2642', '#e8ebfa', '#8f98bd'],
    Alpenglow: ['#ac70ff', '#2f2554', '#231641', '#3c1f7b', '#ffffff', '#e3e3e3'],
    'Violet night': ['#9900ff', '#111111', '#181818', '#232323', '#eff0f1', '#cccccc'],
    Lilac: ['#c8a2f0', '#1b1623', '#251e30', '#352b45', '#f5f0fa', '#bdb2cb'],
    Midnight: ['#6ea8fe', '#0d1422', '#141d30', '#1f2c47', '#eaf0fb', '#a9b6cc'],
    Forest: ['#6fcf97', '#101a15', '#17241d', '#22362b', '#ecf5ef', '#a8bdb0'],
    Ember: ['#ff8a5c', '#1c1310', '#281b17', '#3c2922', '#faf0ec', '#c9b3aa'],
    Slate: ['#8ab4f8', '#202124', '#292a2d', '#3c4043', '#e8eaed', '#9aa0a6'],
    'True black': ['#ff4e45', '#000000', '#0c0c0c', '#1f1f1f', '#f1f1f1', '#aaaaaa'],
  };
  // Standard CSS colours as accents on a neutral dark base.
  const ACCENTS = { Aqua: '#00ffff', 'Blue violet': '#8a2be2', Brown: '#a52a2a', 'Burly wood': '#deb887', Chartreuse: '#7fff00', Chocolate: '#d2691e',
    Coral: '#ff7f50', 'Cornflower blue': '#6495ed', Crimson: '#dc143c', 'Dark orange': '#ff8c00', 'Dark orchid': '#9932cc', 'Dark violet': '#9400d3',
    'Deep pink': '#ff1493', 'Deep sky blue': '#00bfff', 'Dodger blue': '#1e90ff', 'Fire brick': '#b22222', 'Forest green': '#228b22', Fuchsia: '#ff00ff',
    Gold: '#ffd700', Goldenrod: '#daa520', 'Green yellow': '#adff2f', Green: '#008000', 'Hot pink': '#ff69b4', 'Indian red': '#cd5c5c', Khaki: '#f0e68c',
    'Lawn green': '#7cfc00', 'Lime green': '#32cd32', Lime: '#00ff00', Olive: '#808000', 'Orange red': '#ff4500', Orange: '#ffa500', Orchid: '#da70d6',
    Peru: '#cd853f', Purple: '#800080', 'Rebecca purple': '#663399', Red: '#ff0000', 'Royal blue': '#4169e1', 'Saddle brown': '#8b4513', Salmon: '#fa8072',
    'Sandy brown': '#f4a460', 'Sea green': '#2e8b57', Sienna: '#a0522d', Silver: '#c0c0c0', 'Sky blue': '#87ceeb', 'Slate blue': '#6a5acd',
    'Slate grey': '#708090', 'Spring green': '#00ff7f', 'Steel blue': '#4682b4', Tan: '#d2b48c', Teal: '#008080', Tomato: '#ff6347', Turquoise: '#40e0d0',
    Violet: '#ee82ee', Wheat: '#f5deb3', 'Yellow green': '#9acd32', Yellow: '#ffff00' };
  for (const [n, c] of Object.entries(ACCENTS)) PALETTES[n] = [c, '#141414', '#1d1d1d', '#2c2c2c', '#f1f1f1', '#aaaaaa'];

  const ITEMS = SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.items));
  const DEFAULTS = Object.fromEntries(ITEMS.map((i) => [i.key, i.def]));

  // Logo text and images are stored ready to show: "width/height|data URL", then "|the words" for text.
  const ART = /^(\d+(?:\.\d+)?)\|(data:image\/(?:png|webp);base64,[A-Za-z0-9+/=]+)(?:\|(.{1,20}))?$/su;
  const readArt = (v) => { const m = v.length < 600000 && ART.exec(v); return m && +m[1] > 0 ? { ratio: +m[1], url: m[2], text: m[3] || '' } : null; };

  // Which pieces of the logo to draw. Nothing to draw (no text or image yet) leaves YouTube's own in place.
  function logoParts(s) {
    const mode = s.logo === 'auto' ? (s.theme === 'colors' && s.preset === 'Cyberdyne' ? 'full' : 'youtube') : s.logo;
    if (mode === 'youtube') return [];
    const text = readArt(s.logotext) ? ['logo-text'] : [];
    const image = readArt(s.logoimage) ? ['logo-image'] : [];
    const parts = { full: ['logo-icon', 'logo-word'], icon: ['logo-icon'], text, icontext: text.length ? ['logo-icon', ...text] : [], image, imagetext: [...image, ...text], hidden: ['logo-hidden'] }[mode];
    if (!parts.length) return [];
    const tint = s.logocolor === 'custom' ? ['logo-tint'] : [];
    return ['logo', ...parts, ...tint];
  }

  // Keep only known keys with sane values, so a bad import can't break the pages.
  function clean(raw) {
    raw ||= {};
    const out = { ...DEFAULTS };
    for (const i of ITEMS) {
      const v = raw[i.key];
      if (v === undefined || v === null) continue;
      if (i.type === 'bool') { if (typeof v === 'boolean') out[i.key] = v; }
      else if (i.type === 'number') { const n = Number(v); if (v !== '' && Number.isFinite(n)) out[i.key] = Math.min(i.max, Math.max(i.min, n)); }
      else if (i.type === 'select') { const o = i.options.find(([x]) => String(x) === String(v)); if (o) out[i.key] = o[0]; }
      else if (i.type === 'color') { if (/^#[0-9a-f]{6}$/i.test(v)) out[i.key] = v; }
      else if (i.type === 'controls') { if (Array.isArray(v)) out[i.key] = CONTROLS.map(([id]) => id).filter((id) => v.includes(id)); }
      else if (i.type === 'art') { if (typeof v === 'string' && readArt(v)) out[i.key] = v; }
      else if (typeof v === 'string') out[i.key] = v;
    }
    return out;
  }

  // Accepts our own export, or an Enhancer for YouTube backup (merged over the current settings).
  function importBackup(json, current) {
    const s = json && typeof json === 'object' && json.settings;
    if (!s || typeof s !== 'object') throw new Error('Not a settings backup');
    if (json.app === 'CTRL-ALT-TUBE') return clean(s);
    if (!('speedvariation' in s)) throw new Error('Not a settings backup');
    const m = { ...current, ...s };
    const g = s.griditemsperrow || {};
    const row = (o) => (o?.apply ? o.count : 0);
    Object.assign(m, { gridvideos: row(g.videos), gridshorts: row(g.shorts), gridposts: row(g.posts),
      gridchannelvideos: row(g.channel?.videos), gridchannelshorts: row(g.channel?.shorts) });
    const c = s.controlbar || {};
    Object.assign(m, { controlbaractive: c.active, controlbarposition: c.position, controlbarcentered: c.centered, controlbarautohide: c.autohide });
    for (const [k, v] of Object.entries(s.videofilters || {})) m['filter' + k] = v;
    if (s.hideshorts) for (const k of ['removeShortsFromHomepage', 'removeShortsWhileWatching', 'removeShortsFromSidebar']) m[k] = true;
    // Enhancer's theme files can't come along: keep the colours chosen here, and only carry over whether a theme was on.
    m.theme = s.darktheme ? (s.theme === 'youtube-dark' ? 'dark' : 'colors') : 'off';
    return clean(m);
  }

  globalThis.CAT = { SECTIONS, ITEMS, DEFAULTS, CONTROLS, PALETTES, PALETTE_KEYS, clean, importBackup, readArt, logoParts };
})();
