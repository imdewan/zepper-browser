# Changelog

Notable changes to Zepper. The format follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

## [0.2.7] - 2026-12-23

### Added

- **Filter fixes, for every Zepper at once.** If a filter list update breaks sites again, a fix can now reach everyone within the hour, without waiting for an update: Zepper checks a small file in its repository (`filter-fixes.json`), which can leave out rules or whole lists, or pause ad blocking. It can only ever take blocking away, never add it.

- **More in the right-click menu, as in Chrome and Safari.** On selected text: Copy Link to Highlight, Go to (when it's an address), Look Up, Share and Speech. On links: Copy Link Text and Share. On images: Search Image with Google Lens and Share. On videos and audio: Loop, Show Controls and Picture in Picture. In text fields: Paste and Match Style, Emoji & Symbols and Speech. On the page: Capture and Share.

### Removed

- **Easels.** A drawing canvas is better served by a site made for it, such as [Excalidraw](https://excalidraw.com), and Zepper is smaller without one. Easel tabs no longer open; what you drew stays on disk, in the `easels` folder of Zepper's data folder (each easel's items as JSON, with its images).

### Fixed

- **A filter rule gone wrong could stop updates too.** Zepper's update check went through the ad blocker, and the rule that broke 0.2.5 also blocked it, so the update that fixed the rule couldn't arrive. Updates now come through a connection of their own that the ad blocker doesn't see.

## [0.2.6] - 2026-12-23

### Fixed

- **Videos, speed tests and many sites stopped loading** after the filter lists updated on 23 December. Some of uBlock Origin's new rules use options Zepper's ad blocker can't read (`header=`, `ipaddress=`), and it read one as blocking almost any address with "de" in it (in any case): YouTube's own scripts and videos, fast.com's servers and public libraries. Those rules are now left out. As a safeguard, a filter update that would block a site's own scripts and videos, or a public library, has the rules that do left out; if they can't be found, Zepper keeps the filters it had.

## [0.2.5] - 2026-12-12

### Changed

- **Links to other apps say more.** The prompt to open an app ("claude.ai wants to open Claude") is centred over the page you clicked in, and clicking the page again shakes it instead of closing it. If you've blocked a site from opening an app, or nothing on your Mac opens the link, Zepper now says so. The lock's panel lists the apps you've decided about for a site, to change your answer.

### Fixed

- **A page that hands over to an app could get stuck**, as when signing in for a desktop app in the browser:
  - A prompt left from one tab stayed on top of the next, where your first click only closed it. It now waits with its own tab.
  - A prompt whose page had closed stayed on screen, and Allow did nothing. It now goes with its page, and Zepper opens the app itself once you allow it, even if the page has moved on.
  - A prompt that came while the command bar or another prompt was open never showed. It now has its turn.
  - A link that opened an app from a new tab left an empty tab and never asked. The page that opened it now asks, with no tab left behind.
  - Pop-up windows couldn't open apps at all. They now ask, in the pop-up itself.
  - Closing a prompt or panel while another window covered Zepper left the page not answering clicks until you came back to it.

### Security

- **Electron 45.5 (castLabs' build), with Chromium 156.0.8078.109:** the security fixes made to Chromium since 156.0.8078.75, and those Electron brought over early for V8, Skia, ANGLE, Dawn, PDFium and FFmpeg.
- **Unpacking extensions from the Chrome Web Store** uses adm-zip 0.6.1, which fixes how it handled harmful zip files.

## [0.2.4] - 2026-11-30

### Added

- **Easels.** File › New Easel gives you a canvas of your own, pinned in your space: draw with a pen or highlighter, type, add rectangles, ellipses and arrows, and paste or drop images. Select, move and resize what's on it, undo and redo, and zoom (pinch or ⌘-scroll) and move around (two fingers, or Space and drag). A capture of part of a page (⇧⌘2) goes onto an easel with Add to Easel, and remembers where it came from: Refresh takes it again as the page is now, with the sign-ins it was taken with. Easels are saved as you go; right-click an easel's tab to delete it.
- **Little Window.** A small window for one page (⌥⌘N, or a link Air Traffic Control sends there), with the page's title, Copy Link and "Open in" your space, which moves the page, still running, into your main window (the chevron beside it picks another space). Links it opens in new tabs go to your main window.
- **Air Traffic Control** (Settings › Links). Links you open from other apps go where a route says: one of your spaces, or a Little Window. Routes match what an address contains, starts with or is, its site, or a pattern; the first that matches takes a link, and everything else goes where you choose (the window you're using, as before). Importing Arc's tabs brings its routes too, to your spaces of the same names, and Settings › Links can import them on their own.
- **Auto archive** (Settings › Tabs, off unless you turn it on). Unpinned tabs you haven't opened in 12 hours (or a day, a week, 30 days) close by themselves into Archived Tabs, beside History, where opening one brings it back to its space for 30 days. Tabs playing sound, in a call or with something typed stay. The Clear menu and History › Archived Tabs open the list.
- **Search in Settings.** A search field at the top of Settings' sidebar, ready to type in as Settings opens, finds settings in every section as you type: by their names, what they say and their choices ("dark" finds Theme, "netflix" Widevine, "french" Translate into), and shortcuts by their keys ("⌘T"). What it finds is listed under each section's name (which opens the section), with the words it found marked, and works right there; the sections it found nothing in are greyed. Esc clears it.

### Changed

- **Less memory, and faster pages.** Measured the way Cra's benchmark measures (a 1440 × 900 window, Activity Monitor's memory), Zepper with one tab uses about 280 MB instead of 350–390 MB, and 1,075 MB with 20 tabs instead of 1,140 MB; Speedometer 3.1 scores 61 instead of 50 (a plain Electron window scores 64). Where it came from:
  - Apple Intelligence's helper no longer starts with Zepper just to say what the Mac can do (that's remembered until Zepper or macOS changes), exits 30 seconds after its last request instead of 3 minutes, and gets pages for history search by meaning in batches every 2 minutes.
  - The ad blocker keeps three engines instead of four (the cookie notice blocker's lists have one of their own, instead of a copy of every list with them) and one copy of the scripts they inject.
  - The view for the swipe arrow and a link's address is made when first needed, and goes after two minutes unused.
  - The Dock icon (for a Light or Dark app icon) is kept at 512 pixels, as large as the Dock shows it, instead of 1024.
  - A theme's grain is a small tile, and isn't drawn at all without texture.
  - On pages, the ad blocker watches for elements its generic rules hide in the page itself, not in every frame, and less often while a page is changing fast; the password manager listens to clicks and keys only once a sign-in field has been used.
- **The loading bar shows how far a page has loaded** instead of pulsing: it starts as the page is asked for, moves on as the site answers, the page is read and its images, scripts and data arrive, and fills when it's done.

## [0.2.3] - 2026-11-25

### Fixed

- **An extension opening a window at one of its own pages by a short address** (`chrome.windows.create` with `options.html`, say) didn't get that page. It now does.

### Removed

- **Loading a YouTube page again when its video kept reloading.** Zepper no longer reloads the page by itself after the player restarts a video four times without playing it.

## [0.2.2] - 2026-11-19

### Added

- **More ways to clear tabs.** The chevron beside Clear (or a right-click on it) closes the tabs above or below the one you're on, the ones you haven't opened in a day, 3 days or a week (each when there are some), or the ones unloaded to save memory, and says how many each closes. ⇧⌘T or Undo brings them back. Clear itself still closes every unpinned tab.

### Changed

- **The floating player is laid out as Chromium's.** The site's name and icon sit at the top left, with Back to tab and close at the top right; back 10 seconds, play/pause and forward 10 in the middle; and at the bottom the time, mute and a progress bar you can drag to any point, with previous and next when the site has them (Shorts, a playlist). The controls show while the pointer is over the player and hide when it leaves, over a light shade, and a live stream says LIVE instead of the time. It takes the video's shape too, so a Short floats upright.
- **Move the floating player by dragging it anywhere**, not just its top edge. A click on the video no longer plays or pauses it, which got in the way of moving it; the play/pause button and Space still do.

### Fixed

- **Closing a tab closed the tabs opened from it.** A link that opened in a new tab, or a page's own new window, closed along with the tab it came from, and pop-ups (a sign-in, a payment) with their page. As in Chrome, they now stay.
- **Ads got through on YouTube.** Since 18 November a clash between two of the blocker's scripts, both named optimizely.js, stopped its lists from updating. Zepper kept blocking with the lists it had, which fell behind YouTube's changes, and a new install blocked nothing. uBlock Origin's script now wins the clash, and a clash among Brave's extras can no longer stop the lists.
- **YouTube Shorts float in Zepper's player.** They went to Chromium's plain window, because shrinking the page sent Shorts to another video. The page now keeps its size and is drawn smaller, so it stays on the Short you were watching, and the player follows it on to the next.
- **Picture-in-picture works with embedded players.** A video playing in a frame (a YouTube or Vimeo video on another site, and the players many streaming and course sites use) or inside a web component now floats in Zepper's player, with its controls. Before, it went to Chromium's plain floating window, or didn't float at all. ±10s and play/pause now act on the floating video itself, not on another video on the page, like a muted ad.

## [0.2.1] - 2026-11-17

### Added

- **Quick View.** Click a link to another site and it opens in a card over the page you're on, growing from the link. Round buttons beside the card close it, open it as a tab (⇧⌘↩) or open it beside the page in split view; Esc, ⌘W or a click outside close it too, and it shrinks back to its link. While it's open, the tab it's over shows its icon and the sidebar's address is its page's. A page opened as a tab carries on where it was, with its back and forward pages. ⌥-click (Alt-click on Linux) opens any link in Quick View, on the same site too. Settings › Tabs has Click (the default), ⌥-click only, or Off, and a link's right-click menu has Open Link in Quick View. A link the page handles itself, like a menu, isn't touched, and ⌘-, ⇧- and ⌃-clicks open as they always have.

## [0.2.0] - 2026-11-16

### Added

- **Print preview, as in Chrome.** ⌘P, or a page's own Print button, shows the page as it will print and where it goes: Save as PDF, or a printer on your Mac. Choose the pages, copies, layout, colour, paper size, margins and scale, and turn headers and footers or background graphics on or off. Zepper keeps your choices for next time; which pages and how many copies start over, as in Chrome. A page that sets its own size, like an invoice set to A4, prints on it unless you choose other paper, which scales it to fit. Save as PDF names the file after the title the page gives itself for printing. Print Using System Dialog (⌥⌘P) still opens the Mac's own.
- **Error pages that say what went wrong, as Chrome's do.** A page that doesn't load now says why: the site's address couldn't be found, it refused to connect or took too long, you're not connected to the internet, it redirected you too many times or sent nothing back, its certificate has expired or isn't trusted, or a file has moved. Each has a picture, what to try, the error's code and a Reload button, and a page that failed for want of a connection loads by itself once you're back online.

### Changed

- **Electron 45, with Chromium 156** (castLabs' build, for protected video). A site asking to share your screen still goes to Zepper's picker, which is where you agree to it, as in Chrome.

### Fixed

- **A pasted link with a space in it was searched for instead of opened.** As in Chrome, a link starting with `https://` can have spaces after the site's name; they're sent as `%20`. A space in the name itself still means a search.
- **The address bar put a site you'd barely visited ahead of the one you meant.** Typing "maps" completed to a few Google Maps links you'd been sent, not Google Maps. A popular site now comes first when you use it more, counting your visits where it really lives (Google Maps at google.com/maps; Office, Zoom, Notion and others at their new addresses), or when the other site is one you've visited fewer than 4 times and not in the last 3 days. Sites you use keep completing as before.

## [0.1.25] - 2026-11-05

### Fixed

- **Sites can't put a number on Zepper's icon any more.** A site's unread count showed on the Dock icon, without saying which site it was from, and stayed after its tab was closed. As in Chrome and Brave, sites' numbers no longer show on the browser's icon.
- **Picture-in-picture on YouTube Shorts played the wrong video.** Shorts works out which video is current from the page's layout, so shrinking the page into Zepper's floating player sent it back to an earlier one, from the start. Feeds that snap to each video, as Shorts does, now use Chromium's own floating window, which leaves the page as it is.
- **Reopening Zepper brought back a window you'd closed.** Close your first window and then a later one, or quit with only the later one open, and the first came back. Now only the last window does, where it was with its tabs, along with your spaces, pinned tabs and Essentials. Quitting with several windows open still brings them all back.
- **A site that pauses its video when you switch tabs no longer leaves it floating.** Picture-in-picture stayed open on the paused video if the site paused it a moment late. It now closes.

## [0.1.24] - 2026-11-03

### Fixed

- **YouTube's "Ad blockers violate YouTube's Terms of Service" wall, at its cause.** 0.1.23's changes weren't it. Once YouTube flags a session, every video comes with the wall attached, and the page shows it when one of its checks finds an ad blocker. One check reads its own samples and copies of each video's data with `JSON.parse` and compares the results with what they should be. One of uBlock Origin's rules takes ads out of everything the page parses, so the two never matched. On www.youtube.com that rule is left out; the ads still come out where each video's data arrives, by uBlock Origin's other rules.

## [0.1.23] - 2026-11-03

### Fixed

- **YouTube's "Ad blockers violate YouTube's Terms of Service" wall, which came back.** YouTube looks at the browser it runs in, and Zepper ran scripts there that uBlock Origin doesn't, which it could see:
  - Brave's scripts for Brave itself are left out: the one that hides Brave from sites (it rewrote the browser's brand details), its background play, and its fixes on YouTube for its own timers and storage (one replaced `performance.now`). Zepper isn't Brave, so they only changed what pages see, on YouTube and on the sites brave-fix ran on.
  - YouTube's requests to itself (its ad breaks, ad pings and reporting) are blocked again, as uBlock Origin does, since YouTube's rules are written for it. Other sites keep Brave's Standard mode.
  - Zepper gets its filter lists afresh after updating, so this applies at once, not within 8 hours.

## [0.1.22] - 2026-11-01

### Changed

- **A site's requests to itself are left alone, as Brave does by default** (its Standard mode). Ads and trackers from other sites are blocked as before; on a site's own requests, only Brave's first-party ad list, the app promo list and the cookie notice blocker apply.

### Fixed

- **YouTube's "Ad blockers violate YouTube's Terms of Service" wall.** It checks for an ad blocker in ways Zepper gave away, where uBlock Origin and Brave don't:
  - Some rules block a request by giving the page a harmless stand-in, such as the `ad_status.js` YouTube loads to look for an ad blocker. In Zepper the stand-in never arrived (Chromium refused how it was sent), so the page saw the request fail. Zepper now serves stand-ins itself, on every site.
  - uBlock Origin's rules for one kind of request only (`method=`), among them the one for the decoy video requests YouTube makes, were thrown away. They work now.

## [0.1.21] - 2026-11-01

### Fixed

- **YouTube no longer says you're using an ad blocker** ("Video player will be blocked after 3 videos") when Zepper has been open for days. Zepper only downloaded new filter lists when it started, so one left open kept the YouTube rules it started with, while YouTube changes its ads every few days and uBlock Origin answers with new rules. Zepper now checks every hour while it's open and gets new lists once they're 8 hours old, the expiry uBlock Origin sets on the list its YouTube rules are in. Pages opened after that get the new rules.

## [0.1.20] - 2026-10-28

### Fixed

- **Google Meet joins calls again**, instead of "Sorry, we encountered a problem joining this video call". Since 0.1.18, Zepper runs Brave's scripts, and one of them, brave-fix, reads every list in the browser's version details when a site asks for them. It runs on Google's sites, YouTube, Zoom, WhatsApp, Spotify and others. Zepper's answer, made to match Chrome's, had one list left empty where Chrome leaves it out, so brave-fix failed, and Meet with it.

## [0.1.19] - 2026-10-27

### Security

- **Certificates from eMudhra's compromised CAs are refused.** On October 17, the keys of eight of eMudhra's intermediate CAs were found to be guessable (one was the number 4), so anyone could make a certificate for any site that browsers would trust. Chrome and Firefox blocked them that day, through updates Electron apps don't get. Zepper now runs Electron 44.9.3 (Chromium 152.0.7977.167), which refuses them.
- **Chrome's certificate blocks reach Zepper within hours, without an update.** Zepper fetches Chrome's CRLSet itself (the certificates Google blocks or revokes when a CA's keys leak or it misissues), at launch and every 6 hours, from Google's update server as Chrome does, and refuses connections through anything in it. Until now they only came with a new Electron, as this one did. About Zepper shows which CRLSet it has.

## [0.1.18] - 2026-10-26

### Added

- **Sync with Zepper for iPhone** (Settings › Sync): your spaces, with their colours, Essentials, pinned tabs and folders, the same on your Mac and your phone, and each device's open tabs for the others to see. No account: your phone scans a code on your Mac. Everything is encrypted on your devices before it leaves them, so the server can't read it ([how it works](docs/SYNC.md)). Each device keeps its own sign-ins and history. Like Brave Sync, it runs through a server, Zepper's own (on Cloudflare, `sync-server/`), which only ever holds what your devices encrypted.

### Changed

- **Ad blocking works as Brave Shields does:** the same lists, current, and Brave's scripts.
  - The lists: uBlock Origin's (quick fixes, link shorteners and every year's filters), EasyList and EasyPrivacy, Brave's own (its fixes, first-party ads, social), URLhaus's malware list and Fanboy's app-promo list. Hide Cookie Banners uses Brave's cookie notice blocker.
  - Zepper had been reading Ghostery's GitHub copy of uBlock Origin's lists, which stopped updating on August 14, so its YouTube rules were ten weeks old. It now reads Ghostery's CDN, which is current, and the other lists from where their authors publish them. If a day's download fails, the last lists are kept.
  - YouTube videos start in about two seconds; most load twice as they start, which is uBlock Origin's way of getting one without the ad, as in Brave.
  - After loading a stuck YouTube video's page again, Zepper keeps all of uBlock Origin's rules on it, as Brave does: 0.1.17 left one out, which YouTube could notice.

## [0.1.17] - 2026-10-26

### Added

- **Credits** (About Zepper › Credits): Zepper is open source, under the GPL, and here's everything it's built on, each with its license in full: Chromium, Electron, the filter lists and data it downloads, the icons it borrows, and all 125 packages, MIT-licensed ones too. Chromium's own credits, every component it's made of, now come with Zepper and open in a tab.

### Fixed

- **A YouTube video that kept reloading without playing**, the time flickering to 0:00 and back: after four tries, Zepper loads the page again, which starts it. That page leaves out uBlock Origin's fix that kept reloading the player, so if YouTube still holds the video back, it waits out the ad's time instead, and plays. Once per video, so the page can't keep reloading.

## [0.1.16] - 2026-10-26

### Changed

- Private browsing's icon is a hat pulled down and dark glasses, as in Zepper for iPhone. Its badge in the sidebar no longer sits right against the window's buttons.

### Fixed

- **YouTube videos that reloaded over and over** before playing, the time flickering to 0:00 and back, and some that never started. The ad blocker now has uBlock Origin's 2025 and 2026 filters, which hold its newer YouTube fixes, and Ghostery's engine 2.20, whose scripts no longer slow YouTube's player down by wrapping one another. A video can still reload once as it starts, where YouTube builds its ad into the video: that's uBlock Origin's way past it, rather than a wait as long as the ad.

## [0.1.15] - 2026-10-23

### Added

- **Your own keyboard shortcuts** (Settings › Shortcuts): click a shortcut and press the keys you want; ⌫ takes it off, Esc keeps it. Keys another command already has are offered to move over, the menus' own (Copy, Quit, ⌘1–9 for tabs, ⌥1–9 for Essentials, ⌃1–9 for spaces) can't be given away, and the system's (Spotlight, screenshots) come with a warning that macOS may take them first. Each one can go back to its own, or all at once. The hints in Settings show yours.
- **Shift-right-click for Zepper's menu**, as in Firefox: on a site with its own right-click menu, hold Shift to get Zepper's (Open Link in New Tab, Copy, Inspect…). Settings › Spaces & Gestures turns it off.

### Changed

- The first-launch setup fills the window, on its plain background, with each step in a clean card.
- Private browsing's icon is a pair of eyes, as in Zepper for iPhone.
- Fingerprinting protection keeps the CPU core count nearer your real one: between half of it and all of it (8 to 15 on a 15-core Mac), never more. It was anywhere from 2 up, and sites that size their background work by it could run slower.
- Fingerprinting protection also varies the plugin list per site, as in Brave: Chrome's five PDF viewers (which sites look for) stay first, then two made-up plugins of the site's own. With five values varying per site rather than four, EFF's Cover Your Tracks reports a randomized fingerprint every time, not just when two sites happened to get different core counts.

### Fixed

- In a call's floating window (Google Meet's, Teams'), the call's buttons didn't respond: every click started moving the window instead.
- **Unsplit All** and **Stacked** never answered their shortcuts, which were already View Page Source's (⌥⌘U) and macOS's Hide Others (⌥⌘H). They're now ⌥⇧⌘U and ⌥⇧⌘H.

## [0.1.14] - 2026-10-21

### Changed

- **Stronger fingerprinting protection, as in Brave.** EFF's Cover Your Tracks now reports a randomized fingerprint (it said nearly unique). On top of the canvas and WebGL noise, each site now sees, for this session only:
  - its own CPU core count, between 2 and your real one, which was the most identifying thing about Zepper;
  - on Apple silicon, one of the common chips as the graphics card;
  - noisy audio readouts. The audio noise missed renders read from their "complete" event, which is how most fingerprinting scripts read them.

  The page, its frames and its workers all see the same values, so sign-in checks that compare them (X's does) see one consistent browser. Do Not Track is no longer sent; Global Privacy Control still is. Chrome and Brave don't send DNT, so it only made Zepper stand out.

### Fixed

- In the command bar, → or End on a suggested completion ("go" → "google.com") left the suggested part selected instead of putting the cursor at the end. It goes to the end now, as in Chrome.

## [0.1.13] - 2026-10-15

### Added

- **Reader Mode** (⌥⌘R): a page's article on its own, found the way Firefox's Reader View finds it, in a clean page with text size and light, sepia or dark colours (kept for the next article). Done, or Back, returns to the page.
- **⋯ in the address pill**, as in Arc: everything you can do with the page you're on in one menu: copy the link (or as Markdown) and share it, Reader Mode, translate, summarise or ask, capture and Portrait Mode, find and zoom, Developer Mode, DevTools and the page's source, print, save and export as PDF, and site settings.

### Changed

- The address pill keeps just the copy button and ⋯ (translate and summarise moved into ⋯).
- The site panel (the lock icon) no longer has a Developer Mode switch: it's in ⋯, the tab's menu, and ⌥⇧⌘D.

### Fixed

- A notification's sound in another tab (Gmail, Slack, Discord) could show up as music: "2 playing · Pause others" over the now-playing card while something played, or a now-playing card of its own (since 0.1.12, the sound indicator holding on for 2 seconds made a ping look long). Only media counts now, by how long a tab has really made sound.
- Clicking Zepper in the Dock while a call's floating window (Google Meet, Teams) was open didn't bring back the browser window if it was minimised. It does now, as in Chrome: the window you were using comes back.

## [0.1.12] - 2026-10-13

### Fixed

- A tab could show nothing and refuse to close: when Memory Saver unloaded a page that took a while to close, Zepper kept the tab as it was, the page went away anyway, and the tab was left with an empty view that broke opening and closing it (and could keep Zepper from quitting, which is likely what hung Restart to Update). Such a tab is now simply unloaded: it loads again when you open it, and closes as usual.
- Extensions that reach Chrome's extension APIs as `browser`, or add to `chrome`, work: 1Password, uBlock Origin Lite, SponsorBlock and MetaMask stopped as soon as they started, and React Developer Tools' and Return YouTube Dislike's buttons couldn't tell which page you were on.
- Extensions can take a picture of the page you're on (ColorZilla's colour picker, screenshot tools, password managers' QR scanners) and tell its language (Google Translate).
- Extensions that work on the page you use them on (Chrome's activeTab: GoFullPage, Google Translate) can reach it once you click them, as in Chrome: that tab, until it goes to another site. They still can't reach other pages, or send your cookies to other sites.
- Extension pages can keep files in their own storage, as in Chrome (GoFullPage saves its captures there).
- An extension is set up for Zepper before it first loads, so it isn't loaded a second time straight after you install it (which could make it think it had just been installed again).
- A link in an extension's popup opens in a new tab, as in Chrome, instead of a window that closed again straight away.
- Restart to Update (or quitting) could leave Zepper stuck, still open and not closing its window, until you force quit it. Quitting now always finishes within a few seconds: a page that doesn't close in time is closed regardless, and if anything is still stuck after 10 seconds Zepper saves your tabs and goes, then the update installs and Zepper opens again.
- A tab's sound indicator could stay on after its sound had stopped (since 0.1.11). It works as in Chrome and Firefox now: it stays on for 2 seconds after the sound stops, so a pause for breath or a quiet moment doesn't turn it off and on, and goes right away when you pause the page's player.

## [0.1.11] - 2026-10-12

### Fixed

- Searching from the command bar in one space showed open tabs (and recent tabs) from your other spaces too. It shows only the space's own tabs now, alongside its own history, as the rest of its results already were.
- A tab's sound indicator stays on while something is playing, through its quiet moments (a pause for breath in a podcast, a silent scene), instead of going off and on at every gap. It goes as soon as you pause, and the now-playing card's play/pause button no longer flickers either.

## [0.1.10] - 2026-10-11

### Fixed

- Tabs kept the title "This page crashed" (and showed it after a restart) although their pages were fine: a crash or error page's title replaced the tab's own. Tabs keep their page's title now (a page that couldn't load shows its address), tabs saved that way get their titles back from your history, and a page that goes away in a tab you aren't looking at just unloads the tab, which loads again when you open it, as in Chrome. A page Zepper closes itself is never taken for a crash.
- The card for tabs you haven't opened in a while fits a narrow sidebar: its buttons stay on one line, and stack when there isn't room for both.

### Changed

- About Zepper is smaller and tidier.

## [0.1.9] - 2026-10-10

### Fixed

- Sites couldn't ask for your camera, microphone, location or notifications: the page seemed to freeze when it asked, because Zepper's prompt never appeared and an invisible layer over the window took every click. The prompt shows again, and if a prompt or popover ever fails to appear, the window gets its clicks back within two seconds (a prompt that never showed is answered no, without remembering it, so the site can ask again).

### Changed

- With the sidebar on the right, on a Mac, the traffic lights sit at the start of the sidebar's top row, as they do on the left, and the page goes up to the top of the window instead of leaving an empty strip above it for them. In compact mode they come in with the floating sidebar's top row.

## [0.1.8] - 2026-10-10

### Added

- **Linux**, on x64 and arm64: an AppImage (which updates itself), a `.deb` for Ubuntu, Debian and Mint, and an `.rpm` for Fedora and openSUSE, each tested on its distro.
  - The sidebar starts on the right, with Zepper's window buttons at the end of its top row (the window's top-right corner, where Linux puts them) and rounded window corners. **Settings › Appearance › Use the system title bar** gives the window your desktop's own title bar and borders instead, showing the page you're on, with a sidebar button beside Extensions.
  - Shortcuts use Ctrl, and the few that would clash on Linux take Chrome's Linux keys: Ctrl+H for history, Ctrl+J for downloads, Ctrl+Shift+I for DevTools, Ctrl+Page Down and Up for the next and previous tab, Ctrl+Alt+1–9 for spaces. F5, Alt+← and Alt+→ work too.
  - Saved passwords are encrypted with a key in your desktop's keyring (GNOME Keyring or KWallet).
  - Links from other apps open in Zepper once it's your default browser, and history and open tabs import from Chrome, Brave, Edge, Vivaldi, Opera, Chromium and Firefox.
  - The Apple Intelligence features, passkeys through macOS and importing passwords straight from other browsers are macOS-only.
- **Developer Mode**, as in Arc:
  - Sites you're building get a bar over the page: the full address, and buttons to copy it, capture in Portrait Mode, take a capture, open the Console, Network or Inspect, open extensions or split view, and turn Developer Mode off.
  - It's on by itself for localhost and other local sites (`.test`, `.local`, your network). Turn it on or off for any site, from then on, with ⌥⇧⌘D, from its lock icon or its tab's menu.
  - Its tabs have a caution-tape outline in the sidebar, and Settings › Developer lists your sites.
- **DevTools dock in the tab, as in Chrome**, on any tab, rather than always opening in a window of their own: with the device toolbar, and DevTools' own menu to dock them elsewhere or in a window of their own (Zepper remembers where you put them). ⌥⌘I; ⌥⌘J for the Console; ⌥⌘C to pick an element. The page's corners are square while they're open. Turning Developer Mode off for a site closes its DevTools.
- **Portrait in the capture bar** (⇧⌘2, then P): Portrait Mode on any page.
- **Portrait Mode:** a framed screenshot of the page, on white, a colour you pick or your desktop picture, copied to the clipboard and ready to save.

### Changed

- AI chats have bangs that send your question straight there: `!chat` (also `!chatgpt`, `!gpt`) to ChatGPT rather than Duck.ai, `!claude` to Claude, `!gemini` to Gemini, `!perplexity` (`!pplx`) to Perplexity, `!copilot` to Microsoft Copilot and `!mistral` (`!lechat`) to Le Chat. `!ai` still goes to Duck.ai.
- The command bar works like Chrome's address bar:
  - Arrowing to a suggestion shows it in the field (its address, or its search), ready to go to or to edit.
  - Esc first takes it back, then closes.
  - The pointer only highlights a row; Return still goes to the one you arrowed to.
  - Rows open when you let go of the click.
  - ⌘Return opens in a background tab, ⌥Return in a new tab, ⇧Return in a new window, and ⌃Return adds www. and .com.
  - Page Up and Page Down jump to the first and last row.
  - ⇧Delete (or a row's ✕) removes a page from your history.
  - A middle-click opens a row in the background.
- Spaces with their own sign-ins now keep their own history, saved passwords and passkeys, downloads list and site permissions too, like separate browser profiles. The command bar, the history page, the downloads panel and Settings show the space you're in. Spaces that already had their own sign-ins keep working: each starts with a copy of the history, passwords and site permissions you had (Zepper didn't note which space a visit was in), and keeps its own from then on. **Copy From** brings a space's passwords and site permissions along with its cookies, and deleting a space with its own profile moves its passwords and passkeys to your main profile's spaces rather than deleting them.

### Fixed

- The whole browser could freeze while macOS asked whether Zepper may use its key in your Keychain (the "wants to use your confidential information" prompt): Zepper waited for your answer on its main thread. It now reads the Keychain in the background, as Zepper opens, so nothing stops while macOS asks.
- Choosing Deny when macOS asks about Zepper's Keychain key no longer sets your saved passwords aside as unreadable. They stay as they are, and Settings › Passwords explains how to get them back (reopen Zepper and choose Allow).
- A split of a pinned tab and an unpinned one showed twice in the sidebar, once in each section. It shows once, with the pinned tabs.
- `LICENSE` is the GPL-3.0 text as published: its example section had kept another project's copyright lines.

## [0.1.7] - 2026-10-09

### Added

- Zepper for Intel Macs (macOS 14 or later), alongside Apple silicon. Translate and summarise need Apple Intelligence, so they stay on Apple silicon; everything else is the same.
- A call's floating window (Meet, Teams, Zoom) has a title bar like Chrome's: the site and a Back to tab button, which brings the call's tab forward and puts the call back into it.

### Changed

- Sharing your screen: when macOS hasn't let Zepper record it, the notice says what to do if Zepper is already on in Screen & System Audio Recording (macOS can hold on to an earlier version of Zepper there).

### Fixed

- On macOS 14 and 15, Zepper kept starting its Apple Intelligence helper, which needs macOS 26 and so crashed each time (leaving crash reports behind). It's only started on macOS 26 and later now.

## [0.1.6] - 2026-10-08

### Changed

- The command bar no longer waits for the search engine: your tabs, history and sites show as you type, and the engine's suggestions join below when they arrive (it lagged behind your typing on a slow network, or while pages loaded).
- Picture in picture's Back to tab button points up, into the window, rather than down.
- About Zepper is redone, in the logo's blue throughout: the close button back in its corner, the blue glowing behind the logo, whether you're up to date in a pill (with Restart to Update beside it when there's one), every detail on one line, and a What's new button for this version's release notes.

### Fixed

- Swiping between spaces on the sidebar could move two spaces at once, and seemed to stick for a moment, when a swipe slowed down and sped up again. One swipe is now one space; a quick second swipe still moves on.
- Unloading a tab yourself (Unload Tab, ⌘W or a middle-click on a pinned tab, unloading a space) signed you out of some sites (Discord): the page now gets to save first, as when you close a tab or quit.
- The floating sidebar could still close over its traffic lights or top row if the pointer went back onto it and up again.

## [0.1.5] - 2026-10-08

### Added

- In full screen, where the traffic lights come down with the menu bar instead, a sidebar button takes their place at the top of the sidebar, beside Extensions.
- Point at a link to see where it goes, as in Chrome and Brave: its address in the page's bottom-left corner, the site in bold. Keep pointing and the whole address shows; bring the pointer near and it moves to the other corner.

### Changed

- Essentials wrap as in Zen: up to four to a row, fewer in a narrow sidebar rather than squeezed, a row that isn't full stretching to fill it, and some counts wrapping so rows stay even (4 as 2×2 when narrow, 5 as 3+2, 6 as 3+3).

### Fixed

- The floating sidebar (compact mode) closed when you moved the pointer onto its traffic lights, or the empty part of its top row.

## [0.1.4] - 2026-10-07

### Added

- Every window comes back when you reopen Zepper, as in Chrome: where it was, with its spaces and tabs (not just the main window's). Quitting no longer asks first, since nothing's lost; a window you close yourself is forgotten, and private windows never come back.
- Drag a tab out of the sidebar (onto the page, or out of the window) for a window of its own, or onto another window's sidebar to move it there, as in Chrome: its page keeps running (no reload, still signed in). Pinned tabs and Essentials stay in their window, and private windows keep their tabs.
- Drop files or links on the sidebar to open them: between tabs for a new tab there, or on a tab to open them in it.
- Finished downloads drag out of the downloads panel as the files themselves: onto a page to upload them, onto the tabs to open them, or into Finder.
- Tabs keep their back and forward pages when you quit and reopen Zepper, as in Chrome, with each page's scroll position, and when Memory Saver unloads them (they used to come back with just their current page).

### Changed

- The downloads panel is cleaner: each file with its Finder icon, downloads under way at the top, the rest by day (Today, Yesterday, Earlier) with size, site and when, and a Show in Finder button for the folder.
- Settings › Privacy shows whether macOS lets Zepper use your location (with a way to change it), next to the camera, microphone and screen.
- Swiping back and forward works like Chrome's: the page stays still while an arrow slides in from its edge with your fingers, a ring filling as you go; once letting go will navigate, the circle fills in the space's colour. Letting go then goes straight there, without the page lurching and springing back as it did.
- In the command bar, → (at the end of what you've typed) puts the highlighted suggestion in the field without going there, so you can keep editing it: a search's words, or a page's address. Tab and Shift-Tab step through suggestions, as in Chrome and Firefox.
- Settings keeps its close button and the page's title in a bar at the top that stays put while the page scrolls.
- Lists of sites in Settings (site permissions, sites with protections off, sites passwords are never saved for) have pages of their own, opened from a row that says how many sites there are: searchable, in A–Z order, each site with a button to undo what's set. Esc goes back out of one.
- Chrome's dotted inactive ring only marks tabs that were unloaded to free memory (by Memory Saver, or Unload): tabs that simply haven't been opened since Zepper started look as usual.
- A tab playing sound shows its bars in the text colour, so they read on any theme (they were the space's accent colour, and hard to see on some), a little larger. Pointing at the tab (or an Essential) shows a speaker instead, so it's clear a click mutes it.

### Fixed

- In full screen, the traffic lights were missing from the strip that slides down with the menu bar when the sidebar was hidden (compact mode). They're always there in full screen now.
- Save Image As…, Save Link As… and Save Video As… saved straight to Downloads instead of asking where, as they do in Chrome. They ask now, with the file's name filled in; other downloads still follow Settings › Downloads.
- Turning on the extensions row (Settings › Extensions) showed nothing until you'd pinned an extension. It shows all your extensions until you pin some, then just the pinned ones.
- Sites couldn't get your location (Google Maps: "Your precise location could not be determined"): macOS was never asked to let Zepper use it, so requests waited and timed out. The first time a site you allow wants your location, macOS now asks, and if macOS is blocking Zepper you're told where to turn it on.
- Some sites (Discord, for one) could sign you out after you quit Zepper, updated it, closed its window or had a tab unloaded by Memory Saver: pages were closed without running their closing code, which is where some sites save what they need for next time. Pages now close themselves first, as in Chrome. Memory Saver also leaves a page loaded if it asks before you leave (unsaved changes).

## [0.1.3] - 2026-10-07

### Changed

- Releases are signed with the same certificate every time, so macOS knows each update as the same app and camera and microphone permissions carry over. (Zepper's Keychain item is still asked for once after each update: macOS remembers that by Apple developer team, which this certificate doesn't have.)
- Memory Saver works the way Chrome's and Brave's does, so tabs stay loaded far longer. Its modes are Moderate, Balanced (the default) and Maximum: a tab unloads after 6, 4 or 2 hours out of sight (it was 15 minutes to 4 hours), or sooner when your Mac runs short of memory. Time your Mac is asleep or locked no longer counts, so coming back finds your tabs as you left them, and tabs you keep coming back to, pinned tabs, tabs that update out of sight (an unread count), sites allowed to send notifications and tabs with something typed and not sent stay loaded.

### Fixed

- A call's floating window (Google Meet's, opened when you switch away from a call) stayed black: the call's tab was in the background, where pages get no animation frames, so the site never drew into it. The tab keeps drawing while its floating window is open, as in Chrome. The window's title also names the site instead of "Pop-up — about:blank".

## [0.1.2] - 2026-10-07

### Fixed

- With fingerprinting protection on, X answered "We've temporarily limited your login". The protection lowered the CPU core count pages see, but background workers still reported the real one, and X's sign-in check refuses that mismatch. The core count is no longer changed; the rest of the protection stays on, on X too.

## [0.1.1] - 2026-10-06

### Added

- Bring over your open tabs from Chrome and other Chromium browsers, Firefox and Arc (its spaces, pinned tabs, folders and favourites), in setup or from Settings → General → Import from another browser. Import All brings everything over in one go.
- Memory Saver, on by default: tabs you haven't looked at for a while (15 minutes, an hour or 4 hours) give back their memory and reload when you open them; tabs playing sound, in a call or in picture-in-picture stay. Inactive tabs show Chrome's dotted ring around their icon.
- Tabs that haven't been opened (in the background, imported) show their title and icon, fetched without loading the page, so nothing starts playing.
- New windows open with all your spaces and their Essentials, starting on the one you're in.
- The command bar suggests and completes popular sites you haven't visited yet (`yout` → youtube.com, `gmail`, `twitter`).
- Starting a download shows which file is downloading and from which site, with a button to open Downloads.
- Downloads can be moved to the Trash from the downloads panel, whose buttons are now always shown; each download lists the site it came from.

### Changed

- The Update button always shows its word, however narrow the sidebar: while an update waits, it takes the place of the extensions, back and forward buttons (⌘[ and ⌘] still go back and forward).
- The downloads panel no longer has Clear list or Remove from list (Move to Trash and Cancel stay), and shows a clearer empty state.

### Fixed

- Sign-in checks that look for automated browsers (X's "We've temporarily limited your login") could flag Zepper: its user agent carried Chrome's full version (Chrome sends a reduced one) and \`window.chrome\` was empty. Both now match Chrome, along with the Sec-CH-UA-Full-Version-List header, \`userAgentData.toJSON()\`, and the blank and srcdoc frames fingerprinting scripts create to look past a browser's patches.
- Calls' floating windows (Google Meet's picture-in-picture, Teams, Zoom) never appeared: Electron accepted them but never showed them. Zepper now opens them as a small window above everything, opens Meet's by itself when you switch away from a call (as Chrome does), and closes it when you come back.
- Zepper's own floating player took over calls (showing your screen-share preview); calls now get the site's call window instead, and don't flicker an audio icon on the tab or show up in the now-playing card. That's any call site (Meet, Zoom, Teams, Discord, Slack…), including calls you're only listening to: a page receiving other people's audio or video counts as a call.
- Notification sounds (Discord's pings, say) put the site in the now-playing card and offered to pause your music. Only media counts now: sound that lasts, from a page that says what's playing or a real video or audio player (embedded ones too).
- A page waiting on its own alert (Google Calendar's reminders, say) set off "Page isn't responding". Pages with a dialog open or waiting aren't checked, and the notice now closes by itself when a page recovers.
- In the command bar, ⌘A then Delete brought back what you'd typed instead of clearing the field. Look-alike history rows (several "YouTube" pages) now show once.

## [0.1.0] - 2026-10-06

The first public version.

### Added

- A welcome and setup on first launch: import history and passwords from other browsers, pick a look, review privacy, and set Zepper as the default browser.
- Automatic updates: new versions download in the background, an Update button restarts into them, and quitting installs them too.
- Screen sharing like Chrome's: choose a tab, a window or a whole screen, with the tab's sound or the Mac's (macOS 14.2 and later).
- Tabs show when they're using the camera, microphone or screen.
- Essentials can be rearranged anywhere in the grid and given an emoji instead of the site's icon.
- A light and dark app icon (and macOS's clear and tinted styles) that follows your Mac's icon style, open or not.
- Pop-up blocking that only stops floods: windows you open are never blocked, and sites can open a couple on their own. Always Allow from the notice, or Allow, Auto or Block per site from the lock icon.
- Settings for updates (status, Check Now, background downloads), each site's permissions (with a reset), and what macOS lets Zepper use.
- Spaces with gradient themes and optional separate sign-ins (profiles).
- A vertical sidebar with Essentials, pinned tabs, nestable folders, drag and drop, split view and compact mode.
- Tidy Tabs: groups tabs into folders with Apple Intelligence (macOS 26 and later), or by site.
- On-device intelligence: summarise or ask about a page, translate pages, search history by meaning, and suggestions to close tabs you haven't opened lately.
- Arc-style captures of elements, regions, the visible page or the whole page.
- Per-site switches for each privacy protection; Essentials per space.
- A built-in password manager: saving and filling passwords, strong password suggestions, passkeys with Touch ID (including passkey autofill), import from Chromium browsers and CSV exports, and export.
- Passkeys from a phone: scan a QR code with an iPhone or Android phone to sign in with its passkeys.
- Chrome Web Store extensions in every space.
- A command bar with search suggestions, open-tab switching and local DuckDuckGo bangs.
- Privacy protections on by default: ad, tracker and cookie-banner blocking, fingerprinting protection, cross-site cookie blocking, HTTPS upgrades, clean links, Secure DNS and Global Privacy Control, switchable per site.
- Private windows, history, downloads, Chrome Web Store extensions and a default-browser option.
- Now-playing card, automatic picture-in-picture and opt-in Widevine for protected video.
- Print, Save Page As, Export as PDF, a PDF viewer, per-site zoom and the usual browser shortcuts.

[Unreleased]: https://github.com/imdewan/zepper-browser/compare/v0.2.7...HEAD
[0.2.7]: https://github.com/imdewan/zepper-browser/compare/v0.2.6...v0.2.7
[0.2.6]: https://github.com/imdewan/zepper-browser/compare/v0.2.5...v0.2.6
[0.2.5]: https://github.com/imdewan/zepper-browser/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/imdewan/zepper-browser/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/imdewan/zepper-browser/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/imdewan/zepper-browser/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/imdewan/zepper-browser/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/imdewan/zepper-browser/compare/v0.1.25...v0.2.0
[0.1.25]: https://github.com/imdewan/zepper-browser/compare/v0.1.24...v0.1.25
[0.1.24]: https://github.com/imdewan/zepper-browser/compare/v0.1.23...v0.1.24
[0.1.23]: https://github.com/imdewan/zepper-browser/compare/v0.1.22...v0.1.23
[0.1.22]: https://github.com/imdewan/zepper-browser/compare/v0.1.21...v0.1.22
[0.1.21]: https://github.com/imdewan/zepper-browser/compare/v0.1.20...v0.1.21
[0.1.20]: https://github.com/imdewan/zepper-browser/compare/v0.1.19...v0.1.20
[0.1.19]: https://github.com/imdewan/zepper-browser/compare/v0.1.18...v0.1.19
[0.1.18]: https://github.com/imdewan/zepper-browser/compare/v0.1.17...v0.1.18
[0.1.17]: https://github.com/imdewan/zepper-browser/compare/v0.1.16...v0.1.17
[0.1.16]: https://github.com/imdewan/zepper-browser/compare/v0.1.15...v0.1.16
[0.1.15]: https://github.com/imdewan/zepper-browser/compare/v0.1.14...v0.1.15
[0.1.14]: https://github.com/imdewan/zepper-browser/compare/v0.1.13...v0.1.14
[0.1.13]: https://github.com/imdewan/zepper-browser/compare/v0.1.12...v0.1.13
[0.1.12]: https://github.com/imdewan/zepper-browser/compare/v0.1.11...v0.1.12
[0.1.11]: https://github.com/imdewan/zepper-browser/compare/v0.1.10...v0.1.11
[0.1.10]: https://github.com/imdewan/zepper-browser/compare/v0.1.9...v0.1.10
[0.1.9]: https://github.com/imdewan/zepper-browser/compare/v0.1.8...v0.1.9
[0.1.8]: https://github.com/imdewan/zepper-browser/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/imdewan/zepper-browser/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/imdewan/zepper-browser/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/imdewan/zepper-browser/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/imdewan/zepper-browser/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/imdewan/zepper-browser/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/imdewan/zepper-browser/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/imdewan/zepper-browser/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/imdewan/zepper-browser/releases/tag/v0.1.0
