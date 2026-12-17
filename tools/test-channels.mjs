// Checks the settings saved for single channels: first the rules, then on live YouTube.
// Same setup as test.mjs.   node tools/test-channels.mjs [screenshot folder]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(join(process.env.PUPPETEER_DIR || join(root, 'node_modules'), 'x.js'));
const puppeteer = require('puppeteer');
const shots = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== '' && !ok ? '  -> ' + JSON.stringify(info) : ''}`); };

const BLENDER = 'UCSMOQeBJ2RAnuFungnQOxLg', JAWED = 'UC4QobU6STFB0P71PMvOGN5A';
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
  const saved = () => opt.evaluate(async () => (await chrome.storage.local.get('settings')).settings.channels);
  const channel = (id, set) => ({ [id]: { name: id === BLENDER ? 'Blender' : 'jawed', set } });
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, n + '.png') }); };

  // ---- the rules
  const rules = await opt.evaluate((id) => {
    const c = (channels) => JSON.stringify(CAT.clean({ channels }).channels);
    const D = CAT.DEFAULTS;
    const old = { ...D, speed: 2 };
    delete old.channels;
    const mine = { ...D, channels: { [id]: { name: 'X', set: { speed: 1.5 } } } };
    return Object.entries({
      'malformed entries are dropped': [null, [], 'x', 5, { [id]: null }, { [id]: { set: [1] } }, { [id]: { set: { speed: 'fast' } } }, { nonsense: { set: { speed: 2 } } }, JSON.parse('{"__proto__":{"set":{"speed":2}}}')].every((x) => c(x) === '{}'),
      'good values survive beside bad ones': c({ [id]: { name: 5, set: { speed: '99', volume: {}, hidecomments: true, nothing: 1 } } }) === JSON.stringify({ [id]: { name: '', set: { hidecomments: true, speed: 16 } } }),
      'global options can\'t be saved for a channel': c({ [id]: { set: { theme: 'off', customscript: 'x', blockedchannels: 'x', preventShorts: true } } }) === '{}',
      'a value equal to the global one stays': c({ [id]: { name: '', set: { speed: D.speed } } }) === JSON.stringify({ [id]: { name: '', set: { speed: D.speed } } }),
      'an older backup keeps the saved channels': (() => { const r = CAT.importBackup({ app: 'CTRL-ALT-TUBE', settings: old }, mine); return r.speed === 2 && r.channels[id].set.speed === 1.5; })(),
      'a new backup brings its channels': CAT.importBackup(JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: mine })), D).channels[id].set.speed === 1.5,
      'an Enhancer backup still works': CAT.importBackup({ settings: { speedvariation: 0.1, speed: 1.25 } }, mine).channels[id].set.speed === 1.5,
      'removing the last value removes the channel': JSON.stringify(CAT.saveForChannel(mine.channels, id, 'X', { speed: undefined })) === '{}',
    }).filter(([, ok]) => !ok).map(([n]) => n);
  }, BLENDER);
  check('storage rules', !rules.length, rules);

  // ---- on YouTube
  const yerr = [];
  const newPage = async () => {
    const p = await browser.newPage();
    p.on('pageerror', (e) => { if (/chrome-extension|ctrl-alt-tube/i.test(e.stack || '')) yerr.push(String(e)); });
    return p;
  };
  const ready = async (p, v) => { // the right video is playing, without an ad
    for (let i = 0; i < 80; i++) {
      await wait(500);
      const ok = await p.evaluate((v) => {
        const m = document.querySelector('#movie_player');
        if (m?.classList.contains('ad-showing')) { document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button-modern')?.click(); return false; }
        return m?.getVideoData?.().video_id === v && m.querySelector('video')?.readyState >= 3;
      }, v).catch(() => false);
      if (ok) { await wait(3500); return; }
    }
    throw new Error('Video never started: ' + v);
  };
  const open = async (p, v, more = '') => { await p.bringToFront(); await p.goto(`https://www.youtube.com/watch?v=${v}${more}`, { waitUntil: 'domcontentloaded' }); await ready(p, v); };
  const go = async (p, v) => { // YouTube's own navigation, without loading the page again
    await p.evaluate((v) => document.querySelector('ytd-app').dispatchEvent(new CustomEvent('yt-navigate', { bubbles: true, composed: true, detail: { endpoint: { commandMetadata: { webCommandMetadata: { url: '/watch?v=' + v, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } }, watchEndpoint: { videoId: v } } } })), v);
    await ready(p, v);
  };
  const st = (p) => p.evaluate(() => {
    const m = document.querySelector('#movie_player'), v = m.querySelector('video'), cat = document.documentElement.getAttribute('cat').split(' ');
    return { rate: v.playbackRate, vol: m.getVolume(), q: m.getPreferredQuality?.(), theater: document.querySelector('ytd-watch-flexy').hasAttribute('theater'),
      auto: document.querySelector('.ytp-autonav-toggle-button')?.getAttribute('aria-checked'), comments: !cat.includes('hidecomments'), related: !cat.includes('hiderelated'), filter: v.style.filter, loaded: window.marker };
  });

  // Inheritance and moving between channels
  await set({ theatermode: false, wideplayer: false, defaultvolume: false, disableautoplay: false, selectquality: false, speed: 1, channels: channel(BLENDER, { speed: 1.5, defaultvolume: true, volume: 60, hidecomments: true, theatermode: true, disableautoplay: true, selectquality: true, qualityvideos: 'small', applyvideofilters: true, filterbrightness: 120 }) });
  const page = await newPage();
  await open(page, B1);
  await page.evaluate(() => { window.marker = 1; });
  const plain = await st(page);
  check('another channel follows the global settings', plain.rate === 1 && plain.vol === 100 && plain.comments && !plain.theater && plain.auto === 'true' && !plain.filter, plain);
  await go(page, A1);
  let s = await st(page);
  check('saved values apply after moving without a reload', s.loaded === 1 && s.rate === 1.5 && s.vol === 60 && !s.comments && s.theater && s.q === 'small' && s.filter.includes('brightness(120%)'), s);
  check('saved autoplay applies', s.auto === 'false', s.auto);
  await page.evaluate(() => { document.querySelector('#movie_player').setPlaybackRate(2); document.querySelector('#movie_player').setVolume(30); });
  await wait(1200);
  s = await st(page);
  check('a change for now holds', s.rate === 2 && s.vol === 30, s);
  check('and is not saved', JSON.stringify(await saved()).includes('"speed":1.5') && (await saved())[BLENDER].set.volume === 60);
  await go(page, A2);
  s = await st(page);
  check('it lasts to the next video of that channel', s.rate === 2 && s.vol === 30, s);
  await go(page, B1);
  await wait(2500);
  s = await st(page);
  check('everything goes back on another channel', s.rate === 1 && s.vol === 100 && s.comments && !s.theater && s.auto === 'true' && s.q === 'auto' && !s.filter, s);
  await page.goBack(); await ready(page, A2);
  s = await st(page);
  check('back button: saved values again', s.rate === 1.5 && s.vol === 60 && s.theater, s);
  await page.goForward(); await ready(page, B1);
  s = await st(page);
  check('forward button: global again', s.rate === 1 && s.vol === 100 && !s.theater, s);

  // Changing things while watching
  await set({ speed: 1.25 });
  await wait(600);
  check('a new global value applies at once when inherited', (await st(page)).rate === 1.25);
  await go(page, A1);
  await set({ speed: 1.75, hiderelated: true });
  await wait(600);
  s = await st(page);
  check('it leaves a saved value alone, and the rest follows', s.rate === 1.5 && !s.related, s);
  await set({ speed: 1, hiderelated: false, volume: 100 });

  // A fresh tab on another channel must not get what YouTube remembered from this one
  const tab = await newPage();
  await open(tab, B1);
  await wait(2500);
  s = await st(tab);
  check('new tab on another channel is clean', s.rate === 1 && !s.theater && s.auto === 'true' && s.comments, s);
  check('nothing is left behind in YouTube\'s storage', await tab.evaluate(() => !localStorage.getItem('ctrl-alt-tube-lent')), await tab.evaluate(() => localStorage.getItem('ctrl-alt-tube-lent')));
  await open(tab, A1);
  s = await st(tab);
  check('opening the channel directly works', s.rate === 1.5 && s.vol === 60 && !s.comments && s.theater, s);
  check('the saved channels never reach YouTube\'s storage', await tab.evaluate((id) => !JSON.stringify({ ...localStorage, ...sessionStorage }).includes('"set"') && !(localStorage.getItem('ctrl-alt-tube') || '').includes(id), BLENDER));
  await open(tab, A1, '&list=UUSMOQeBJ2RAnuFungnQOxLg');
  check('works in a playlist', (await st(tab)).rate === 1.5);
  await tab.close();

  // Reversed: off for the channel, on everywhere else
  await set({ theatermode: true, wideplayer: true, disableautoplay: true, selectquality: true, speed: 1.5, channels: channel(BLENDER, { theatermode: false, disableautoplay: false, speed: 1 }) });
  await page.bringToFront();
  await go(page, B1); await wait(2000);
  s = await st(page);
  check('global on', s.theater && s.auto === 'false' && s.rate === 1.5, s);
  await go(page, A1); await wait(2000);
  s = await st(page);
  check('saved off beats global on, and 1× stays saved', !s.theater && s.auto === 'true' && s.rate === 1, s);
  await go(page, B1); await wait(2000);
  s = await st(page);
  check('global on again', s.theater && s.auto === 'false' && s.rate === 1.5, s);

  // A video opened in a background tab
  await set({ blockautoplay: true, speed: 1, channels: channel(BLENDER, { speed: 1.5, blockautoplay: false }) });
  const back = await newPage();
  await page.bringToFront();
  await back.goto('https://www.youtube.com/watch?v=' + A1, { waitUntil: 'domcontentloaded' });
  await wait(6000);
  await open(back, A1);
  check('background tab gets its channel\'s settings', (await st(back)).rate === 1.5);
  await back.close();

  // ---- the panel
  await set({ channels: {}, defaultvolume: false, controls: await opt.evaluate(() => CAT.DEFAULTS.controls), controlsvisible: true });
  await page.bringToFront();
  await go(page, A1);
  await page.evaluate(() => document.querySelector('#movie_player').setPlaybackRate(1.75));
  await page.mouse.move(600, 400);
  await wait(800);
  const press = async (sel) => { const h = await page.$(sel); await h.evaluate((e) => { const d = e.closest('details'); if (d) d.open = true; e.scrollIntoView({ block: 'center' }); }); await wait(150); await h.click(); await wait(500); };
  const row = (key) => page.evaluate((k) => { const r = document.querySelector(`.cat-channel [data-key="${k}"]`), c = r.lastElementChild; return { tick: r.querySelector('.cat-ch-tick').checked, tag: r.querySelector('.cat-ch-tag').textContent, value: c.type === 'checkbox' ? c.checked : c.value, off: c.disabled }; }, key);
  const tick = (key) => press(`.cat-channel [data-key="${key}"] .cat-ch-tick`);
  const button = '.cat-panel [data-id="channel-settings"]';
  await page.hover('#movie_player'); await page.click(button); await wait(700);
  check('panel names the channel', await page.evaluate(() => document.querySelector('.cat-channel strong')?.textContent) === 'Blender');
  check('panel shows every eligible setting', await page.evaluate(() => document.querySelectorAll('.cat-channel [data-key]').length) === await opt.evaluate(() => CAT.CHANNEL_ITEMS.length));
  let r = await row('speed');
  check('an unsaved setting shows the value in use', !r.tick && r.value === '1.75' && r.tag === 'Just for now' && r.off, r);
  await tick('speed');
  r = await row('speed');
  check('ticking saves the value in use', r.tick && r.tag === 'Saved' && !r.off && (await saved())[BLENDER].set.speed === 1.75 && (await saved())[BLENDER].name === 'Blender', r);
  check('only that value is stored', JSON.stringify((await saved())[BLENDER].set) === '{"speed":1.75}');
  await press('.cat-channel [data-key="speed"] input[type="number"]');
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  const time = await page.evaluate(() => document.querySelector('#movie_player').getCurrentTime());
  await page.keyboard.type('1.5'); await page.keyboard.press('Enter'); await wait(700);
  check('editing applies and saves', (await st(page)).rate === 1.5 && (await saved())[BLENDER].set.speed === 1.5);
  check('typing doesn\'t trigger YouTube\'s shortcuts', Math.abs(await page.evaluate(() => document.querySelector('#movie_player').getCurrentTime()) - time) < 12);
  await tick('volume');
  check('saving a volume switches it on too', (await row('defaultvolume')).value === true && (await saved())[BLENDER].set.defaultvolume === true);
  await tick('hidecomments');
  check('same value as the global one is still saved', (await saved())[BLENDER].set.hidecomments === false && (await row('hidecomments')).tag === 'Saved');
  await press('.cat-channel [data-key="hidecomments"] .switch');
  check('switching it applies at once', !(await st(page)).comments);
  await page.evaluate(() => { document.querySelector('.cat-channel-body').scrollTop = 0; });
  await shot(page, 'channel-panel');
  check('the button lights up', await page.$eval(button, (b) => b.getAttribute('aria-pressed')) === 'true');
  await tick('speed');
  check('unticking goes back to the global value at once', (await st(page)).rate === 1 && !('speed' in (await saved())[BLENDER].set), (await st(page)).rate);
  const before = JSON.stringify(await saved());
  await page.evaluate(() => [...document.querySelectorAll('.cat-channel-foot button')][0].click()); await wait(600);
  check('clearing removes the whole channel', JSON.stringify(await saved()) === '{}' && (await st(page)).comments);
  await page.click('.cat-note button'); await wait(600);
  check('undo brings it back', JSON.stringify(await saved()) === before);
  await go(page, B1);
  check('the panel follows to the next channel', await page.evaluate(() => document.querySelector('.cat-channel strong')?.textContent) === 'jawed' && !(await row('hidecomments')).tick);
  await page.focus('.cat-channel-close'); await page.keyboard.press('Escape'); await wait(200);
  check('Escape closes it', !(await page.$('.cat-channel')));
  // Several ticks in a row must all arrive.
  await page.hover('#movie_player'); await page.click(button); await wait(600);
  await page.evaluate(() => { for (const k of ['hidecomments', 'hiderelated', 'speed', 'cinemamode']) document.querySelector(`.cat-channel [data-key="${k}"] .cat-ch-tick`).click(); });
  await wait(900);
  check('quick changes don\'t overwrite each other', Object.keys((await saved())[JAWED]?.set || {}).length === 4, await saved());
  await page.keyboard.press('Escape');

  // ---- embedded video
  const srv = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<iframe width=800 height=450 allow="autoplay" src="https://www.youtube.com/embed/${A1}?autoplay=1&mute=1"></iframe>`); }).listen(5298);
  await set({ channels: channel(BLENDER, { speed: 1.5 }) });
  const emb = await newPage();
  await emb.goto('http://localhost:5298/');
  await wait(8000);
  const f = emb.frames().find((x) => x.url().includes('/embed/'));
  check('embedded video uses them too', await f.evaluate(() => document.querySelector('#movie_player video').playbackRate) === 1.5);
  srv.close();
  await emb.close();

  // ---- pop-up player
  await set({ speed: 1, channels: channel(BLENDER, { speed: 1.5 }) });
  await open(page, A1);
  const opened = new Promise((r) => browser.once('targetcreated', async (t) => r(await t.page())));
  await page.evaluate(() => document.querySelector('.cat-panel [data-id="pop-up-player"]').click());
  const pop = await Promise.race([opened, wait(8000)]);
  if (pop) await ready(pop, A1);
  check('pop-up player uses them too', !!pop && (await st(pop)).rate === 1.5);
  await pop?.close();

  // ---- options page
  await set({ channels: { ...channel(BLENDER, { speed: 1.5, hidecomments: true }), ...channel(JAWED, { volume: 40, defaultvolume: true }) } });
  await opt.bringToFront();
  const cards = () => opt.evaluate(() => [...document.querySelectorAll('.saved-channel')].map((c) => [c.querySelector('strong').textContent, [...c.querySelectorAll('[data-key]')].filter((r) => r.offsetHeight).map((r) => r.dataset.key).join()]));
  check('options page lists channels and their settings', JSON.stringify(await cards()) === JSON.stringify([['Blender', 'hidecomments,speed'], ['jawed', 'defaultvolume,volume']]), await cards());
  await opt.evaluate(() => document.getElementById('channels').scrollIntoView());
  await wait(400);
  await shot(opt, 'channel-options');
  await opt.evaluate(() => { const i = document.querySelector('.saved-channel [data-key="speed"] input[type="number"]'); i.value = '2'; i.dispatchEvent(new Event('change')); });
  await wait(300);
  check('editing there works', (await saved())[BLENDER].set.speed === 2);
  await opt.evaluate(() => document.querySelector('.saved-channel [data-key="speed"] .cat-ch-tick').click());
  await wait(300);
  check('removing one there works', JSON.stringify((await saved())[BLENDER].set) === '{"hidecomments":true}' && (await cards())[0][1] === 'hidecomments');
  await opt.evaluate(() => document.querySelector('.saved-channel .btn').click());
  check('every setting can be added there', (await cards())[0][1].split(',').length > 2);
  await opt.evaluate(() => document.querySelector('.saved-channel .btn.ghost').click()); await wait(300);
  check('clearing one channel', Object.keys(await saved()).join() === JAWED);
  await opt.evaluate(() => document.querySelector('#forget button').click()); await wait(300);
  check('clearing all channels', JSON.stringify(await saved()) === '{}' && await opt.evaluate(() => document.getElementById('forget').hidden));
  check('no errors', !errors.length && !yerr.length, [errors, yerr]);
} catch (e) { failed++; console.error(e); } finally { await browser.close(); }
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
