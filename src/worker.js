importScripts('schema.js');

const getSettings = async () => CAT.clean((await chrome.storage.local.get('settings')).settings);
const openOptions = (hash = '') => chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html') + hash });
chrome.action.onClicked.addListener(() => openOptions());

async function runCustomScript(tabId) {
  const { customscript } = await getSettings();
  // chrome.userScripts is missing until "Allow User Scripts" is switched on.
  if (!customscript || !chrome.userScripts?.execute) return openOptions('#advanced');
  await chrome.userScripts.execute({ target: { tabId }, js: [{ code: customscript }], world: 'MAIN' });
}

async function syncAutoScript() {
  if (!chrome.userScripts) return;
  const { executescript, customscript } = await getSettings();
  await chrome.userScripts.unregister();
  if (executescript && customscript) {
    await chrome.userScripts.register([{ id: 'custom', matches: ['https://www.youtube.com/*'], js: [{ code: customscript }], world: 'MAIN', runAt: 'document_idle' }]);
  }
}
const trySync = () => syncAutoScript().catch((e) => console.warn('Custom script not registered:', e.message));
chrome.storage.onChanged.addListener((c) => { if (c.settings) trySync(); });
chrome.runtime.onStartup.addListener(trySync);
chrome.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
  const { settings: old } = await chrome.storage.local.get('settings');
  const settings = CAT.clean(old);
  // 1.1 made Cyberdyne the default theme. Move 1.0 over unless its theme had been changed.
  if (reason === 'update' && previousVersion === '1.0.0' && settings.theme === 'colors' && CAT.PALETTE_KEYS.every((k, i) => settings[k] === CAT.PALETTES.Alpenglow[i])) {
    settings.preset = 'Cyberdyne';
    CAT.PALETTE_KEYS.forEach((k, i) => { settings[k] = CAT.PALETTES.Cyberdyne[i]; });
  }
  // Settings from before a feature existed don't have its button yet. Leave a player without any buttons alone.
  const added = old && settings.controls.length ? [['channels', 'channel-settings'], ['places', 'remember-place']].filter(([k]) => !old[k]).map(([, id]) => id) : [];
  settings.controls = CAT.CONTROLS.map(([id]) => id).filter((id) => added.includes(id) || settings.controls.includes(id));
  await chrome.storage.local.set({ settings });
  trySync();
  if (reason === 'install') openOptions();
});

chrome.runtime.onMessage.addListener((m, sender) => {
  if (m?.request === 'options') openOptions();
  else if (m?.request === 'experiments') openOptions('#advanced');
  else if (m?.request === 'channels') openOptions('#channels');
  else if (m?.request === 'custom-script' && sender.tab) runCustomScript(sender.tab.id);
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'options') return openOptions();
  if (command.startsWith('theme-')) {
    const theme = { 'theme-youtube': 'off', 'theme-dark': 'dark', 'theme-colors': 'colors' }[command];
    return chrome.storage.local.set({ settings: { ...(await getSettings()), theme } });
  }
  if (!tab?.id) return;
  if (command === 'custom-script') { if (tab.url?.startsWith('https://www.youtube.com/')) runCustomScript(tab.id); }
  else chrome.tabs.sendMessage(tab.id, { command }).catch(() => {});
});
