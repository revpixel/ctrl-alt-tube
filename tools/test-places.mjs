// Checks Remember My Place: first the rules, then on live YouTube.
// YouTube stops sending video to a signed-out test browser after the first minute or so, unless the page was opened at a later
// time. It may even stall after a jump and start over, so these tests record each jump as it happens (`jumps`).
// Same setup as test.mjs.   node tools/test-places.mjs [screenshot folder]
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(join(process.env.PUPPETEER_DIR || join(root, 'node_modules'), 'x.js'));
const puppeteer = require('puppeteer');
const shots = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' && !ok ? '  -> ' + JSON.stringify(info) : ''}`); };

const BLENDER = 'UCSMOQeBJ2RAnuFungnQOxLg';
const A1 = 'aqz-KE-bpKQ', A2 = 'eRsGyueVLvQ', B1 = 'jNQXAC9IVRw';
const browser = await puppeteer.launch({ headless: !process.env.HEADED, enableExtensions: true, pipe: true, executablePath: process.env.CHROME || undefined,
  args: ['--window-size=1600,1000', '--mute-audio', '--lang=en-US', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1600, height: 1000 } });
try {
  const ext = await browser.installExtension(root);
  await wait(1500);
  const opt = await browser.newPage();
  const errors = [];
  opt.on('pageerror', (e) => errors.push(String(e)));
  opt.on('dialog', (d) => d.accept());
  await opt.goto(`chrome-extension://${ext}/options/options.html`);
  await wait(500);
  const set = (o) => opt.evaluate((o) => save(o), o);
  const saved = () => opt.evaluate(async () => (await chrome.storage.local.get('settings')).settings.places);
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, n + '.png') }); };

  // ---- the rules
  const rules = await opt.evaluate((id) => {
    const c = (places) => JSON.stringify(CAT.clean({ places }).places);
    const D = CAT.DEFAULTS;
    const old = { ...D };
    delete old.places;
    const mine = { ...D, places: { [id]: 90, AAAAAAAAAAA: 5 } };
    const inn = (settings) => JSON.stringify(CAT.importBackup(JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings })), mine).places);
    return Object.entries({
      'bad entries are dropped': [null, [], 'x', 5, { [id]: -1 }, { [id]: '90' }, { [id]: null }, { [id]: 1e9 }, { short: 5 }, JSON.parse('{"__proto__":{"x":1}}')].every((x) => c(x) === '{}'),
      'good entries survive beside bad ones': c({ [id]: 90.04, bad: 1 }) === JSON.stringify({ [id]: 90 }),
      'an older backup keeps the saved places': inn(old) === JSON.stringify(mine.places),
      'a backup adds its places to the ones here': inn({ ...D, places: { [id]: 30, BBBBBBBBBBB: 7 } }) === JSON.stringify({ [id]: 30, AAAAAAAAAAA: 5, BBBBBBBBBBB: 7 }),
      'an Enhancer backup still works': CAT.importBackup({ settings: { speedvariation: 0.1 } }, mine).places[id] === 90,
      'places can\'t be saved for a channel': !CAT.CHANNEL_ITEMS.some((i) => /place/.test(i.key)),
    }).filter(([, ok]) => !ok).map(([n]) => n);
  }, A1);
  check('storage rules', !rules.length, rules);
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  check('no permissions beyond the approved ones', JSON.stringify([manifest.permissions, manifest.host_permissions, manifest.optional_permissions]) === JSON.stringify([['storage', 'userScripts', 'sidePanel'], ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*'], undefined]));
  const code = ['src/schema.js', 'src/controls.js', 'src/bridge.js', 'src/main.js', 'src/worker.js', 'options/options.js'].map((f) => readFileSync(join(root, f), 'utf8')).join('\n');
  check('no code that could contact a server', !/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|\bimport\s*\(/.test(code));

  const yerr = [];
  const newPage = async () => {
    const p = await browser.newPage();
    p.on('pageerror', (e) => { if (/chrome-extension|ctrl-alt-tube/i.test(e.stack || '')) yerr.push(String(e)); });
    await record(p);
    return p;
  };
  const record = (p) => p.evaluateOnNewDocument(() => {
    window.jumps = [];
    document.addEventListener('seeking', (e) => { const m = e.target.closest?.('#movie_player'); if (m && !m.classList.contains('ad-showing') && e.target.currentTime > 10) window.jumps.push(Math.round(e.target.currentTime)); }, true);
  });
  const jumps = (p) => p.evaluate(() => window.jumps?.splice(0) || []);
  const once = (list, want) => list.length === 1 && Math.abs(list[0] - want) <= 1;
  const ready = async (p, v) => { // the right video is playing, without an ad
    for (let i = 0; i < 80; i++) {
      await wait(500);
      const ok = await p.evaluate((v) => {
        const m = document.querySelector('#movie_player');
        if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
        return m?.getVideoData?.().video_id === v && (m.querySelector('video')?.readyState >= 3 || window.jumps?.length > 0);
      }, v).catch(() => false);
      if (ok) { await wait(3500); return; }
    }
    throw new Error('Video never started: ' + v);
  };
  const open = async (p, v, more = '') => { await p.bringToFront(); await p.goto(`https://www.youtube.com/watch?v=${v}${more}`, { waitUntil: 'domcontentloaded' }); await ready(p, v); };
  const go = async (p, v, t) => { // YouTube's own navigation, without loading the page again
    await p.evaluate((v, t) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v + (t ? `&t=${t}s` : ''), webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v, ...(t && { startTimeSeconds: t }) } } } })), v, t);
    await ready(p, v);
  };
  const now = (p) => p.evaluate(() => { const m = document.querySelector('#movie_player'), v = m.querySelector('video'), b = m.querySelector('.cat-panel [data-id="remember-place"]'); return { t: v.currentTime, paused: v.paused, on: b?.getAttribute('aria-pressed'), title: b?.title, toast: m.querySelector('.cat-toast')?.textContent, loaded: window.marker }; });
  const seek = async (p, t) => { await p.evaluate((t) => { document.querySelector('#movie_player video').currentTime = t; }, t); await wait(1200); };
  const button = '.cat-panel [data-id="remember-place"]';
  const press = async (p, how) => { await p.evaluate((b, how) => document.querySelector(b).dispatchEvent(new MouseEvent(how ? 'contextmenu' : 'click', { bubbles: true, cancelable: true })), button, how); await wait(500); };
  const near = (t, want) => t >= want - 1 && t < want + 14; // it keeps playing while the test waits

  await set({ controlsvisible: true });
  let page = await newPage();
  await open(page, A1);
  let s = await now(page);
  check('nothing saved to begin with', s.on === 'false' && s.title === 'Remember My Place' && s.t < 15 && JSON.stringify(await saved()) === '{}', s);
  await press(page, true);
  check('clearing with nothing saved just says so', (await now(page)).toast === 'No place saved in this video');
  await seek(page, 40);
  await press(page);
  s = await now(page);
  check('click saves the place', near((await saved())[A1], 40) && /^Place saved at 0:4\d$/.test(s.toast) && s.on === 'true' && /^Saved position: 0:4\d\./.test(s.title), s);
  check('only the video ID and time are stored', Object.keys(await saved()).join() === A1 && typeof (await saved())[A1] === 'number');
  await page.hover('#movie_player'); await wait(300);
  await shot(page, 'place-saved');
  const first = (await saved())[A1];
  await seek(page, 50);
  await wait(3000);
  check('watching on records nothing', (await saved())[A1] === first);

  await open(page, A1);
  let j = await jumps(page);
  check('reload goes back to it, once', once(j, first), [j, first]);
  await page.close();
  page = await newPage();
  await open(page, A1);
  s = await now(page); j = await jumps(page);
  check('so does a new tab, without pausing it', once(j, first) && !s.paused && s.on === 'true', [j, s]);
  await seek(page, 3);
  await wait(4000);
  j = await jumps(page);
  check('seeking by hand afterwards is left alone', !j.length && near((await now(page)).t, 4), j);
  await page.evaluate(() => document.querySelector('#movie_player').setPlaybackQualityRange('small', 'small'));
  await wait(3500);
  j = await jumps(page);
  check('also when the quality changes', !j.length, j);
  await seek(page, 28);
  await press(page);
  s = await now(page);
  check('another click updates it', near((await saved())[A1], 28) && s.toast.startsWith('Place updated to 0:'), s);
  const at = (await saved())[A1];

  // ---- links with their own time
  for (const q of ['&t=60s', '&t=1m', '&start=60', '#t=60']) {
    const tab = await newPage();
    await open(tab, A1, q);
    s = await now(tab);
    check(`a link with ${q} wins`, s.t > 59 && s.t < 100 && s.on === 'true', s.t);
    await tab.close();
  }
  check('and leaves the saved place alone', (await saved())[A1] === at);

  // ---- moving around inside YouTube
  await open(page, B1);
  await page.evaluate(() => { window.marker = 1; });
  await jumps(page);
  check('another video starts as usual', (await now(page)).on === 'false' && (await now(page)).t < 15);
  await go(page, A1);
  s = await now(page);
  j = await jumps(page);
  check('moving to it without a reload', s.loaded === 1 && once(j, at), [j, at]);
  await go(page, A2);
  j = await jumps(page);
  check('then to one without a place', !j.length && (await now(page)).on === 'false', await now(page));
  await page.goBack(); await ready(page, A1);
  j = await jumps(page);
  check('back button', once(j, at), [j, at]);
  await page.goForward(); await ready(page, A2);
  j = await jumps(page);
  check('forward button', !j.length, j);
  await go(page, A1, 60);
  check('a timestamped link inside YouTube wins too', (await now(page)).t > 59 && (await saved())[A1] === at, await now(page));
  await go(page, B1); await jumps(page);
  await open(page, A1, '&list=UUSMOQeBJ2RAnuFungnQOxLg');
  j = await jumps(page);
  check('in a playlist', once(j, at), [j, at]);

  // Away to another page and back to the same video
  await seek(page, 5); await jumps(page);
  await page.evaluate(() => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/results?search_query=big+buck+bunny', webPageType: 'WEB_PAGE_TYPE_SEARCH', rootVe: 4724 } }, searchEndpoint: { query: 'big buck bunny' } } } })));
  await wait(5000);
  check('(on the search page)', await page.evaluate(() => location.pathname) === '/results');
  const mini = await page.evaluate(() => !!document.querySelector('ytd-miniplayer[active]'));
  await go(page, A1);
  s = await now(page);
  check(`opening the same video again after another page${mini ? ' (it kept playing in the mini player)' : ''}`, mini ? true : once(await jumps(page), at), s);

  // Again, but back so fast that the other page never finishes loading and the video hasn't stopped yet
  await jumps(page);
  await page.evaluate((id) => {
    const nav = (url, webPageType, ep) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url, webPageType, rootVe: 3832 } }, ...ep } } }));
    nav('/results?search_query=bunny', 'WEB_PAGE_TYPE_SEARCH', { searchEndpoint: { query: 'bunny' } });
    const iv = setInterval(() => { if (location.pathname !== '/results') return; clearInterval(iv); nav('/watch?v=' + id, 'WEB_PAGE_TYPE_WATCH', { watchEndpoint: { videoId: id } }); }, 20);
  }, A1);
  await wait(3000); await ready(page, A1);
  j = await jumps(page);
  check('and after coming straight back', once(j, at), [j, at]);

  // ---- YouTube's own progress in links, as it appears on partly watched videos when signed in
  await open(page, B1);
  const link = (p, bar) => p.evaluate((id, bar) => {
    document.getElementById('cat-test')?.remove();
    const card = Object.assign(document.createElement('yt-lockup-view-model'), { id: 'cat-test' });
    card.style.cssText = 'position:fixed;left:0;top:60px;z-index:99999;background:#fff';
    const a = Object.assign(document.createElement('a'), { href: `/watch?v=${id}&t=300s`, textContent: 'A test link to a partly watched video' });
    a.style.cssText = 'display:block;padding:20px';
    if (bar) a.append(Object.assign(document.createElement('div'), { className: 'ytThumbnailOverlayProgressBarHostWatchedProgressBar' }));
    card.append(a);
    document.body.append(card);
  }, A1, bar);
  const follow = async (bar) => {
    await link(page, bar);
    const opened = new Promise((r) => browser.once('targetcreated', async (t) => r(await t.page())));
    await page.click('#cat-test a', { button: 'middle' });
    const tab = await Promise.race([opened, wait(8000)]);
    await tab.bringToFront(); await ready(tab, A1);
    const { t } = await now(tab);
    await tab.close(); await page.bringToFront();
    return t;
  };
  let t = await follow(true);
  check("YouTube's own progress doesn't override the saved place (new tab)", near(t, at), t);
  t = await follow(false);
  check('a plain timestamped link in a list still wins', t > 299, t);
  await link(page, true);
  await page.evaluate(() => { const a = document.querySelector('#cat-test a'); a.addEventListener('click', (e) => e.preventDefault()); a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); a.click(); document.getElementById('cat-test').remove(); });
  await go(page, A1, 300);
  j = await jumps(page);
  check("YouTube's own progress doesn't override the saved place (same tab)", j.at(-1) === Math.round(at), [j, at]);

  // ---- starting paused
  await set({ blockautoplay: true, pauseforegroundtab: true });
  const held = await newPage();
  await open(held, A1);
  await wait(1500);
  s = await now(held);
  check('with autoplay blocked it waits, paused, at the place', s.paused && Math.abs(s.t - at) < 1.5, s);
  await held.keyboard.press('k'); await wait(2500);
  s = await now(held);
  check('and starts from there', s.t > at - 1.5, s);
  await set({ stopvideos: true });
  await held.goto('https://www.youtube.com/watch?v=' + A1, { waitUntil: 'domcontentloaded' }); await wait(6000);
  check('fully stopped: it does not start by itself', await held.evaluate(() => document.querySelector('#movie_player').getPlayerState() !== 1));
  await held.keyboard.press('k'); await ready(held, A1);
  j = await jumps(held);
  check('and the place is used once it starts', j.includes(Math.round(at)), j);
  await held.close();
  await set({ pauseforegroundtab: false, stopvideos: false });
  await page.bringToFront();
  const back = await newPage();
  await page.bringToFront();
  await back.goto('https://www.youtube.com/watch?v=' + A1, { waitUntil: 'domcontentloaded' });
  await wait(6000);
  await back.bringToFront(); await wait(4000);
  j = await jumps(back);
  check('background tab', once(j, at), j);
  await back.close();

  // ---- other settings
  await set({ channels: { [BLENDER]: { name: 'Blender', set: { speed: 1.5 } } } });
  await page.bringToFront();
  await jumps(page);
  await open(page, A1);
  s = await jumps(page);
  check('together with channel settings', once(s, at) && await page.evaluate(() => document.querySelector('#movie_player video').playbackRate) === 1.5, s);
  await set({ channels: {} });
  await seek(page, 48);
  const opened = new Promise((r) => browser.once('targetcreated', async (t) => r(await t.page())));
  await page.evaluate(() => document.querySelector('.cat-panel [data-id="pop-up-player"]').click());
  const pop = await Promise.race([opened, wait(8000)]);
  await ready(pop, A1);
  check('the pop-up player carries on from where you are', near((await now(pop)).t, 48), (await now(pop)).t);
  await pop.close();
  await set({ resumeplace: false });
  await open(page, A1);
  s = await now(page);
  check('no jump when that is off, but the button still shows it', s.t < 15 && s.on === 'true', s);
  await set({ rememberplace: false }); await wait(400);
  check('switched off: no button, places kept', !(await page.$(button)) && (await saved())[A1] === at);
  await set({ rememberplace: true, resumeplace: true }); await wait(1500);
  j = await jumps(page);
  check('changing settings never makes a playing video jump', !j.length, j);

  // ---- times that can't be right
  for (const [name, bad] of [['past the end', 99999], ['at the very end', 634]]) {
    await set({ places: { [A1]: bad } });
    await open(page, A1);
    s = await now(page);
    check(`a place ${name} is skipped and kept`, s.t < 15 && (await saved())[A1] === bad, s);
  }

  // ---- clearing, the limit and the options page
  await open(page, A1);
  await press(page, true);
  s = await now(page);
  check('right-click clears it', JSON.stringify(await saved()) === '{}' && s.on === 'false' && s.toast === 'Saved place cleared', s);
  await open(page, A1);
  check('and it starts as usual again', (await now(page)).t < 15);
  await opt.evaluate(() => save({ places: Object.fromEntries(Array.from({ length: CAT.MAX_PLACES }, (_, i) => [String(i).padStart(11, 'x'), i])) })); await wait(600);
  await press(page);
  check('when full, it says so and deletes nothing', (await now(page)).toast.startsWith('No room') && Object.keys(await saved()).length === 5000);
  await set({ places: { [A1]: 90, [B1]: 5 } });
  await opt.reload(); await wait(800);
  const line = () => opt.evaluate(() => { const r = document.querySelector('[data-key="places"]'); return [r.querySelector('small').textContent, r.querySelector('button').disabled]; });
  check('options page counts them', JSON.stringify(await line()) === '["2 saved",false]', await line());
  await opt.bringToFront();
  await opt.evaluate(() => document.querySelector('[data-key="places"]').scrollIntoView({ block: 'center', behavior: 'instant' })); await wait(300);
  await shot(opt, 'place-options');
  await opt.evaluate(() => document.querySelector('[data-key="places"] button').click()); await wait(400);
  check('and clears them all', JSON.stringify(await saved()) === '{}' && JSON.stringify(await line()) === '["None yet",true]', await line());
  check('places never reach YouTube\'s storage', await page.evaluate(() => !(localStorage.getItem('ctrl-alt-tube') || '').includes('"places"')));
  check('no errors', !errors.length && !yerr.length, [errors, yerr]);
} catch (e) { failed++; console.error(e); } finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
