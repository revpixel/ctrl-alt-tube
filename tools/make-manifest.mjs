// Writes manifest.json. Run after changing the version or the shortcut list: node tools/make-manifest.mjs
import { writeFileSync } from 'node:fs';

const matches = ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*'];
const commands = {
  options: 'Open the options page', 'theme-youtube': "Theme: YouTube's own", 'theme-dark': 'Theme: always dark', 'theme-colors': 'Theme: my colours',
  'focus-player': 'Focus the player', loop: 'Toggle loop', stop: 'Stop the video', 'reverse-playlist': 'Reverse the playlist',
  'volume-booster': 'Toggle the volume booster', 'cards-end-screens': 'Toggle info cards and end screens', 'cinema-mode': 'Toggle cinema mode',
  size: 'Expand or shrink the player', 'center-player': 'Centre the player in the window', 'pop-up-player': 'Open the pop-up player',
  'picture-in-picture': 'Toggle Picture-in-Picture', 'speed-minus': 'Slower', 'speed-plus': 'Faster', 'speed-default': 'Default speed',
  'speed-normal': 'Normal speed', 'video-filters': 'Toggle video filters', 'flip-horizontally': 'Flip horizontally',
  'flip-vertically': 'Flip vertically', screenshot: 'Take a screenshot', 'keyboard-shortcuts': "YouTube's keyboard shortcuts",
  'remember-place': 'Remember My Place: save or update', 'forget-place': 'Remember My Place: clear', 'watch-later': 'Watch Later: save or remove',
  'channel-settings': 'Channel settings for the current video', 'block-channel': 'Block the channel of the current video', 'custom-script': 'Run the custom script', comments: 'Show or hide comments', related: 'Show or hide related videos',
};
for (const [q, n] of [['highres', '4320p'], ['hd2880', '2880p'], ['hd2160', '2160p'], ['hd1440', '1440p'], ['hd1080', '1080p'], ['hd720', '720p'],
  ['large', '480p'], ['medium', '360p'], ['small', '240p'], ['tiny', '144p'], ['auto', 'auto']]) commands['quality-' + q] = 'Quality: ' + n;

const icons = Object.fromEntries([16, 32, 48, 128].map((s) => [s, `icons/${s}.png`]));
writeFileSync(new URL('../manifest.json', import.meta.url), JSON.stringify({
  manifest_version: 3,
  name: 'CTRL-ALT-TUBE',
  version: '1.3.1',
  minimum_chrome_version: '135',
  description: 'Take Control. Delete the Distractions. Declutter YouTube and get better player controls.',
  icons,
  action: { default_title: 'CTRL-ALT-TUBE', default_icon: icons, default_popup: 'popup/popup.html' },
  // Opens only when you ask: from the popup, or from Chrome's own side panel menu.
  side_panel: { default_path: 'popup/sidepanel.html' },
  background: { service_worker: 'src/worker.js' },
  options_page: 'options/options.html',
  permissions: ['storage', 'userScripts', 'sidePanel'],
  host_permissions: matches,
  content_scripts: [
    { matches, all_frames: true, run_at: 'document_start', world: 'MAIN', js: ['src/main.js'], css: ['src/page.css'] },
    { matches, all_frames: true, run_at: 'document_start', js: ['src/schema.js', 'src/controls.js', 'src/bridge.js'], css: ['src/controls.css'] },
  ],
  commands: Object.fromEntries(Object.entries(commands).map(([k, description]) => [k, { description }])),
}, null, 2) + '\n');
