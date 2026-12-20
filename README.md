# CTRL-ALT-TUBE

**Take Control. Delete the Distractions.**

CTRL-ALT-TUBE is a Chrome extension that clears the clutter off YouTube and gives you proper control of the player. Hide what you don't want to see, choose how videos play, and make the page look the way you like. No account, no tracking, no upsell.

<img src="docs/options.png" width="720" alt="CTRL-ALT-TUBE options page: a list of sections on the left, and switches for removing clutter on the right">

Part of [Cyberdyne Network](https://cyberdynenetwork.com/).

[![Add to Chrome from the Chrome Web Store](docs/store-button.svg)](https://chromewebstore.google.com/detail/ctrl-alt-tube/mhemclomkefdndppgdcocgmnfgjbhkbh)

It's free on the Chrome Web Store. Want to make it your own? Fork it and [install from source](#install).

## What it does

| | |
|---|---|
| **Declutter** | Removes Shorts, promoted videos in feeds and search, banners, popups, news, AI summaries and unwanted search shelves. Every one has its own switch. Comments can be hidden, or get a header to collapse and expand them, and live chat can start closed. |
| **Block** | Hides channels and keywords you never want to see. Add them on the options page, choose **Block this channel** in the ⋮ menu of any video, or click **Block** beside the channel name in the toolbar popup. |
| **Channel settings** | Remembers speed, volume, quality, filters, layout and more for single channels. Only what you tick is saved. Everything else follows your global settings. |
| **Remember My Place** | Saves your position in a video when you click, and returns there next time. Links with their own start time win. |
| **Watch Later** | Your own Watch Later list, kept on this computer and separate from your Google account. Save from the player or the toolbar popup, and browse it in the popup, Chrome's side panel or the options page. |
| **Control** | Picks the quality, speed and volume for you, turns autoplay off, stops background tabs from playing, changes speed or volume with the mouse wheel, lets you choose how far the seek keys skip, and speeds up while you hold a key you choose. |
| **Resize** | Theater mode by default, a wider player, a mini player while you read comments, a pop-up player, and your choice of videos per row. |
| **Restyle** | A Cyberdyne theme and more than 60 other palettes, your own colours, your own progress bar in one colour or a two-colour gradient, your own logo in place of YouTube’s, custom CSS and video filters. |

Buttons in the player, shown only if you want them. Pin your favourites beside ••• in YouTube's own control bar to skip opening the panel, and put both in the order you like.

- **Loop**, **stop** and **reverse playlist**
- **Speed**: slower, faster and back to normal, from 0.07× to 16×
- **Volume booster**: up to 10×
- **Cinema mode**: dims everything around the video
- **Pop-up player** and **Picture-in-Picture**
- **Screenshot**: saves the current frame as a PNG
- **Flip** and **video filters**
- **Info cards and end screens**: show or hide them
- **Remember My Place**: saves your position in the video. Lit when there is one. Right-click to clear it
- **Watch Later**: saves the video to your list, or takes it off. Lit when it's saved
- **Channel settings**: saves settings for the channel you're watching. Lit when it has any
- **Block channel**: hides the channel you're watching everywhere else

The toolbar icon opens a small popup: **Save**, **Remember** and **Channel** for the video in your tab, your five newest Watch Later videos, and **View all** to open the whole list in Chrome's side panel. The gear opens the options page, or, if you turn on **Open popup settings in side panel**, the settings in the side panel instead. The side panel has both: Watch Later and Settings, a click apart.

Every button and quality level can have its own keyboard shortcut. None are set to begin with; add them from the options page or at `chrome://extensions/shortcuts`.

Coming from Enhancer for YouTube? You can import its settings backup on the options page.

## Privacy

CTRL-ALT-TUBE makes no network requests of its own and collects nothing. Your settings stay in your browser. There's no analytics, no telemetry, no remote code and no remote fonts. See [PRIVACY.md](PRIVACY.md).

### Permissions

| Permission | Why |
|---|---|
| `youtube.com` and `youtube-nocookie.com` | The only sites it runs on: YouTube, and YouTube videos embedded in other pages. |
| `storage` | Stores your settings. |
| `sidePanel` | Shows your Watch Later list and settings in Chrome's side panel, only when you open it. |
| `userScripts` | Runs your own custom script, if you write one. It does nothing until you also turn on **Allow User Scripts** in Chrome. |

## Limits

- Ads that play inside videos are not blocked. Promoted videos and banners around them are hidden.
- Search shelves and news sections are recognised by their English titles, so those options need YouTube in English.
- A blocked channel's Shorts can still appear where YouTube doesn't say whose they are. Keywords work there. Videos made together with another channel can appear too.
- YouTube changes often. If something hidden comes back, please report it.
- YouTube's page can read your saved options, because the player needs them before the page loads. Your block lists, saved channels, saved positions, custom CSS, custom scripts and your own logo are kept out of that copy.

## Install

**From the Chrome Web Store:** [add CTRL-ALT-TUBE to Chrome](https://chromewebstore.google.com/detail/ctrl-alt-tube/mhemclomkefdndppgdcocgmnfgjbhkbh). Chrome keeps it updated.

**From source:**

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this repository's folder.
4. Turn off any other YouTube extensions, so they don't compete for the player, then reload YouTube.

Works in Chrome 135+ and other Chromium browsers of the same version.

## Development

Plain HTML, CSS and JavaScript: no framework, no build step, no runtime dependencies.

| File | What it does |
|---|---|
| `src/schema.js` | Every option and its default. The options page is generated from it. |
| `src/page.css` | Everything that hides or restyles parts of YouTube. |
| `src/controls.js`, `src/controls.css` | The option controls and the Channel settings list, shared by the options page and YouTube. |
| `src/main.js` | The player: speed, quality, buttons, cinema mode and so on. |
| `src/bridge.js` | Passes settings to the page and recognises shelves by their titles. |
| `src/worker.js` | Keyboard shortcuts and the custom script. |
| `src/theme.css` | The Cyberdyne look of the options page. |
| `options/` | The options page. |
| `tools/` | The live test, icon rendering and the manifest generator. |

After changing the code, press the reload arrow on the extension's card and reload YouTube.

The dev tools need Node.js 20+.

```bash
npm install
npm test            # checks the extension against live YouTube, in a throwaway browser
npm run icons       # icons/icon.svg -> PNG sizes
npm run manifest    # writes manifest.json; change the version and shortcuts in tools/make-manifest.mjs
npm run package     # dist/ctrl-alt-tube-<version>.zip for the Chrome Web Store
```

When YouTube changes something: if a hidden item comes back, its selector in `src/page.css` needs updating. If a search shelf comes back, its title has probably changed; titles are listed in `src/bridge.js`.

## Support

- [Report a bug](https://github.com/revpixel/ctrl-alt-tube/issues/new?template=bug_report.yml)
- [Request a feature](https://github.com/revpixel/ctrl-alt-tube/issues/new?template=feature_request.yml)

## License

[MIT](LICENSE). Fonts: Space Grotesk and JetBrains Mono, [SIL Open Font License](src/fonts/).

CTRL-ALT-TUBE is an independent project. It isn't affiliated with or endorsed by YouTube or Google. YouTube is a trademark of Google LLC.
