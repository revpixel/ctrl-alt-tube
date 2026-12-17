// Checks the order of the buttons, and hiding pinned ones from the menu, on live YouTube. Usage: node tools/test-order.mjs [screenshot folder]
// Set PUPPETEER_DIR to a node_modules folder that has puppeteer, or run `npm install` first. CHROME picks the browser.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const puppeteer = createRequire(process.env.PUPPETEER_DIR ? join(process.env.PUPPETEER_DIR, '/') : join(root, '/'))('puppeteer');
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, got) => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name, ok || got === undefined ? '' : ' -> ' + JSON.stringify(got)); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const browser = await puppeteer.launch({ headless: true, enableExtensions: true, pipe: true, ...(process.env.CHROME && { executablePath: process.env.CHROME }),
  args: ['--lang=en-US', '--mute-audio', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1500, height: 950 } });
const id = await browser.installExtension(root);
await wait(1500);
const opt = await browser.newPage();
const errors = [];
opt.on('pageerror', (e) => errors.push(String(e)));
let answer = true;
opt.on('dialog', (d) => (answer ? d.accept() : d.dismiss()));
await opt.goto(`chrome-extension://${id}/options/options.html`);
await wait(500);
const shot = async (p, name) => { if (shots) await p.screenshot({ path: join(shots, name + '.png') }); };
const stored = () => opt.evaluate(async () => CAT.clean((await chrome.storage.local.get('settings')).settings));
const set = (o) => opt.evaluate(async (o) => { await save(o); render(); }, o);
const ALL = await opt.evaluate(() => CAT.CONTROLS.map(([id]) => id));
const NAMES = await opt.evaluate(() => Object.fromEntries(CAT.CONTROLS));

// ---- on the options page
const menuRow = '[data-key="controls"]', pinRow = '[data-key="quickcontrols"]';
const fresh = await stored();
check('nothing changes until you reorder', !fresh.controlsorder.length && !fresh.quickorder.length && fresh.hidepinned === false);
check('layout: boxes, Reorder; boxes, Reorder, toggle', await opt.evaluate(() => {
  const rows = [...document.querySelector('[data-key="controls"]').parentNode.querySelectorAll('.row')];
  return rows.map((r) => r.dataset.key).join() === 'controls,quickcontrols,hidepinned' && rows.slice(0, 2).every((r) => r.lastElementChild.textContent === 'Reorder buttons' && r.lastElementChild.previousElementSibling.matches('.checks'));
}));
check('nothing to reorder while nothing is pinned', await opt.$eval(pinRow + ' .buttons button', (b) => b.disabled));

const list = () => opt.$$eval('#reorder-list li', (l) => l.map((r) => r.dataset.id));
const openIt = async (row) => { await opt.$eval(row + ' .buttons button', (b) => { b.scrollIntoView({ block: 'center' }); }); await opt.click(row + ' .buttons button'); await wait(150); };
const said = () => opt.$eval('#reorder-said', (e) => e.textContent);
await openIt(menuRow);
check('lists the ticked buttons in their current order', same(await list(), fresh.controls), await list());
await shot(opt, 'order-menu');
const arrow = (n, up) => `#reorder-list li:nth-child(${n}) button:nth-of-type(${up ? 1 : 2})`;
await opt.focus(arrow(3, true));
await opt.keyboard.press('Enter');
await opt.keyboard.press('Enter');
await wait(200);
let l = await list();
check('the keyboard moves a button up', l[0] === fresh.controls[2] && same((await stored()).controls, fresh.controls), l.slice(0, 4));
check('and the focus stays on its arrow', await opt.evaluate(() => document.activeElement.getAttribute('aria-label')) === `Move ${NAMES[l[0]]} up`);
check('and it is announced', await said() === `${NAMES[l[0]]} is now 1 of ${l.length}`, await said());
await opt.keyboard.press('Enter');
check('the end is announced, and keeps the focus', /already first/.test(await said()) && await opt.evaluate(() => document.activeElement.matches('#reorder-list li:first-child button')));
// Faster than storage can answer
await opt.evaluate(() => { const b = document.querySelector('#reorder-list li:first-child button:nth-of-type(2)'); for (let i = 0; i < 6; i++) b.click(); });
await wait(600);
check('very fast presses all count', (await list())[6] === l[0] && (await stored()).controlsorder.filter((x) => fresh.controls.includes(x))[6] === l[0], await list());

const grip = async (n) => { const h = await opt.$(`#reorder-list li:nth-child(${n}) .grip`); const b = await h.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
let before = await list();
let [x, y] = await grip(2), [, to] = await grip(6);
await opt.mouse.move(x, y); await opt.mouse.down(); await opt.mouse.move(x, to + 4, { steps: 8 }); await wait(100);
await shot(opt, 'order-drag');
await opt.mouse.up(); await wait(250);
l = await list();
check('dragging moves a button', l[5] === before[1] && l.length === before.length && new Set(l).size === l.length, [before, l]);
check('and saves it', same((await stored()).controlsorder.filter((i) => l.includes(i)), l));
before = l;
[x, y] = await grip(1);
await opt.mouse.move(x, y); await opt.mouse.down(); await opt.mouse.move(x, to, { steps: 4 }); await wait(60); await opt.keyboard.press('Escape'); await wait(60); await opt.mouse.up();
check('Escape puts a dragged button back', same(await list(), before) && await opt.$eval('#reorder', (d) => d.open), await list());
[x, y] = await grip(1);
const edge = await opt.$eval('#reorder-list', (e) => e.getBoundingClientRect().bottom);
await opt.mouse.move(x, y); await opt.mouse.down(); await opt.mouse.move(x, edge - 6, { steps: 4 }); await wait(1500); await opt.mouse.up(); await wait(150);
check('a long list scrolls while dragging', (await list()).at(-1) === before[0], await list());
// A finger
before = await list();
await opt.$eval('#reorder-list', (e) => { e.scrollTop = 0; });
[x, y] = await grip(1); [, to] = await grip(3);
const finger = await opt.touchscreen.touchStart(x, y); for (let k = 1; k < 6; k++) await finger.move(x, y + (to + 4 - y) * k / 5); await wait(80); await finger.end(); await wait(200);
check('and it works by touch', (await list())[2] === before[0], [before.slice(0, 4), (await list()).slice(0, 4)]);
await opt.keyboard.press('Escape'); await wait(100);
check('Escape closes it, back to the button that opened it', await opt.evaluate(() => !document.querySelector('#reorder').open && document.activeElement.closest('[data-key]')?.dataset.key === 'controls'));

// Off and on again
let s = await stored();
const menuOrder = s.controlsorder, victim = (await opt.evaluate(() => CAT.inOrder(S.controls, S.controlsorder)))[4];
const tick = (row, v) => opt.$eval(`${row} input[value="${v}"]`, (c) => c.click());
await tick(menuRow, victim); await wait(150);
await openIt(menuRow);
check('a button that is off is not listed', !(await list()).includes(victim));
await opt.click(arrow(1, false)); await wait(150);
await opt.click('#reorder-done');
await tick(menuRow, victim); await wait(150);
s = await stored();
check('and comes back where it was', s.controlsorder.indexOf(victim) === menuOrder.indexOf(victim) && (await opt.evaluate(() => CAT.inOrder(S.controls, S.controlsorder)))[4] === victim, s.controlsorder);
check('the pinned order was never touched', !s.quickorder.length);

const PINS = ['speed', 'screenshot', 'remember-place', 'channel-settings', 'flip-vertically', 'loop'];
for (const p of PINS) await tick(pinRow, p);
await wait(200);
await openIt(pinRow);
check('pinned buttons have their own list, in the usual order', same(await list(), ALL.filter((i) => PINS.includes(i))), await list());
await shot(opt, 'order-pins');
const keepMenu = (await stored()).controlsorder;
for (let k = (await list()).indexOf('channel-settings') + 1; k > 1; k--) await opt.click(arrow(k, true));
await wait(200);
s = await stored();
check('reordering them leaves the menu alone', (await list())[0] === 'channel-settings' && same(s.controlsorder, keepMenu) && s.quickorder.length === ALL.length, s.quickorder);
answer = false;
await opt.click('#reorder-reset'); await wait(150);
check('resetting asks first', (await stored()).quickorder.length > 0);
answer = true;
await opt.click('#reorder-reset'); await wait(200);
s = await stored();
check('resetting one order keeps the other', !s.quickorder.length && same(s.controlsorder, keepMenu) && same(await list(), ALL.filter((i) => PINS.includes(i))));
check('and the focus goes somewhere sensible', await opt.evaluate(() => document.activeElement.id) === 'reorder-done');
await opt.click('#reorder-done');

// Backups
const pinOrder = ['loop', 'speed', 'remember-place', 'channel-settings', 'screenshot', 'flip-vertically'];
await opt.evaluate((ids) => save({ quickorder: CAT.reorder([], ids), hidepinned: true }), pinOrder);
const full = await stored();
const load = async (settings) => {
  const file = join(mkdtempSync(join(tmpdir(), 'cat-')), 'b.json');
  writeFileSync(file, JSON.stringify({ app: 'CTRL-ALT-TUBE', settings }));
  await (await opt.$('#file')).uploadFile(file);
  await wait(400);
};
const exported = await opt.evaluate(async () => {
  let blob; const was = URL.createObjectURL; URL.createObjectURL = (b) => { blob = b; return was(b); };
  const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = () => {}; document.getElementById('export').click();
  HTMLAnchorElement.prototype.click = c; URL.createObjectURL = was; return JSON.parse(await blob.text());
});
await set({ controlsorder: [], quickorder: [], hidepinned: false });
await load(exported.settings);
s = await stored();
check('a backup brings back both orders and the switch', same([s.controlsorder, s.quickorder, s.hidepinned], [full.controlsorder, full.quickorder, true]));
const { controlsorder, quickorder, hidepinned, ...older } = exported.settings;
await load({ ...older, controls: ['loop', 'stop'] });
s = await stored();
check('an older backup keeps the orders set here', same([s.controls, s.controlsorder, s.quickorder, s.hidepinned], [['loop', 'stop'], full.controlsorder, full.quickorder, true]));
await load({ ...exported.settings, controlsorder: ['options', 'nonsense', 'options', 7, null, '__proto__', 'loop'], quickorder: 'bad' });
s = await stored();
check('a damaged one still gives every button once', s.controlsorder.length === ALL.length && new Set(s.controlsorder).size === ALL.length && s.controlsorder[0] === 'options' && !s.quickorder.length, s.controlsorder);
check('a new button lands next to its usual neighbour', await opt.evaluate((all) => {
  const was = [...all].reverse().filter((i) => i !== 'screenshot'), now = CAT.clean({ quickorder: was }).quickorder;
  return now[now.indexOf('flip-vertically') + 1] === 'screenshot' && now.filter((i) => i !== 'screenshot').join() === was.join();
}, ALL));

// ---- on YouTube
const MENU = ['loop', 'speed', 'screenshot', 'remember-place', 'cinema-mode', 'experiments', 'options'];
const menuWant = ['options', 'screenshot', 'cinema-mode', 'loop', 'experiments', 'remember-place', 'speed'];
const pinWant = ['remember-place', 'flip-vertically', 'loop', 'speed', 'channel-settings', 'screenshot'];
await opt.evaluate((a, b, c) => save({ controls: a, controlsorder: CAT.reorder([], b), quickcontrols: c, quickorder: CAT.reorder([], c), hidepinned: false, wideplayer: false, theatermode: false }), MENU, menuWant, pinWant);
const page = await browser.newPage();
const requests = [];
// Only what our own code asks for itself. YouTube asks for video when one of our buttons tells its player to do something.
page.on('request', (r) => { if (r.initiator()?.stack?.callFrames?.[0]?.url.startsWith('chrome-extension') && !r.url().startsWith('chrome-extension')) requests.push(r.url()); });
page.on('pageerror', (e) => { if (/chrome-extension/.test(e.stack || '')) errors.push(String(e)); });
const ready = async () => { for (let t = 0; t < 60 && !(await page.evaluate(() => document.querySelector('#movie_player video')?.currentTime > 0.5 && !!document.querySelector('.cat-panel, .cat-bar, .cat-quick')).catch(() => false)); t++) await wait(250); await wait(900); };
const see = () => page.evaluate(() => {
  const ids = (q) => [...document.querySelectorAll(q + ' button')].filter((b) => !b.hidden).map((b) => b.dataset.id);
  return { pins: ids('#movie_player .cat-quick'), menu: ids(':is(.cat-panel, .cat-bar)'), more: !!document.querySelector('.cat-more') };
});
await page.goto('https://www.youtube.com/watch?v=aqz-KE-bpKQ', { waitUntil: 'domcontentloaded' });
await ready();
let v = await see();
check('the menu follows its order', same(v.menu, menuWant), v.menu);
check('the pinned buttons follow theirs', same(v.pins, pinWant), v.pins);
check('with the switch off, buttons show in both places', v.menu.includes('loop') && v.pins.includes('loop'));
await opt.evaluate(() => save({ hidepinned: true })); await wait(500);
v = await see();
const left = (pins) => menuWant.filter((i) => !pins.includes(i));
check('switched on, pinned ones leave the menu at once', same(v.menu, left(pinWant)) && v.menu.length === 3, v.menu);
s = await stored();
check('and no choice or order changes', same(s.controls, ALL.filter((i) => MENU.includes(i))) && same(s.quickcontrols, ALL.filter((i) => pinWant.includes(i))) && same(s.controlsorder.filter((i) => MENU.includes(i)), menuWant));
check('a button that is only pinned is not added to the menu', !v.menu.includes('flip-vertically') && !v.menu.includes('channel-settings'));
await page.evaluate(() => document.querySelector('.cat-more').click()); await wait(300);
await shot(page, 'order-hidden');
await page.evaluate(() => document.querySelector('.cat-more').click());

// Clicks, right-clicks, tooltips, lit buttons
const q = (b) => `#movie_player .cat-quick [data-id="${b}"]`;
const at = (b) => page.$eval(q(b), (e) => ({ lit: e.getAttribute('aria-pressed'), title: e.title, label: e.getAttribute('aria-label') }));
await page.evaluate((x) => document.querySelector(x).click(), q('flip-vertically'));
check('a click still works and lights it up', (await at('flip-vertically')).lit === 'true');
await page.evaluate((x) => document.querySelector(x).click(), q('flip-vertically'));
await page.evaluate((x) => document.querySelector(x).click(), q('remember-place')); await wait(500);
let r = await at('remember-place');
check('tooltips still update', r.lit === 'true' && /^Saved position/.test(r.title) && r.title === r.label, r);
await page.evaluate((x) => document.querySelector(x).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), q('remember-place')); await wait(500);
check('right-click still works', (await at('remember-place')).lit === 'false');

// Sizes. Nothing of YouTube's may be covered or pushed out.
const overlap = () => page.evaluate(() => {
  const p = document.querySelector('#movie_player').getBoundingClientRect(), quick = document.querySelector('.cat-quick'), right = document.querySelector('.ytp-right-controls');
  const r = right.getBoundingClientRect(), bad = [];
  if (r.right > p.right + 1 || r.left < p.left) bad.push('right controls outside the player');
  for (const e of document.querySelectorAll('.ytp-left-controls > *, .ytp-fullscreen-grid-expand-button, .ytp-chapter-title')) {
    const b = e.getBoundingClientRect();
    if (b.width && b.height && getComputedStyle(e).visibility !== 'hidden' && quick && b.right > r.left + 1 && b.left < r.right && b.bottom > r.top && b.top < r.bottom) bad.push(e.className);
  }
  const tops = new Set([...right.querySelectorAll('button')].filter((b) => b.offsetWidth).map((b) => Math.round(b.getBoundingClientRect().top + b.getBoundingClientRect().height / 2)));
  if (tops.size > 1) bad.push('wrapped');
  return bad;
});
const width = () => page.$eval('#movie_player', (p) => p.offsetWidth);
const sizes = [];
for (const w of [1500, 1150, 1060, 1020, 760, 600, 1150, 1500]) {
  await page.setViewport({ width: w, height: 950 }); await wait(1500);
  v = await see();
  const bad = await overlap();
  sizes.push([w, await width(), v.pins.length]);
  check(`at ${w} the first ones stay, and the rest are in the menu`, same(v.pins, pinWant.slice(0, v.pins.length)) && same(v.menu, left(v.pins)) && !bad.length, [await width(), v, bad]);
  if (w === 760 || w === 1060) { await page.evaluate(() => { document.querySelector('.cat-more')?.click(); }); await wait(300); await shot(page, 'order-' + w); await page.evaluate(() => { document.querySelector('.cat-more')?.click(); }); }
}
check('narrower players show fewer', new Set(sizes.map((z) => z[2])).size > 1 && sizes[0][2] === sizes.at(-1)[2], sizes);

await page.bringToFront();
await page.evaluate(() => document.querySelector('.ytp-fullscreen-button').click()); await wait(2000);
v = await see();
check('full screen follows the same rules', await page.evaluate(() => !!document.fullscreenElement) && v.pins.length > 0 && same(v.pins, pinWant.slice(0, v.pins.length)) && same(v.menu, left(v.pins)) && !(await overlap()).length, [v, await overlap()]);
await shot(page, 'order-full');
await page.evaluate(() => document.exitFullscreen()); await wait(1500);
v = await see();
check('and leaving it too', same(v.pins, pinWant) && same(v.menu, left(pinWant)), v);

await page.evaluate(() => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=R6MlUcmOul8', webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: 'R6MlUcmOul8' } } } })));
await wait(5000);
v = await see();
check('and moving to another video', page.url().includes('R6MlUcmOul8') && same(v.pins, pinWant) && same(v.menu, left(pinWant)), v);

// A video with chapters. Their title sits in the same bar.
await opt.evaluate((ids) => save({ quickcontrols: ids, quickorder: [] }), ALL);
await page.goto('https://www.youtube.com/watch?v=kqtD5dpn9C8', { waitUntil: 'domcontentloaded' });
// The title can show for a moment before an ad, so wait until the video itself is playing.
const chapterShows = async () => { for (let t = 0; t < 200 && !(await page.evaluate(() => document.querySelector('#movie_player:not(.ad-showing) video')?.currentTime > 1 && document.querySelector('.ytp-chapter-container')?.offsetWidth > 0).catch(() => false)); t++) await wait(500); };
for (const w of [1500, 1150, 900, 760]) {
  await page.setViewport({ width: w, height: 950 }); await chapterShows(); await wait(1700);
  const measure = () => page.evaluate(() => { const t = document.querySelector('.ytp-chapter-title-content'), b = document.querySelector('.ytp-chapter-container'); return { ad: document.querySelector('#movie_player').classList.contains('ad-showing'), title: t.textContent, has: b.offsetWidth, wants: Math.min(document.querySelector('#movie_player').offsetWidth / 4, t.scrollWidth + 52) }; });
  let c = await measure();
  for (let n = 0; c.ad && n < 5; n++) { console.log('     an ad started, measuring again'); await chapterShows(); await wait(1700); c = await measure(); }
  check(`at ${w} a chapter title keeps its room`, c.title && c.has >= c.wants - 2 && !(await overlap()).length, [c, (await see()).pins.length, await overlap()]);
}
await page.setViewport({ width: 1500, height: 950 });
await opt.evaluate((c) => save({ quickcontrols: c, quickorder: CAT.reorder([], c) }), pinWant);
await wait(1500);

// The separate bar, and a menu with nothing left in it
await opt.evaluate(() => save({ controlbaractive: true })); await wait(1000);
v = await see();
check('it works with the separate bar', await page.evaluate(() => !!document.querySelector('#below > .cat-bar')) && same(v.menu, left(v.pins)) && !v.more, v);
await shot(page, 'order-bar');
await page.setViewport({ width: 600, height: 950 }); await wait(1500);
v = await see();
check('there too, what no longer fits comes back', same(v.menu, left(v.pins)) && v.menu.length > 3, v);
await page.setViewport({ width: 1500, height: 950 });
await opt.evaluate(() => save({ controls: ['loop', 'speed'] })); await wait(1500);
check('no empty bar is left behind', await page.evaluate(() => !document.querySelector('.cat-bar')));
await opt.evaluate(() => save({ controlbaractive: false })); await wait(1000);
check('and no ••• that opens nothing', !(await see()).more);
await opt.evaluate(() => save({ hidepinned: false })); await wait(700);
v = await see();
check('switched off, the menu is exactly as chosen', v.more && same(v.menu, ['loop', 'speed']), v);
await opt.evaluate(() => save({ controlsvisible: true, hidepinned: true, controls: ['loop', 'options'] })); await wait(700);
check('it works with the buttons kept open', same((await see()).menu, ['options']) && await page.evaluate(() => !!document.querySelector('.cat-panel.cat-open')));

check('no errors', !errors.length, errors);
check('no network requests of our own', !requests.length, requests);
console.log(failed ? `${failed} failed` : 'All passed');
await browser.close();
process.exit(failed ? 1 : 0);
