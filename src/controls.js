// The controls for single options, and the list of options saved for one channel.
// Shared by the options page and the Channel settings panel on YouTube.
(() => {
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  // A switch, list, number or colour for one option. Read and set it through `value`.
  function control(i, change) {
    const e = i.type === 'select' ? el('select', {}, ...i.options.map(([v, t]) => el('option', { value: v, textContent: t })))
      : i.type === 'bool' ? el('input', { type: 'checkbox', className: 'switch' })
        : i.type === 'number' ? el('input', { type: 'number', min: i.min, max: i.max, step: i.step })
          : el('input', { type: 'color' });
    const key = i.type === 'bool' ? 'checked' : 'value';
    const c = { el: e, get value() { return e[key]; }, set value(v) { e[key] = v; } };
    e.onchange = () => change(c.value);
    return c;
  }

  // Every option that can be saved for a channel, in its usual groups. The tick says whether it is saved;
  // an option that isn't shows the value it inherits.
  //   change({ key: value }) saves values, and undefined goes back to the global setting.
  //   update({ saved, now, base }): the channel's saved values, the values in use right now, and the global settings.
  function channelEditor(change) {
    const root = el('div', { className: 'cat-ch' });
    const rows = new Map(), groups = [];
    let state = null;
    for (const g of CAT.SECTIONS.flatMap((s) => s.groups)) {
      const items = g.items.filter((i) => i.channel);
      if (!items.length) continue;
      const count = el('span', { className: 'cat-ch-count' });
      const box = el('details', {}, el('summary', {}, el('span', { textContent: g.title }), count));
      for (const i of items) {
        const tick = el('input', { type: 'checkbox', className: 'cat-ch-tick', title: 'Save for this channel' });
        const tag = el('span', { className: 'cat-ch-tag' });
        const name = i.name || i.label;
        const c = control(i, (v) => { const ok = CAT.cleanValue(i, v); if (ok === undefined) c.value = state.saved[i.key]; else change({ [i.key]: ok }); });
        c.el.setAttribute('aria-label', name);
        tick.setAttribute('aria-label', `Save for this channel: ${name}`);
        tick.onchange = () => {
          if (!tick.checked) return change({ [i.key]: undefined });
          // A volume or quality does nothing while the switch above it is off, so saving one saves that switch as on.
          change({ ...(i.parent && !state.now[i.parent] && { [i.parent]: true }), [i.key]: CAT.cleanValue(i, state.now[i.key]) });
        };
        const row = el('div', { className: 'cat-ch-row' + (i.parent ? ' cat-ch-sub' : '') }, el('label', { title: i.help || '' }, tick, el('span', { textContent: i.label })), tag, c.el);
        row.dataset.key = i.key;
        rows.set(i.key, { i, row, tick, tag, c });
        box.append(row);
      }
      groups.push({ box, count, items });
      root.append(box);
    }

    return {
      el: root,
      savedOnly: false,
      update(next) {
        const first = !state;
        state = next;
        const { saved, now, base } = next;
        for (const { i, row, tick, tag, c } of rows.values()) {
          const own = Object.hasOwn(saved, i.key);
          const lasting = own ? saved[i.key] : base[i.key];
          tick.checked = own;
          if (document.activeElement !== c.el && c.el.getRootNode().activeElement !== c.el) c.value = own ? lasting : now[i.key];
          const parent = i.parent ? now[i.parent] : true;
          const off = parent === false;
          c.el.disabled = !own || off;
          tick.disabled = off && !own && i.type === 'bool';
          row.classList.toggle('cat-ch-own', own);
          row.classList.toggle('cat-ch-off', off);
          const changed = !off && now[i.key] !== lasting;
          tag.textContent = own ? (changed ? 'Saved, changed for now' : 'Saved') : changed ? 'Just for now' : 'Global';
          row.hidden = this.savedOnly && !own;
        }
        for (const { box, count, items } of groups) {
          const n = items.filter((i) => Object.hasOwn(saved, i.key)).length;
          count.textContent = n ? `${n} saved` : '';
          box.hidden = this.savedOnly && !n;
          if (first || this.savedOnly) box.open = n > 0 || (!Object.keys(saved).length && items.some((i) => i.key === 'speed' || i.key === 'volume'));
        }
      },
    };
  }

  Object.assign(CAT, { control, channelEditor, CONTROL_TYPES: ['bool', 'select', 'number', 'color'] });
})();
