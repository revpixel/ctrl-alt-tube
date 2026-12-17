// Checks channel and keyword blocking: first the matching rules, then on live YouTube.
// Same setup as test.mjs.   node tools/test-blocking.mjs [screenshot folder]
import { createRequire } from 'node:module';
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
  args: ['--window-size=1600,1000', '--mute-audio', '--lang=en-US'], defaultViewport: { width: 1600, height: 1000 } });
try {
  const id = await browser.installExtension(root);
  await wait(1500);
  const opt = await browser.newPage();
  const errors = [];
  opt.on('pageerror', (e) => errors.push(String(e)));
  await opt.goto(`chrome-extension://${id}/options/options.html`);
  await wait(500);
  const set = (o) => opt.evaluate((o) => save(o), o);
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, n + '.png') }); };

  // ---- the rules
  const rules = await opt.evaluate(() => {
    const hit = (channels, keywords, title, names = [], ids = []) => !!CAT.blocker({ blocking: true, blockedchannels: channels, blockedkeywords: keywords })?.({ title, names, ids });
    return Object.entries({
      'whole word': hit('', 'cat', 'My CAT is here') && !hit('', 'cat', 'Education category'),
      'next to punctuation': hit('', 'cat', '“Cat”: the movie') && hit('', 'ai', 'AI-generated'),
      'phrase': hit('', 'game of thrones', 'Why Game  of Thrones ended') && !hit('', 'game of thrones', 'Game of the year'),
      'start of a word': hit('', 'spoil*', 'SPOILERS inside') && !hit('', 'spoil*', 'Unspoiled'),
      'symbols are plain text': hit('', 'c++', 'Learn C++ today') && !hit('', 'c++', 'Learn C today') && hit('', '(official)', 'Song (Official) video') && !hit('', '.*', 'Anything'),
      'accents and other alphabets': hit('', 'café', 'Café tour') && hit('', 'новости', 'Новости дня') && hit('', '猫', '可愛い猫の動画') && hit('', '🎄', 'Lofi 🎄 mix'),
      'empty lists block nothing': !hit('', '', 'Anything', ['Anyone']) && !hit(' \n ', '\n*\n', 'Anything'),
      'channel by name': hit('Fake News Daily', '', 'x', ['fake news daily']) && !hit('News', '', 'x', ['Fake News Daily']),
      'channel by handle or link': ['@mkbhd', 'https://www.youtube.com/@MKBHD/videos', 'youtube.com/@mkbhd?x=1'].every((l) => hit(l, '', 'x', [], ['@MKBHD'])) && !hit('@mkbhd', '', 'x', [], ['@mkbhd2']),
      'channel by ID': ['UC0nOQ1R3Z-vRO7K6g-W7Jkg', 'https://www.youtube.com/channel/UC0nOQ1R3Z-vRO7K6g-W7Jkg'].every((l) => hit(l, '', 'x', [], ['UC0nOQ1R3Z-vRO7K6g-W7Jkg'])),
      'saved as name and handle': hit('Marques Brownlee @mkbhd', '', 'x', ['Marques Brownlee']) && hit('Marques Brownlee @mkbhd', '', 'x', [], ['@mkbhd']),
      'off switch': CAT.blocker({ blocking: false, blockedchannels: 'a', blockedkeywords: 'b' }) === null,
      'lists are tidied': CAT.clean({ blockedkeywords: ' a \r\n\n a\nb  c ' }).blockedkeywords === 'a\nb c',
    }).filter(([, ok]) => !ok).map(([n]) => n);
  });
  check('matching rules', !rules.length, rules);

  // ---- options page
  const type = (key, text) => opt.evaluate((k, t) => { const e = document.getElementById('o-' + k); e.value = t; e.closest('.row').querySelector('button').click(); }, key, text);
  await type('blockedkeywords', ' one \n\none\ntwo');
  await wait(300);
  check('options page saves the list', await opt.evaluate(() => S.blockedkeywords === 'one\ntwo' && document.getElementById('o-blockedkeywords').value === 'one\ntwo'));
  await opt.evaluate(() => document.getElementById('blocking').scrollIntoView());
  await wait(300);
  await shot(opt, 'blocking-options');
  await type('blockedkeywords', '');

  // ---- search
  const page = await browser.newPage();
  const yerr = [];
  page.on('pageerror', (e) => { if (/ctrl-alt-tube|chrome-extension/i.test(e.stack || '')) yerr.push(String(e)); });
  const cards = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => ({
    shown: e.offsetHeight > 0, blocked: e.hasAttribute('cat-blocked'),
    title: (e.querySelector('#video-title, .ytLockupMetadataViewModelTitle, h3')?.textContent || '').trim(),
    name: (e.querySelector('ytd-channel-name a, .ytContentMetadataViewModelMetadataText')?.textContent || '').trim(),
  })), sel);
  const results = 'ytd-search ytd-video-renderer';
  await page.goto('https://www.youtube.com/results?search_query=marques+brownlee', { waitUntil: 'domcontentloaded' });
  await wait(6000);
  let c = await cards(results);
  const mine = c.filter((x) => x.name === 'Marques Brownlee').length;
  check('search: nothing hidden to begin with', mine > 2 && !c.some((x) => x.blocked), [mine, c.length]);
  await set({ blockedchannels: '@MKBHD' });
  await wait(600);
  c = await cards(results);
  check('search: channel hidden, the rest stay', c.filter((x) => x.name === 'Marques Brownlee').every((x) => x.blocked && !x.shown) && c.some((x) => x.shown), c.filter((x) => x.shown).length);
  check('search: the channel itself is hidden too', (await cards('ytd-search :is(ytd-channel-renderer, ytd-universal-watch-card-renderer, ytd-shelf-renderer:has(a[href="/@mkbhd"]))')).every((x) => !x.shown), await page.evaluate(() => ['ytd-channel-renderer', 'ytd-universal-watch-card-renderer', 'ytd-shelf-renderer'].map((t) => document.querySelectorAll('ytd-search ' + t).length)));
  await shot(page, 'blocking-search');
  await set({ blocking: false });
  await wait(600);
  check('off switch brings everything back', !(await cards(results)).some((x) => x.blocked));
  await set({ blocking: true, blockedchannels: '', blockedkeywords: 'phone*\nsmartphone*' });
  await wait(600);
  c = await cards(results);
  const bad = (x) => /(^|[^\p{L}\p{N}])(smart)?phone/iu.test(x.title);
  check('search: keyword hides matching titles only', c.some(bad) && c.every((x) => x.blocked === bad(x)), [c.filter(bad).length, c.length]);

  // Loaded with the rules already on: no blocked card may be seen, even for one frame.
  await page.evaluateOnNewDocument(() => {
    window.flashed = new Set();
    const look = () => { for (const e of document.querySelectorAll('ytd-search ytd-video-renderer')) { const t = e.querySelector('#video-title')?.textContent.trim(); if (t && e.offsetHeight && /(^|[^\p{L}\p{N}])(smart)?phone/iu.test(t)) window.flashed.add(t); } requestAnimationFrame(look); };
    look();
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await wait(6000);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await wait(4000);
  c = await cards(results);
  check('search: more results are filtered too, and nothing flashes past', c.filter(bad).length > 0 && c.filter(bad).every((x) => !x.shown) && (await page.evaluate(() => flashed.size)) === 0, [c.length, await page.evaluate(() => [...flashed])]);
  await set({ blockedkeywords: '' });

  // ---- "Block this channel" in the menus
  const openMenu = async (card) => {
    const h = await page.evaluateHandle((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.offsetHeight); e.scrollIntoView({ block: 'center' }); return e.querySelector('ytd-menu-renderer button, button-view-model button'); }, card);
    await wait(500);
    await h.asElement().click();
    await wait(1200);
    return page.evaluate(() => { const e = document.querySelectorAll('.cat-menu-entry'), r = e[0]?.getBoundingClientRect(), m = e[0]?.closest('tp-yt-iron-dropdown').getBoundingClientRect(); return { n: e.length, name: e[0]?.title, inside: !!r && r.height > 20 && r.bottom <= m.bottom + 1 && m.bottom <= innerHeight }; });
  };
  const choose = async () => { await page.click('.cat-menu-entry'); await wait(900); return { note: await page.evaluate(() => document.querySelector('.cat-note')?.textContent), list: await opt.evaluate(() => S.blockedchannels), open: await page.evaluate(() => [...document.querySelectorAll('ytd-popup-container tp-yt-iron-dropdown')].some((e) => e.offsetHeight)) }; };
  await page.bringToFront();
  let m = await openMenu(results);
  check('menu: one entry, inside the menu', m.n === 1 && m.name && m.inside, m);
  await shot(page, 'blocking-menu-search');
  let r = await choose();
  check('menu: blocks the channel by name and handle', r.list.startsWith(m.name) && /(@\S+|UC[\w-]{22})$/.test(r.list) && r.note.includes(m.name) && !r.open, r);
  check('menu: its videos are gone', (await cards(results)).filter((x) => x.name === m.name).every((x) => !x.shown));
  await page.click('.cat-note button');
  await wait(800);
  check('undo', (await opt.evaluate(() => S.blockedchannels)) === '' && (await cards(results)).some((x) => x.name === m.name && x.shown));

  // ---- beside a video
  await page.goto('https://www.youtube.com/watch?v=jNQXAC9IVRw', { waitUntil: 'domcontentloaded' });
  await wait(8000);
  const side = '#related yt-lockup-view-model';
  m = await openMenu(side);
  check('menu beside a video: one entry, inside the menu', m.n === 1 && m.name && m.inside, m);
  await shot(page, 'blocking-menu-watch');
  r = await choose();
  await shot(page, 'blocking-note');
  c = await cards(side);
  check('beside a video: channel hidden', r.list === m.name && c.filter((x) => x.name === m.name).every((x) => !x.shown) && c.some((x) => x.shown), [r.list, c.filter((x) => x.shown).length, c.length]);
  m = await openMenu(side);
  check('menu: still one entry the second time', m.n === 1 && m.name !== r.list, m);
  await page.keyboard.press('Escape');
  await set({ blockmenu: false });
  await wait(400);
  m = await openMenu(side);
  check('menu: no entry when that is off', m.n === 0, m);
  await page.keyboard.press('Escape');
  await set({ blockmenu: true, blockedchannels: '' });

  const all = [...new Set((await cards(side)).filter((x) => x.name && !/^Mix/.test(x.title)).map((x) => x.name))];
  await set({ blockedchannels: all.join('\n') });
  await wait(600);
  c = (await cards(side)).filter((x) => all.includes(x.name) && !/^Mix/.test(x.title));
  check('beside a video: every channel can be blocked', all.length > 5 && c.every((x) => !x.shown), [all.length, c.filter((x) => x.shown)]);
  await set({ blockedchannels: '' });

  // ---- player button
  const press = async () => { await page.evaluate(() => { document.querySelector('.cat-panel [data-id="block-channel"]').click(); }); await wait(900); return [await opt.evaluate(() => S.blockedchannels), await page.evaluate(() => document.querySelector('.cat-note')?.textContent)]; };
  await set({ controls: ['block-channel', 'options'] });
  await wait(900);
  r = await press();
  check('player button blocks the channel being watched', r[0] === 'jawed @jawed', r);
  r = await press();
  check('player button: says so if it is already blocked', r[0] === 'jawed @jawed' && /already/.test(r[1]), r);
  await page.click('.cat-note button');
  await wait(800);
  check('and can unblock it', (await opt.evaluate(() => S.blockedchannels)) === '');

  // ---- homepage grid, channel page, storage
  await set({ blockedkeywords: 'a\nthe\nand\nto\nof\nin', blockedchannels: 'BlenderOfficial\n@BlenderOfficial' });
  await page.goto('https://www.youtube.com/hashtag/music', { waitUntil: 'domcontentloaded' });
  await wait(6000);
  c = await cards('ytd-rich-item-renderer');
  const left = await page.evaluate(() => { const rows = {}; for (const e of document.querySelectorAll('ytd-rich-item-renderer')) { const b = e.getBoundingClientRect(); if (b.height) (rows[Math.round(b.top)] ||= []).push(Math.round(b.left)); } return Object.values(rows).slice(0, 3); });
  check('grid: hidden videos leave no gaps', c.some((x) => x.blocked) && left.length > 1 && left.slice(0, -1).every((x) => x.join() === left[0].join()), [c.filter((x) => x.blocked).length, left]);
  await shot(page, 'blocking-grid');
  await page.goto('https://www.youtube.com/', { waitUntil: 'domcontentloaded' });
  await wait(6000);
  c = (await cards('ytd-rich-item-renderer')).filter((x) => x.title);
  const common = (x) => /(^|[^\p{L}\p{N}])(a|the|and|to|of|in)(?![\p{L}\p{N}])/iu.test(x.title);
  check('homepage: keywords', c.some(common) && c.every((x) => x.blocked === common(x)), [c.filter(common).length, c.length, c.filter((x) => x.blocked !== common(x))]);
  await page.goto('https://www.youtube.com/@BlenderOfficial/videos', { waitUntil: 'domcontentloaded' });
  await wait(6000);
  c = await cards('ytd-browse[page-subtype="channels"] ytd-rich-item-renderer');
  check("a blocked channel's own page still works", c.length > 5 && !c.some((x) => x.blocked), c.length);
  check("lists stay out of YouTube's storage", await page.evaluate(() => !/BlenderOfficial|blockedkeywords/.test(localStorage.getItem('ctrl-alt-tube'))));
  const round = await opt.evaluate(() => JSON.stringify(CAT.importBackup(JSON.parse(JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: S })), CAT.DEFAULTS)) === JSON.stringify(S));
  check('lists survive a backup', round);
  check('no errors from the extension', !errors.length && !yerr.length, [...errors, ...yerr]);
} finally { await browser.close(); }
console.log(failed ? `\n${failed} failed` : '\nAll passed');
process.exit(failed ? 1 : 0);
