// The side panel: Watch Later, and the settings. It opens only when you ask for it.
const $ = (id) => document.getElementById(id);
const view = CAT.laterView({ tools: true });
$('list').append(view.el);
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) view.update(CAT.clean(c.settings.newValue).later); });
chrome.storage.local.get('settings').then(({ settings }) => view.update(CAT.clean(settings).later));

// Two views. Switching keeps each one as it was: the search typed, the list's scroll, the settings' place.
let frame = null;
function show(name) {
  const settings = name === 'settings';
  if (settings && !frame) {
    frame = Object.assign(document.createElement('iframe'), { src: '../options/options.html?panel', title: 'CTRL-ALT-TUBE settings' });
    $('settings-view').append(frame);
  }
  $('later-view').hidden = settings;
  $('settings-view').hidden = !settings;
  document.body.classList.toggle('on-settings', settings);
  $('to-later').setAttribute('aria-current', String(!settings));
  $('to-settings').setAttribute('aria-current', String(settings));
}
$('to-later').onclick = () => show('later');
$('to-settings').onclick = () => show('settings');
// The gear here always stays in the panel.
$('settings').onclick = () => show('settings');

// The popup leaves a note saying which view it opened the panel for. It's read once, then removed.
async function follow() {
  const { panelview } = await chrome.storage.session.get('panelview');
  if (!panelview) return;
  chrome.storage.session.remove('panelview');
  show(panelview === 'settings' ? 'settings' : 'later');
}
chrome.storage.onChanged.addListener((c, area) => { if (area === 'session' && c.panelview?.newValue) follow(); });
show('later');
follow();
