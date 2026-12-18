# Changelog

## 1.3.2

- New: temporary speed boost. Hold a key you choose and the video plays faster (2× to start); let go and it goes back to exactly the speed it had. Turn it on under Playback, then click Choose key and press the key you want. There's no key until you pick one, and YouTube's and Chrome's own keys can't be chosen. It's left alone while you type, in menus, during ads and on live streams, and it never changes your saved speed. The switch and boost speed can also be saved for single channels.
- New: collapsible comments, under Watch page → Page. Enable collapsible comments adds a Comments header above the comments, to collapse and expand them right on the page. Start comments collapsed picks whether each video starts with them open or closed; after that they stay how you leave them until the next video. Hide comments is unchanged and wins over both. Each can also be saved for single channels.
- Changed: Hide chat now closes YouTube's live chat panel when you open a stream, the same as closing it yourself, instead of removing chat from the page. YouTube's Open panel brings it back, and a chat you open stays open.

## 1.3.1

- New: Watch Later, a list of videos to watch later that stays on your computer. It's separate from YouTube's Watch Later and your Google account. Save or remove a video with the new Watch Later player button, which you can pin and reorder like the others. Nothing is ever added or removed for you.
- New: the toolbar icon opens a popup instead of the options page. It shows the video in your tab with three buttons (Save, Remember and Channel), your five newest Watch Later videos with View all for the side panel, and the gear for settings. Beside the channel name, **Block** blocks the channel (or **Unblock** takes it off your list), using the same block list as everything else.
- New: Watch Later in Chrome's side panel, with search, sorting and Clear all, for longer lists. It opens only when you click View all in the popup. This needs Chrome's `sidePanel` permission, the only new one.
- New: Settings in the side panel, next to Watch Later, with the same options laid out for the narrow width. A new switch, Open popup settings in side panel (off to start with), sends the popup's gear there instead of a new tab.
- New: a Watch Later section on the options page. Backups include the list, and importing one adds its videos to yours without removing any.
- New: your own progress bar. Under Theme and filters, choose Solid for one colour or Gradient for two. The gradient runs from your left colour to your right one, once across the whole bar, even on videos with chapters. Your colours stay when you switch palette, and Match the palette puts the palette's look back. Cyberdyne keeps its blue-to-violet gradient until you change it.
- Changed: on videos with chapters, Cyberdyne's gradient now runs once across the whole bar instead of starting again in every chapter.

## 1.3.0

- New: channel settings. Save the speed, volume, quality, filters, layout and other watch-page options for single channels. Everything you don't save keeps following your global settings. Open it with the new Channel settings button in the player or a keyboard shortcut, and manage every channel on the options page.
- New: Remember My Place. Click its player button to save your position in a video, and CTRL-ALT-TUBE returns there next time you open it. Right-click to clear it. Nothing is saved unless you click.
- New: pin your favourite buttons beside ••• in YouTube's own control bar, so they're always one click away. Choose them under Control buttons.
- New: put the buttons in your own order, separately for the menu and for the pinned ones. On a narrow player, the pinned buttons at the top of your list are kept first.
- New: "Hide pinned buttons from expanded menu" leaves out of the menu whatever already shows beside •••.
- New: custom seek intervals. Choose how far YouTube's ← → and J L keys skip, forward and backward separately, for every video or just for one channel. Off until you turn it on, under Playback.
- Changed: a new default speed or volume now applies to open videos straight away, not only to the next tab.
- New: block channels and keywords. Matching videos, Shorts and posts disappear from the homepage, feeds, search and the list beside a video. Keep the lists under Blocking on the options page, or choose "Block this channel" in the ⋮ menu of a video. There is also a player button and a keyboard shortcut.
- Fixed: your quality, speed and other player settings could be missed when you moved between YouTube pages very quickly.
- Fixed: after an update, the player buttons that need the extension did nothing on YouTube pages that were already open. They now say the page needs a refresh, with a button for it.
- Fixed: the options page lost your place for the keyboard after every change.
- Fixed: a menu on the watch page could close by itself just after opening, when comments were being sorted or the description expanded.

## 1.2.1

- The "Local only" and "Part of Cyberdyne Network" labels on the options page are now status pills, matching cyberdynenetwork.com.
- The cards on the options page are solid, so the background grid no longer shows through.
- Opening Shorts as regular videos, or blocking them, is more reliable: the redirect is asked for once, and again if it did not go through.

## 1.2.0

- New logo options, under Theme and filters: replace the YouTube logo with CTRL-ALT-TUBE, just the icon, your own text, your own image, your image and text together, or nothing. The colour can follow the theme or be your own, and the size can be changed.
- With the Cyberdyne palette, the CTRL-ALT-TUBE logo is on by default. Other palettes keep YouTube's own logo unless you choose another.

## 1.1.1

- Fixed "Show the bar only on hover": the bar now appears when the mouse moves over the video or near the bar. Before, it only appeared when the mouse was exactly on the hidden bar.
- The player buttons use the full width available before wrapping to a second line.

## 1.1.0

First public version. Still in testing, and not on the Chrome Web Store yet.

- Declutter options for feeds, Shorts, search, channel pages and the watch page.
- Playback options: quality, speed, volume, autoplay, background tabs, mouse wheel and video formats.
- Player buttons, in the player or in a separate bar, each with an optional keyboard shortcut.
- Wide player, mini player, pop-up player and cinema mode.
- Cyberdyne theme, more than 60 other palettes, custom colours, custom CSS and video filters.
- Export and import of settings, including Enhancer for YouTube backups.
