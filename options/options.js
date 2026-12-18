const $ = (id) => document.getElementById(id);
// Inside the side panel the page drops its own header, and lays itself out for the width.
if (new URLSearchParams(location.search).has('panel')) document.documentElement.classList.add('in-panel');
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
let S = CAT.DEFAULTS;

let statusTimer;
function say(text) {
  $('status').textContent = text;
  $('status').classList.add('show');
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => $('status').classList.remove('show'), 2200);
}
let saving = 0;
async function save(changes, message = 'Saved') {
  S = CAT.clean({ ...S, ...changes });
  saving++;
  // Watch Later and saved places also change on YouTube, in the popup and in the side panel, so the stored ones are kept unless changed here.
  try { await CAT.editSettings((stored) => { for (const k of ['later', 'places']) if (!(k in changes)) S[k] = stored[k]; return S; }); } finally { saving--; }
  syncParents();
  showChannels();
  if (message) say(message);
}

// ---------------------------------------------------------------- saved channels

const cards = new Map();
function channelCard(id) {
  const name = el('strong'), count = el('span', { className: 'cat-ch-tag' });
  const more = el('button', { type: 'button', className: 'btn', textContent: 'Add settings' });
  const drop = el('button', { type: 'button', className: 'btn ghost', textContent: 'Clear' });
  const editor = CAT.channelEditor((changes) => save({ channels: CAT.saveForChannel(S.channels, id, '', changes) }));
  editor.savedOnly = true;
  more.onclick = () => { editor.savedOnly = !editor.savedOnly; more.textContent = editor.savedOnly ? 'Add settings' : 'Show saved only'; showChannels(); };
  drop.onclick = async () => {
    if (!confirm(`Clear everything saved for ${name.textContent}?`)) return;
    const { [id]: _, ...channels } = S.channels;
    await save({ channels }, 'Channel cleared');
  };
  const box = el('div', { className: 'saved-channel' }, el('div', {}, name, count, more, drop), editor.el);
  return { box, update() {
    const { name: n, set } = S.channels[id];
    name.textContent = n || id;
    name.title = id;
    const c = Object.keys(set).length;
    count.textContent = `${c} saved`;
    editor.update({ saved: set, now: { ...S, ...set }, base: S });
  } };
}
function showChannels() {
  const ids = Object.keys(S.channels).sort((a, b) => S.channels[a].name.localeCompare(S.channels[b].name));
  for (const [id, c] of cards) if (!S.channels[id]) { c.box.remove(); cards.delete(id); }
  ids.forEach((id, n) => {
    if (!cards.has(id)) cards.set(id, channelCard(id));
    const { box, update } = cards.get(id);
    update();
    if ($('saved').children[n] !== box) $('saved').insertBefore(box, $('saved').children[n] || null);
  });
  $('forget').hidden = !ids.length;
}
$('forget').firstElementChild.onclick = async () => {
  const n = Object.keys(S.channels).length;
  if (confirm(`Clear everything saved for ${n === 1 ? 'your 1 channel' : `all ${n} channels`}? This can’t be undone.`)) await save({ channels: {} }, 'Channels cleared');
};


let laterBox = null;
// What each key types on this keyboard, for naming the hold key. Chrome doesn't offer it inside a frame, such as the side panel.
let layout = null;
navigator.keyboard?.getLayoutMap?.().then((m) => { layout = m; if (S[HOLD]) render(); }, () => {});
const HOLD = 'speedboostkey';
function field(i) {
  const id = 'o-' + i.key;
  const text = el('span', {}, i.label);
  if (i.help) text.append(el('small', { textContent: i.help }));
  const label = el('label', { htmlFor: id }, text);
  const row = el('div', { className: 'row' + (i.parent ? ' sub' : '') });
  row.dataset.key = i.key;
  if (i.parent) row.dataset.parent = i.parent;
  if (i.when) row.dataset.when = i.when.join(' ');

  if (i.part) return document.createDocumentFragment(); // drawn in its option's row
  if (CAT.CONTROL_TYPES.includes(i.type)) {
    const c = CAT.control(i, async (v) => { await save({ [i.key]: v }); c.value = S[i.key]; });
    c.el.id = id;
    c.value = S[i.key];
    row.append(label, c.el);
  } else if (i.type === 'preset') {
    const s = el('select', { id }, ...Object.keys(CAT.PALETTES).map((n) => el('option', { value: n, textContent: n })));
    s.value = S[i.key];
    s.onchange = async () => {
      await save({ preset: s.value, theme: 'colors', ...Object.fromEntries(CAT.PALETTE_KEYS.map((k, n) => [k, CAT.PALETTES[s.value][n]])) });
      render();
    };
    row.append(label, s);
  } else if (i.type === 'bar') {
    // One row: the style, then one colour for Solid or two for Gradient. Until you change something, it shows what the palette uses.
    const style = el('select', { id }, el('option', { value: 'solid', textContent: 'Solid' }), el('option', { value: 'gradient', textContent: 'Gradient' }));
    const pick = (key, name) => {
      const c = CAT.control({ type: 'color' }, (v) => keep({ barstyle: CAT.bar(S).style, [key]: v }));
      Object.assign(c.el, { id: 'o-' + key, title: name });
      c.el.setAttribute('aria-label', name);
      return c;
    };
    const solid = pick('barsolid', 'Progress bar colour'), left = pick('barleft', 'Left colour'), right = pick('barright', 'Right colour');
    const back = el('button', { type: 'button', className: 'btn ghost', textContent: 'Match the palette' });
    const show = () => {
      const b = CAT.bar(S);
      style.value = b.style;
      Object.assign(solid, { value: b.solid }); left.value = b.left; right.value = b.right;
      solid.el.hidden = b.style !== 'solid';
      left.el.hidden = right.el.hidden = b.style !== 'gradient';
      back.hidden = !b.custom;
    };
    const keep = async (changes, message) => { await save(changes, message); show(); };
    style.onchange = () => keep({ barstyle: style.value });
    back.onclick = async () => {
      await keep({ barstyle: '', barsolid: '', barleft: CAT.DEFAULTS.barleft, barright: CAT.DEFAULTS.barright }, 'The progress bar follows the palette again');
      style.focus();
    };
    show();
    row.append(label, el('div', { className: 'bar-pick' }, back, style, solid.el, left.el, right.el));
  } else if (i.type === 'later') {
    laterBox = CAT.laterView({ tools: true });
    laterBox.update(S.later);
    row.className += ' block';
    row.append(laterBox.el);
  } else if (i.type === 'list') {
    const t = el('textarea', { id, value: S[i.key], spellcheck: false, rows: 5 });
    t.onchange = async () => { await save({ [i.key]: t.value }); t.value = S[i.key]; };
    const b = el('button', { type: 'button', className: 'btn', textContent: 'Save ' + i.label.toLowerCase() });
    b.onclick = t.onchange;
    row.className += ' block';
    row.append(label, t, el('div', { className: 'buttons' }, b));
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
  } else if (i.type === 'key') {
    // Click, then press the key. A refused key says why and waits for another; Esc or leaving the button keeps the one you had.
    const shown = el('kbd', { className: 'key-now' });
    const pick = el('button', { type: 'button', className: 'btn', id });
    const drop = el('button', { type: 'button', className: 'btn ghost', textContent: 'Clear' });
    const why = el('small', { className: 'key-why', role: 'status' });
    let listening = false;
    const name = (code) => CAT.keyName(code, layout?.get(code));
    const show = (message = '') => {
      shown.textContent = S[i.key] ? name(S[i.key]) : 'None';
      shown.classList.toggle('none', !S[i.key]);
      pick.textContent = listening ? 'Press a key…' : S[i.key] ? 'Change key' : 'Choose key';
      pick.setAttribute('aria-label', listening ? 'Press the key to hold. Escape cancels.' : `${pick.textContent}: ${i.label}`);
      drop.hidden = !S[i.key] || listening;
      why.textContent = message;
    };
    const stop = (message) => { listening = false; show(message); };
    pick.onclick = () => { listening = !listening; show(listening ? 'Press the key you want to hold. Esc cancels.' : ''); };
    pick.onblur = () => { if (listening) stop(); };
    pick.onkeydown = async (e) => {
      if (!listening || e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return stop();
      if (e.repeat || /^(Shift|Control|Alt|Meta|OS)/.test(e.code)) return;
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return show('Use a key on its own, without Ctrl, Alt or Shift.');
      const typed = e.key.length === 1 ? e.key : '';
      const problem = CAT.holdKeyProblem(e.code, typed);
      if (problem) return show(problem + ' Press another key, or Esc to cancel.');
      const before = S[i.key];
      listening = false;
      await save({ [i.key]: e.code }, '');
      show(before && before !== e.code ? `Changed from ${name(before)} to ${name(e.code)}.` : `Hold ${name(e.code)} to boost.`);
    };
    drop.onclick = async () => { await save({ [i.key]: '' }, 'Hold key cleared'); show(); pick.focus(); };
    show();
    row.append(label, el('div', { className: 'key-pick' }, shown, pick, drop, why));
  } else if (i.type === 'places') {
    const n = Object.keys(S.places).length;
    const b = el('button', { type: 'button', className: 'btn', id, textContent: 'Clear all', disabled: !n });
    b.onclick = async () => {
      if (!confirm(`Clear ${n === 1 ? 'your 1 saved position' : `all ${n.toLocaleString('en')} saved positions`}? This can’t be undone.`)) return;
      await save({ places: {} }, 'Saved positions cleared');
      row.replaceWith(field(i));
    };
    text.append(el('small', { textContent: n ? `${n.toLocaleString('en')} saved${n >= CAT.MAX_PLACES ? '. That’s the most it can hold, so clear some to save more' : ''}` : 'None yet' }));
    b.setAttribute('aria-label', 'Clear all saved positions');
    row.append(text, b);
  } else if (i.type === 'controls') {
    const box = el('div', { className: 'checks' });
    const move = el('button', { type: 'button', className: 'btn', textContent: 'Reorder buttons' });
    const ready = () => { move.disabled = S[i.key].length < 2; move.title = move.disabled ? 'Tick at least two buttons first' : ''; };
    move.setAttribute('aria-label', `Reorder buttons: ${i.label}`);
    move.onclick = () => openOrder(i);
    for (const [cid, name] of CAT.CONTROLS) {
      const c = el('input', { type: 'checkbox', value: cid, checked: S[i.key].includes(cid) });
      c.onchange = () => { save({ [i.key]: [...box.querySelectorAll('input:checked')].map((x) => x.value) }); ready(); };
      box.append(el('label', {}, c, name));
    }
    row.className += ' block';
    ready();
    row.append(text, box, el('div', { className: 'buttons' }, move));
  }
  return row;
}

// ---------------------------------------------------------------- the order of the buttons

// One window for both places. It lists only the buttons that are ticked there. The others keep their spot for when they come back.
const NAMES = Object.fromEntries(CAT.CONTROLS);
const ordering = $('reorder'), orderList = $('reorder-list');
let orderOf = null, dragging = null;
const listed = () => [...orderList.children].map((r) => r.dataset.id);
function openOrder(i) {
  orderOf = i;
  $('reorder-title').textContent = i.key === 'controls' ? 'Reorder menu buttons' : 'Reorder pinned buttons';
  $('reorder-note').textContent = 'Drag the handles or use the arrows. '
    + (i.key === 'controls' ? 'This changes only the expanded menu.' : 'This changes only the buttons beside •••. On a narrow player, the ones at the top are kept first.');
  $('reorder-said').textContent = '';
  drawOrder();
  ordering.showModal();
  orderList.scrollTop = 0;
}
function drawOrder() {
  orderList.replaceChildren(...CAT.inOrder(S[orderOf.key], S[orderOf.order]).map((id) => {
    const arrow = (by, char) => {
      const b = el('button', { type: 'button', className: 'btn', textContent: char, title: by < 0 ? 'Move up' : 'Move down' });
      b.setAttribute('aria-label', `Move ${NAMES[id]} ${by < 0 ? 'up' : 'down'}`);
      b.onclick = () => nudge(row, by);
      return b;
    };
    const grip = el('span', { className: 'grip', title: 'Drag to move' });
    grip.setAttribute('aria-hidden', 'true');
    const row = el('li', {}, grip, el('span', { className: 'name', textContent: NAMES[id] }), arrow(-1, '↑'), arrow(1, '↓'));
    row.dataset.id = id;
    return row;
  }));
  markEnds();
}
// The end arrows say they're off but can still hold the focus, so it never jumps away from someone using the keyboard.
function markEnds() {
  for (const r of orderList.children) {
    const [up, down] = r.querySelectorAll('button');
    up.setAttribute('aria-disabled', String(!r.previousElementSibling));
    down.setAttribute('aria-disabled', String(!r.nextElementSibling));
  }
  $('reorder-reset').disabled = !S[orderOf.order].length;
}
// The neighbour moves, never the row itself, which would lose its focus.
function swap(row, by) {
  if (by < 0) row.after(row.previousElementSibling); else row.before(row.nextElementSibling);
}
function nudge(row, by) {
  const there = by < 0 ? row.previousElementSibling : row.nextElementSibling;
  if (!there) return tellOrder(`${NAMES[row.dataset.id]} is already ${by < 0 ? 'first' : 'last'}`);
  swap(row, by);
  row.scrollIntoView({ block: 'nearest' });
  keepOrder(row);
}
const tellOrder = (text) => { $('reorder-said').textContent = text; };
async function keepOrder(row) {
  const ids = listed();
  tellOrder(`${NAMES[row.dataset.id]} is now ${ids.indexOf(row.dataset.id) + 1} of ${ids.length}`);
  const saved = save({ [orderOf.order]: CAT.reorder(S[orderOf.order], ids) }, '');
  markEnds();
  await saved;
}

orderList.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.grip')?.parentNode;
  if (!row || e.button || dragging) return;
  e.preventDefault();
  orderList.setPointerCapture(e.pointerId);
  dragging = { row, y: e.clientY, from: listed(), pointer: e.pointerId };
  row.classList.add('dragging');
  requestAnimationFrame(drag);
});
orderList.addEventListener('pointermove', (e) => { if (dragging?.pointer === e.pointerId) dragging.y = e.clientY; });
// Runs only while something is held, so the list can keep scrolling when the pointer rests near its edge.
function drag() {
  if (!dragging) return;
  const { row, y } = dragging, box = orderList.getBoundingClientRect();
  if (y < box.top + 24) orderList.scrollTop -= 8; else if (y > box.bottom - 24) orderList.scrollTop += 8;
  place(row, y);
  requestAnimationFrame(drag);
}
function place(row, y) {
  const middle = (r) => { const b = r.getBoundingClientRect(); return b.top + b.height / 2; };
  while (row.previousElementSibling && y < middle(row.previousElementSibling)) swap(row, -1);
  while (row.nextElementSibling && y > middle(row.nextElementSibling)) swap(row, 1);
}
function drop(keep) {
  if (!dragging) return;
  const { row, y, from } = dragging;
  if (keep) place(row, y);
  dragging = null;
  row.classList.remove('dragging');
  if (!keep) return drawOrder();
  if (listed().join() !== from.join()) keepOrder(row);
}
orderList.addEventListener('pointerup', (e) => { if (dragging?.pointer === e.pointerId) { dragging.y = e.clientY; drop(true); } });
orderList.addEventListener('pointercancel', () => drop(false));
// Escape puts back what's being dragged first, and only then closes.
ordering.addEventListener('cancel', (e) => { if (dragging) { e.preventDefault(); drop(false); } });
ordering.addEventListener('close', () => { drop(false); document.querySelector(`[data-key="${orderOf.key}"] .buttons button`)?.focus(); });
$('reorder-done').onclick = () => ordering.close();
$('reorder-reset').onclick = async () => {
  if (!confirm(`Put ${orderOf.key === 'controls' ? 'the menu' : 'the pinned'} buttons back in their original order?`)) return;
  const saved = save({ [orderOf.order]: [] }, '');
  drawOrder();
  $('reorder-done').focus();
  tellOrder('Back to the original order');
  await saved;
};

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
  $('nav').replaceChildren(...CAT.SECTIONS.map((s) => el('a', { href: '#' + s.id, textContent: s.title })), el('a', { href: '#channels', textContent: 'Channel settings' }), el('a', { href: '#backup', textContent: 'Backup and shortcuts' }));
  syncParents();
  showChannels();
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
  $('channels').hidden = !['channel settings', 'saved channels', ...Object.values(S.channels).map((c) => c.name.toLowerCase())].some((t) => t.includes(q));
  $('none').hidden = any || !$('channels').hidden;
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
  // Read what's stored now, so the merge includes videos saved anywhere since this page opened.
  const current = CAT.clean((await chrome.storage.local.get('settings')).settings);
  let next;
  try { next = CAT.importBackup(JSON.parse(await f.text()), current); } catch { return say("That file isn't a settings backup"); }
  const added = Object.keys(next.later).length - Object.keys(current.later).length;
  try { await save(next, added ? `Settings imported, with ${added.toLocaleString()} new Watch Later video${added === 1 ? '' : 's'}` : 'Settings imported'); } catch { S = current; say("Chrome's storage is full, so the backup wasn't imported"); }
  render();
};
$('reset').onclick = async () => {
  if (!confirm('Reset every option, including your channel settings, saved positions, Watch Later, block lists, CSS, script and logo? This can’t be undone.')) return;
  await save(CAT.DEFAULTS, 'Options reset');
  render();
};
$('shortcuts').onclick = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });

// Chrome hands settings back with their keys in another order.
const sorted = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

// Keep in step with changes made elsewhere, such as a theme shortcut.
// Our own saves arrive here too, late when they come fast, so look at what's stored now rather than at what the event says.
chrome.storage.onChanged.addListener(async (c) => {
  if (!c.settings) return;
  const { settings } = await chrome.storage.local.get('settings');
  const next = CAT.clean(settings);
  // A change to Watch Later alone redraws only its list, so a search being typed there isn't lost.
  if (laterBox && sorted(next.later) !== sorted(S.later)) { S.later = next.later; laterBox.update(S.later); }
  if (saving || sorted(next) === sorted(S)) return;
  S = next;
  render();
  if (ordering.open) { drop(false); drawOrder(); }
});
chrome.storage.local.get('settings').then(({ settings }) => {
  S = CAT.clean(settings);
  render();
  if (location.hash) $(location.hash.slice(1))?.scrollIntoView();
});
