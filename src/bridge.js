// Isolated world: reads the settings from extension storage, hands them to main.js,
// labels shelves so the stylesheet can hide them, and relays keyboard shortcuts.
(() => {
  const root = document.documentElement;
  const send = (name, data) => document.dispatchEvent(new CustomEvent(name, { detail: JSON.stringify(data) }));
  let customStyle;
  const logoStyle = document.createElement('style');

  function push(raw) {
    // main.js keeps a copy of what it gets in YouTube's storage, so the custom code and logo stay on this side.
    const s = CAT.clean(raw);
    const { customcss, customscript, customtheme, logotext, logoimage, ...rest } = s;
    const parts = CAT.logoParts(s);
    logoStyle.textContent = [['text', logotext], ['image', logoimage]].filter(([k]) => parts.includes('logo-' + k)).map(([k, v]) => {
      const { url, ratio } = CAT.readArt(v);
      return `:root{--cat-logo-${k}:url("${url}");--cat-logo-${k}-ratio:${ratio}}`;
    }).join('');
    if (logoStyle.textContent && !logoStyle.isConnected) (document.head || root).append(logoStyle);
    send('ctrl-alt-tube-settings', { ...rest, logo: parts });
    customStyle?.remove();
    if (customtheme && customcss) {
      customStyle = document.createElement('style');
      customStyle.textContent = customcss;
      (document.head || root).append(customStyle);
    }
  }

  chrome.storage.local.get('settings').then(({ settings }) => push(settings));
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) push(c.settings.newValue); });

  // The page can fire this event too, so only these harmless requests are honoured.
  document.addEventListener('ctrl-alt-tube-request', (e) => {
    if (['options', 'experiments', 'custom-script'].includes(e.detail)) chrome.runtime.sendMessage({ request: e.detail }).catch(() => {});
  });

  if (window !== top) return;
  chrome.runtime.onMessage.addListener((m) => { if (m?.command) send('ctrl-alt-tube-command', m.command); });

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
  let queued = 0;
  const queue = () => { queued ||= setTimeout(() => { queued = 0; label(); }, 150); };
  new MutationObserver(queue).observe(root, { childList: true, subtree: true });
  queue();
})();
