// Single source of truth for every option: the options page is generated from this,
// and the content scripts and service worker read their defaults from it.
// The defaults are the author's own everyday settings, with the Cyberdyne look.
(() => {
  const b = (key, label, def, help, extra) => ({ type: 'bool', key, label, def, help, ...extra });
  const num = (key, label, def, min, max, step = 1, extra) => ({ type: 'number', key, label, def, min, max, step, ...extra });
  const sel = (key, label, def, options, extra) => ({ type: 'select', key, label, def, options, ...extra });
  const color = (key, label, def) => ({ type: 'color', key, label, def });
  const sub = (parent, when) => ({ parent, when });
  const list = (key, label, help) => ({ type: 'list', key, label, def: '', help });
  const art = (key, label, from, help, extra) => ({ type: 'art', key, label, from, def: '', help, ...extra });

  // Groups marked `channel` can also be saved for a single channel, apart from items marked `all`.
  // They are the ones about watching a video. Formats and experiments are fixed before YouTube says whose video it is;
  // the mouse wheel, buttons and look are the same everywhere on purpose.
  // `name` is the full name of an option whose label only makes sense inside its group.
  const all = { channel: false };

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
    ['remember-place', 'Remember My Place'], ['watch-later', 'Watch Later'], ['channel-settings', 'Channel settings'], ['block-channel', 'Block channel'], ['custom-script', 'Custom script'], ['experiments', 'Experiments'], ['options', 'Options'],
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
    { id: 'blocking', title: 'Blocking', groups: [
      { title: 'Channels and keywords', note: 'Hides matching videos, Shorts and posts on the homepage, in feeds, in search and beside videos. Channel pages, playlists and your history are left alone.', items: [
        b('blocking', 'Hide what is on my lists', true),
        b('blocksubscriptions', 'Also hide them on the Subscriptions page', true, '', sub('blocking')),
        b('blockmenu', 'Show “Block this channel” in YouTube’s ⋮ menus', true, '', sub('blocking')),
        list('blockedchannels', 'Channels', 'One per line: a name, an @handle or a link. Or choose “Block this channel” in the ⋮ menu of a video.'),
        list('blockedkeywords', 'Keywords', 'One word or phrase per line. Matches whole words in titles. End with * to match the start of a word: spoil* also hides “spoiler”.'),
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
      { title: 'Page', channel: true, items: [
        b('hiderelated', 'Hide related videos', false),
        b('hidecomments', 'Hide comments', false, 'Removes the comments section. Wins over the two below.'),
        b('collapsecomments', 'Enable collapsible comments', false, 'A Comments header above them, to collapse and expand them right on the page.'),
        b('commentscollapsed', 'Start comments collapsed', false, 'Otherwise they start expanded. Either way, they stay how you leave them until the next video.', sub('collapsecomments')),
        b('hidechat', 'Hide chat', false, "Closes YouTube's live chat panel when you open a stream, as if you'd closed it yourself. Open panel brings it back."),
        b('hidecardsendscreens', 'Hide info cards and end screens', false),
        b('expanddescription', 'Expand the description automatically', false),
        b('newestcomments', 'Sort comments from newest to oldest', true),
      ] },
      { title: 'Player size', channel: true, items: [
        b('theatermode', 'Start in theater mode', true),
        b('wideplayer', 'Expand the player', true, 'Uses the full window width, taller than theater mode.'),
        b('wideplayerviewport', 'Fill the whole window', false, 'The player takes all the space in the browser window.', sub('wideplayer')),
      ] },
      { title: 'Mini player', channel: true, items: [
        b('miniplayer', 'Show a mini player when scrolling to the comments', false),
        sel('miniplayersize', 'Size', '1280x720', SIZES, { ...sub('miniplayer'), name: 'Mini player size' }),
        sel('miniplayerposition', 'Position', 'top-left', [['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']], { ...sub('miniplayer'), name: 'Mini player position' }),
      ] },
      { title: 'Pop-up player', channel: true, items: [sel('popuplayersize', 'Size', '1280x720', SIZES, { name: 'Pop-up player size' })] },
      { title: 'Cinema mode', channel: true, items: [
        b('cinemamode', 'Turn on cinema mode automatically', false, 'Dims everything around the player.'),
        b('cinemamodewideplayer', 'Expand or shrink the player with cinema mode', false),
        { ...color('backdropcolor', 'Colour', '#000000'), name: 'Cinema mode colour' },
        num('backdropopacity', 'Opacity (%)', 95, 0, 100, 5, { name: 'Cinema mode opacity (%)' }),
      ] },
    ] },
    { id: 'playback', title: 'Playback', groups: [
      { title: 'Autoplay', channel: true, items: [
        b('disableautoplay', "Turn off YouTube's autoplay", true, 'Stops the next video from starting by itself.'),
        b('blockautoplay', "Don't start videos opened in background tabs", true),
        b('pauseforegroundtab', "Don't start videos in the current tab either", false, '', sub('blockautoplay')),
        b('ignoreplaylists', 'Let playlists play', false, '', sub('blockautoplay')),
        b('stopvideos', 'Stop the video fully instead of pausing it', false, '', sub('blockautoplay')),
        b('pausevideos', 'Pause videos in other tabs when one starts here', false, '', all),
        b('ignorepopupplayer', 'Leave the pop-up player alone', true, '', { ...sub('pausevideos'), ...all }),
      ] },
      { title: 'Quality', channel: true, items: [
        b('selectquality', 'Choose the quality automatically', true),
        sel('qualityvideos', 'Videos', 'highres', QUALITY, { ...sub('selectquality'), name: 'Quality of videos' }),
        sel('qualityplaylists', 'Playlists', 'highres', QUALITY, { ...sub('selectquality'), name: 'Quality of playlists' }),
        sel('qualityembeds', 'Pop-up player and embedded videos', 'highres', QUALITY, { ...sub('selectquality'), name: 'Quality of the pop-up player and embedded videos' }),
        b('selectqualityfullscreenon', 'Use a different quality in full screen', false),
        sel('qualityvideosfullscreen', 'Videos', 'hd1080', QUALITY, { ...sub('selectqualityfullscreenon'), name: 'Full-screen quality of videos' }),
        sel('qualityplaylistsfullscreen', 'Playlists', 'hd1080', QUALITY, { ...sub('selectqualityfullscreenon'), name: 'Full-screen quality of playlists' }),
        sel('qualityembedsfullscreen', 'Pop-up player and embedded videos', 'hd1080', QUALITY, { ...sub('selectqualityfullscreenon'), name: 'Full-screen quality of the pop-up player and embedded videos' }),
        b('selectqualityfullscreenoff', 'Switch back when leaving full screen', false, '', sub('selectqualityfullscreenon')),
      ] },
      { title: 'Speed', channel: true, items: [
        num('speed', 'Default speed', 1, 0.07, 16, 0.01),
        num('speedvariation', 'Step for the mouse wheel and speed buttons', 0.02, 0.01, 1, 0.01),
        b('overridespeeds', "Go beyond YouTube's preset speeds", true, 'Any speed from 0.07× to 16×, using your step. Applies to the < and > keys too.', all),
      ] },
      { title: 'Temporary speed boost', channel: true, note: 'Hold your chosen key to temporarily change playback speed. Release it to return to your previous speed.', items: [
        b('speedboost', 'Enable temporary speed boost', false),
        num('speedboostspeed', 'Boost speed (×)', 2, 0.07, 16, 0.01, sub('speedboost')),
        { type: 'key', key: 'speedboostkey', label: 'Hold key', def: '', help: 'A key on its own. YouTube\'s shortcut keys can\'t be chosen.', ...sub('speedboost'), ...all },
      ] },
      { title: 'Seek intervals', channel: true, items: [
        b('customseek', 'Use custom seek intervals', false, 'For YouTube\'s ← → and J L keys. While this is off, they skip 5 and 10 seconds as usual.'),
        num('seekforward', 'Skip forward (seconds)', 10, 1, 300, 1, sub('customseek')),
        num('seekbackward', 'Skip backward (seconds)', 10, 1, 300, 1, sub('customseek')),
      ] },
      { title: 'Volume', channel: true, items: [
        b('defaultvolume', 'Start at a set volume', true),
        num('volume', 'Volume (%)', 100, 0, 100, 1, sub('defaultvolume')),
        b('boostvolume', 'Boost the volume automatically', false, 'Starts after your first click or key press on the page.'),
        num('volumemultiplier', 'Booster level (×)', 2, 1, 10, 0.5),
      ] },
      { title: 'Remember My Place', note: 'Save your place in a video with its player button. Right-click the button to clear it. Nothing is saved unless you click.', items: [
        b('rememberplace', 'Turn on Remember My Place', true, 'Shows the button. Saved positions are kept while this is off.'),
        b('resumeplace', 'Jump to your saved place when you open the video', true, 'Links with their own start time win.', sub('rememberplace')),
        { type: 'places', key: 'places', label: 'Saved positions', def: {} },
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
        { type: 'controls', key: 'controls', order: 'controlsorder', label: 'Buttons to show', def: ['loop', 'stop', 'reverse-playlist', 'volume-booster', 'cards-end-screens', 'cinema-mode', 'size', 'pop-up-player', 'speed-minus', 'speed', 'flip-horizontally', 'flip-vertically', 'screenshot', 'remember-place', 'watch-later', 'channel-settings', 'experiments', 'options'] },
        { type: 'controls', key: 'quickcontrols', order: 'quickorder', label: 'Buttons beside •••', def: [], help: 'Always one click away in YouTube\'s own control bar. A narrow player shows only as many as fit.' },
        b('hidepinned', 'Hide pinned buttons from expanded menu', false, 'Only while they show beside •••. Any that don\'t fit there stay in the menu.'),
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
        { type: 'bar', key: 'barstyle', label: 'Progress bar', def: '', options: [['', 'Match the palette'], ['solid', 'Solid'], ['gradient', 'Gradient']],
          help: 'A gradient runs from the left colour to the right one.' },
        { ...color('barsolid', 'Progress bar colour', ''), part: 'barstyle' },
        { ...color('barleft', 'Progress bar left colour', '#38bdf8'), part: 'barstyle' },
        { ...color('barright', 'Progress bar right colour', '#a78bfa'), part: 'barstyle' },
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
      { title: 'Video filters', channel: true, items: [
        b('applyvideofilters', 'Apply the filters automatically', false),
        num('filterbrightness', 'Brightness (%)', 100, 0, 300, 5), num('filtercontrast', 'Contrast (%)', 100, 0, 300, 5),
        num('filtersaturation', 'Saturation (%)', 100, 0, 300, 5), num('filtergrayscale', 'Grayscale (%)', 0, 0, 100, 5),
        num('filtersepia', 'Sepia (%)', 0, 0, 100, 5), num('filterinversion', 'Inversion (%)', 0, 0, 100, 5),
        num('filterrotation', 'Hue rotation (°)', 0, 0, 360, 5), num('filterblur', 'Blur (px)', 0, 0, 50, 1),
      ] },
    ] },
    { id: 'later', title: 'Watch Later and popup', groups: [
      { title: 'Saved videos', note: 'Videos you saved with the Watch Later button, kept on this computer only. This list is separate from YouTube’s own Watch Later, and nothing is ever added or removed for you.', items: [
        { type: 'later', key: 'later', label: 'Watch Later', def: {} },
      ] },
      { title: 'Toolbar popup', items: [
        b('popupsettingspanel', 'Open popup settings in side panel', false, 'The gear in the toolbar popup opens these settings in Chrome’s side panel instead of a new tab.'),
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
  for (const g of SECTIONS.flatMap((s) => s.groups)) for (const i of g.items) i.channel = !!g.channel && i.channel !== false;
  const CHANNEL_ITEMS = ITEMS.filter((i) => i.channel);
  // `channels` holds only what was saved for a channel: { "UC…": { name, set: { speed: 1.5 } } }. The rest is inherited.
  // `controlsorder` and `quickorder` hold every button in the order chosen for that place, shown or not. Empty means the order in CONTROLS.
  const ORDERS = ITEMS.filter((i) => i.order).map((i) => i.order);
  const DEFAULTS = { ...Object.fromEntries(ITEMS.map((i) => [i.key, i.def])), ...Object.fromEntries(ORDERS.map((k) => [k, []])), channels: {} };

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

  // The progress bar. Left as it is, it follows the palette: Cyberdyne's gradient, or one bar in the accent colour.
  // Cyberdyne's own gradient keeps its dot in the accent colour, as it always had.
  // A colour you pick also fixes the style, so changing the palette doesn't hide it.
  function bar(s) {
    const cyberdyne = s.preset === 'Cyberdyne';
    const style = s.barstyle || (cyberdyne ? 'gradient' : 'solid');
    const ownGradient = s.barleft !== DEFAULTS.barleft || s.barright !== DEFAULTS.barright;
    const solid = s.barsolid || s.coloraccent;
    const dot = style === 'solid' ? solid : cyberdyne && !ownGradient ? s.coloraccent : s.barright;
    return { style, solid, left: s.barleft, right: s.barright, dot,
      custom: !!(s.barstyle || s.barsolid) || ownGradient, tokens: s.theme === 'colors' ? ['bar' + style] : [] };
  }

  // ---- block lists: text, one entry per line
  const lines = (v) => [...new Set(v.split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' ')).filter(Boolean))];
  const fold = (v) => v.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

  // A channel's address, from a link or typed by hand: "@handle" or "UC…". Anything else gives ''.
  function channelId(v) {
    let path = v.trim().replace(/^(https?:\/\/)?((www|m)\.)?youtube\.com(?=\/)/i, '').replace(/^\/(channel\/)?/, '').split(/[/?#]/)[0];
    try { path = decodeURIComponent(path); } catch { /* not encoded */ }
    return /^@\S+$/.test(path) || /^UC[\w-]{22}$/i.test(path) ? path : '';
  }
  // "Name @handle", "Name UC…", or either part alone. YouTube shows only the name in some places, so both are worth having.
  function readChannel(line) {
    const cut = line.lastIndexOf(' ') + 1;
    const id = channelId(line.slice(cut));
    return { name: fold(id ? line.slice(0, cut) : line), id: fold(id) };
  }

  // Whether a block-list line is this channel: the same @handle or ID, or the same name.
  function sameChannel(ch, line) {
    const me = readChannel([ch.name, ch.id].filter(Boolean).join(' ')), c = readChannel(line);
    return (!!c.id && c.id === me.id) || (!!c.name && c.name === me.name);
  }
  const channelBlocked = (list, ch) => lines(list).some((l) => sameChannel(ch, l));

  // Languages written without spaces have no whole words to match.
  const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
  const WORD = /[\p{L}\p{N}]/u;
  function keywordPattern(line) {
    const open = line.endsWith('*');
    const chars = [...fold(open ? line.slice(0, -1) : line)];
    if (!chars.some((c) => WORD.test(c) || /\p{Extended_Pictographic}/u.test(c))) return '';
    const edge = (c) => WORD.test(c) && !NO_SPACES.test(c);
    const body = chars.map((c) => (c === ' ' ? '\\s+' : c.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))).join('');
    return (edge(chars[0]) ? '(?<![\\p{L}\\p{N}])' : '') + body + (!open && edge(chars.at(-1)) ? '(?![\\p{L}\\p{N}])' : '');
  }

  // Returns a test for { title, names, ids }, or null when there is nothing to block.
  function blocker(s) {
    if (!s.blocking) return null;
    const names = new Set(), ids = new Set();
    for (const { name, id } of lines(s.blockedchannels).map(readChannel)) { if (name) names.add(name); if (id) ids.add(id); }
    const words = lines(s.blockedkeywords).map(keywordPattern).filter(Boolean);
    if (!names.size && !ids.size && !words.length) return null;
    const re = words.length ? new RegExp(words.join('|'), 'u') : null;
    return (v) => v.ids.some((x) => ids.has(fold(x))) || v.names.some((x) => names.has(fold(x))) || !!re?.test(fold(v.title));
  }

  // ---- the hold key for the speed boost
  // Stored as the key's place on the keyboard (KeyboardEvent.code), so it still matches when Shift or the layout changes what it types.
  // Only keys that do nothing on YouTube or in Chrome by themselves. Everything else is refused, with the reason.
  const HOLD_KEYS = new Set([...'BEGHNPQRUVXYZ'].map((c) => 'Key' + c).concat(['Backquote', 'Semicolon', 'Quote', 'Backslash', 'IntlBackslash', 'IntlRo', 'IntlYen', 'Insert', 'F2', 'F4', 'F8', 'F9']));
  // YouTube's own single keys, by what they type. Checked against the layout too, since an AZERTY Q types A.
  const YT_KEYS = { k: 'play and pause', j: 'rewind', l: 'fast forward', f: 'full screen', t: 'theater mode', i: 'the miniplayer', m: 'mute', c: 'captions', o: 'caption opacity',
    w: '360° videos', a: '360° videos', s: '360° videos', d: '360° videos', ',': 'frame by frame', '.': 'frame by frame', '<': 'speed', '>': 'speed',
    '+': 'caption size', '-': 'caption size', '=': 'caption size', '[': '360° zoom', ']': '360° zoom', '/': 'search', '?': 'its shortcut list', ' ': 'play and pause' };
  for (let n = 0; n < 10; n++) YT_KEYS[n] = 'jumping through the video';
  const BROWSER_KEYS = { F1: 'help', F3: 'find', F5: 'reload', F6: 'the address bar', F7: 'caret browsing', F10: 'the Chrome menu', F11: 'full screen', F12: 'developer tools',
    Tab: 'moving between controls', Enter: 'pressing buttons', Escape: 'closing things', Backspace: 'editing text', Delete: 'editing text', PageUp: 'scrolling', PageDown: 'scrolling',
    Home: 'jumping to the start', End: 'jumping to the end', PrintScreen: 'screenshots' };
  // Why a key can't be the hold key, or '' if it can. `typed` is what it types on this keyboard, when that is known.
  function holdKeyProblem(code, typed = '') {
    if (typeof code !== 'string' || !code) return 'Press a key';
    const t = typed.toLowerCase();
    if (YT_KEYS[t]) return `YouTube uses ${typed === ' ' ? 'Space' : typed.toUpperCase()} for ${YT_KEYS[t]}.`;
    if (/^(Shift|Control|Alt|Meta|OS|CapsLock|NumLock|ScrollLock|Fn|ContextMenu)/.test(code)) return 'Use a key on its own, not Shift, Ctrl, Alt or the Windows key.';
    if (/^Arrow|^Digit|^Space$|^Minus$|^Equal$|^Comma$|^Period$|^Slash$|^Bracket/.test(code)) return 'YouTube already uses that key.';
    if (/^Numpad/.test(code)) return 'The number pad turns into arrows and Home and End when Num Lock is off, which YouTube uses.';
    if (BROWSER_KEYS[code]) return `Chrome uses ${code} for ${BROWSER_KEYS[code]}.`;
    if (/^(Media|Audio|Browser|Launch|Volume|Power|Sleep|Wake|Eject)/.test(code)) return 'That key belongs to your computer, not to the page.';
    if (/^Key[A-Z]$/.test(code) && YT_KEYS[code.slice(3).toLowerCase()]) return `YouTube uses ${code.slice(3)} for ${YT_KEYS[code.slice(3).toLowerCase()]}.`;
    return HOLD_KEYS.has(code) ? '' : "That key can't be used. Try a letter such as B, G or H.";
  }
  // A name for a key, from what it types where that is known.
  const keyName = (code, typed = '') => (!code ? '' : typed && typed.trim() ? typed.toUpperCase() : /^Key[A-Z]$/.test(code) ? code.slice(3)
    : { Backquote: '`', Semicolon: ';', Quote: "'", Backslash: '\\', IntlBackslash: '\\ (beside Shift)', IntlRo: 'Ro', IntlYen: 'Yen' }[code] || code);

  // A sane version of a value for this option, or undefined if there isn't one.
  function cleanValue(i, v) {
    if (v === undefined || v === null) return undefined;
    if (i.type === 'bool') return typeof v === 'boolean' ? v : undefined;
    if (i.type === 'number') { const n = typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN; return Number.isFinite(n) ? Math.min(i.max, Math.max(i.min, n)) : undefined; }
    if (i.type === 'select' || i.type === 'bar') return i.options.find(([x]) => String(x) === String(v))?.[0];
    if (i.type === 'places') return cleanPlaces(v);
    if (i.type === 'later') return cleanLater(v);
    if (i.type === 'controls') return Array.isArray(v) ? CONTROLS.map(([id]) => id).filter((id) => v.includes(id)) : undefined;
    if (typeof v !== 'string') return undefined;
    if (i.type === 'color') return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined;
    if (i.type === 'art') return readArt(v) ? v : undefined;
    if (i.type === 'key') return v === '' || !holdKeyProblem(v) ? v : undefined;
    return i.type === 'list' ? lines(v).join('\n') : v;
  }

  // Known buttons, once each. One that's missing (new in an update, say) goes after the button it follows in CONTROLS.
  const ALL = CONTROLS.map(([id]) => id);
  function cleanOrder(raw) {
    const order = Array.isArray(raw) ? [...new Set(raw)].filter((id) => ALL.includes(id)) : [];
    if (!order.length) return [];
    ALL.forEach((id, n) => { if (!order.includes(id)) order.splice(n ? order.indexOf(ALL[n - 1]) + 1 : 0, 0, id); });
    return order.join() === ALL.join() ? [] : order;
  }
  const inOrder = (ids, order) => (order.length ? order.filter((id) => ids.includes(id)) : ids);
  // The saved order once `ids`, some of the buttons, are arranged like this. The others stay exactly where they were.
  function reorder(order, ids) {
    const next = [...ids];
    return (order.length ? order : ALL).map((id) => (ids.includes(id) ? next.shift() : id));
  }

  // Saved places in videos: { videoId: seconds }, and nothing else about the video.
  const VIDEO_ID = /^[\w-]{11}$/, MAX_PLACES = 5000;
  const cleanPlace = (at) => (typeof at === 'number' && at >= 0 && at < 1e6 ? Math.round(at * 10) / 10 : undefined);
  // Watch Later: { videoId: { title, channel, added } }, only videos you chose to save, with the names YouTube showed.
  // The address is always rebuilt from the ID, so nothing else from the link is kept.
  const MAX_LATER = 5000;
  const words = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  function cleanLaterEntry(e) {
    const added = Number(e?.added);
    if (!e || typeof e !== 'object' || !(added > 0 && added < 1e13)) return undefined;
    return { title: words(e.title, 300), channel: words(e.channel, 100), added: Math.round(added) };
  }
  function cleanLater(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    return Object.fromEntries(Object.entries(raw).map(([id, e]) => [id, cleanLaterEntry(e)]).filter(([id, e]) => VIDEO_ID.test(id) && e));
  }
  // Saves a video (with { title, channel }, or a whole entry to put one back) or removes it (null).
  // Gives what happened, and the new list when something changed. Every place that changes the list goes through here.
  function laterChange(later, id, meta, now = Date.now()) {
    if (!VIDEO_ID.test(id)) return { done: 'invalid' };
    const { [id]: before, ...rest } = later;
    if (!meta) return before ? { done: 'removed', later: rest, entry: before } : { done: 'none' };
    if (before) return { done: 'already' };
    if (Object.keys(later).length >= MAX_LATER) return { done: 'full' };
    return { done: 'saved', later: { ...later, [id]: cleanLaterEntry({ added: now, ...meta }) } };
  }
  // A backup is added to the list here. A video in both keeps its date from here and fills in a missing title or channel.
  // Nothing is dropped, even past MAX_LATER: that only stops new saves.
  function mergeLater(here, from) {
    const out = { ...cleanLater(from), ...here };
    for (const [id, e] of Object.entries(cleanLater(from) || {})) {
      if (here[id]) out[id] = { ...here[id], title: here[id].title || e.title, channel: here[id].channel || e.channel };
    }
    return out;
  }
  // The list to show: filtered by words in the title or channel, then sorted. Shared by the popup, side panel and options page.
  function laterList(later, query = '', sort = 'newest') {
    const q = fold(query);
    const rows = Object.entries(later).map(([id, e]) => ({ id, ...e }))
      .filter((v) => !q || fold(v.title).includes(q) || fold(v.channel).includes(q) || v.id === query.trim());
    const byTitle = (a, b) => (!a.title - !b.title) || a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }) || b.added - a.added;
    return rows.sort(sort === 'title' ? byTitle : sort === 'oldest' ? (a, b) => a.added - b.added : (a, b) => b.added - a.added);
  }
  const watchUrl = (id) => (VIDEO_ID.test(id) ? 'https://www.youtube.com/watch?v=' + id : '');

  function cleanPlaces(raw) {
    if (!raw || typeof raw !== 'object') return undefined;
    return Object.fromEntries(Object.entries(raw).map(([id, at]) => [id, cleanPlace(at)]).filter(([id, at]) => VIDEO_ID.test(id) && at !== undefined));
  }

  const CHANNEL_ID = /^UC[\w-]{22}$/;
  // For a while Comments was one choice, Show, Collapse or Hide, kept in hidecomments. It's three switches now.
  // That choice, in settings, a channel's saved settings or a backup, becomes the switches that do the same.
  // For a channel only the ones it needs are saved: Show saves collapsing off too, so a global Collapse doesn't take over.
  const COMMENTS = {
    show: [{ hidecomments: false, collapsecomments: false, commentscollapsed: false }, { hidecomments: false, collapsecomments: false }],
    collapse: [{ hidecomments: false, collapsecomments: true, commentscollapsed: true }, { hidecomments: false, collapsecomments: true, commentscollapsed: true }],
    hide: [{ hidecomments: true, collapsecomments: false, commentscollapsed: false }, { hidecomments: true }],
  };
  function moveComments(raw, channel) {
    const to = typeof raw?.hidecomments === 'string' && COMMENTS[raw.hidecomments];
    if (!to) return typeof raw?.hidecomments === 'string' ? (({ hidecomments, ...rest }) => rest)(raw) : raw;
    return { ...raw, ...to[channel ? 1 : 0] };
  }

  function cleanChannels(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [id, c] of Object.entries(raw)) {
      if (!CHANNEL_ID.test(id) || !c?.set || typeof c.set !== 'object') continue;
      const set = {}, saved = moveComments(c.set, true);
      for (const i of CHANNEL_ITEMS) { const v = Object.hasOwn(saved, i.key) ? cleanValue(i, saved[i.key]) : undefined; if (v !== undefined) set[i.key] = v; }
      if (Object.keys(set).length) out[id] = { name: typeof c.name === 'string' ? c.name.trim().slice(0, 100) : '', set };
    }
    return out;
  }
  // The saved channels with some values changed. undefined removes a value, and a channel with nothing saved disappears.
  function saveForChannel(channels, id, name, changes) {
    return cleanChannels({ ...channels, [id]: { name: name || channels[id]?.name, set: { ...channels[id]?.set, ...changes } } });
  }

  // Keep only known keys with sane values, so a bad import can't break the pages.
  function clean(raw) {
    raw = moveComments(raw || {});
    const out = { ...DEFAULTS, channels: cleanChannels(raw.channels) };
    for (const i of ITEMS) { const v = cleanValue(i, raw[i.key]); if (v !== undefined) out[i.key] = v; }
    for (const k of ORDERS) out[k] = cleanOrder(raw[k]);
    return out;
  }

  // Accepts our own export, or an Enhancer for YouTube backup (merged over the current settings).
  function importBackup(json, current) {
    const s = json && typeof json === 'object' && json.settings;
    if (!s || typeof s !== 'object') throw new Error('Not a settings backup');
    // A backup has every option its version knew. Anything newer than the backup keeps its current value.
    // Places are added to the ones saved here, so importing never loses any.
    // Watch Later is merged the same way (see mergeLater).
    if (json.app === 'CTRL-ALT-TUBE') return clean({ ...current, ...s, places: { ...current.places, ...cleanPlaces(s.places) }, later: mergeLater(current.later, s.later) });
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

  globalThis.CAT = { SECTIONS, ITEMS, DEFAULTS, CONTROLS, PALETTES, PALETTE_KEYS, clean, inOrder, reorder, importBackup, readArt, logoParts, bar, blocker, sameChannel, channelBlocked, MAX_LATER, laterChange, mergeLater, laterList, watchUrl, channelId, readChannel, CHANNEL_ITEMS, CHANNEL_ID, cleanValue, saveForChannel, VIDEO_ID, MAX_PLACES, cleanPlace, holdKeyProblem, keyName, YT_KEYS };
})();
