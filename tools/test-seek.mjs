// Checks the custom seek intervals with real key presses on live YouTube. Usage: node tools/test-seek.mjs [screenshot folder]
// Set PUPPETEER_DIR to a node_modules folder that has puppeteer, or run `npm install` first. CHROME picks the browser.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const puppeteer = createRequire(process.env.PUPPETEER_DIR ? join(process.env.PUPPETEER_DIR, '/') : join(root, '/'))('puppeteer');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || got === undefined ? '' : ' -> ' + JSON.stringify(got)); };

const LONG = 'aqz-KE-bpKQ', SHORT = 'jNQXAC9IVRw', BLENDER = 'UCSMOQeBJ2RAnuFungnQOxLg'; // 10:34, and 0:19 from another channel
const browser = await puppeteer.launch({ headless: true, enableExtensions: true, pipe: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }),
  args: ['--lang=en-US', '--mute-audio', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1400, height: 900 } });
const id = await browser.installExtension(root);
await wait(1500);
const opt = await browser.newPage();
const errors = [];
opt.on('pageerror', (e) => errors.push(String(e)));
await opt.goto(`chrome-extension://${id}/options/options.html`);
await wait(500);
const set = async (o) => { await opt.evaluate((o) => save(o), o); await wait(400); };
const stored = () => opt.evaluate(async () => CAT.clean((await chrome.storage.local.get('settings')).settings));

// ---- settings
const first = await stored();
check('off to begin with, 10 and 10 seconds', first.customseek === false && first.seekforward === 10 && first.seekbackward === 10);
check('a group inside Playback, for single channels too', await opt.evaluate(() => [...document.querySelectorAll('#playback legend')].some((l) => l.textContent === 'Seek intervals') && ['customseek', 'seekforward', 'seekbackward'].every((k) => CAT.CHANNEL_ITEMS.some((i) => i.key === k))));
const box = (k) => `[data-key="${k}"] input`;
check('the numbers wait for the switch', await opt.$eval(box('seekforward'), (i) => i.disabled));
await opt.$eval(box('customseek'), (i) => i.click()); await wait(200);
const type = async (k, v) => { await opt.$eval(box(k), (i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, v); await wait(200); return (await stored())[k]; };
check('saves at once and stays between 1 and 300', await type('seekforward', '30') === 30 && await type('seekforward', '9999') === 300 && await type('seekforward', '0') === 1 && await type('seekbackward', '-4') === 1);
const odd = await opt.evaluate(() => [CAT.clean({ seekforward: 'x', seekbackward: null, customseek: 'yes' }), CAT.importBackup(JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: { ...CAT.DEFAULTS, customseek: true, seekforward: 45, seekbackward: 7 } })), CAT.DEFAULTS),
  CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { speed: 1 } }, { ...CAT.DEFAULTS, customseek: true, seekforward: 60 })].map((s) => [s.customseek, s.seekforward, s.seekbackward].join()));
check('bad values, backups and older backups', odd.join(' ') === 'false,10,10 true,45,7 true,60,10', odd);
await set({ customseek: false, seekforward: 20, seekbackward: 3, theatermode: false, wideplayer: false });

// ---- on YouTube
const page = await browser.newPage();
page.on('pageerror', (e) => { if (/chrome-extension/.test(e.stack || '')) errors.push(String(e)); });
await page.evaluateOnNewDocument(() => { // every seek on the main video, as how far it moved
  window.moves = [];
  const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { ...d, set(v) { if (this.closest('#movie_player')) moves.push(Math.round((v - d.get.call(this)) * 10) / 10); d.set.call(this, v); } });
});
const ready = async (v) => {
  for (let i = 0; i < 120; i++) {
    const ok = await page.evaluate((v) => {
      const m = document.querySelector('#movie_player');
      if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
      return m?.getVideoData?.().video_id === v && m.querySelector('video')?.readyState >= 3;
    }, v).catch(() => false);
    if (ok) { await wait(2500); return; }
    await wait(500);
  }
  throw new Error('Video never started: ' + v);
};
const open = async (v, more = '') => { await page.bringToFront(); await page.goto(`https://www.youtube.com/watch?v=${v}${more}`, { waitUntil: 'domcontentloaded' }); await ready(v); };
const go = async (v) => { await page.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v); await wait(1500); await ready(v); };
const at = async (t, play) => { await page.evaluate((t, play) => { const p = document.querySelector('#movie_player'); p.seekTo(t, true); if (play) p.playVideo(); else p.pauseVideo(); }, t, play); await wait(700); await page.evaluate(() => { document.activeElement?.blur(); moves.length = 0; }); };
const now = () => page.evaluate(() => { const p = document.querySelector('#movie_player'), v = p.querySelector('video'); return { t: Math.round(v.currentTime * 10) / 10, paused: v.paused, state: p.getPlayerState(), moves: moves.splice(0), says: p.querySelector('.cat-toast.cat-show')?.textContent || '' }; });
const press = async (k, ms = 250) => { await page.keyboard.press(k); await wait(ms); return now(); };
const is = (s, ...want) => s.moves.length === want.length && want.every((w, i) => Math.abs(s.moves[i] - w) < 0.3);
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n + '.png') }); };
const KEYS = ['ArrowRight', 'ArrowLeft', 'l', 'j'];
const all = async (from, want) => { const bad = []; for (const [n, k] of KEYS.entries()) { await at(from); const s = await press(k); if (!is(s, want[n]) || !s.paused) bad.push([k, s]); } return bad; };

await open(LONG);
let bad = await all(25, [5, -5, 10, -10]);
check('switched off, YouTube seeks as usual', !bad.length, bad);
await set({ customseek: true });
bad = await all(25, [20, -3, 20, -3]);
check('switched on, each key seeks once by your amount, and stays paused', !bad.length, bad);
await at(25);
let s = await press('ArrowRight', 60);
check('says what it did', s.says === '+20s · 0:45', s);
await shot('seek');
await at(25); await page.keyboard.press('CapsLock'); s = await press('L'); await page.keyboard.press('CapsLock');
check('works with Caps Lock', is(s, 20), s);
await at(25);
const cdp = await page.createCDPSession();
for (const t of ['rawKeyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type: t, key: 'д', code: 'KeyL', windowsVirtualKeyCode: 76 });
await wait(250); s = await now();
check('works on a keyboard with other letters', is(s, 20), s);
await at(10);
for (let i = 0; i < 4; i++) page.keyboard.press('ArrowLeft', { delay: 0 }).catch(() => {});
await wait(500); s = await now();
check('fast presses add up', is(s, -3, -3, -3, -1) && s.t === 0, s);
await at(5); await page.keyboard.down('l'); await page.keyboard.down('l'); await page.keyboard.up('l'); await wait(250); s = await now();
check('holding a key repeats, like YouTube', is(s, 20, 20), s);
await at(25, true); s = await press('ArrowRight');
check('a playing video keeps playing', is(s, 20) && !s.paused, s);

// Keys that aren't ours
await at(25);
const held = {};
for (const m of ['Shift', 'Control', 'Alt', 'Meta']) { await page.keyboard.down(m); await page.keyboard.press('l'); await page.keyboard.up(m); await wait(250); held[m] = (await now()).moves.join(); await at(25); }
check('keys held with a modifier stay as they were', held.Shift === '10' && !held.Control && !held.Alt && !held.Meta, held);
await at(25);
s = await press('ArrowUp'); const other = await press('k');
check('other shortcuts still work', !s.moves.length && !other.paused, [s, other]);
await at(25);
await page.focus('input[name="search_query"]');
for (const k of ['j', 'l', 'ArrowLeft', 'ArrowRight']) await page.keyboard.press(k);
s = await now();
check('typing in the search box does not seek', !s.moves.length && await page.$eval('input[name="search_query"]', (i) => i.value) === 'jl' && !s.says, s);
await page.evaluate(() => { const add = (tag, id, to, o) => to.appendChild(Object.assign(document.createElement(tag), { id, ...o })); add('span', 't1b', add('div', 't1', document.body, { contentEditable: 'true' }), { textContent: 'x' }); add('textarea', 't2', document.body); });
const typed = {};
for (const t of ['t1', 't2']) { await at(25); await page.focus('#' + t); await page.keyboard.press('l'); await page.keyboard.press('ArrowLeft'); typed[t] = (await now()).says; await wait(1000); }
check('nor do our seeks run in text areas and editable boxes', !typed.t1 && !typed.t2, typed);
await at(25); await page.evaluate(() => document.querySelector('.ytp-settings-button').click()); await wait(600);
await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); s = await now();
check('arrows in the settings menu stay in the menu', !s.moves.length, s);
await page.keyboard.press('Escape'); await at(25);
await page.evaluate(() => document.querySelector('.ytp-volume-panel').focus());
const vol = () => page.evaluate(() => document.querySelector('#movie_player').getVolume());
const loud = await vol(); await page.keyboard.press('ArrowLeft'); await wait(200); s = await now();
check('arrows on the volume slider change the volume', !s.moves.length && await vol() < loud, [s, loud, await vol()]);
await at(25); await page.evaluate(() => document.querySelector('.ytp-progress-bar').focus()); s = await press('ArrowRight');
check('on the progress bar they seek your amount', is(s, 20), s);

// Views
await at(25); await page.keyboard.press('t'); await wait(1200); await now(); s = await press('ArrowRight');
check('theater mode', is(s, 20) && await page.evaluate(() => document.querySelector('ytd-watch-flexy').hasAttribute('theater')), s);
await page.keyboard.press('t'); await wait(600); await at(25); await page.keyboard.press('f'); await wait(1500); await now(); s = await press('l');
check('full screen', is(s, 20) && await page.evaluate(() => !!document.fullscreenElement), s);
await page.keyboard.press('f'); await wait(1200);
await at(25); await page.evaluate(() => document.querySelector('#movie_player').setPlaybackRate(2)); s = await press('ArrowRight');
check('the speed makes no difference', is(s, 20), s);

// With Remember My Place and channel settings
await set({ places: { [LONG]: 28 }, channels: { [BLENDER]: { name: 'Blender', set: { seekforward: 12 } } } });
await open(LONG);
s = await now();
check('a saved place still opens as usual', s.moves.length === 1 && Math.abs(s.moves[0] - 28) < 2, s);
bad = await all(25, [12, -3, 12, -3]);
check('a channel can have its own amount and follow the other', !bad.length, bad);
await go(SHORT);
await at(9); s = await press('ArrowLeft');
const there = await page.evaluate(() => document.querySelector('#movie_player').getVideoData().video_id);
check('another channel uses the global amounts', is(s, -3) && there === SHORT, [s, there]);

// The ends, on a 19 second video
await at(2); s = await press('ArrowLeft');
check('never goes before the start', is(s, -2) && s.t === 0 && s.paused, s);
await at(10); s = await press('ArrowRight', 900);
check('paused near the end: stops there, still paused', s.moves.length === 1 && s.t >= 18.4 && s.paused && s.state === 2, s);
s = await press('ArrowRight', 400);
check('and again changes nothing', s.t >= 18.4 && s.paused && s.state === 2, s);
s = await press('ArrowLeft', 700);
check('and back, still paused', is(s, -3) && s.paused && s.state === 2, s);
await set({ disableautoplay: true });
await at(10, true); s = await press('ArrowRight', 900);
check('playing past the end finishes the video', s.state === 0, s);
s = await press('ArrowRight', 500);
check('once finished, forward does nothing', s.state === 0 && !s.moves.length, s);

// Switched on for one channel only
await set({ customseek: false, channels: { [BLENDER]: { name: 'Blender', set: { customseek: true, seekforward: 12 } } }, places: {} });
await at(9); s = await press('ArrowLeft');
check('off globally leaves other channels alone', is(s, -5), s);
await open(LONG); await at(25); s = await press('ArrowRight');
check('and on for the one that has it saved', is(s, 12), s);
await page.evaluate(() => document.dispatchEvent(new CustomEvent('ctrl-alt-tube-request', { detail: 'channel-settings' }))); await wait(500);
check('it is listed in Channel settings', await page.evaluate(() => /Skip forward/.test(document.querySelector('.cat-channel')?.textContent || '')));
const field = await page.$('.cat-channel input[type="number"]:not([disabled])');
if (field) { await now(); await field.evaluate((f) => { for (let d = f.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; f.focus(); }); await page.keyboard.press('ArrowRight'); s = await now(); check('arrows in that panel do not seek', !s.moves.length, s); }
await set({ customseek: true, channels: {} });

// A playlist, and a live stream
await open(LONG, '&list=UUSMOQeBJ2RAnuFungnQOxLg');
await at(25); s = await press('j');
check('playlists', is(s, -3), s);
await page.evaluate(() => { window.before = location.href; document.querySelector('.ytp-next-button').click(); }); await wait(6000);
const next = await page.evaluate(() => new URLSearchParams(location.search).get('v'));
await ready(next); await at(15); s = await press('ArrowLeft');
check('and the next video in one', next !== LONG && is(s, -3), [next, s]);
// The pop-up player and an embedded video
const popupP = new Promise((r) => browser.once('targetcreated', r));
await open(LONG); await page.evaluate(() => document.querySelector('.cat-panel [data-id="pop-up-player"]').click());
const pop = await Promise.race([popupP.then((t) => t.page()), wait(8000)]);
const keyIn = async (p, f) => { // paused at 0:25, then one press
  for (let i = 0; i < 60 && !(await f.evaluate(() => document.querySelector('#movie_player:not(.ad-showing) video')?.readyState >= 3).catch(() => false)); i++) await wait(500);
  await wait(2000);
  await f.evaluate(() => { const m = document.querySelector('#movie_player'); m.pauseVideo(); m.seekTo(25, true); m.focus(); }); await wait(700);
  await p.keyboard.press('l'); await wait(300);
  return f.evaluate(() => Math.round(document.querySelector('#movie_player video').currentTime));
};
check('the pop-up player', !!pop && await keyIn(pop, pop) === 45);
await pop?.close();
const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<iframe width=800 height=450 allow="autoplay" src="https://www.youtube.com/embed/${LONG}?autoplay=1&mute=1"></iframe>`); }).listen(0);
const emb = await browser.newPage();
await emb.goto(`http://localhost:${srv.address().port}/`); await wait(6000);
await emb.mouse.click(300, 200); // a page only gives an embedded video its keys after a click
const there2 = await keyIn(emb, emb.frames().find((x) => x.url().includes('/embed/')));
check('an embedded video', there2 === 45, there2);
await emb.close(); srv.close(); await page.bringToFront();

let live = false;
await page.goto('https://www.youtube.com/results?search_query=live+news&sp=EgJAAQ%3D%3D', { waitUntil: 'domcontentloaded' }); await wait(5000);
const liveId = await page.evaluate(() => document.querySelector('ytd-video-renderer a[href*="watch?v="]')?.href.match(/v=([\w-]{11})/)[1]);
await page.goto('https://www.youtube.com/watch?v=' + liveId, { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 180 && !live; i++) { await wait(500); live = await page.evaluate(() => { const p = document.querySelector('#movie_player'); return !!p?.getVideoData?.().isLive && !p.classList.contains('ad-showing') && p.querySelector('video').readyState >= 2; }).catch(() => false); }
if (live) { await wait(2500); await page.evaluate(() => { moves.length = 0; }); s = await press('ArrowLeft', 500); /* A live stream drifts by itself as it keeps up with the live edge, so a move near −3 s proves nothing. Every custom seek shows its message. */ check('a live stream keeps YouTube\'s own seeking', !s.says, s); } else console.log('--   no live stream to test on');

check('no errors', !errors.length, errors);
console.log(failed ? `${failed} failed` : 'All passed');
await browser.close();
process.exit(failed ? 1 : 0);
