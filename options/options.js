const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let S = CAT.DEFAULTS;

let statusTimer;
function say(text) {
  $('status').textContent = text;
  $('status').classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => $('status').classList.remove('show'), 2200);
}
async function save(changes, message = 'Saved') {
  S = CAT.clean({ ...S, ...changes });
  await chrome.storage.local.set({ settings: S });
  syncParents();
  say(message);
}

function field(i) {
  const id = 'o-' + i.key;
  const text = el('span', {}, i.label);
  if (i.help) text.append(el('small', { textContent: i.help }));
  const label = el('label', { htmlFor: id }, text);
  const row = el('div', { className: 'row' + (i.parent ? ' sub' : '') });
  row.dataset.key = i.key;
  if (i.parent) row.dataset.parent = i.parent;
  if (i.when) row.dataset.when = i.when.join(' ');

  if (i.type === 'bool') {
    const c = el('input', { type: 'checkbox', className: 'switch', id, checked: S[i.key] });
    c.onchange = () => save({ [i.key]: c.checked });
    row.append(label, c);
  } else if (i.type === 'select' || i.type === 'preset') {
    const options = i.type === 'preset' ? Object.keys(CAT.PALETTES).map((n) => [n, n]) : i.options;
    const s = el('select', { id }, ...options.map(([v, t]) => el('option', { value: v, textContent: t })));
    s.value = S[i.key];
    s.onchange = async () => {
      if (i.type === 'select') return save({ [i.key]: s.value });
      await save({ preset: s.value, theme: 'colors', ...Object.fromEntries(CAT.PALETTE_KEYS.map((k, n) => [k, CAT.PALETTES[s.value][n]])) });
      render();
    };
    row.append(label, s);
  } else if (i.type === 'number') {
    const n = el('input', { type: 'number', id, min: i.min, max: i.max, step: i.step, value: S[i.key] });
    n.onchange = async () => { await save({ [i.key]: n.value }); n.value = S[i.key]; };
    row.append(label, n);
  } else if (i.type === 'color') {
    const c = el('input', { type: 'color', id, value: S[i.key] });
    c.onchange = () => save({ [i.key]: c.value });
    row.append(label, c);
  } else if (i.type === 'code') {
    const t = el('textarea', { id, value: S[i.key], spellcheck: false });
    const b = el('button', { type: 'button', className: 'btn', textContent: 'Save ' + i.label });
    b.onclick = () => save({ [i.key]: t.value });
    row.className += ' block';
    row.append(label, t, el('div', { className: 'buttons' }, b));
  } else if (i.type === 'art') {
    const now = CAT.readArt(S[i.key]);
    const box = el('div', { className: 'art' });
    if (i.from === 'text') {
      const t = el('input', { type: 'text', id, maxLength: 20, value: now?.text || '', placeholder: 'LilyTube', spellcheck: false });
      t.onchange = async () => save({ [i.key]: await drawText(t.value.trim()) });
      box.append(t);
    } else {
      const file = el('input', { type: 'file', id, accept: 'image/*', hidden: true });
      const pick = el('button', { type: 'button', className: 'btn', textContent: now ? 'Change' : 'Choose image' });
      pick.onclick = () => file.click();
      file.onchange = async () => {
        if (!file.files[0]) return;
        let art;
        try { art = await shrinkImage(file.files[0]); } catch { return say("That file isn't an image Chrome can read"); }
        await save({ [i.key]: art });
        row.replaceWith(field(i));
        syncParents();
      };
      if (now) {
        const drop = el('button', { type: 'button', className: 'btn ghost', textContent: 'Remove' });
        drop.onclick = async () => { await save({ [i.key]: '' }); row.replaceWith(field(i)); syncParents(); };
        box.append(el('img', { src: now.url, alt: 'Your logo' }), drop);
      }
      box.append(pick, file);
    }
    row.append(label, box);
  } else if (i.type === 'controls') {
    const box = el('div', { className: 'checks' });
    for (const [cid, name] of CAT.CONTROLS) {
      const c = el('input', { type: 'checkbox', value: cid, checked: S.controls.includes(cid) });
      c.onchange = () => save({ controls: [...box.querySelectorAll('input:checked')].map((x) => x.value) });
      box.append(el('label', {}, c, name));
    }
    row.className += ' block';
    row.append(el('span', { textContent: i.label }), box);
  }
  return row;
}

// Logo art is drawn here once, at three times its size in the header, so YouTube only ever gets a small finished picture.
const toArt = (canvas, text) => `${+(canvas.width / canvas.height).toFixed(3)}|${canvas.toDataURL('image/webp', 0.92)}${text ? '|' + text : ''}`;
async function drawText(text) {
  if (!text) return '';
  const font = '700 60px "Space Grotesk", system-ui, sans-serif';
  await document.fonts.load(font, text);
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d');
  c.font = font;
  canvas.width = Math.ceil(c.measureText(text).width) + 8;
  canvas.height = 84;
  Object.assign(c, { font, textBaseline: 'middle', fillStyle: '#fff' });
  c.fillText(text, 4, 44);
  return toArt(canvas, text);
}
async function shrinkImage(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const w = img.naturalWidth || 300, h = img.naturalHeight || 150;
    const k = Math.min(162 / h, 780 / w, file.type === 'image/svg+xml' ? Infinity : 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    return toArt(canvas);
  } finally { URL.revokeObjectURL(img.src); }
}

// Options that depend on another one are dimmed and disabled while it is off, or set to something they don't apply to.
function syncParents() {
  for (const r of document.querySelectorAll('[data-parent]')) {
    const now = S[r.dataset.parent];
    const off = r.dataset.when ? !r.dataset.when.split(' ').includes(now) : now === false;
    r.classList.toggle('off', off);
    for (const c of r.querySelectorAll('input, select, button')) c.disabled = off;
  }
}

function render() {
  $('sections').replaceChildren(...CAT.SECTIONS.map((s) => el('section', { id: s.id }, el('h2', { textContent: s.title }),
    ...s.groups.map((g) => el('fieldset', {}, el('legend', { textContent: g.title }),
      ...(g.note ? [el('p', { className: 'note', textContent: g.note })] : []), ...g.items.map(field))))));
  $('nav').replaceChildren(...CAT.SECTIONS.map((s) => el('a', { href: '#' + s.id, textContent: s.title })), el('a', { href: '#backup', textContent: 'Backup and shortcuts' }));
  syncParents();
  filter();
  markSection();
}

function filter() {
  const q = $('find').value.trim().toLowerCase();
  let any = false;
  for (const s of $('sections').children) {
    let inSection = false;
    for (const g of s.querySelectorAll('fieldset')) {
      const whole = g.querySelector('legend').textContent.toLowerCase().includes(q) || s.querySelector('h2').textContent.toLowerCase().includes(q);
      let inGroup = false;
      for (const r of g.querySelectorAll('.row')) { r.hidden = !whole && !r.textContent.toLowerCase().includes(q); inGroup ||= !r.hidden; }
      g.hidden = !inGroup;
      inSection ||= inGroup;
    }
    s.hidden = !inSection;
    any ||= inSection;
  }
  $('backup').hidden = !!q;
  $('none').hidden = any;
}
$('find').oninput = filter;

// Mark the section being read in the sidebar.
function markSection() {
  const all = [...document.querySelectorAll('main section')].filter((s) => s.offsetHeight);
  const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const now = atEnd && scrollY > 0 ? all.at(-1) : all.findLast((s) => s.getBoundingClientRect().top < 140) || all[0];
  for (const a of $('nav').children) { if (now && a.hash === '#' + now.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
}
addEventListener('scroll', markSection, { passive: true });

$('export').onclick = () => {
  const a = el('a', { download: 'ctrl-alt-tube-settings.json', href: URL.createObjectURL(new Blob([JSON.stringify({ app: 'CTRL-ALT-TUBE', settings: S }, null, 2)], { type: 'application/json' })) });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  let next;
  try { next = CAT.importBackup(JSON.parse(await f.text()), S); } catch { return say("That file isn't a settings backup"); }
  await save(next, 'Settings imported');
  render();
};
$('reset').onclick = async () => {
  if (!confirm('Reset every option, including your CSS, script and logo? This can’t be undone.')) return;
  await save(CAT.DEFAULTS, 'Options reset');
  render();
};
$('shortcuts').onclick = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });

// Keep in step with changes made elsewhere, such as a theme shortcut.
chrome.storage.onChanged.addListener((c) => {
  if (!c.settings || JSON.stringify(c.settings.newValue) === JSON.stringify(S)) return;
  S = CAT.clean(c.settings.newValue);
  render();
});
chrome.storage.local.get('settings').then(({ settings }) => {
  S = CAT.clean(settings);
  render();
  if (location.hash) $(location.hash.slice(1))?.scrollIntoView();
});
