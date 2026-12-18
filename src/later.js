// Watch Later on extension pages: the popup, the side panel and the options page all use this one list.
// The rules for what can be saved live in schema.js (laterChange, laterList), so every place behaves the same.
(() => {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const NO_ROOM = "Chrome's storage for CTRL-ALT-TUBE is full, so nothing was changed";

  // Every change reads the stored settings first and waits for the one before it, so none overwrites another
  // made at the same time on YouTube, in the popup or in the side panel.
  let saving = Promise.resolve();
  function editSettings(change) {
    return (saving = saving.catch(() => {}).then(async () => {
      const s = CAT.clean((await chrome.storage.local.get('settings')).settings);
      const changes = change(s);
      if (changes) await chrome.storage.local.set({ settings: { ...s, ...changes } });
    }));
  }
  async function changeLater(id, meta) {
    let r;
    await editSettings((s) => { r = CAT.laterChange(s.later, id, meta); return r.later && { later: r.later }; });
    return r;
  }

  // Drawn icons, because some fonts turn ✕ and ↗ into coloured emoji.
  const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${d}"/>`; return s; };
  const CROSS = 'M7 7l10 10M17 7L7 17', OUT = 'M8 16L16 8M10 8h6v6';
  const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const count = (n) => `${n.toLocaleString()} saved video${n === 1 ? '' : 's'}`;

  // The list. limit: show only the newest few. tools: search, sort and Clear all.
  // compact (the popup): one line per title, no dates, an Open button, and the count left to the page.
  // update(later) draws it again from the stored list, keeping what was typed and where the keyboard is.
  function laterView({ limit = 0, tools = false, compact = false, emptyText = 'Nothing saved yet. Use the Watch Later button in the player to save a video.' } = {}) {
    let later = {}, focusNext = null;
    const root = el('div', { className: 'cat-later' + (tools ? ' tools' : '') + (compact ? ' compact' : '') });
    const search = el('input', { type: 'search', placeholder: 'Search titles and channels', spellcheck: false });
    search.setAttribute('aria-label', 'Search Watch Later');
    const sort = el('select', {}, ...[['newest', 'Newest first'], ['oldest', 'Oldest first'], ['title', 'Title A to Z']].map(([value, textContent]) => el('option', { value, textContent })));
    sort.setAttribute('aria-label', 'Sort Watch Later');
    const total = el('p', { className: 'later-count' });
    total.setAttribute('aria-live', 'polite');
    const list = el('ul', { className: 'later-list' });
    list.setAttribute('aria-label', 'Saved videos');
    const empty = el('p', { className: 'later-empty' });
    const said = el('p', { className: 'later-said', tabIndex: -1 });
    said.setAttribute('role', 'status');
    const clear = el('div', { className: 'later-clear' });

    function tell(text, action, run) {
      said.replaceChildren(el('span', { textContent: text }));
      if (action) {
        const b = el('button', { type: 'button', className: 'btn ghost', textContent: action });
        b.onclick = async () => { said.replaceChildren(); try { await run(); } catch { tell(NO_ROOM); } };
        said.append(b);
      }
    }

    function row(v) {
      const name = v.title || 'Untitled video';
      const link = el('a', { className: 'later-title', href: CAT.watchUrl(v.id), target: '_blank', rel: 'noopener', textContent: name, title: name });
      const meta = el('span', { className: 'later-meta', textContent: compact ? v.channel : [v.channel, 'Saved ' + day(v.added)].filter(Boolean).join(' · ') });
      meta.hidden = !meta.textContent;
      const drop = el('button', { type: 'button', className: 'later-remove', title: 'Remove from Watch Later' });
      drop.append(icon(CROSS));
      drop.setAttribute('aria-label', `Remove ${name} from Watch Later`);
      const li = el('li', {}, el('div', { className: 'later-text' }, link, meta));
      if (compact) {
        const go = el('a', { className: 'later-open', href: link.href, target: '_blank', rel: 'noopener', title: 'Open in a new tab' });
        go.append(icon(OUT));
        go.setAttribute('aria-label', `Open ${name} in a new tab`);
        li.append(go);
      }
      li.append(drop);
      li.dataset.id = v.id;
      drop.onclick = async () => {
        focusNext = (li.nextElementSibling || li.previousElementSibling)?.dataset.id || '';
        let r;
        try { r = await changeLater(v.id, null); } catch { focusNext = null; return tell(NO_ROOM); }
        if (r.done === 'removed') tell(`Removed “${name}”`, 'Undo', () => changeLater(v.id, r.entry));
        if (r.later) later = r.later;
        draw();
      };
      return li;
    }

    function draw() {
      // Drawing again replaces the rows, so the keyboard goes back to the same place on the same video.
      const was = document.activeElement, mine = list.contains(was) && { id: was.closest('li')?.dataset.id, link: was.matches('a') };
      const all = Object.keys(later).length;
      const found = CAT.laterList(later, tools ? search.value : '', tools ? sort.value : 'newest');
      const rows = limit ? found.slice(0, limit) : found;
      list.replaceChildren(...rows.map(row));
      list.hidden = !rows.length;
      total.textContent = tools && search.value.trim() ? `${found.length.toLocaleString()} of ${count(all)}` : count(all);
      empty.hidden = rows.length > 0;
      empty.textContent = all ? 'No saved videos match your search.' : emptyText;
      if (tools) { search.disabled = sort.disabled = !all; drawClear(all, false); }
      if (focusNext !== null) {
        const b = focusNext && list.querySelector(`[data-id="${focusNext}"] .later-remove`);
        (b || said.querySelector('button') || said).focus();
        focusNext = null;
      } else if (mine) {
        list.querySelector(`[data-id="${mine.id}"] ${mine.link ? 'a' : '.later-remove'}`)?.focus();
      }
    }

    // Clear all asks first, in place, so it works in the popup and side panel where Chrome has no confirm box.
    function drawClear(all, asking) {
      clear.hidden = !all;
      if (!asking) {
        if (clear.dataset.asking) return;
        const b = el('button', { type: 'button', className: 'btn ghost', textContent: 'Clear all' });
        b.onclick = () => drawClear(Object.keys(later).length, true);
        return clear.replaceChildren(b);
      }
      clear.dataset.asking = '1';
      const no = el('button', { type: 'button', className: 'btn', textContent: 'Cancel' });
      const yes = el('button', { type: 'button', className: 'btn danger', textContent: `Remove all ${all.toLocaleString()}` });
      const done = () => { delete clear.dataset.asking; drawClear(Object.keys(later).length, false); };
      no.onclick = () => { done(); clear.querySelector('button').focus(); };
      yes.onclick = async () => {
        try { await editSettings(() => ({ later: {} })); tell('Watch Later cleared'); } catch { tell(NO_ROOM); }
        done();
        said.focus();
      };
      clear.replaceChildren(el('span', { textContent: `Remove all ${count(all)} from Watch Later? This can’t be undone.` }), yes, no);
      no.focus();
    }

    let typing = 0;
    search.oninput = () => { cancelAnimationFrame(typing); typing = requestAnimationFrame(draw); };
    sort.onchange = draw;
    if (tools) root.append(el('div', { className: 'later-tools' }, search, sort));
    if (!compact) root.append(total);
    root.append(list, empty, said);
    if (tools) root.append(clear);
    return { el: root, update(next) { later = next || {}; draw(); } };
  }

  Object.assign(CAT, { editSettings, changeLater, laterView });
})();
