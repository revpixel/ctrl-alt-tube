// Checks Watch Later on live YouTube: the player button, the toolbar popup, the side panel, the options page and backups.
// Usage: node tools/test-later.mjs [screenshot folder]
// Set PUPPETEER_DIR to a node_modules folder that has puppeteer, or run `npm install` first. CHROME picks the browser.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const puppeteer = createRequire(process.env.PUPPETEER_DIR ? join(process.env.PUPPETEER_DIR, '/') : join(root, '/'))('puppeteer');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || got === undefined ? '' : ' -> ' + JSON.stringify(got)); };

// ---- what the extension may do, read from its own files
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
check('only sidePanel is new: storage, userScripts, sidePanel and the two YouTube hosts',
  manifest.permissions.join() === 'storage,userScripts,sidePanel' && manifest.host_permissions.join() === 'https://www.youtube.com/*,https://www.youtube-nocookie.com/*' && !manifest.optional_permissions, manifest.permissions);
const code = ['src', 'popup', 'options'].flatMap((d) => readdirSync(join(root, d)).filter((f) => /\.(js|html)$/.test(f)).map((f) => [d + '/' + f, readFileSync(join(root, d, f), 'utf8')]));
const risky = code.filter(([, t]) => /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource|chrome\.cookies|document\.cookie|chrome\.history|storage\.sync|chrome\.identity/.test(t)).map(([f]) => f);
check('no network requests, cookies, history, sync or accounts in its code', !risky.length, risky);

const A = 'aqz-KE-bpKQ', B = 'jNQXAC9IVRw'; // 10:34 by Blender, and 0:19 by jawed
const profile = mkdtempSync(join(tmpdir(), 'cat-later-'));
const launch = async () => {
  const browser = await puppeteer.launch({ headless: true, enableExtensions: true, pipe: true, userDataDir: profile, ...(process.env.CHROME && { executablePath: process.env.CHROME }),
    args: ['--lang=en-US', '--mute-audio', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1400, height: 900 } });
  const id = await browser.installExtension(root);
  await wait(1500);
  return { browser, id };
};
let { browser, id } = await launch();
const errors = [], away = [];
// Anything an extension page asks the network for, other than its own files, is a broken promise.
const watch = (p) => {
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('request', (r) => { if (!/^(chrome-extension|data|blob):/.test(r.url())) away.push(r.url()); });
};
let opt = await browser.newPage();
watch(opt);
await opt.goto(`chrome-extension://${id}/options/options.html`);
await wait(500);
const set = async (o) => { await opt.evaluate((o) => save(o), o); await wait(400); };
const stored = () => opt.evaluate(async () => CAT.clean((await chrome.storage.local.get('settings')).settings));
await set({ theatermode: false, wideplayer: false });

// ---- on YouTube
const page = await browser.newPage();
page.on('pageerror', (e) => { if (/chrome-extension/.test(e.stack || '')) errors.push(String(e)); });
const ready = async (v) => {
  for (let i = 0; i < 160; i++) {
    const ok = await page.evaluate((v) => {
      const m = document.querySelector('#movie_player');
      if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
      // Watch Later needs the page and its buttons, not playback, which YouTube sometimes refuses a signed-out test browser.
      return m?.getVideoData?.().video_id === v && (m.querySelector('video')?.readyState >= 2 || !!m.querySelector('.ytp-error')) && !!document.querySelector('.cat-panel, .cat-bar');
    }, v).catch(() => false);
    if (ok) { await wait(1500); return; }
    await wait(500);
  }
  throw new Error('Video never started: ' + v + ' ' + await page.evaluate(() => { const m = document.querySelector('#movie_player'), w = m?.querySelector('video'); return JSON.stringify({ url: location.href, id: m?.getVideoData?.().video_id, rs: w?.readyState, t: w?.currentTime, ad: m?.classList.contains('ad-showing'), err: m?.querySelector('.ytp-error')?.textContent.slice(0, 80), menu: !!document.querySelector('.cat-panel, .cat-bar') }); }).catch((e) => e.message));
};
const open = async (v) => { await page.bringToFront(); await page.goto(`https://www.youtube.com/watch?v=${v}`, { waitUntil: 'domcontentloaded' }); try { await ready(v); } catch { await page.reload({ waitUntil: 'domcontentloaded' }); await ready(v); } };
const go = async (v) => { await page.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v); await wait(1500); await ready(v); };
const button = (where = ':is(.cat-panel, .cat-bar)') => page.evaluate((w) => { const b = document.querySelector(`#movie_player ${w} [data-id="watch-later"]`); return b && !b.hidden && { lit: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label') }; }, where);
const toast = () => page.evaluate(() => document.querySelector('.cat-toast')?.textContent);
const click = async (where = ':is(.cat-panel, .cat-bar)') => { await page.evaluate((w) => document.querySelector(`#movie_player ${w} [data-id="watch-later"]`).click(), where); await wait(700); };
const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, n + '.png') }); };

await open(A);
let b = await button();
check('a Watch Later button in the player menu, not lit', b?.lit === 'false' && b.label === 'Watch Later', b);
await click();
let s = await stored();
const meta = await page.evaluate(() => { const d = document.querySelector('#movie_player').getVideoData(); return { title: d.title, author: d.author }; });
check('saving keeps the ID, title, channel and date, and nothing else', JSON.stringify(Object.keys(s.later)) === JSON.stringify([A]) && s.later[A].title === meta.title && s.later[A].channel === meta.author
  && Math.abs(s.later[A].added - Date.now()) < 60000 && Object.keys(s.later[A]).join() === 'title,channel,added', s.later);
b = await button();
check('then it lights up and says so', b.lit === 'true' && /Saved to Watch Later/.test(b.label) && (await toast()) === 'Saved to Watch Later', [b, await toast()]);
check('saving makes no saved place', !Object.hasOwn(s.places, A));
await page.evaluate((id) => document.dispatchEvent(new CustomEvent('ctrl-alt-tube-save-later', { detail: JSON.stringify({ id, save: true, title: 'again', author: '' }) })), A); await wait(600);
s = await stored();
check('the same video is never added twice', Object.keys(s.later).length === 1 && s.later[A].title === meta.title && (await toast()) === 'Already in Watch Later', s.later);
await click();
s = await stored(); b = await button();
check('clicking again removes it', !Object.keys(s.later).length && b.lit === 'false' && (await toast()) === 'Removed from Watch Later', [s.later, b]);

// Remember My Place stays its own thing
await click();
await page.evaluate(() => { const p = document.querySelector('#movie_player'); p.pauseVideo(); p.seekTo(120, true); }); await wait(800);
await page.evaluate(() => document.querySelector('#movie_player [data-id="remember-place"]').click()); await wait(700);
await click();
s = await stored();
check('removing from Watch Later leaves the saved place', !Object.hasOwn(s.later, A) && Math.abs(s.places[A] - 120) < 2, [s.later, s.places]);
await click();

// pinned, ordered and hidden from the menu like any other button
await set({ quickcontrols: ['watch-later'], hidepinned: true, controlsorder: ['watch-later', 'loop'] });
b = await button('.cat-quick');
check('pinned beside •••, lit there too', b?.lit === 'true', b);
check('and left out of the menu while pinned', !(await button()));
await set({ hidepinned: false });
check('your order puts it first in the menu', await page.evaluate(() => document.querySelector('#movie_player :is(.cat-panel, .cat-bar) button')?.dataset.id) === 'watch-later');
await click('.cat-quick');
check('the pinned one works', !Object.hasOwn((await stored()).later, A) && (await button('.cat-quick')).lit === 'false');
await set({ quickcontrols: [], controlsorder: [] });
await click();

// another video and back, without reloading, then reloading
await go(B);
b = await button();
check('another video is not lit', b.lit === 'false', b);
await go(A);
check('back again, lit', (await button()).lit === 'true');
await page.reload({ waitUntil: 'domcontentloaded' }); await ready(A);
check('after reloading, lit', (await button()).lit === 'true');
await shot(page, 'later-1-player');

// ---- the toolbar popup
const sw = async () => (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().includes(id))).worker();
const popup = async () => {
  const w = await sw();
  await w.evaluate(() => chrome.action.openPopup());
  const p = await (await browser.waitForTarget((t) => t.url().endsWith('/popup/popup.html'), { timeout: 8000 })).asPage();
  watch(p);
  await wait(900);
  return p;
};
const look = (p) => p.evaluate(() => {
  const act = (id) => { const b = document.getElementById(id); return b.hidden ? null : { label: b.textContent.trim(), tip: b.getAttribute('aria-label'), on: b.getAttribute('aria-pressed'), top: Math.round(b.getBoundingClientRect().top), h: b.offsetHeight }; };
  return { video: !document.getElementById('video').hidden, title: document.getElementById('v-title').textContent, channel: document.getElementById('v-channel').textContent,
    later: act('later'), place: act('place'), chan: act('channel'), at: document.getElementById('v-place').hidden ? '' : document.getElementById('v-at').textContent,
    rows: [...document.querySelectorAll('.later-list li')].map((l) => l.dataset.id), note: document.getElementById('no-video').hidden ? '' : document.getElementById('no-video').textContent,
    count: document.getElementById('count').textContent, empty: document.querySelector('.later-empty').hidden ? '' : document.querySelector('.later-empty').textContent,
    wide: document.documentElement.scrollWidth - innerWidth };
});
let p = await popup();
let l = await look(p);
check('popup on a watch page: the video, its channel and its buttons', l.video && l.title === meta.title && l.channel === meta.author && l.later.label === 'Saved' && l.later.on === 'true' && /^Update my place \(saved at 2:0\d\)$/.test(l.place.tip) && /^Place 2:0\d$/.test(l.at) && l.chan.label === 'Channel' && l.chan.tip === 'Channel settings', l);
check('three actions, the same size, in one row, with short labels', l.place.label === 'Remember' && new Set([l.later.top, l.place.top, l.chan.top]).size === 1 && new Set([l.later.h, l.place.h, l.chan.h]).size === 1 && !l.wide, l);
check('popup lists the saved video, with the count by its heading', l.rows.join() === A && l.count === '1', l);
await shot(p, 'later-2-popup');
const tabbed = [];
await p.evaluate(() => document.activeElement?.blur());
for (let i = 0; i < 7; i++) { await p.keyboard.press('Tab'); tabbed.push(await p.evaluate(() => { const e = document.activeElement; return e.id || e.className; })); }
check('the keyboard goes settings, Block, Clear, the three actions, View all, then the list', tabbed.join() === 'settings,block,forget,later,place,channel,panel', tabbed);

// ---- Block and Unblock beside the channel name
const owner = await page.evaluate(() => { const a = document.querySelector('ytd-watch-flexy:not([hidden]) ytd-video-owner-renderer ytd-channel-name a[href]'); return { name: a.textContent.trim(), href: a.getAttribute('href') }; });
const chanLine = () => p.evaluate(() => {
  const r = (q) => { const e = document.querySelector(q); if (!e || e.closest('[hidden]')) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), h: Math.round(b.height) }; };
  const bk = document.getElementById('block');
  return { text: bk.closest('[hidden]') ? null : bk.textContent, label: bk.getAttribute('aria-label'), name: r('#v-channel'), block: r('#block'), place: r('#v-at'), row: r('.v-channel'),
    acts: [...document.querySelectorAll('.act')].map((a) => [a.textContent.trim(), Math.round(a.getBoundingClientRect().top), a.offsetHeight, a.offsetWidth]).join('|'), wide: document.documentElement.scrollWidth - innerWidth };
});
const CAT_ID = (l, href) => l.endsWith(' ' + decodeURIComponent(href.replace(/^\/(channel\/)?/, '')));
const playing = () => page.evaluate(() => { const v = document.querySelector('#movie_player video'); return { url: location.href, paused: v.paused, t: v.currentTime }; });
let bk = await chanLine();
const acts0 = bk.acts;
check('Block sits right after the channel name, on the same line', bk.text === 'Block' && bk.label === `Block ${owner.name}` && bk.block.t === bk.name.t && bk.block.l > bk.name.r && bk.block.l - bk.name.r < 24 && bk.row.h < 20, bk);
const was0 = await playing();
await p.click('#block'); await wait(900);
s = await stored(); bk = await chanLine();
check('Block adds the channel, with its address, to the one block list', s.blocking && s.blockedchannels.split('\n').some((l) => l.startsWith(owner.name) && CAT_ID(l, owner.href)) && bk.text === 'Unblock' && bk.label === `Unblock ${owner.name}`, [s.blockedchannels, bk.text]);
const was1 = await playing();
check('blocking leaves the video alone and the popup open', was1.url === was0.url && was1.paused === was0.paused && !p.isClosed() && await page.evaluate(() => !document.querySelector('#movie_player').closest('[cat-blocked]')), [was0, was1]);
check('the three buttons are unchanged', bk.acts === acts0, [acts0, bk.acts]);
check('the page shows the usual note with Undo', await page.evaluate((n) => { const e = document.querySelector('.cat-note'); return !!e && e.textContent.startsWith(`${n} is blocked`) && e.querySelector('button')?.textContent === 'Undo'; }, owner.name));
await page.evaluate(() => document.querySelector('.cat-note button').click()); await wait(900);
check('Undo on the page unblocks it, and the popup follows', !(await stored()).blockedchannels.includes(owner.name) && (await chanLine()).text === 'Block');
await p.click('#block'); await wait(800);
await p.click('#block'); await wait(900);
check('Unblock in the popup takes it off the list', !(await stored()).blockedchannels.includes(owner.name) && (await chanLine()).text === 'Block');
// changes made elsewhere: the options page, live and on reopening
await opt.evaluate((n) => save({ blockedchannels: 'someone else\n' + n }), owner.name); await wait(700);
check('blocking it on the options page shows Unblock straight away', (await chanLine()).text === 'Unblock');
await p.close(); p = await popup();
check('and when the popup opens again', (await chanLine()).text === 'Unblock');
await p.click('#block'); await wait(900);
check('a name-only line from the options page is removed too, and nothing else', (await stored()).blockedchannels === 'someone else');
await opt.evaluate(() => save({ blockedchannels: '' })); await wait(400);
// a tab that has moved on to another channel is never blocked by mistake
const asked = await p.evaluate(async () => { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); return chrome.tabs.sendMessage(t.id, { request: 'block-channel', id: '@not-this-one', block: true }, { frameId: 0 }); });
check('a request for another channel blocks nothing', asked.done === 'changed' && !(await stored()).blockedchannels);
await p.evaluate(() => { now = { ...now, owner: null }; show(); });
check('no Block when the channel can\'t be told for sure', (await chanLine()).text === null);
// a very long channel name
await p.evaluate(() => { now = { ...now, channel: 'An extraordinarily long channel name that goes on and on well past the edge', owner: { name: 'An extraordinarily long channel name that goes on and on well past the edge', id: '@long' } }; show(); });
bk = await chanLine();
check('a long name is cut short, Block and the place stay whole on one line', bk.text === 'Block' && bk.block.r <= 380 - 14 && bk.place && bk.place.r <= 380 - 14 && bk.block.t === bk.name.t && bk.row.h < 20 && !bk.wide && await p.evaluate(() => { const e = document.getElementById('v-channel'); return e.scrollWidth > e.clientWidth; }), bk);
await shot(p, 'later-8-popup-block');
await p.evaluate(() => { now = { ...now, channel: now.owner.name = 'Blender' }; });
await p.close(); p = await popup();
await p.click('#later'); await wait(900);
l = await look(p);
check('Remove from the popup takes it out, and the player button follows', l.later.label === 'Save' && l.later.on === 'false' && !l.rows.length && l.empty === 'No videos saved yet.' && (await button()).lit === 'false', l);
await p.click('#later'); await wait(900);
l = await look(p);
check('Save for later from the popup', l.later.label === 'Saved' && l.rows.join() === A && (await button()).lit === 'true', l);
await p.click('#channel'); await wait(900);
check('Channel settings opens its panel on the page and closes the popup', await page.evaluate(() => !!document.querySelector('.cat-channel')) && p.isClosed());
await page.keyboard.press('Escape');

// the newest ten, newest first, with missing names handled
const many = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`test${String(i).padStart(4, '0')}xyz`, { title: i === 13 ? '' : `Video ${i}`, channel: i % 2 ? '' : 'Someone', added: 1700000000000 + i * 1000 }]));
await opt.evaluate((m) => CAT.editSettings((s) => ({ later: { ...s.later, ...m } })), many); await wait(400);
p = await popup();
l = await look(p);
const newest = Object.keys(many).reverse();
check('popup shows the five newest, newest first', l.rows.length === 5 && l.rows[0] === A && l.rows.slice(1).join() === newest.slice(0, 4).join() && l.count === '15', l);
check('a video without a title or channel still shows', await p.evaluate((id) => { const r = document.querySelector(`[data-id="${id}"]`); return r.querySelector('.later-title').textContent === 'Untitled video' && r.querySelector('.later-meta').hidden && r.querySelector('.later-open').getAttribute('aria-label') === 'Open Untitled video in a new tab'; }, newest[0]));
check('its link is a plain watch address', await p.evaluate(() => document.querySelector('.later-title').href) === `https://www.youtube.com/watch?v=${A}`);
check('the side panel stays shut until asked', !browser.targets().some((t) => t.url().endsWith('sidepanel.html')));
await p.click('#panel'); await wait(1500);
const sideT = browser.targets().find((t) => t.url().endsWith('/popup/sidepanel.html'));
check('Open Watch Later in side panel opens it', !!sideT && p.isClosed());

// ---- the side panel
let side = await sideT.asPage();
watch(side);
await wait(600);
const rows = (q) => q.evaluate(() => [...document.querySelectorAll('.later-list li')].map((l) => l.dataset.id));
check('side panel: every saved video', (await rows(side)).length === 15 && await side.evaluate(() => document.querySelector('.later-count').textContent) === '15 saved videos');
await side.type('input[type=search]', 'video 1'); await wait(300);
check('search by title', (await rows(side)).length === 4 && await side.evaluate(() => document.querySelector('.later-count').textContent) === '4 of 15 saved videos', await rows(side));
await side.evaluate(() => { const i = document.querySelector('input[type=search]'); i.value = 'BLENDER'; i.dispatchEvent(new Event('input')); }); await wait(300);
check('search by channel, any case', (await rows(side)).join() === A, await rows(side));
await side.evaluate(() => { const i = document.querySelector('input[type=search]'); i.value = ''; i.dispatchEvent(new Event('input')); }); await wait(300);
await side.select('select', 'oldest');
check('oldest first', (await rows(side))[0] === Object.keys(many)[0]);
await side.select('select', 'title');
const titles = await side.evaluate(() => [...document.querySelectorAll('.later-title')].map((a) => a.textContent));
check('by title, untitled last', titles[0] === meta.title && titles.at(-1) === 'Untitled video' && titles.indexOf('Video 10') > titles.indexOf('Video 9'), titles);
await side.select('select', 'newest');
await side.setViewport({ width: 320, height: 700 }); await wait(300);
check('fits a narrow panel', await side.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await shot(side, 'later-3-sidepanel');
await page.evaluate(() => document.querySelector('#movie_player [data-id="watch-later"]').click()); await wait(800);
check('a change in the player shows in the side panel', !(await rows(side)).includes(A));
await page.evaluate(() => document.querySelector('#movie_player [data-id="watch-later"]').click()); await wait(800);
check('and back', (await rows(side))[0] === A);
// remove with the keyboard, then undo
await side.focus(`[data-id="${A}"] .later-remove`); await side.keyboard.press('Enter'); await wait(700);
check('removed from the side panel, the player button follows', !(await rows(side)).includes(A) && (await button()).lit === 'false' && !Object.hasOwn((await stored()).later, A));
check('the keyboard moves to the next row', await side.evaluate(() => document.activeElement?.closest('li')?.dataset.id) === (await rows(side))[0]);
check('it says what was removed, with an Undo', await side.evaluate(() => document.querySelector('.later-said').textContent.startsWith('Removed “')));
const before = (await stored()).later[A];
await side.click('.later-said button'); await wait(700);
s = await stored();
check('Undo puts it back with its date', Object.hasOwn(s.later, A) && (await button()).lit === 'true' && s.later[A].added < Date.now() - 1000 && before === undefined, s.later[A]);
check('Remember My Place was never touched', Math.abs(s.places[A] - 120) < 2);
// clear all asks first
await side.click('.later-clear button'); await wait(200);
check('Clear all asks first, with Cancel focused', await side.evaluate(() => /Remove all 15 saved videos/.test(document.querySelector('.later-clear').textContent) && document.activeElement.textContent === 'Cancel'));
await side.keyboard.press('Enter'); await wait(300);
check('Cancel keeps everything', Object.keys((await stored()).later).length === 15);
await side.click('.later-clear button'); await wait(200);
await side.click('.later-clear .danger'); await wait(700);
check('then Clear all empties it, and says so', !Object.keys((await stored()).later).length && await side.evaluate(() => document.querySelector('.later-empty').textContent.startsWith('Nothing saved yet') && document.querySelector('.later-said').textContent === 'Watch Later cleared'));
check('places are kept after Clear all', Math.abs((await stored()).places[A] - 120) < 2);

// a big collection
const big = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => [('big' + i + 'aaaaaaaaaa').slice(0, 11), { title: `Long saved video number ${i} with a title that goes on for quite a while to see how it wraps`, channel: 'Channel ' + (i % 40), added: 1600000000000 + i }]));
let t0 = Date.now();
await opt.evaluate((m) => CAT.editSettings(() => ({ later: m })), big); await wait(300);
for (let i = 0; i < 40 && (await rows(side)).length < 3000; i++) await wait(100);
check(`3,000 videos show in the side panel (${Date.now() - t0} ms)`, (await rows(side)).length === 3000 && Date.now() - t0 < 4000);
t0 = Date.now();
await side.evaluate(() => { const i = document.querySelector('input[type=search]'); i.value = 'channel 7'; i.dispatchEvent(new Event('input')); }); await wait(50);
for (let i = 0; i < 40 && (await rows(side)).length !== 75; i++) await wait(50);
check(`and searching them is quick (${Date.now() - t0} ms)`, (await rows(side)).length === 75 && Date.now() - t0 < 1500, (await rows(side)).length);
await side.close();
const full = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [('ful' + i + 'aaaaaaaaaa').slice(0, 11), { title: 'x', channel: '', added: 1 + i }]));
await opt.evaluate((m) => CAT.editSettings(() => ({ later: m })), full); await wait(500);
await click();
check('a full list says so and drops nothing', Object.keys((await stored()).later).length === 5000 && /Watch Later is full/.test(await toast()), await toast());

// ---- the options page, and backups
await opt.evaluate((m) => CAT.editSettings(() => ({ later: m })), { [A]: { title: meta.title, channel: meta.author, added: 1000 } }); await wait(500);
await opt.bringToFront();
check('options page: its own Watch Later section, kept up to date', await opt.evaluate((a) => document.querySelector('#later .later-list li')?.dataset.id === a && [...document.querySelectorAll('#nav a')].some((n) => n.hash === '#later'), A));
const back = await opt.evaluate(async (a, b) => {
  const now = CAT.clean((await chrome.storage.local.get('settings')).settings);
  const mine = JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: now }));
  const roundTrip = CAT.importBackup(mine, { ...CAT.DEFAULTS });
  const odd = CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { later: { [b]: { title: 'From a backup', channel: 7, added: 5 }, [a]: { title: 'Other title', added: 9 }, 'nope': { added: 1 }, ['x'.repeat(11)]: 'junk', 'abcdefghijk': { title: 'no date' } } } }, now);
  const older = CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { speed: 1.25 } }, now); // from 1.3, before Watch Later
  const array = CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { later: [1, 2] } }, now);
  return { roundTrip: JSON.stringify(roundTrip.later) === JSON.stringify(now.later), odd: odd.later, older: JSON.stringify(older.later) === JSON.stringify(now.later), array: JSON.stringify(array.later) === JSON.stringify(now.later) };
}, A, B);
check('export then import gives the same list', back.roundTrip);
check('import adds new videos, keeps yours as they are, and skips broken entries', Object.keys(back.odd).sort().join() === [A, B].sort().join() && back.odd[A].title === meta.title && back.odd[A].added === 1000 && back.odd[B].title === 'From a backup' && back.odd[B].channel === '', back.odd);
check('older backups and broken lists leave Watch Later alone', back.older && back.array);
// the import button itself, with a file
const file = join(profile, 'backup.json');
await opt.evaluate(() => 0);
writeFileSync(file, JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: { later: { [B]: { title: 'Me at the zoo', channel: 'jawed', added: 2000 } } } }));
const [chooser] = await Promise.all([opt.waitForFileChooser(), opt.click('#import')]);
await chooser.accept([file]); await wait(900);
check('importing a file adds to the list and says how many', Object.keys((await stored()).later).length === 2 && /1 new Watch Later video$/.test(await opt.evaluate(() => document.getElementById('status').textContent)), await opt.evaluate(() => document.getElementById('status').textContent));
await opt.evaluate(() => document.getElementById('later').scrollIntoView()); await wait(300);
await shot(opt, 'later-4-options');

// ---- where the popup's gear goes, and settings in the side panel
const optionTabs = () => browser.targets().filter((t) => t.type() === 'page' && /\/options\/options\.html(#.*)?$/.test(t.url()));
const panelT = () => browser.targets().find((t) => t.url().endsWith('/popup/sidepanel.html'));
await page.bringToFront();
// Chrome switches to an options tab that's already open rather than opening another, so start with none.
for (const t of optionTabs()) if (t !== opt.target()) await (await t.asPage()).close();
await opt.goto('about:blank');
const tabsBefore = optionTabs().length;
p = await popup(); await p.click('#settings'); await wait(1500);
check('off: the gear opens the options page in a new tab', optionTabs().length === tabsBefore + 1 && p.isClosed() && !panelT(), { before: tabsBefore, now: optionTabs().map((t) => t.url()), closed: p.isClosed(), panel: !!panelT() });
for (const t of optionTabs()) await (await t.asPage()).close();
await opt.goto(`chrome-extension://${id}/options/options.html`); await wait(600);
check('Open popup settings in side panel starts off', (await stored()).popupsettingspanel === false && await opt.evaluate(() => document.getElementById('o-popupsettingspanel').checked === false));
await opt.bringToFront(); await opt.click('#o-popupsettingspanel'); await wait(500);
check('the switch saves at once', (await stored()).popupsettingspanel === true);
await page.bringToFront();
p = await popup(); await p.click('#settings'); await wait(2000);
check('on: the gear opens the side panel instead, and no tab', !!panelT() && p.isClosed() && optionTabs().length === 1);
side = await panelT().asPage();
watch(side);
const views = () => side.evaluate(() => ({ later: !document.getElementById('later-view').hidden, settings: !document.getElementById('settings-view').hidden }));
let v = await views();
check('straight to Settings', v.settings && !v.later, v);
const sf = () => side.frames().find((f) => f.url().endsWith('/options/options.html?panel'));
for (let i = 0; i < 20 && !sf(); i++) await wait(200);
await wait(800);
const inside = await sf().evaluate(() => ({ panel: document.documentElement.classList.contains('in-panel'), header: getComputedStyle(document.querySelector('.shell > header')).display, rows: document.querySelectorAll('.row').length, all: CAT.ITEMS.filter((i) => !i.part).length }));
check('the same settings page, every option, without its own header', inside.panel && inside.header === 'none' && inside.rows === inside.all, inside);
await side.setViewport({ width: 320, height: 760 }); await wait(400);
const wide = await sf().evaluate(() => { const over = [...document.querySelectorAll('.row')].filter((r) => r.offsetParent && r.getBoundingClientRect().right > innerWidth + 1).length; return { over, page: document.documentElement.scrollWidth - innerWidth }; });
check('fits a narrow panel: nothing sticks out', !wide.over && wide.page <= 0, wide);
await shot(side, 'later-6-panel-settings');
await sf().evaluate(() => { document.getElementById('look').scrollIntoView(); }); await wait(300);
await shot(side, 'later-7-panel-theme');
// a change in the panel is the same stored setting everywhere
await sf().evaluate(() => document.getElementById('o-removeNews').click()); await wait(600);
check('a change saves, and the options tab shows it', (await stored()).removeNews === false && await opt.evaluate(() => document.getElementById('o-removeNews').checked === false));
await opt.evaluate(() => document.getElementById('o-removeNews').click()); await wait(600);
check('and the other way round', await sf().evaluate(() => document.getElementById('o-removeNews').checked === true));
// Chrome's confirm box, which Reset and the other clear buttons use
const dialogs = [];
side.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
const answer = await sf().evaluate(() => confirm('Probe'));
check('confirm boxes work in the panel', dialogs.includes('Probe') && answer === false, dialogs);
// import and export from the panel
writeFileSync(file, JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: { gridvideos: 4, popupsettingspanel: true } }));
const [pick] = await Promise.all([side.waitForFileChooser(), sf().click('#import')]);
await pick.accept([file]); await wait(900);
s = await stored();
check('import works in the panel', s.gridvideos === 4 && s.popupsettingspanel === true && Object.keys(s.later).length === 2, s.gridvideos);
const exported = await sf().evaluate(async () => {
  let got = null;
  const real = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.download) got = this; else real.call(this); };
  document.getElementById('export').click();
  HTMLAnchorElement.prototype.click = real;
  const data = JSON.parse(await (await fetch(got.href)).text());
  return { name: got.download, toggle: data.settings.popupsettingspanel, later: Object.keys(data.settings.later).length };
});
check('export works in the panel, with the new switch and Watch Later', exported.name === 'ctrl-alt-tube-settings.json' && exported.toggle === true && exported.later === 2, exported);
check('older backups leave the switch as it is', await opt.evaluate(() => CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { speed: 1 } }, { ...CAT.DEFAULTS, popupsettingspanel: true }).popupsettingspanel === true));
// moving between the views
await side.click('#to-later'); await wait(300);
v = await views();
check('Watch Later is one click back', v.later && !v.settings && (await rows(side)).length === 2, v);
await side.click('#settings'); await wait(300);
check('the gear inside the panel stays in the panel', (await views()).settings && optionTabs().length === 1);
await side.click('#to-later'); await wait(200);
await side.click('#to-settings'); await wait(200);
check('Settings keeps its place when you come back', await sf().evaluate(() => scrollY > 200));
await page.bringToFront();
p = await popup(); await p.click('#panel'); await wait(1200);
check('Open Watch Later from the popup shows Watch Later, even after Settings', (await views()).later && !(await views()).settings);
await side.close();
p = await popup(); await p.click('#panel'); await wait(1500);
side = await panelT().asPage();
check('opened normally, it starts on Watch Later', (await side.evaluate(() => !document.getElementById('later-view').hidden && document.getElementById('settings-view').hidden)));
check('and the settings aren\'t loaded until asked for', !side.frames().some((f) => f.url().includes('options.html')));
await side.close();

// ---- the popup elsewhere
await page.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' }); await wait(3000);
p = await popup(); l = await look(p);
check('popup on the YouTube homepage: no video section and no placeholder, the list first', !l.video && !l.note && l.rows.length === 2, l);
await p.close();
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Somewhere else</title><h1>Not YouTube</h1>'); }).listen(0);
await page.goto(`http://localhost:${srv.address().port}/`); await wait(800);
p = await popup(); l = await look(p);
check('popup on another site: still useful, and it never looked at the page', !l.video && l.rows.length === 2 && !l.title, l);
await shot(p, 'later-5-popup-elsewhere');
await p.close();
srv.close();

// ---- a fresh start of Chrome keeps the list, and opens no side panel
check('no errors', !errors.length, errors);
check('extension pages made no requests of their own', !away.length, away);
await browser.close();
({ browser, id } = await launch());
await wait(1000);
opt = await browser.newPage();
await opt.goto(`chrome-extension://${id}/options/options.html`); await wait(500);
check('after restarting Chrome the list is still there', Object.keys((await stored()).later).length === 2);
check('and no side panel opened by itself', !browser.targets().some((t) => t.url().endsWith('sidepanel.html')));
await browser.close();
rmSync(profile, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
