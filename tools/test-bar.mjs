// Checks the progress bar's own colours on live YouTube. Usage: node tools/test-bar.mjs [screenshot folder]
// Set PUPPETEER_DIR to a node_modules folder that has puppeteer, or run `npm install` first. CHROME picks the browser.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const puppeteer = createRequire(process.env.PUPPETEER_DIR ? join(process.env.PUPPETEER_DIR, '/') : join(root, '/'))('puppeteer');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || got === undefined ? '' : ' -> ' + JSON.stringify(got)); };

const PLAIN = 'aqz-KE-bpKQ', CHAPTERS = 'kqtD5dpn9C8'; // 10:34 with no chapters, and a long one with 19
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
const shotOpt = async (n) => { if (shots) { await opt.$eval('[data-key="barstyle"]', (r) => { document.documentElement.style.scrollBehavior = 'auto'; r.scrollIntoView({ block: 'center' }); }); await wait(300); await opt.screenshot({ path: join(shots, n + '.png') }); } };

// ---- the options page
const row = () => opt.evaluate(() => {
  const r = document.querySelector('[data-key="barstyle"]'), seen = (k) => !document.getElementById('o-' + k).hidden;
  return { style: r.querySelector('select').value, solid: seen('barsolid') && document.getElementById('o-barsolid').value,
    left: seen('barleft') && document.getElementById('o-barleft').value, right: seen('barright') && document.getElementById('o-barright').value,
    back: !r.querySelector('button').hidden, group: r.closest('fieldset').querySelector('legend').textContent, section: r.closest('section').id };
});
const choose = async (v) => { await opt.$eval('#o-barstyle', (s, v) => { s.value = v; s.dispatchEvent(new Event('change')); }, v); await wait(400); };
const colour = async (k, v) => { await opt.$eval('#o-' + k, (i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); }, v); await wait(400); };
await opt.$eval('#o-barstyle', (s) => s.scrollIntoView({ block: 'center' }));
let r = await row();
check('in Theme and filters, Theme', r.section === 'look' && r.group === 'Theme', r);
check('Cyberdyne starts on its gradient, nothing to reset', r.style === 'gradient' && r.left === '#38bdf8' && r.right === '#a78bfa' && r.solid === false && !r.back, r);
await shotOpt('options-1-cyberdyne');
await choose('solid');
r = await row();
check('Solid shows one colour, the accent to begin with', r.style === 'solid' && r.solid === '#38bdf8' && r.left === false && r.right === false && r.back, r);
await colour('barsolid', '#FF8800');
check('a colour saves at once', (await stored()).barsolid === '#ff8800' && (await stored()).barstyle === 'solid');
await choose('gradient');
await colour('barleft', '#ff0000'); await colour('barright', '#00ff00');
let s = await stored();
check('Gradient shows two, and keeps the solid colour for later', s.barstyle === 'gradient' && s.barleft === '#ff0000' && s.barright === '#00ff00' && s.barsolid === '#ff8800', s);
await shotOpt('options-2-gradient');
await choose('solid');
r = await row();
check('back to Solid finds the colour you had', r.solid === '#ff8800', r);
await choose('gradient');
await opt.$eval('#o-preset', (p) => { p.value = 'Forest'; p.dispatchEvent(new Event('change')); }); await wait(700);
r = await row(); s = await stored();
check('another palette keeps your progress bar', s.preset === 'Forest' && r.style === 'gradient' && r.left === '#ff0000' && r.right === '#00ff00' && r.back, r);
await opt.click('[data-key="barstyle"] button'); await wait(500);
r = await row(); s = await stored();
check('Match the palette goes back to the palette', r.style === 'solid' && r.solid === s.coloraccent && !r.back && s.barstyle === '' && s.barsolid === '' && s.barleft === '#38bdf8', [r, s.coloraccent]);
check('and keeps the keyboard there', await opt.evaluate(() => document.activeElement?.id === 'o-barstyle'));
await opt.$eval('#o-preset', (p) => { p.value = 'Cyberdyne'; p.dispatchEvent(new Event('change')); }); await wait(700);
r = await row();
check('Cyberdyne again gives its gradient again', r.style === 'gradient' && !r.back, r);
const odd = await opt.evaluate(() => {
  const c = CAT.clean({ ...CAT.DEFAULTS, barstyle: 'rainbow', barsolid: 'red;}body{x', barleft: '#12345', barright: '#ABCDEF' });
  const backup = JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: { ...CAT.DEFAULTS, barstyle: 'gradient', barleft: '#112233', barright: '#445566' } }));
  const older = { app: 'CTRL-ALT-TUBE', settings: { speed: 1.5, coloraccent: '#ff0000' } }; // from 1.3, before these options
  return [[c.barstyle, c.barsolid, c.barleft, c.barright], ['barstyle', 'barsolid', 'barleft', 'barright'].every((k) => k in S),
    CAT.importBackup(backup, CAT.DEFAULTS), CAT.importBackup(older, { ...CAT.DEFAULTS, barstyle: 'solid', barsolid: '#00ff00' })].map((x) => x.barstyle !== undefined ? [x.barstyle, x.barsolid, x.barleft, x.speed].join() : String(x));
});
check('bad colours are refused, and backups carry the new options', odd.join(' ') === ',,#38bdf8,#abcdef true gradient,,#112233,1 solid,#00ff00,#38bdf8,1.5', odd);

// ---- on YouTube
const page = await browser.newPage();
page.on('pageerror', (e) => { if (/chrome-extension/.test(e.stack || '')) errors.push(String(e)); });
const ready = async (v) => {
  for (let i = 0; i < 160; i++) {
    const ok = await page.evaluate((v) => {
      const m = document.querySelector('#movie_player');
      if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
      return m?.getVideoData?.().video_id === v && m.querySelector('video')?.readyState >= 3 && m.querySelector('video').currentTime > 0.5;
    }, v).catch(() => false);
    if (ok) { await wait(1500); return; }
    await wait(500);
  }
  throw new Error('Video never started: ' + v);
};
// YouTube sometimes leaves a signed-out test browser on a spinner, so one reload is allowed.
const open = async (v) => { await page.bringToFront(); await page.goto(`https://www.youtube.com/watch?v=${v}`, { waitUntil: 'domcontentloaded' }); try { await ready(v); } catch { await page.reload({ waitUntil: 'domcontentloaded' }); await ready(v); } };
const go = async (v) => { await page.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v); await wait(1500); await ready(v); };
const at = async (f) => { await page.evaluate((f) => { const p = document.querySelector('#movie_player'); p.pauseVideo(); p.seekTo(p.getDuration() * f, true); }, f); await wait(1500); };
// Every played piece of the bar: its colour, and where in the gradient its left edge sits compared with where it is on the bar.
const bar = () => page.evaluate(() => {
  const p = document.querySelector('#movie_player'), b = p.querySelector('.ytp-progress-bar').getBoundingClientRect();
  const played = [...p.querySelectorAll('.ytp-play-progress')].filter((e) => e.getBoundingClientRect().width > 2);
  const end = played.at(-1)?.getBoundingClientRect().right;
  const c = (e) => getComputedStyle(e);
  return { tokens: document.documentElement.getAttribute('cat').split(' ').filter((t) => ['cyberdyne', 'barsolid', 'bargradient'].includes(t)).join(' '),
    image: played[0] && c(played[0]).backgroundImage, colour: played[0] && c(played[0]).backgroundColor, dot: c(p.querySelector('.ytp-scrubber-button')).backgroundColor,
    buffer: c(p.querySelector('.ytp-load-progress')).backgroundColor, pieces: played.length, adShowing: p.classList.contains('ad-showing'),
    // how far through the gradient each piece starts (from YouTube's sizing) against how far along the played part it is
    drift: Math.max(0, ...played.map((e) => { const r = e.getBoundingClientRect(), st = c(e); const size = parseFloat(st.backgroundSize), x = -parseFloat(st.backgroundPositionX) || 0;
      return st.backgroundSize === 'auto' ? (r.left - b.left > 2 ? 1 : 0) : Math.abs(x / size - (r.left - b.left) / (end - b.left)); })) };
});
const shot = async (n) => { if (shots) { const b = await page.$eval('.ytp-progress-bar', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; }); await page.screenshot({ path: join(shots, n + '.png'), clip: { x: Math.max(0, b.x - 10), y: b.y - 30, width: b.width + 20, height: 60 } }); } };
const show = async () => { await page.mouse.move(700, 300); await wait(100); await page.mouse.move(705, 320); await wait(400); };

await open(PLAIN); await at(0.6); await show();
let b = await bar();
check("Cyberdyne: its blue-to-violet gradient, with its dot in the accent colour", b.tokens === 'cyberdyne bargradient' && b.image === 'linear-gradient(90deg, rgb(56, 189, 248), rgb(167, 139, 250))' && b.dot === 'rgb(56, 189, 248)', b);
await shot('bar-1-cyberdyne');
await set({ barstyle: 'solid', barsolid: '#ff8800' }); await show();
b = await bar();
check('Solid: one colour, the dot too, applied straight away', b.tokens === 'cyberdyne barsolid' && b.image === 'none' && b.colour === 'rgb(255, 136, 0)' && b.dot === 'rgb(255, 136, 0)', b);
check('buffered part still shows apart', b.buffer === 'rgba(255, 255, 255, 0.4)', b.buffer);
await shot('bar-2-solid');
await set({ barstyle: 'gradient', barleft: '#ff0000', barright: '#00ff00' }); await show();
b = await bar();
check('Gradient: left colour to right colour, dot in the right one', b.tokens === 'cyberdyne bargradient' && b.image === 'linear-gradient(90deg, rgb(255, 0, 0), rgb(0, 255, 0))' && b.dot === 'rgb(0, 255, 0)', b);
await shot('bar-3-gradient');
await set({ preset: 'Forest', coloraccent: '#228b22' }); await show();
b = await bar();
check('another palette keeps it', b.tokens === 'bargradient' && /255, 0, 0/.test(b.image), b);
await set({ barstyle: '', barsolid: '', barleft: '#38bdf8', barright: '#a78bfa' }); await show();
b = await bar();
check('other palettes: the accent colour, as before', b.tokens === 'barsolid' && b.colour === 'rgb(34, 139, 34)' && b.dot === 'rgb(34, 139, 34)', b);
await set({ theme: 'off' }); await show();
b = await bar();
check("YouTube's own theme leaves YouTube's bar alone", b.tokens === '' && /255, 0, 51/.test(b.image), b);
await set({ theme: 'colors', preset: 'Cyberdyne', coloraccent: '#38bdf8' });

await open(CHAPTERS); await at(0.7); await show();
b = await bar();
check("Cyberdyne's own gradient runs once across the chapters too", b.pieces > 5 && b.drift < 0.02 && /56, 189, 248/.test(b.image), b);
await shot('bar-0-cyberdyne-chapters');
await set({ barstyle: 'gradient', barleft: '#ff0000', barright: '#00ff00' }); await show();
b = await bar();
check('with chapters, one gradient across all of them', b.pieces > 5 && b.drift < 0.02 && b.tokens === 'cyberdyne bargradient', b);
await shot('bar-4-chapters');
for (const w of [1000, 700]) { await page.setViewport({ width: w, height: 800 }); await wait(1500); await show(); b = await bar(); check(`resized to ${w}: still one gradient`, b.drift < 0.02 && /255, 0, 0/.test(b.image), b); }
await page.setViewport({ width: 1400, height: 900 }); await wait(1000);
const theater = () => page.evaluate(() => !!document.querySelector('ytd-watch-flexy[theater]'));
const wasTheater = await theater();
await page.keyboard.press('t'); await wait(1500); await show();
b = await bar();
check(`theater mode ${wasTheater ? 'off' : 'on'}`, await theater() !== wasTheater && b.drift < 0.02 && /255, 0, 0/.test(b.image), b);
await shot('bar-5-theater');
await page.keyboard.press('f'); await wait(2000); await show();
b = await bar();
check('full screen', await page.evaluate(() => !!document.fullscreenElement) && b.drift < 0.02 && /255, 0, 0/.test(b.image), b);
await shot('bar-6-fullscreen');
await page.keyboard.press('f'); await wait(1500);

// seeking, scrubbing and the hover preview
await at(0.2); await show();
const box = await page.$eval('.ytp-progress-bar', (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; });
const t = () => page.evaluate(() => { const p = document.querySelector('#movie_player'); return p.getCurrentTime() / p.getDuration(); });
await page.mouse.move(box.x + box.w * 0.5, box.y); await wait(600);
const tip = await page.evaluate(() => { const e = document.querySelector('.ytp-tooltip'); return e && getComputedStyle(e).display !== 'none' && e.textContent.trim(); });
check('hover preview shows', !!tip, tip);
await page.mouse.click(box.x + box.w * 0.5, box.y); await wait(1200);
check('clicking the bar seeks', Math.abs(await t() - 0.5) < 0.02, await t());
await page.mouse.move(box.x + box.w * 0.3, box.y); await page.mouse.down(); await page.mouse.move(box.x + box.w * 0.55, box.y, { steps: 12 }); await page.mouse.move(box.x + box.w * 0.75, box.y, { steps: 12 }); await page.mouse.up(); await wait(1200);
check('dragging the dot seeks', Math.abs(await t() - 0.75) < 0.02, await t());
await page.keyboard.press('ArrowLeft'); await wait(600); b = await bar();
check('the gradient follows', b.drift < 0.02 && /255, 0, 0/.test(b.image), b);

await go(PLAIN); await ready(PLAIN); await at(0.4); await show();
b = await bar();
check('another video, without reloading', b.tokens === 'cyberdyne bargradient' && /255, 0, 0/.test(b.image), b);
await page.reload({ waitUntil: 'domcontentloaded' }); await ready(PLAIN); await at(0.4); await show();
b = await bar();
check('after reloading the page', b.tokens === 'cyberdyne bargradient' && /255, 0, 0/.test(b.image), b);

check('no errors', !errors.length, errors);
console.log(failed ? `${failed} failed` : 'All passed');
await browser.close();
process.exit(failed ? 1 : 0);
