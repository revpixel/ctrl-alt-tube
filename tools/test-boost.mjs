// Checks the temporary speed boost with real key presses on live YouTube. Usage: node tools/test-boost.mjs [screenshot folder]
// Set PUPPETEER_DIR to a node_modules folder that has puppeteer, or run `npm install` first. CHROME picks the browser.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const puppeteer = createRequire(process.env.PUPPETEER_DIR ? join(process.env.PUPPETEER_DIR, '/') : join(root, '/'))('puppeteer');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || got === undefined ? '' : ' -> ' + JSON.stringify(got)); };

const LONG = 'aqz-KE-bpKQ', SHORT = 'jNQXAC9IVRw', BLENDER = 'UCSMOQeBJ2RAnuFungnQOxLg'; // 10:34 from Blender, and 0:19 from another channel

// ---- nothing new asked of Chrome, and nothing sent anywhere
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
check('the same permissions as before', manifest.permissions.join() === 'storage,userScripts,sidePanel' && !manifest.optional_permissions
  && manifest.host_permissions.join() === 'https://www.youtube.com/*,https://www.youtube-nocookie.com/*', manifest.permissions);
const code = ['src', 'options', 'popup'].flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(join(root, d, f), 'utf8')]));
const risky = code.filter(([, t]) => /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource|chrome\.cookies|document\.cookie|storage\.sync/.test(t)).map(([f]) => f);
check('no network requests, cookies or sync in its code', !risky.length, risky);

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
const set = async (o) => { await opt.evaluate((o) => save(o), o); await wait(400); };
const stored = () => opt.evaluate(async () => CAT.clean((await chrome.storage.local.get('settings')).settings));

// ---- settings
const first = await stored();
check('off, 2× and no key to begin with', first.speedboost === false && first.speedboostspeed === 2 && first.speedboostkey === '', [first.speedboost, first.speedboostspeed, first.speedboostkey]);
check('a group under Playback, with the explanation', await opt.evaluate(() => {
  const g = [...document.querySelectorAll('#playback fieldset')].find((f) => f.querySelector('legend').textContent === 'Temporary speed boost');
  return !!g && g.querySelector('.note').textContent === 'Hold your chosen key to temporarily change playback speed. Release it to return to your previous speed.'
    && [...g.querySelectorAll('.row')].map((r) => r.dataset.key).join() === 'speedboost,speedboostspeed,speedboostkey';
}));
check('the switch and speed can be saved for a channel, the key cannot', await opt.evaluate(() => ['speedboost', 'speedboostspeed'].every((k) => CAT.CHANNEL_ITEMS.some((i) => i.key === k)) && !CAT.CHANNEL_ITEMS.some((i) => i.key === 'speedboostkey')));
const pick = '#o-speedboostkey', why = () => opt.$eval('[data-key="speedboostkey"] .key-why', (e) => e.textContent), shown = () => opt.$eval('.key-now', (e) => e.textContent);
check('the key waits for the switch', await opt.$eval(pick, (b) => b.disabled) && await shown() === 'None');
await opt.$eval('[data-key="speedboost"] input', (i) => i.click()); await wait(300);
check('no key yet: Choose key, and nothing to clear', await opt.$eval(pick, (b) => !b.disabled && b.textContent === 'Choose key') && await opt.$eval('.key-pick .ghost', (b) => b.hidden));
const listen = async () => { await opt.click(pick); await wait(150); };
const hit = async (k, mod) => { if (mod) await opt.keyboard.down(mod); await opt.keyboard.press(k); if (mod) await opt.keyboard.up(mod); await wait(300); return [(await stored()).speedboostkey, await why()]; };
await listen();
const refused = [];
for (const [k, mod, want] of [['KeyK', '', /YouTube uses K for play and pause/], ['KeyF', '', /YouTube uses F for full screen/], ['KeyS', '', /YouTube uses S/], ['Space', '', /Space for play and pause/],
  ['Digit5', '', /YouTube uses 5/], ['ArrowLeft', '', /YouTube already uses/], ['Slash', '', /search/], ['Numpad4', '', /number pad/], ['F12', '', /developer tools/],
  ['KeyB', 'Control', /on its own/], ['KeyB', 'Shift', /on its own/]]) {
  const [key, said] = await hit(k, mod);
  if (key !== '' || !want.test(said)) refused.push([k, mod, key, said]);
}
check('conflicting keys are refused, each with its reason, and nothing is saved', !refused.length, refused);
let [key, said] = await hit('Escape');
check('Esc cancels', key === '' && await opt.$eval(pick, (b) => b.textContent === 'Choose key'));
await listen(); [key, said] = await hit('KeyG');
check('a free key is saved and shown', key === 'KeyG' && await shown() === 'G' && /Hold G/.test(said) && await opt.$eval(pick, (b) => b.textContent === 'Change key'), [key, said]);
await listen(); [key, said] = await hit('KeyK');
check('changing it to a taken key keeps the old one', key === 'KeyG' && await shown() === 'G', [key, said]);
[key, said] = await hit('KeyH');
check('changing it says what it replaced', key === 'KeyH' && said === 'Changed from G to H.', [key, said]);
await opt.click('.key-pick .ghost'); await wait(300);
check('Clear removes it', (await stored()).speedboostkey === '' && await shown() === 'None');
const odd = await opt.evaluate(() => {
  const D = CAT.DEFAULTS;
  const pick = (s) => [s.speedboost, s.speedboostspeed, s.speedboostkey].join();
  return [pick(CAT.clean({ speedboost: 'yes', speedboostspeed: 99, speedboostkey: 'KeyK' })), pick(CAT.clean({ speedboostspeed: 'x', speedboostkey: 'Nonsense' })),
    pick(CAT.importBackup(JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: { ...D, speedboost: true, speedboostspeed: 3.5, speedboostkey: 'KeyQ' } })), D)),
    pick(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { speed: 1 } }, { ...D, speedboost: true, speedboostspeed: 2.5, speedboostkey: 'KeyZ' })),
    pick(CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: { speedboostkey: 'Space' } }, { ...D, speedboostkey: 'KeyZ' })),
    pick(CAT.clean({ channels: { [D.channels && 'UCSMOQeBJ2RAnuFungnQOxLg']: { name: 'x', set: { speedboostspeed: 40, speedboostkey: 'KeyG' } } } }).channels.UCSMOQeBJ2RAnuFungnQOxLg.set)];
});
check('bad values, own and older backups, and channels', odd.join(' ') === 'false,16, false,2, true,3.5,KeyQ true,2.5,KeyZ false,2, ,16,', odd);
// The export carries all three
const exported = await opt.evaluate(async () => { await save({ speedboost: true, speedboostspeed: 2.5, speedboostkey: 'KeyG' }, ''); let got; const orig = URL.createObjectURL; URL.createObjectURL = (b) => { got = b; return 'blob:x'; }; HTMLAnchorElement.prototype.click = () => {}; document.getElementById('export').click(); URL.createObjectURL = orig; return JSON.parse(await got.text()).settings; });
check('the export has the switch, speed and key', exported.speedboost === true && exported.speedboostspeed === 2.5 && exported.speedboostkey === 'KeyG');
await opt.reload(); await wait(600);
check('after a reload the page names the key', await shown() === 'G');

// ---- on YouTube
await set({ speedboost: false, speedboostspeed: 2, speedboostkey: 'KeyG', speed: 1.25, theatermode: false, wideplayer: false });
const before = JSON.stringify(await stored());
const page = await browser.newPage();
page.on('pageerror', (e) => { if (/chrome-extension/.test(e.stack || '')) errors.push(String(e)); });
const ready = async (v, p = page) => {
  for (let i = 0; i < 120; i++) {
    const ok = await p.evaluate((v) => {
      const m = document.querySelector('#movie_player');
      if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
      return m?.getVideoData?.().video_id === v && m.querySelector('video')?.readyState >= 3;
    }, v).catch(() => false);
    if (ok) { await wait(2500); return; }
    await wait(500);
  }
  throw new Error('Video never started: ' + v);
};
const open = async (v) => { await page.bringToFront(); await page.goto(`https://www.youtube.com/watch?v=${v}`, { waitUntil: 'domcontentloaded' }); await ready(v); await calm(); };
const go = async (v) => { await page.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v); await wait(1500); await ready(v); };
// Back to 1.25× the way a speed button does it, so the extension follows; YouTube's own setter does nothing when it thinks it's there already.
const back = async () => { await page.evaluate(() => { const p = document.querySelector('#movie_player'); p.setPlaybackRate(1.25); p.querySelector('video').playbackRate = 1.25; }); await wait(400); };
const calm = () => page.evaluate(() => { document.activeElement?.blur(); document.querySelector('#movie_player').playVideo(); });
// rate: the video's speed. yt: the speed YouTube itself keeps, which a boost must never change.
const now = (p = page) => p.evaluate(() => { const m = document.querySelector('#movie_player'), v = m.querySelector('video'); return { rate: Math.round(v.playbackRate * 100) / 100, yt: m.getPlaybackRate(), says: m.querySelector('.cat-toast.cat-show')?.textContent || '' }; });
const down = async (k = 'KeyG', ms = 300) => { await page.keyboard.down(k); await wait(ms); return now(); };
const up = async (k = 'KeyG', ms = 300) => { await page.keyboard.up(k); await wait(ms); return now(); };
const shot = async (n) => { if (shots) await page.screenshot({ path: join(shots, n + '.png') }); };

await open(LONG);
let a = await now();
check('starts at the tab speed, 1.25×', a.rate === 1.25, a);
let b = await down(); let c = await up();
check('1. switched off, holding the key does nothing', b.rate === 1.25 && c.rate === 1.25, [b, c]);
await set({ speedboost: true, speedboostkey: '' });
b = await down(); c = await up();
check('2. switched on without a key, nothing either', b.rate === 1.25 && c.rate === 1.25, [b, c]);
await set({ speedboostkey: 'KeyG' });
b = await down(); await shot('boost');
check('5. holding the key plays at the boost speed, with a short notice', b.rate === 2 && b.says === 'Boost 2×', b);
check('   and YouTube\'s own speed is left alone', b.yt === 1.25, b);
c = await up();
check('6. letting go puts back exactly 1.25×', c.rate === 1.25 && c.yt === 1.25 && c.says === 'Speed 1.25×', c);
// Key repeat: Puppeteer sends each further keydown of a held key as a repeat
await page.keyboard.down('KeyG'); for (let i = 0; i < 15; i++) { await page.keyboard.down('KeyG'); await wait(25); }
b = await now(); c = await up();
check('8. key repeats while holding keep the boost and change nothing else', b.rate === 2 && c.rate === 1.25, [b, c]);
for (let i = 0; i < 12; i++) { await page.keyboard.down('KeyG'); await wait(i % 3 * 15); await page.keyboard.up('KeyG'); await wait(i % 2 * 20); }
await wait(300); a = await now();
check('7. rapid presses end where they started', a.rate === 1.25 && a.yt === 1.25, a);
// A second keydown with no release between (a release lost somewhere) must not take the boost as the speed to go back to
await page.keyboard.down('KeyG'); await wait(100);
await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g', bubbles: true })));
c = await up();
check('   a press with no release between still goes back to 1.25×', c.rate === 1.25, c);

// 9. Another tab, 10. another window
b = await down();
const other = await browser.newPage(); await other.bringToFront(); await wait(600);
a = await now(); await page.bringToFront(); await wait(300); c = await up();
check('9. switching tabs while holding puts the speed back', b.rate === 2 && a.rate === 1.25 && c.rate === 1.25, [b, a, c]);
await other.close();
b = await down(); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await wait(200); a = await now();
await page.keyboard.down('KeyG'); await wait(200); const still = await now(); c = await up();
check('10. losing focus while holding puts it back, and the held key doesn\'t start it again', b.rate === 2 && a.rate === 1.25 && still.rate === 1.25 && c.rate === 1.25, [b, a, still, c]);
b = await down(); await page.evaluate(() => document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))); await wait(200); a = await now(); await up();
check('   so does a right-click menu, which can swallow the release', b.rate === 2 && a.rate === 1.25, [b, a]);

// 12. A speed chosen during the boost wins
b = await down(); await page.keyboard.down('Shift'); await page.keyboard.press('Period'); await page.keyboard.up('Shift'); await wait(300);
a = await now(); c = await up();
check('12. the > key during a boost: the new speed stays after letting go', b.rate === 2 && a.rate === 2.02 && c.rate === 2.02, [b, a, c]);
await back();
b = await down(); await page.evaluate(() => document.querySelector('#movie_player').setPlaybackRate(1.5)); await wait(400); c = await up();
check('   a speed picked in YouTube\'s menu during a boost stays too', b.rate === 2 && c.rate === 1.5 && c.yt === 1.5, [b, c]);
await back();
b = await down(); await page.evaluate(() => { const p = document.querySelector('#movie_player'); p.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true })); }); await wait(300); c = await up();
check('   and so does Ctrl + wheel', b.rate === 2 && c.rate === 2.02, [b, c]);
await back();

// 19. Settings changed during a boost
b = await down(); await set({ speedboostspeed: 3 }); a = await now(); await set({ speedboost: false }); c = await now(); await up();
check('19. a new boost speed applies at once, and switching it off puts the speed back', b.rate === 2 && a.rate === 3 && c.rate === 1.25, [b, a, c]);
await set({ speedboost: true, speedboostspeed: 2 });
b = await down(); await set({ speedboostkey: 'KeyH' }); a = await now(); await up(); b = await down('KeyH'); c = await up('KeyH');
check('   so does choosing another key, which then works', a.rate === 1.25 && b.rate === 2 && c.rate === 1.25, [a, b, c]);
await set({ speedboostkey: 'KeyG' });

// 15. Typing, 16. comments and other editable boxes, menus
await page.click('input[name="search_query"]'); await wait(200);
b = await down(); await up(); a = await page.$eval('input[name="search_query"]', (i) => i.value);
check('15. typing in YouTube\'s search: the key types and the speed stays', b.rate === 1.25 && a === 'g', [b, a]);
await page.$eval('input[name="search_query"]', (i) => { i.value = ''; i.blur(); });
await page.evaluate(() => { const d = Object.assign(document.createElement('div'), { id: 'fake-comment', contentEditable: 'true' }); d.setAttribute('role', 'textbox'); document.querySelector('#below, ytd-watch-metadata')?.prepend(d); d.focus(); });
b = await down(); await up(); a = await page.$eval('#fake-comment', (d) => d.textContent);
check('16. typing in a comment box (contenteditable): the key types and the speed stays', b.rate === 1.25 && a === 'g', [b, a]);
await page.$eval('#fake-comment', (d) => d.remove()); await calm();
await page.evaluate(() => document.querySelector('.ytp-settings-button').click()); await wait(400);
await page.evaluate(() => document.querySelector('.ytp-settings-menu .ytp-menuitem')?.focus()); await wait(100);
b = await down(); await up();
await page.keyboard.press('Escape'); await calm(); await wait(300);
check('   in YouTube\'s settings menu the key is left alone', b.rate === 1.25, b);

// 17. YouTube's keys and 18. this extension's keys still do their jobs
const playing = () => page.evaluate(() => !document.querySelector('#movie_player video').paused);
await calm(); await wait(300);
a = await playing(); await page.keyboard.press('k'); await wait(400); b = await playing(); await page.keyboard.press('k'); await wait(400);
const muted = () => page.evaluate(() => document.querySelector('#movie_player').isMuted());
const m1 = await muted(); await page.keyboard.press('m'); await wait(300); const m2 = await muted(); await page.keyboard.press('m'); await wait(300);
check('17. YouTube\'s K and M still work with the boost on', a && !b && m1 !== m2, [a, b, m1, m2]);
await page.keyboard.down('Shift'); await page.keyboard.press('Period'); await page.keyboard.up('Shift'); await wait(300); a = await now();
await page.keyboard.down('Shift'); await page.keyboard.press('Comma'); await page.keyboard.up('Shift'); await wait(300); c = await now();
check('18. the extension\'s < and > keys still step the speed', a.rate === 1.27 && c.rate === 1.25, [a, c]);
await page.keyboard.down('Shift'); b = await down(); await up(); await page.keyboard.up('Shift');
check('   Shift + the key is not the hold key', b.rate === 1.25, b);
await page.keyboard.down('KeyK'); await page.keyboard.down('KeyG'); await wait(300); b = await now(); await page.keyboard.up('KeyG'); await page.keyboard.up('KeyK'); await wait(300); c = await now();
check('   holding it alongside another key still works', b.rate === 2 && c.rate === 1.25, [b, c]);
await calm();

// 14. Full screen
b = await down();
await page.evaluate(() => document.querySelector('#movie_player').requestFullscreen()); await wait(800);
a = await now(); await page.keyboard.down('KeyG'); await wait(200); const held = await now(); await up();
await page.evaluate(() => document.exitFullscreen()); await wait(800);
b = await down(); c = await up();
check('14. going full screen while holding puts the speed back; a fresh press works after', a.rate === 1.25 && held.rate === 1.25 && b.rate === 2 && c.rate === 1.25, [a, held, b, c]);

// The Channel settings panel shows the speed you'll go back to, not the boost
b = await down();
const panelSpeed = await page.evaluate(() => new Promise((r) => { document.addEventListener('ctrl-alt-tube-now', (e) => r(JSON.parse(e.detail).speed), { once: true }); document.dispatchEvent(new CustomEvent('ctrl-alt-tube-ask')); }));
await up();
check('   the Channel settings panel shows 1.25× during a boost, so it can\'t be saved by mistake', panelSpeed === 1.25, panelSpeed);

// 11. The next video
b = await down(); await go(SHORT); a = await now(); c = await up();
check('11. moving to another video while holding: it starts at 1.25×, not the boost', b.rate === 2 && a.rate === 1.25 && c.rate === 1.25, [b, a, c]);

// 13. A channel with its own speed and boost
await set({ channels: await opt.evaluate((B) => CAT.saveForChannel(S.channels, B, 'Blender', { speed: 1.75, speedboostspeed: 3 }), BLENDER) });
await go(LONG); a = await now(); b = await down(); c = await up();
check('13. a channel\'s own speed and boost speed', a.rate === 1.75 && b.rate === 3 && c.rate === 1.75, [a, b, c]);
await set({ channels: await opt.evaluate((B) => CAT.saveForChannel(S.channels, B, 'Blender', { speedboost: false }), BLENDER) });
b = await down(); await up();
check('   and a channel can switch the boost off', b.rate === 1.75, b);
await go(SHORT); b = await down(); c = await up();
check('   which still works on other channels', b.rate === 2 && c.rate === 1.25, [b, c]);
await set({ channels: {} });

// 20. Nothing was saved by any of it
const after = await stored();
check('20. the boost never saved anything: speed, channels, settings', JSON.stringify({ ...after, channels: {}, speedboost: false, speedboostspeed: 2, speedboostkey: 'KeyG' }) === JSON.stringify({ ...JSON.parse(before), channels: {} }) && after.speed === 1.25);
check('   YouTube\'s own remembered speed was never the boost', await page.evaluate(() => !/"data":"?(2|3)"?/.test(JSON.stringify({ ...localStorage, ...sessionStorage }).match(/yt-player-playback-rate[^}]*/)?.[0] || '')));

// The pop-up player and an embedded video
await open(LONG);
const popupP = new Promise((r) => browser.once('targetcreated', r));
await page.evaluate(() => document.querySelector('.cat-panel [data-id="pop-up-player"]').click());
const pop = await Promise.race([popupP.then((t) => t.page()), wait(8000)]);
const boostIn = async (p, f) => {
  for (let i = 0; i < 60 && !(await f.evaluate(() => document.querySelector('#movie_player:not(.ad-showing) video')?.readyState >= 3).catch(() => false)); i++) await wait(500);
  await wait(2000);
  await f.evaluate(() => { const m = document.querySelector('#movie_player'); m.playVideo(); m.focus(); }); await wait(500);
  const rate = () => f.evaluate(() => Math.round(document.querySelector('#movie_player video').playbackRate * 100) / 100);
  const r0 = await rate(); await p.keyboard.down('KeyG'); await wait(300); const r1 = await rate(); await p.keyboard.up('KeyG'); await wait(300);
  return [r0, r1, await rate()];
};
let r = pop && await boostIn(pop, pop);
check('the pop-up player', !!r && r[1] === 2 && r[2] === r[0], r);
await pop?.close();
const srv = createServer((q, res) => { res.setHeader('content-type', 'text/html'); res.end(`<iframe width=800 height=450 allow="autoplay" src="https://www.youtube.com/embed/${LONG}?autoplay=1&mute=1"></iframe>`); }).listen(0);
const emb = await browser.newPage();
await emb.goto(`http://localhost:${srv.address().port}/`); await wait(6000);
await emb.mouse.click(300, 200);
r = await boostIn(emb, emb.frames().find((x) => x.url().includes('/embed/')));
check('an embedded video', r[1] === 2 && r[2] === r[0], r);
await emb.close(); srv.close(); await page.bringToFront();

// A live stream keeps its speed
let live = false;
await page.goto('https://www.youtube.com/results?search_query=live+news&sp=EgJAAQ%3D%3D', { waitUntil: 'domcontentloaded' }); await wait(5000);
const liveId = await page.evaluate(() => document.querySelector('ytd-video-renderer a[href*="watch?v="]')?.href.match(/v=([\w-]{11})/)[1]);
await page.goto('https://www.youtube.com/watch?v=' + liveId, { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 180 && !live; i++) { await wait(500); live = await page.evaluate(() => { const p = document.querySelector('#movie_player'); return !!p?.getVideoData?.().isLive && !p.classList.contains('ad-showing') && p.querySelector('video').readyState >= 2; }).catch(() => false); }
if (live) { await wait(2500); await calm(); b = await down(); await up(); check('a live stream keeps its speed', b.rate === 1 && !b.says.startsWith('Boost'), b); } else console.log('--   no live stream to test on');

check('22. extension pages made no requests of their own', !away.length, away);
check('no errors', !errors.length, errors);
console.log(failed ? `${failed} failed` : 'All passed');
await browser.close();
process.exit(failed ? 1 : 0);
