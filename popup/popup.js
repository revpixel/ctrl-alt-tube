// The toolbar popup: the video in this tab, the newest Watch Later videos, and a way to the side panel.
// It only reads a tab when Chrome lets the extension see its address, which is YouTube alone.
const $ = (id) => document.getElementById(id);
const view = CAT.laterView({ limit: 5, compact: true, emptyText: 'No videos saved yet.' });
$('list').append(view.el);
let S = CAT.clean(), tab = null, now = null, cutOff = false;

const clock = (t) => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
// Each action keeps a short visible label; the full meaning goes to its tooltip and screen readers.
const press = (b, on, text, full) => { b.querySelector('span').textContent = text; b.title = full; b.setAttribute('aria-label', full); b.setAttribute('aria-pressed', String(on)); };

function show() {
  view.update(S.later);
  const n = Object.keys(S.later).length;
  $('count').textContent = n ? n.toLocaleString() : '';
  $('count').setAttribute('aria-label', `${n.toLocaleString()} saved`);
  $('settings').setAttribute('aria-label', S.popupsettingspanel ? 'Settings, in the side panel' : 'Settings, in a new tab');
  $('video').hidden = !now;
  $('no-video').hidden = !cutOff;
  if (!now) return;
  $('v-title').textContent = now.title || 'Untitled video';
  $('v-channel').textContent = now.channel;
  $('v-channel').hidden = !now.channel;
  const saved = Object.hasOwn(S.later, now.id);
  press($('later'), saved, saved ? 'Saved' : 'Save', saved ? 'Saved to Watch Later. Click to remove it' : 'Save to Watch Later');
  const at = Object.hasOwn(S.places, now.id) ? S.places[now.id] : null;
  press($('place'), at !== null, 'Remember', at === null ? 'Remember my place in this video' : `Update my place (saved at ${clock(at)})`);
  $('place').hidden = !S.rememberplace;
  $('v-place').hidden = !S.rememberplace || at === null;
  if (at !== null) $('v-at').textContent = `Place ${clock(at)}`;
  $('forget').setAttribute('aria-label', 'Clear my place');
  // Block or Unblock the channel, judged from the same block list and rule the rest of CTRL-ALT-TUBE uses.
  $('v-block').hidden = !now.owner;
  if (now.owner) {
    const on = CAT.channelBlocked(S.blockedchannels, now.owner);
    $('block').textContent = on ? 'Unblock' : 'Block';
    $('block').setAttribute('aria-label', `${on ? 'Unblock' : 'Block'} ${now.owner.name}`);
    $('block').title = on ? 'Show this channel again' : 'Hide this channel everywhere else on YouTube. This video keeps playing';
  }
  const k = Object.keys(S.channels[now.channelId]?.set || {}).length;
  press($('channel'), k > 0, 'Channel', k ? `Channel settings (${k} saved)` : 'Channel settings');
  $('channel').disabled = !now.channelId;
}

// The buttons run the same commands as the player buttons and shortcuts, in the YouTube tab itself.
async function command(c) {
  try { await chrome.tabs.sendMessage(tab.id, { command: c }); } catch { cutOff = true; now = null; show(); }
}
$('later').onclick = () => command('watch-later');
$('place').onclick = () => command('remember-place');
$('forget').onclick = () => command('forget-place');
$('block').onclick = async () => {
  const block = !CAT.channelBlocked(S.blockedchannels, now.owner);
  let r;
  try { r = await chrome.tabs.sendMessage(tab.id, { request: 'block-channel', id: now.owner.id, block }, { frameId: 0 }); } catch { cutOff = true; now = null; return show(); }
  // The tab moved on to another channel: show what's playing now instead.
  if (r?.done === 'changed') { now = await chrome.tabs.sendMessage(tab.id, { request: 'now-playing' }, { frameId: 0 }).catch(() => null); show(); }
};
$('channel').onclick = async () => { await command('channel-settings'); if (now) window.close(); };
// The gear opens the options page in a tab, or in the side panel if that's chosen. Other ways in are left alone.
$('settings').onclick = () => {
  if (!S.popupsettingspanel) { chrome.runtime.openOptionsPage(); return window.close(); }
  openPanel('settings', () => chrome.runtime.openOptionsPage());
};

// Chrome opens a side panel only straight from a click, so the window is known before anyone clicks.
let windowId = null;
chrome.windows.getCurrent().then((w) => { windowId = w.id; });
// The note for the panel is written alongside, not first, so opening still counts as part of the click.
function openPanel(view, failed) {
  chrome.storage.session.set({ panelview: view });
  chrome.sidePanel.open({ windowId }).then(() => window.close(), failed);
}
$('panel').onclick = () => openPanel('later', () => { $('panel').textContent = "Couldn't open the side panel"; });

chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) { S = CAT.clean(c.settings.newValue); show(); } });
(async () => {
  S = CAT.clean((await chrome.storage.local.get('settings')).settings);
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url?.startsWith('https://www.youtube.com/watch?')) {
    try { now = await chrome.tabs.sendMessage(tab.id, { request: 'now-playing' }, { frameId: 0 }); } catch { cutOff = true; }
  }
  show();
})();
