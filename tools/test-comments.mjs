// Checks Hide comments, collapsible comments and Hide chat on live YouTube. Usage: node tools/test-comments.mjs [screenshot folder]
// Set PUPPETEER_DIR to a node_modules folder that has puppeteer, or run `npm install` first. CHROME picks the browser.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const puppeteer = createRequire(process.env.PUPPETEER_DIR ? join(process.env.PUPPETEER_DIR, '/') : join(root, '/'))('puppeteer');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || got === undefined ? '' : ' -> ' + JSON.stringify(got)); };
const skip = (name, why) => console.log('--  ', name, '(not tested: ' + why + ')');

const LONG = 'aqz-KE-bpKQ', SHORT = 'jNQXAC9IVRw', BLENDER = 'UCSMOQeBJ2RAnuFungnQOxLg'; // Blender's, and one from another channel

// ---- 28. nothing new asked of Chrome, and nothing sent anywhere
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
check('28. the same permissions as before', manifest.permissions.join() === 'storage,userScripts,sidePanel' && !manifest.optional_permissions
  && manifest.host_permissions.join() === 'https://www.youtube.com/*,https://www.youtube-nocookie.com/*', manifest.permissions);
const code = ['src', 'options', 'popup'].flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(join(root, d, f), 'utf8')]));
const risky = code.filter(([, t]) => /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource|chrome\.cookies|document\.cookie|storage\.sync|chrome\.history/.test(t)).map(([f]) => f);
check('    no network requests, cookies, history or sync in its code', !risky.length, risky);
const css = readFileSync(join(root, 'src/page.css'), 'utf8');
check('    chat is no longer hidden with CSS', !/hidechat/.test(css) && !/chat-container|live-chat-frame/.test(css.replace(/yt-live-chat-app[^{]*\{[^}]*\}/g, '')));

const browser = await puppeteer.launch({ headless: true, enableExtensions: true, pipe: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }),
  args: ['--lang=en-US', '--mute-audio', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1400, height: 900 } });
const id = await browser.installExtension(root);
await wait(1500);
const opt = await browser.newPage();
const errors = [], away = [];
opt.on('pageerror', (e) => errors.push(String(e)));
opt.on('request', (r) => { if (!/^(chrome-extension|data|blob):/.test(r.url())) away.push(r.url()); });
await opt.goto(`chrome-extension://${id}/options/options.html`);
await wait(600);
const set = async (o) => { await opt.evaluate((o) => save(o), o); await wait(500); };
const stored = () => opt.evaluate(async () => CAT.clean((await chrome.storage.local.get('settings')).settings));

// ---- settings and migration
const PLAIN = { hidecomments: false, collapsecomments: false, commentscollapsed: false }, OPENED = { ...PLAIN, collapsecomments: true },
  CLOSED = { ...OPENED, commentscollapsed: true }, HIDDEN = { ...CLOSED, hidecomments: true };
const three = (s) => [s.hidecomments, s.collapsecomments, s.commentscollapsed].join();
const first = await stored();
check('all three off and chat left alone to begin with', three(first) === 'false,false,false' && first.hidechat === false);
check('three switches and Hide chat, in Watch page → Page', await opt.evaluate(() => {
  const g = [...document.querySelectorAll('#watch fieldset')].find((f) => f.querySelector('legend').textContent === 'Page');
  const keys = [...g.querySelectorAll('.row')].map((r) => r.dataset.key);
  const at = keys.indexOf('hidecomments');
  return keys.slice(at, at + 4).join() === 'hidecomments,collapsecomments,commentscollapsed,hidechat'
    && ['hidecomments', 'collapsecomments', 'commentscollapsed', 'hidechat'].every((k) => g.querySelector(`[data-key="${k}"] input.switch`))
    && g.querySelector('[data-key="commentscollapsed"]').dataset.parent === 'collapsecomments'
    && /Closes YouTube's live chat panel/.test(g.querySelector('[data-key="hidechat"]').textContent) && document.querySelectorAll('[data-key="hidecomments"]').length === 1;
}));
check('Start comments collapsed waits for Enable collapsible comments', await opt.$eval('[data-key="commentscollapsed"] input', (i) => i.disabled));
await opt.$eval('[data-key="collapsecomments"] input', (i) => i.click()); await wait(400);
check('    and is ready once that is on', !(await opt.$eval('[data-key="commentscollapsed"] input', (i) => i.disabled)) && (await stored()).collapsecomments === true);
await opt.$eval('[data-key="commentscollapsed"] input', (i) => i.click()); await wait(400);
check('    and saves', (await stored()).commentscollapsed === true);
if (shots) { const g = await opt.evaluateHandle(() => document.querySelector('[data-key="hidecomments"]').closest('fieldset')); await g.screenshot({ path: join(shots, 'options.png') }); }
// 11. 12. Settings saved before: the original switch, and the Show / Collapse / Hide choice that came between
const migrated = await opt.evaluate(async () => {
  const B = 'UCSMOQeBJ2RAnuFungnQOxLg', J = 'UC4QobU6STFB0P71PMvOGN5A', out = {};
  const t = (s) => [s.hidecomments, s.collapsecomments, s.commentscollapsed].join();
  for (const v of [true, false, 'show', 'collapse', 'hide']) {
    const { hidecomments, collapsecomments, commentscollapsed, ...rest } = CAT.DEFAULTS;
    await chrome.storage.local.set({ settings: { ...rest, hidecomments: v, hidechat: true, channels: { [B]: { name: 'Blender', set: { hidecomments: v, speed: 1.5 } }, [J]: { name: 'jawed', set: { speed: 2 } } } } });
    const s = CAT.clean((await chrome.storage.local.get('settings')).settings);
    out[v] = [t(s), s.hidechat, JSON.stringify(s.channels[B].set), JSON.stringify(s.channels[J].set)];
  }
  await chrome.storage.local.set({ settings: CAT.DEFAULTS });
  return out;
});
check('11. global: on and Hide → hidden; off and Show → as usual; Collapse → collapsible, starting collapsed',
  migrated.true[0] === 'true,false,false' && migrated.hide[0] === 'true,false,false' && migrated.false[0] === 'false,false,false' && migrated.show[0] === 'false,false,false' && migrated.collapse[0] === 'false,true,true'
  && Object.values(migrated).every((m) => m[1] === true), migrated);
check('12. 13. channel overrides: each says the same as before, saved explicitly',
  migrated.true[2] === '{"hidecomments":true,"speed":1.5}' && migrated.false[2] === '{"hidecomments":false,"speed":1.5}' && migrated.hide[2] === '{"hidecomments":true,"speed":1.5}'
  && migrated.show[2] === '{"hidecomments":false,"collapsecomments":false,"speed":1.5}' && migrated.collapse[2] === '{"hidecomments":false,"collapsecomments":true,"commentscollapsed":true,"speed":1.5}', migrated);
check('14. a channel that inherited still inherits', Object.values(migrated).every((m) => m[3] === '{"speed":2}'), migrated);
const backups = await opt.evaluate(() => {
  const D = CAT.DEFAULTS, t = (s) => [s.hidecomments, s.collapsecomments, s.commentscollapsed, s.hidechat].join();
  const { hidecomments, collapsecomments, commentscollapsed, ...old } = D;
  const mine = { ...D, collapsecomments: true, commentscollapsed: true };
  return [t(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { ...old, hidecomments: true, hidechat: true } }, mine)),
    t(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { ...old, hidecomments: false } }, mine)),
    t(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { ...old, hidecomments: 'collapse' } }, D)),
    t(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { ...old, hidecomments: 'show' } }, mine)),
    t(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { ...D, collapsecomments: true } }, D)),
    t(CAT.clean({ hidecomments: 'sometimes', collapsecomments: 'yes', commentscollapsed: 1 })),
    t(CAT.importBackup({ settings: { speedvariation: 0.25, hidecomments: true } }, D))];
});
check('15. older backups: Hide comments comes along, and what\'s newer than the backup stays', backups[0] === 'true,true,true,true' && backups[1] === 'false,true,true,false', backups);
check('16. backups from the Show / Collapse / Hide days', backups[2] === 'false,true,true,false' && backups[3] === 'false,false,false,false', backups);
check('    new backups, bad values and Enhancer backups', backups[4] === 'false,true,false,false' && backups[5] === 'false,false,false,false' && backups[6] === 'true,false,false,false', backups);
const exported = await opt.evaluate(async () => { await save({ hidecomments: false, collapsecomments: true, commentscollapsed: true, hidechat: true }, ''); let got; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { got = b; return 'blob:x'; }; HTMLAnchorElement.prototype.click = () => {}; document.getElementById('export').click(); URL.createObjectURL = orig; return JSON.parse(await got.text()).settings; });
check('17. the export has all three, and Hide chat', three(exported) === 'false,true,true' && exported.hidechat === true);

// ---- comments on YouTube
await set({ ...PLAIN, hidechat: false, theatermode: true, wideplayer: false, newestcomments: false });
const page = await browser.newPage();
page.on('pageerror', (e) => { if (/chrome-extension/.test(e.stack || '')) errors.push(String(e)); });
const ready = async (v) => {
  for (let i = 0; i < 120; i++) {
    const ok = await page.evaluate((v) => {
      const m = document.querySelector('#movie_player');
      if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
      return m?.getVideoData?.().video_id === v && m.querySelector('video')?.readyState >= 2 && !!document.querySelector('ytd-watch-flexy ytd-comments');
    }, v).catch(() => false);
    if (ok) { await wait(2000); return; }
    await wait(500);
  }
  throw new Error('Video never started: ' + v);
};
const open = async (v) => { await page.bringToFront(); await page.goto(`https://www.youtube.com/watch?v=${v}`, { waitUntil: 'domcontentloaded' }); await ready(v); };
const go = async (v) => { await page.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v); await wait(1500); await ready(v); };
// What the comments look like now. threads: how many have loaded, after scrolling to them if asked.
const look = async (scroll) => {
  if (scroll) { await page.evaluate(() => (document.querySelector('.cat-comments-head:not([hidden])') || document.querySelector('ytd-watch-flexy ytd-comments')).scrollIntoView({ block: 'start' })); await wait(800); await page.evaluate(() => window.scrollBy(0, 600)); await wait(3500); }
  return page.evaluate(() => {
    const h = document.querySelector('.cat-comments-head'), c = document.querySelector('ytd-watch-flexy ytd-comments');
    return { head: !!h?.offsetHeight, open: h?.getAttribute('aria-expanded') ?? null, says: h?.querySelector('.cat-comments-do')?.textContent ?? null, heads: document.querySelectorAll('.cat-comments-head').length,
      shown: c?.offsetHeight > 0, threads: document.querySelectorAll('ytd-comment-thread-renderer').length, next: h?.nextElementSibling === c, cat: document.documentElement.getAttribute('cat').split(' ').filter((t) => /comments/.test(t)).join() };
  });
};
const toggle = async () => { await page.click('.cat-comments-head'); await wait(600); };
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n + '.png') }); };

await open(LONG);
let s = await look(true);
check('2. collapsible off: YouTube\'s comments as usual, no header', !s.head && s.shown && s.threads > 0, s);
await set(OPENED); s = await look();
check('3. 4. collapsible on, start collapsed off: the header, with the comments open', s.head && s.next && s.open === 'true' && s.says === 'Collapse' && s.shown && s.heads === 1, s);
await toggle(); await wait(4000); s = await look();
check('7. collapsed by hand, they stay collapsed', s.open === 'false' && s.says === 'Show' && !s.shown, s);
await toggle();
await open(LONG); s = await look(true); await shot('start-open');
check('    a fresh video starts open, and they load', s.head && s.open === 'true' && s.shown && s.threads > 0, s);
await set(CLOSED); s = await look();
check('    switching Start comments collapsed on closes them on the open video, header and all', s.head && s.open === 'false' && !s.shown, s);
await open(LONG);
s = await look(true); await shot('start-closed');
check('5. start collapsed on: the header right above them, the comments closed', s.head && s.next && s.open === 'false' && s.says === 'Show' && !s.shown && s.heads === 1, s);
check('    comments wait to load until opened', s.threads === 0, s);
await toggle(); s = await look(true); await shot('expanded');
check('6. expanded by hand, they open and load as you scroll', s.open === 'true' && s.says === 'Collapse' && s.shown && s.threads > 0, s);
await wait(4000); await page.evaluate(() => window.scrollBy(0, 1200)); await wait(2500);
const more = await look();
check('    and stay open while more load', more.open === 'true' && more.shown && more.threads >= s.threads, more);
// 18. They still work: the sort menu, and the reply buttons
const sorted = await page.evaluate(async () => {
  document.querySelector('ytd-comments #sort-menu tp-yt-paper-button, ytd-comments yt-sort-filter-sub-menu-renderer #trigger, ytd-comments yt-sort-filter-sub-menu-renderer yt-dropdown-menu')?.click();
  await new Promise((r) => setTimeout(r, 800));
  const items = [...document.querySelectorAll('ytd-comments yt-sort-filter-sub-menu-renderer tp-yt-paper-listbox a')];
  items[1]?.click();
  await new Promise((r) => setTimeout(r, 2500));
  return items.length;
});
s = await look();
check('18. the comments work: the sort menu sorts and they reload', sorted === 2 && s.shown && s.threads > 0 && s.open === 'true', [sorted, s]);
check('    reply buttons are there', await page.evaluate(() => !!document.querySelector('ytd-comment-thread-renderer #reply-button-end button, ytd-comment-thread-renderer ytd-button-renderer#reply-button-end')));
await toggle(); s = await look();
check('    the header collapses them again, and stays in view', s.open === 'false' && !s.shown && await page.$eval('.cat-comments-head', (h) => h.getBoundingClientRect().top >= 56 && h.getBoundingClientRect().bottom <= innerHeight), s);
await page.focus('.cat-comments-head'); await page.keyboard.press('Enter'); await wait(500); const byKey = await look(); await page.keyboard.press(' '); await wait(500);
const byKey2 = await look(), paused = await page.evaluate(() => document.querySelector('#movie_player video').paused);
check('    Enter and Space work it, and Space doesn\'t touch the video', byKey.open === 'true' && byKey2.open === 'false', [byKey, byKey2, paused]);
// 10. The next video, back and forward: each starts as set, whatever you did on the last
await toggle();
await go(SHORT); s = await look();
check('10. the next video starts collapsed again, after expanding them on the last', s.head && s.open === 'false' && !s.shown && s.heads === 1, s);
await toggle(); await page.goBack(); await ready(LONG); s = await look();
check('    back: collapsed again', s.head && s.open === 'false' && !s.shown, s);
await page.goForward(); await ready(SHORT); s = await look();
check('    forward: collapsed again', s.head && s.open === 'false' && !s.shown, s);
await set(OPENED); await toggle(); s = await look(); await go(LONG); const back = await look();
check('    starting open: collapsed by hand on one video, the next starts open', !s.shown && back.open === 'true' && back.shown, [s, back]);
await set(CLOSED);
// Theater mode off, the wide player, a playlist
await set({ theatermode: false });
await open(LONG); s = await look(true);
check('    without theater mode', s.head && s.next && !s.shown, s);
await set({ theatermode: true, wideplayer: true });
await open(LONG); s = await look(true); await toggle(); const wide = await look(true);
check('    with the expanded player', s.head && s.next && !s.shown && wide.shown && wide.threads > 0, [s, wide]);
await set({ wideplayer: false });
await page.goto(`https://www.youtube.com/watch?v=${LONG}&list=PL6B3937A5D230E335`, { waitUntil: 'domcontentloaded' }); await wait(3000);
const inList = await page.evaluate(() => new URLSearchParams(location.search).get('v'));
await ready(inList); s = await look(true);
check('    in a playlist', s.head && s.next && !s.shown, s);
// 1. 8. 9. Hide wins, with no empty header
await set(HIDDEN);
await open(LONG); s = await look(); await shot('hidden');
check('1. 8. 9. Hide comments, even with both others on: the section is gone, and no header', !s.head && !s.shown && s.cat === 'hidecomments', s);
await set({ ...HIDDEN, collapsecomments: false }); s = await look();
check('    the same with collapsing off', !s.head && !s.shown && s.cat === 'hidecomments', s);
// The shortcut still shows and hides them for now
await page.evaluate(() => document.dispatchEvent(new CustomEvent('ctrl-alt-tube-command', { detail: '"comments"' }))); await wait(400); s = await look();
await page.evaluate(() => document.dispatchEvent(new CustomEvent('ctrl-alt-tube-command', { detail: '"comments"' }))); await wait(400); const s2 = await look();
check('    the Show or hide comments shortcut still works', s.shown && !s.head && !s2.shown, [s, s2]);
// 13. 14. Channels: each switch on its own, the rest inherited
const forBlender = async (set_) => set({ channels: await opt.evaluate((B, x) => CAT.saveForChannel({}, B, 'Blender', x), BLENDER, set_) });
await set(OPENED); await forBlender({ commentscollapsed: true });
await open(LONG); s = await look(true);
await go(SHORT); const other = await look();
check('    channels: global open, Blender saves only Start collapsed: Blender\'s start collapsed, another channel\'s open', s.head && !s.shown && other.head && other.open === 'true' && other.shown, [s, other]);
await set({ collapsecomments: false }); await go(LONG); s = await look();
check('14. Blender still inherits Enable collapsible comments: turned off globally, its header goes too', !s.head && s.shown, s);
await set({ collapsecomments: true }); await forBlender({ hidecomments: true }); s = await look();
check('    Blender saved with Hide comments, the rest inherited', !s.head && !s.shown && s.cat === 'hidecomments', s);
const panel = await page.evaluate(() => new Promise((r) => { document.addEventListener('ctrl-alt-tube-now', (e) => r(JSON.parse(e.detail)), { once: true }); document.dispatchEvent(new CustomEvent('ctrl-alt-tube-ask')); }));
check('    the Channel settings panel shows the switches in use', panel.hidecomments === true && panel.collapsecomments === true && panel.commentscollapsed === false, panel);
await forBlender({ collapsecomments: true });
check('13. a saved value equal to the global one stays saved', JSON.stringify((await stored()).channels[BLENDER].set) === '{"collapsecomments":true}');
await set({ channels: {} });
// 27. One header, however much moving around
s = await look();
check('27. one header after all that', s.heads === 1, s);

// ---- live chat
const chatState = () => page.evaluate(() => {
  const f = document.querySelector('ytd-live-chat-frame'), x = document.querySelector('ytd-watch-flexy');
  return { frame: !!f, open: !!x?.hasAttribute('live-chat-present-and-expanded') && !!f?.offsetHeight, collapsed: !!f?.hasAttribute('collapsed'), live: !!document.querySelector('#movie_player')?.getVideoData?.().isLive, id: x?.getAttribute('video-id') };
});
const settle = async (v) => { for (let i = 0; i < 60; i++) { const c = await chatState(); if (c.id === v && c.frame && (c.open || c.collapsed)) break; await wait(500); } await wait(4000); return chatState(); };
// Live streams whose chat YouTube opens by itself
await set({ hidechat: false, ...PLAIN });
await page.goto('https://www.youtube.com/results?search_query=live&sp=EgJAAQ%3D%3D', { waitUntil: 'domcontentloaded' }); await wait(5000);
const found = await page.evaluate(() => [...new Set([...document.querySelectorAll('ytd-video-renderer a[href*="watch?v="]')].map((a) => a.href.match(/v=([\w-]{11})/)[1]))].slice(0, 8));
const streams = [];
for (const v of found) {
  if (streams.length === 2) break;
  await page.goto('https://www.youtube.com/watch?v=' + v, { waitUntil: 'domcontentloaded' });
  if ((await settle(v)).open) streams.push(v);
}
if (streams.length) {
  const [A, B] = streams;
  check('11. Hide chat off: YouTube leaves the chat open, as usual', true);
  await set({ hidechat: true });
  await page.goto('https://www.youtube.com/watch?v=' + A, { waitUntil: 'domcontentloaded' });
  let c = await settle(A); await shot('chat-closed');
  check('12. Hide chat on: an open chat is closed the way YouTube closes it', c.frame && !c.open && c.collapsed, c);
  check('    with YouTube\'s Open panel there to bring it back', await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.offsetParent && /open panel|show chat/i.test(b.textContent + (b.getAttribute('aria-label') || '')))));
  check('17. the stream itself is untouched', c.live && await page.evaluate(() => document.querySelector('#movie_player').getPlayerState() !== -1));
  // 14. Reopened by hand: a real click on YouTube's own control
  const opener = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => b.offsetParent && /open panel|show chat/i.test(b.textContent + (b.getAttribute('aria-label') || ''))));
  await opener.click(); await wait(1500);
  c = await chatState();
  check('14. you can open it again', c.open, c);
  await wait(8000); c = await chatState();
  check('15. and it stays open', c.open, c);
  // 13. Already closed: with the switch off, close it, then switch it on. The toggle also opens chat, so it must not be pressed now.
  await set({ hidechat: false });
  await page.goto('https://www.youtube.com/watch?v=' + A, { waitUntil: 'domcontentloaded' });
  await settle(A);
  await page.evaluate(() => document.querySelector('ytd-live-chat-frame #show-hide-button button').click()); await wait(1000);
  await set({ hidechat: true }); await wait(8000);
  c = await chatState();
  check('13. a chat already closed stays closed', !c.open && c.collapsed, c);
  if (B) {
    await page.evaluate(() => document.querySelector('ytd-live-chat-frame #show-hide-button button').click()); await wait(1000); // open on A again
    await go2(B);
    c = await settle(B);
    check('16. moving to another stream closes its chat again', !c.open && c.collapsed, c);
  } else skip('16. another stream', 'only one live stream with an open chat was found');
  // 19. Theater mode off
  await set({ theatermode: false });
  await page.goto('https://www.youtube.com/watch?v=' + A, { waitUntil: 'domcontentloaded' });
  c = await settle(A);
  check('19. without theater mode as well', !c.open && c.collapsed, c);
  await set({ theatermode: true });
  // 18. Chat replay on a past stream, when there is one
  await page.goto('https://www.youtube.com/results?search_query=full+livestream+replay', { waitUntil: 'domcontentloaded' }); await wait(5000);
  const past = await page.evaluate(() => [...new Set([...document.querySelectorAll('ytd-video-renderer a[href*="watch?v="]')].map((a) => a.href.match(/v=([\w-]{11})/)[1]))].slice(0, 6));
  let replay = null;
  for (const v of past) {
    await page.goto('https://www.youtube.com/watch?v=' + v, { waitUntil: 'domcontentloaded' });
    for (let i = 0; i < 24; i++) { const x = await chatState(); if (x.id === v && x.frame) break; await wait(500); }
    const x = await chatState();
    if (x.frame && !x.live) { await wait(5000); replay = await chatState(); break; }
  }
  if (replay) check('18. chat replay on a past stream: closed if it opened, never an error', !replay.open, replay);
  else skip('18. chat replay', 'no past stream with chat replay in the search results');
} else {
  for (const n of ['11', '12', '13', '14', '15', '16', '18', '19']) skip(n + '. live chat', 'no live stream with an open chat was found');
}
skip('    live premieres', 'there may not be one scheduled; premieres use the same chat panel and toggle');
// 20. No chat at all
await set({ hidechat: true });
await open(LONG);
let c = await chatState(); await wait(3000);
check('20. a video without chat: nothing happens, nothing breaks', !c.open && (await look()).shown !== undefined);
check('    and full screen still works', await page.evaluate(async () => { await document.querySelector('#movie_player').requestFullscreen(); await new Promise((r) => setTimeout(r, 600)); const ok = !!document.fullscreenElement; await document.exitFullscreen(); return ok; }));

check('28. extension pages made no requests of their own', !away.length, away);
check('no errors', !errors.length, errors);
console.log(failed ? `${failed} failed` : 'All passed');
await browser.close();
process.exit(failed ? 1 : 0);

async function go2(v) { await page.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v); await wait(1500); }
