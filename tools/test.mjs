// Loads the extension into a throwaway Chrome for Testing profile and checks it against live YouTube.
// Needs puppeteer. From another repo's copy: set PUPPETEER_DIR to that node_modules folder.
//   node tools/test.mjs [screenshot folder]
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(join(process.env.PUPPETEER_DIR || join(root, 'node_modules'), 'x.js'));
const puppeteer = require('puppeteer');
const shots = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? '  -> ' + JSON.stringify(info) : ''}`); };

const browser = await puppeteer.launch({ headless: !process.env.HEADED, enableExtensions: true, pipe: true, executablePath: process.env.CHROME || undefined,
  args: ['--window-size=1600,1000', '--mute-audio', '--lang=en-US', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1600, height: 1000 } });
try {
  const id = await browser.installExtension(root);
  await wait(1500);
  const opt = await browser.newPage();
  const errors = [];
  opt.on('pageerror', (e) => errors.push(String(e)));
  await opt.goto(`chrome-extension://${id}/options/options.html`);
  await wait(500);
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, n + '.png') }); };
  await shot(opt, 'options');
  check('options page renders every option', await opt.evaluate(() => document.querySelectorAll('.row').length === CAT.ITEMS.filter((i) => !i.part).length && CAT.ITEMS.filter((i) => i.part).every((i) => document.getElementById('o-' + i.key))));
  const set = (o) => opt.evaluate((o) => save(o), o);

  // The real Enhancer backup format
  const enh = { version: '3.0.19', settings: { speedvariation: 0.02, darktheme: true, theme: 'youtube-deep-dark', hideshorts: true, qualityvideos: 'highres', miniplayersize: '1280x720',
    controlbar: { active: false, autohide: false, centered: true, position: 'absolute' }, griditemsperrow: { videos: { apply: true, count: 5 }, shorts: { apply: false, count: 8 } }, videofilters: { blur: 3 }, controls: ['loop', 'bogus'] } };
  const imp = await opt.evaluate((e) => CAT.importBackup(e, CAT.DEFAULTS), enh);
  check('imports an Enhancer backup', imp.gridvideos === 5 && imp.gridshorts === 0 && imp.filterblur === 3 && imp.controls.join() === 'loop' && imp.theme === 'colors');
  check('rejects an unrelated file', await opt.evaluate(() => { try { CAT.importBackup({ a: 1 }, {}); return false; } catch { return true; } }));
  check('options page has no errors', !errors.length, errors);

  const page = await browser.newPage();
  const yerr = [];
  page.on('pageerror', (e) => { if (/ctrl-alt-tube|chrome-extension/i.test(e.stack || '')) yerr.push(String(e)); });
  const vis = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetHeight > 0).length, sel);

  // ---- search
  await page.goto('https://www.youtube.com/results?search_query=lofi+hip+hop', { waitUntil: 'domcontentloaded' });
  await wait(6000);
  if (page.url().includes('consent.')) console.log('NOTE: YouTube showed a consent page; results below are not meaningful');
  await shot(page, 'search');
  check('search has results', (await vis('ytd-search ytd-video-renderer')) > 3);
  check('search: Shorts shelves hidden', (await vis('ytd-search grid-shelf-view-model')) === 0, { inDom: await page.evaluate(() => document.querySelectorAll('ytd-search grid-shelf-view-model').length) });
  check('search: ads hidden', (await vis('ytd-search ytd-ad-slot-renderer')) === 0, { inDom: await page.evaluate(() => document.querySelectorAll('ytd-search ytd-ad-slot-renderer').length) });
  check('sidebar: Shorts hidden', (await vis('a[title="Shorts"]')) === 0);
  check('theme background', (await page.evaluate(() => getComputedStyle(document.querySelector('ytd-app')).backgroundColor)) === 'rgb(7, 10, 20)');
  await set({ removeShortsFromSearch: false });
  await wait(500);
  check('settings apply live (Shorts come back)', (await vis('ytd-search grid-shelf-view-model')) > 0);
  await set({ removeShortsFromSearch: true });
  // YouTube decides which shelves to send, so check the labelling on stand-ins.
  const labels = await page.evaluate(async () => {
    const host = document.querySelector('ytd-search #contents');
    const titles = ['Channels new to you', 'Latest posts from X', 'Latest from X', 'Previously watched', 'For you', 'People also watched', 'From related searches', 'People also search for', 'Explore more', 'Christmas lofi ✨', 'Ordinary shelf'];
    const els = titles.map((t) => { const e = document.createElement('grid-shelf-view-model'); const h = document.createElement('h2'); h.textContent = t; e.append(h); host.append(e); return e; });
    await new Promise((r) => setTimeout(r, 800));
    const out = els.map((e) => [e.getAttribute('cat-kind'), e.offsetHeight > 0]);
    els.forEach((e) => e.remove());
    return out;
  });
  check('search shelves recognised', labels.map((l) => l[0]).join() === 'newchannels,latestposts,latestvideos,watched,foryou,alsowatched,related,alsosearch,exploremore,topic,', labels);
  check('search shelves follow settings', labels.map((l) => +l[1]).join('') === '01100000001', labels.map((l) => +l[1]).join(''));

  // ---- logo
  const logo = () => page.evaluate(() => {
    const a = document.querySelector('ytd-masthead #logo a#logo'), r = a.getBoundingClientRect();
    const part = (p) => { const c = getComputedStyle(a, p); return c.content === 'none' || c.display === 'none' ? 0 : Math.round(parseFloat(c.width)); };
    return { own: a.querySelector('ytd-logo').getBoundingClientRect().width > 0, icon: part('::before'), name: part('::after'), color: getComputedStyle(a, '::after').backgroundColor, w: Math.round(r.width), right: Math.round(r.right), search: Math.round(document.querySelector('ytd-masthead #center').getBoundingClientRect().left) };
  });
  const tryLogo = async (o, name) => { await set(o); await wait(350); if (shots) await page.screenshot({ path: join(shots, `logo-${name}.png`), clip: { x: 0, y: 0, width: 620, height: 56 } }); return logo(); };
  let l = await tryLogo({}, 'default');
  check('logo: ours with the Cyberdyne palette', !l.own && l.icon > 20 && l.name > 100 && l.right <= l.search, l);
  l = await tryLogo({ preset: 'Forest' }, 'other-palette');
  check("logo: YouTube's own with other palettes", l.own && !l.icon && !l.name, l);
  l = await tryLogo({ logo: 'full' }, 'full');
  check('logo: ours can be chosen with any palette', !l.own && l.icon && l.name, l);
  l = await tryLogo({ logo: 'icon', logocolor: 'custom', logocustomcolor: '#ff69b4', logosize: 130 }, 'icon');
  check('logo: icon only', !l.own && l.icon > 30 && !l.name, l);
  l = await tryLogo({ logo: 'text', logotext: '', logosize: 100 }, 'no-text');
  check("logo: YouTube's own until there is text", l.own, l);
  const typed = async (text) => { await opt.bringToFront(); await opt.evaluate((t) => { render(); const i = document.getElementById('o-logotext'); i.value = t; i.dispatchEvent(new Event('change')); }, text); await wait(600); await page.bringToFront(); };
  await typed('LilyTube');
  l = await tryLogo({}, 'text');
  check('logo: my text, in my colour', !l.own && !l.icon && l.name > 60 && l.color === 'rgb(255, 105, 180)', l);
  l = await tryLogo({ logo: 'icontext', logocolor: 'theme' }, 'icontext');
  check('logo: icon and my text', !l.own && l.icon && l.name > 60 && l.color === 'rgb(232, 235, 250)', l);
  await set({ logo: 'image' });
  await opt.evaluate(() => render());
  await (await opt.$('#o-logoimage')).uploadFile(join(root, 'icons', 'icon.svg'));
  await wait(900);
  l = await tryLogo({}, 'image');
  check('logo: my image', !l.own && l.icon === 36 && !l.name, l);
  l = await tryLogo({ logo: 'imagetext' }, 'imagetext');
  check('logo: my image and my text', !l.own && l.icon === 36 && l.name > 60 && l.right <= l.search, l);
  const image = await opt.evaluate(() => S.logoimage);
  l = await tryLogo({ logoimage: '' }, 'imagetext-no-image');
  check('logo: just the text until there is an image', !l.own && !l.icon && l.name > 60, l);
  await set({ logoimage: image });
  await shot(opt, 'options-logo');
  const kept = await opt.evaluate(() => ({ round: JSON.stringify(CAT.importBackup(JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: S })), CAT.DEFAULTS)) === JSON.stringify(S), bad: CAT.clean({ logoimage: '1|data:image/svg+xml;base64,AAAA' }).logoimage + CAT.clean({ logoimage: '1|https://example.com/x.png' }).logoimage, size: S.logoimage.length }));
  check('logo: survives a backup, rejects anything but a finished picture', kept.round && kept.bad === '' && kept.size < 100000, kept);
  check("logo: text and image stay out of YouTube's storage", await page.evaluate(() => !/data:image|LilyTube/.test(localStorage.getItem('ctrl-alt-tube'))));
  l = await tryLogo({ logo: 'hidden' }, 'hidden');
  check('logo: nothing', !l.own && l.w === 0, l);
  await set({ logo: 'auto', logotext: '', logoimage: '', preset: 'Cyberdyne' });
  const clear = [];
  for (const width of [1280, 1000, 820]) { await page.setViewport({ width, height: 900 }); await wait(400); l = await logo(); clear.push(l.search - l.right); }
  check('logo: never under the search box', clear.every((x) => x >= 0), clear);
  await page.setViewport({ width: 720, height: 900 });
  await wait(500);
  l = await logo();
  check('logo: icon alone in a narrow window', l.icon && !l.name && l.right <= l.search, l);
  await page.setViewport({ width: 1600, height: 1000 });
  await Promise.all([page.waitForNavigation({ timeout: 5000 }).catch(() => {}), page.click('ytd-masthead #logo a#logo')]);
  await wait(2500);
  check('logo: still goes to the homepage', new URL(page.url()).pathname === '/', page.url());

  // ---- watch
  await page.goto('https://www.youtube.com/watch?v=aqz-KE-bpKQ', { waitUntil: 'domcontentloaded' });
  await page.bringToFront();
  await wait(9000);
  await shot(page, 'watch');
  const st = () => page.evaluate(() => {
    const p = document.querySelector('#movie_player'), v = p.querySelector('video'), r = p.getBoundingClientRect();
    return { theater: document.querySelector('ytd-watch-flexy').hasAttribute('theater'), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), vw: innerWidth, q: p.getPlaybackQuality(), best: p.getAvailableQualityLevels()[0],
      pref: p.getPreferredQuality?.(), vol: p.getVolume(), rate: v.playbackRate, paused: v.paused, t: v.currentTime, auto: document.querySelector('.ytp-autonav-toggle-button')?.getAttribute('aria-checked'), ad: p.classList.contains('ad-showing') };
  });
  let s = await st();
  console.log('     state', JSON.stringify(s));
  check('theater + expanded player', s.theater && s.w > s.vw - 30 && s.h > 800, [s.w, s.h]);
  check('highest quality requested', s.pref === s.best || s.q === s.best, [s.pref, s.q, s.best]);
  check('autoplay turned off', s.auto === 'false', s.auto);
  check('default volume', s.vol === 100, s.vol);
  check('video is playing', !s.paused && s.t > 0, s.t);

  const center = [800, 450];
  await page.mouse.move(...center);
  await page.keyboard.down('Control');
  for (let i = 0; i < 5; i++) { await page.mouse.wheel({ deltaY: -100 }); await wait(80); }
  await page.keyboard.up('Control');
  s = await st();
  check('Ctrl + wheel speeds up in 0.02 steps', s.rate === 1.1, s.rate);
  const click = async (id) => { await page.mouse.move(center[0] + Math.random() * 40, center[1]); await page.evaluate((i) => document.querySelector(`.cat-panel [data-id="${i}"]`).click(), id); await wait(500); };
  await click('speed');
  check('speed button resets to default', (await st()).rate === 1);

  await page.mouse.move(820, 470);
  const more = await page.$('.cat-more');
  check('••• button is in the player', !!more);
  await more?.click();
  await wait(400);
  await page.mouse.move(830, 480);
  await wait(200);
  const panel = await page.evaluate(() => { const b = document.querySelector('.cat-panel'), r = b.getBoundingClientRect(), c = document.querySelector('.ytp-chrome-bottom').getBoundingClientRect(); return { open: getComputedStyle(b).visibility, n: b.children.length, bottom: r.bottom, controlsTop: c.top, right: r.right }; });
  check('button panel opens above the controls', panel.open === 'visible' && panel.n === await opt.evaluate(() => CAT.DEFAULTS.controls.length) && panel.bottom <= panel.controlsTop + 2, panel);
  await shot(page, 'panel');

  // Buttons pinned beside •••
  check('no pinned buttons to begin with', !(await page.$('.cat-quick')));
  await set({ quickcontrols: ['remember-place', 'flip-vertically'] });
  await wait(600);
  const pinned = () => page.evaluate(() => { const q = document.querySelector('#movie_player .cat-quick'); return q && { ids: [...q.children].filter((b) => b.offsetWidth).map((b) => b.dataset.id).join(), lit: q.querySelector('[data-id="flip-vertically"]')?.getAttribute('aria-pressed'), next: q.nextElementSibling?.classList.contains('cat-more') }; });
  let pins = await pinned();
  check('pinned buttons sit beside •••', pins?.ids === 'flip-vertically,remember-place' && pins.next, pins);
  await page.evaluate(() => document.querySelector('.cat-quick [data-id="flip-vertically"]').click());
  check('and work and light up', (await pinned()).lit === 'true');
  await page.evaluate(() => document.querySelector('.cat-quick [data-id="flip-vertically"]').click());
  await set({ quickcontrols: [] });
  await wait(600);
  check('and go away again', !(await page.$('.cat-quick')));

  await click('flip-horizontally');
  check('flip', (await page.evaluate(() => document.querySelector('#movie_player video').style.scale)).startsWith('-1'));
  await click('flip-horizontally');
  await click('cinema-mode');
  check('cinema mode on', await page.evaluate(() => document.querySelectorAll('.cat-cinema > div').length === 4));
  await shot(page, 'cinema');
  await click('cinema-mode');
  check('cinema mode off', await page.evaluate(() => !document.querySelector('.cat-cinema')));
  await click('loop');
  check('loop', await page.evaluate(() => document.querySelector('#movie_player').getLoopVideo()));
  await click('loop');
  await click('volume-booster');
  await wait(600);
  const t1 = (await st()).t; await wait(1200);
  check('still playing with the volume booster', (await st()).t > t1);
  await click('size');
  await wait(600);
  const small = await st();
  check('size button shrinks the player', small.h < s.h, [s.h, small.h]);
  await click('size');
  await wait(600);
  check('size button expands it again', (await st()).h === s.h, (await st()).h);

  const dl = await page.evaluate(() => new Promise((res) => {
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { HTMLAnchorElement.prototype.click = orig; res(this.download); };
    document.querySelector('.cat-panel [data-id="screenshot"]').click();
    setTimeout(() => res(null), 4000);
  }));
  check('screenshot', /\.png$/.test(dl || ''), dl);

  await page.evaluate(() => scrollTo(0, 900));
  await wait(6000);
  const sort = await page.evaluate(() => [...document.querySelectorAll('ytd-comments yt-sort-filter-sub-menu-renderer tp-yt-paper-listbox a')].map((a) => [a.textContent.trim().slice(0, 20), a.getAttribute('aria-selected') || a.classList.contains('iron-selected')]));
  check('comments sorted by newest', String(sort[1]?.[1]) === 'true', sort);
  check('related Shorts hidden', (await vis('#related ytd-reel-shelf-renderer')) === 0);
  await shot(page, 'comments');

  await set({ miniplayer: true, miniplayersize: '480x270' });
  await page.evaluate(() => scrollTo(0, 1500));
  await wait(1500);
  s = await st();
  check('mini player', s.w === 480 && s.h === 270 && s.top === 68, [s.w, s.h, s.top]);
  await shot(page, 'mini');
  await page.evaluate(() => scrollTo(0, 0));
  await wait(1000);
  check('mini player goes away', (await st()).h > 800);
  await set({ miniplayer: false, controlbaractive: true });
  await wait(900);
  await page.evaluate(() => scrollTo(0, 250));
  await wait(400);
  check('separate bar below the player', (await vis('#below > .cat-bar')) === 1);
  await shot(page, 'bar');
  // The hover bar: hidden away from it, shown near it and over the video, gone again afterwards. All buttons fit on one line.
  const every = await opt.evaluate(() => CAT.CONTROLS.map(([id]) => id));
  const before = await opt.evaluate(() => S.controls);
  for (const controlbarposition of ['absolute', 'fixed']) {
    await set({ controls: every, controlbarposition, controlbarautohide: true });
    await wait(700);
    const b = () => page.evaluate(() => { const e = document.querySelector('.cat-bar'), r = e.getBoundingClientRect(); return { o: +getComputedStyle(e).opacity, y: r.y, h: r.height, x: r.x, w: r.width }; });
    const go = async (x, y) => { await page.mouse.move(x - 5, y); await page.mouse.move(x, y); await wait(350); return (await b()).o; };
    const at = await b();
    const seen = [await go(900, 25), await go(30, at.y + 20), await go(900, 25), await go(800, 300)];
    await wait(2700);
    seen.push((await b()).o);
    await go(at.x + 60, at.y + 20);
    await page.mouse.click(at.x + 24, at.y + 20);
    await page.mouse.click(at.x + 24, at.y + 20);
    seen.push(await go(900, 25));
    check(`hover bar (${controlbarposition}) shows and hides`, seen.join() === '0,1,0,1,0,0', seen);
    check(`all buttons on one line (${controlbarposition})`, at.h < 50, [at.w, at.h]);
  }
  await set({ controls: before, controlbarposition: 'absolute', controlbarautohide: false });
  await set({ controlbaractive: false });

  // ---- pop-up player
  const popupP = new Promise((r) => browser.once('targetcreated', r));
  await page.evaluate(() => scrollTo(0, 0));
  await click('pop-up-player');
  const pop = await Promise.race([popupP.then((t) => t.page()), wait(8000)]);
  if (pop) {
    await wait(8000);
    const r = await pop.evaluate(() => { const b = document.querySelector('#movie_player').getBoundingClientRect(); return [b.left, b.top, Math.round(b.width), Math.round(b.height), innerWidth, innerHeight]; });
    check('pop-up player fills its window', r[0] === 0 && r[1] === 0 && r[2] >= r[4] - 20 && r[3] === r[5], r);
    await shot(pop, 'popup');
    await pop.close();
  } else check('pop-up player opens', false);

  // ---- channel grid, Shorts conversion, playlist, formats, old player
  await set({ gridchannelvideos: 5 });
  await page.goto('https://www.youtube.com/@BlenderOfficial/videos', { waitUntil: 'domcontentloaded' });
  await wait(6000);
  const perRow = await page.evaluate(() => { const t = [...document.querySelectorAll('ytd-rich-item-renderer')].slice(0, 12).map((e) => Math.round(e.getBoundingClientRect().top)); return t.filter((x) => x === t[0]).length; });
  check('five videos per row', perRow === 5, perRow);
  const lefts = await page.evaluate(() => { const r = [...document.querySelectorAll('ytd-rich-item-renderer')].slice(0, 10).map((e) => Math.round(e.getBoundingClientRect().left)); return [r.slice(0, 5), r.slice(5)]; });
  check('grid columns line up', lefts[0].join() === lefts[1].join(), lefts);
  const btn = await page.evaluate(() => { const b = [...document.querySelectorAll('ytd-browse button')].find((x) => x.textContent.trim() === 'Subscribe' && x.offsetWidth); return [getComputedStyle(b).color, getComputedStyle(b).backgroundColor]; });
  const lum = (c) => c.match(/\d+/g).slice(0, 3).reduce((s, x) => s + +x, 0) / 3;
  check('Subscribe button is readable', Math.abs(lum(btn[0]) - lum(btn[1])) > 120, btn);
  await shot(page, 'grid');

  const short = await page.evaluate(async () => (await (await fetch('/@BlenderOfficial/shorts')).text()).match(/\/shorts\/([\w-]{11})/)?.[1]);
  await set({ convertshorts: true });
  await page.goto('https://www.youtube.com/shorts/' + short, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {}); // redirected away mid-load
  await wait(4000);
  check('Shorts open as regular videos', page.url().includes('/watch?v=' + short), page.url());
  await set({ convertshorts: false, preventShorts: true });
  await page.goto('https://www.youtube.com/shorts/' + short, { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {}); // redirected away mid-load
  await wait(4000);
  check('Shorts blocked', new URL(page.url()).pathname === '/', page.url());
  await set({ preventShorts: false, blockwebmformats: true, blockhfrformats: true, blockmodernplayer: true });

  await page.goto('https://www.youtube.com/watch?v=aqz-KE-bpKQ', { waitUntil: 'domcontentloaded' });
  await wait(8000);
  const f = await page.evaluate(() => { const p = document.querySelector('#movie_player'), n = p.getStatsForNerds(); return { codecs: n.codecs, res: n.resolution, modern: p.classList.contains('ytp-delhi-modern') }; });
  check('H.264 at 30 fps', /avc1/.test(f.codecs) && !/@(50|60)/.test(f.res), f);
  check('previous player design', !f.modern, f.modern);
  await shot(page, 'oldplayer');
  await set({ blockwebmformats: false, blockhfrformats: false, blockmodernplayer: false });

  // ---- background tab
  const bgTarget = browser.waitForTarget((t) => t.url().includes('jNQXAC9IVRw'));
  await opt.evaluate(() => chrome.tabs.create({ url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', active: false }));
  const bg = await (await bgTarget).page();
  const state = () => bg.evaluate(() => { const v = document.querySelector('#movie_player video'); return [document.hidden, v.paused, v.currentTime]; });
  await wait(6000);
  const hidden = (await state())[0];
  await bg.bringToFront();
  await wait(4000);
  const b = await state();
  check('background tab waits, even once it is opened', hidden && b[1], b);
  await bg.mouse.click(800, 400);
  await wait(2500);
  check('and plays when clicked', !(await state())[1], await state());

  // ---- the extension is reloaded, as an update does, while YouTube is open
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => { if (/chrome-extension/i.test(e.stack || '')) yerr.push(String(e)); });
  await tab.goto('https://www.youtube.com/watch?v=aqz-KE-bpKQ', { waitUntil: 'domcontentloaded' });
  await wait(8000);
  const ext = new URL(opt.url()).host;
  const list = await browser.newPage();
  await list.goto('chrome://extensions');
  await wait(800);
  await list.evaluate((id) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }).then(() => chrome.developerPrivate.reload(id, { failQuietly: true })), ext);
  await wait(2500);
  await tab.bringToFront();
  const tabs = async () => (await browser.pages()).filter((p) => p.url().includes(ext + '/options')).length;
  const tap = (b) => tab.evaluate(async (b) => { document.querySelector('.cat-note')?.remove(); document.querySelector(`:is(.cat-panel, .cat-quick) [data-id="${b}"]`).click(); await new Promise((r) => setTimeout(r, 500)); return document.querySelector('.cat-note')?.textContent; }, b);
  const notes = [await tap('options'), await tap('remember-place'), await tap('channel-settings')];
  check('an open page says when it needs a refresh', notes.every((n) => /Refresh this page/.test(n || '')) && !(await tab.$('.cat-channel')), notes);
  await shot(tab, 'updated');
  await tab.click('.cat-note button');
  await wait(8000);
  const had = await tabs();
  await tab.evaluate(() => document.querySelector('.cat-panel [data-id="options"]').click());
  await wait(1500);
  check('and works again after it', await tabs() === had + 1, [had, await tabs()]);

  check('no errors from the extension on YouTube', !yerr.length, yerr);
} finally { await browser.close(); }
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
