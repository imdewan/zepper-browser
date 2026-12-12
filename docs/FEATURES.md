# Features

What Zepper does today, by area. See [ARCHITECTURE.md](ARCHITECTURE.md) for how it's built.

## Welcome and setup

- On first launch, a short setup: bring over your open tabs, history and passwords from other browsers on this Mac, choose a look for your first space, review the privacy protections, turn on-device intelligence on or off, and make Zepper your default browser.
- **Open tabs** come from Chrome, Brave, Edge, Arc, Vivaldi, Opera, Helium, Chromium and Firefox. A browser's first window joins the space you're in and other windows get spaces of their own; pinned tabs stay pinned. From Arc you get its spaces (with their emoji), pinned tabs and folders, today's tabs, and its favourites as Essentials. Tabs load when you open them.
- Every step can be skipped. Settings → General → Import from another browser opens the import step again, and Welcome and setup the whole thing.
- The setup fills the window, on its plain background, with each step in a clean card.

## Window and sidebar

- Vertical sidebar on the left or right, resizable (190–500px), with a window gradient that shows through, plus transparency and corner radius controls
- Top row: traffic lights, extensions, back, forward, reload. Buttons shrink to fit narrow sidebars instead of disappearing. In full screen a sidebar button takes the traffic lights' place
- Address pill with the site's lock (certificate, permissions, cookies, per-site ad blocking), and on hover a copy button and **⋯**, a menu of everything you can do with the page, as in Arc: copy the link (or as Markdown) and share it, Reader Mode, translate, summarise or ask, capture and Portrait Mode, find and zoom, Developer Mode, DevTools and the page's source, print, save and export as PDF, and site settings
- Bottom bar: settings, space switcher (with a "+" for new spaces), downloads with a progress ring
- **Little Window** (⌥⌘N): one page in a small window, with "Open in" your space to move it, still running, into your main window
- **Air Traffic Control** (Settings › Links): links from other apps go to a space or a Little Window by route (contains, starts with, is, site, pattern), everything else where you choose; Arc's routes come along when you import from Arc
- **Easels** (File › New Easel): a canvas in a pinned tab to draw, type, add shapes and images, and keep captures of pages that Refresh takes again as the page is now
- The loading bar above the page fills as the page loads
- **Search in Settings:** the field at the top of Settings' sidebar finds settings in every section by name, description or choice ("dark", "netflix", "french"), and shortcuts by their keys ("⌘T"); what it finds works right there, with the words marked
- Compact mode (⌘S): the sidebar hides and floats back in when you reach the window edge
- New windows (⌘N) open with all your spaces (their sign-ins and Essentials, not their pinned or open tabs), starting on the one you're in, at your window's size; or empty, if you prefer (Settings → General)
- New windows (⌘N) open on the space you're in, with no tabs, at your window's size
- Default browser: links and files opened from other apps open in Zepper (Settings → General)
- Links to other apps (Zoom, Mail, a desktop app's sign-in) ask first, per site and app, then open the app; new tabs and pop-ups made only to reach an app don't stay behind
- **Print preview** (⌘P, or a page's own Print button), as in Chrome: the page as it will print, to Save as PDF or a printer on your Mac, with pages, copies, layout, colour, paper size, margins, scale, headers and footers, and background graphics. Your choices are kept for next time (pages and copies start over), a page that sets its own paper size prints on it, and Save as PDF names the file after the page's title. Print Using System Dialog (⌥⌘P) opens the Mac's own
- Save Page As (⇧⌘S), Export as PDF, Open File (⌘O), View Source (⌥⌘U), and Chromium's PDF viewer
- **Reader Mode** (⌥⌘R, or ⋯ in the address pill): the article on its own, found as Firefox's Reader View finds it, in a clean page with text size and light, sepia or dark (kept for the next one). Done, or Back, returns to the page
- Zoom in Chrome's steps, remembered per site, with a notice to reset; pinch to zoom
- Point at a link to see its address in the page's bottom corner, as in Chrome: the site stands out, the whole address shows if you keep pointing, and it moves to the other corner when the pointer comes near
- **Error pages that say what went wrong,** as Chrome's do: the address couldn't be found, the site refused to connect or took too long, you're offline, too many redirects, an expired or untrusted certificate, a file that moved. Each has a picture, what to try, the error's code and Reload, and one that failed for want of a connection loads by itself once you're back online
- A crashed page keeps its tab and offers Reload; a page that stops responding can be waited for or closed
- Closing a tab with unsaved changes asks first ("Leave site?")
- **Your own shortcuts** (Settings → Shortcuts): click one and press the new keys (⌫ takes it off, Esc keeps it). Keys another command has are offered to move over; the menus' own (Copy, Quit, tabs, Essentials, spaces) can't be given away, and the system's (Spotlight, screenshots) come with a warning that macOS may take them first. Each can go back to its own, or all at once
- **Shift-right-click** shows Zepper's menu (Open Link in New Tab, Copy, Inspect…) even on a site with its own right-click menu, as in Firefox (Settings → Spaces & Gestures turns it off)

## Spaces

- Each space has its own pinned tabs, normal tabs, emoji, gradient theme and, optionally, its own profile: sign-ins (cookies and site data), history, saved passwords and passkeys, downloads list and site permissions:
  - **Start fresh**
  - **Copy from** another space (its cookies, passwords and site permissions; not its history)
  - **Share with** another space
  - A space's own profile goes with it when you delete it, except its passwords and passkeys, which move to the default profile's spaces
- Switch with a trackpad swipe on the sidebar, ⌃1–9, the space dots, or the picker behind the chevron next to the space name
- Right-click a space to rename it, change its icon or theme, set its sign-ins, clear its data, add a folder, unload or delete it

## Tabs

- **Essentials:** a grid of most-used sites per space, using that space's sign-ins; drag them into any order (dropping between tiles works too) or to another space, and give one an emoji instead of the site's icon (Change Icon… in its menu).
- **Pinned tabs** per space, saved across restarts; ⌘W resets and unloads them.
- **Restored on restart:** open tabs and Essentials come back (both can be turned off in Settings → Tabs).
- Drag a tab out of the sidebar for a window of its own, or onto another window's sidebar to move it there; its page keeps running
- Drop files or links on the sidebar to open them, between tabs or onto one
- Drag a finished download out of the downloads panel onto a page (to upload it), the tabs or Finder
- Every window comes back when you reopen Zepper, where it was with its spaces and tabs; windows you close yourself are forgotten
- Each tab keeps its back and forward pages (with their scroll positions) when you quit and reopen Zepper, and when Memory Saver unloads it
- **Auto archive** (off unless you turn it on, Settings → Tabs), as in Arc: unpinned tabs you haven't opened in 12 hours (or a day, a week, 30 days) close into Archived Tabs, beside History, to open again for 30 days. Tabs playing sound, in a call or with something typed stay.
- **Memory Saver** (on by default, Settings → Tabs), as Chrome and Brave do it: a tab out of sight for 6, 4 or 2 hours (Moderate, Balanced or Maximum) gives back its memory and reloads when you open it, and when your Mac runs short of memory the tab you used least recently goes sooner. Time your Mac is asleep or locked doesn't count. Tabs you keep coming back to, pinned tabs, tabs that update out of sight (an unread count), and tabs playing sound, in a call, in picture-in-picture, allowed to send notifications or with something typed and not sent stay. Inactive tabs show Chrome's dotted ring around their icon.
- **Unopened tabs** (opened in the background, imported) show their real title and icon, read from the page without loading it.
- **Folders** in the pinned area, nestable: collapse, rename, ungroup or delete with their tabs.
- **Drag and drop:**
  - reorder tabs and folders, and drop into folders;
  - pin or unpin by dragging between the two lists;
  - add to (or reorder) Essentials;
  - move to another space by dropping on its dot.
- **Split view:** up to four tabs side by side, stacked or in a grid, with resizable dividers.
- **Quick View:** click a link to another site and it opens in a card over the page you're on, growing from the link; ⌥-click (Alt-click on Linux) opens any link there. Round buttons beside the card close it, open it as a tab (⇧⌘↩) or open it beside the page in split view; Esc, ⌘W or a click outside close it too, and it shrinks back to its link. While it's open, the tab it's over shows its icon and the address at the top of the sidebar is its page's. Opened as a tab, it keeps its page as it is, back and forward included. Settings → Tabs chooses Click, ⌥-click only, or Off, and a link's right-click menu has Open Link in Quick View.
- **Tidy:** one click groups a space's tabs into named folders, with Undo. It uses Apple Intelligence on the Mac (macOS 26 and later), so nothing leaves your computer; elsewhere it groups tabs from the same site.
- **Tabs you haven't opened lately:** a card above them offers to close them (one ⇧⌘T brings them back) or set them aside in a folder; after 3 days by default (Settings → Tabs).
- Reopen closed tabs, unload tabs, clear unpinned tabs: all of them, or (from the chevron beside Clear) those above or below the current tab, those not opened in a day, 3 days or a week, or those unloaded to save memory.
- **Camera, microphone and screen indicators** on tabs using them, in macOS's colours (camera and microphone together show as one camera).

## Command bar and search

- ⌘T / ⌘L: search, enter an address, or switch to an open tab. An empty bar lists recent tabs and the sites you visit most
- **Top hit:** start typing a site you visit and it completes in the field (`you` → `you|tube.com`); Return goes there (or switches to its tab), → or Tab accepts it, Delete keeps just what you typed
- **Popular sites** you haven't visited yet complete and appear too, from a built-in list of about 330 (one address each: no youtu.be or country copies; no adult, gambling, piracy or scam-prone sites), matched by address or name (`gmail`, `twitter`); shown with a globe, so typing doesn't tell those sites anything
- History matches, ranked by how often and how recently you visited (pages that look the same show once)
- Search engine choice and suggestions
- DuckDuckGo bangs resolved locally (`!yt cats`, `cats !w`, `!gh`), with completions as you type

## Privacy and security

- **Ad blocking:** built in, as Brave Shields does it: the same lists (uBlock Origin's, EasyList and EasyPrivacy, Brave's own and its first-party list, URLhaus's malware list), refreshed every 8 hours, and Brave's scripts. Covers network requests, cosmetic filtering and scriptlets, including YouTube ads.
- **Revoked certificates refused, as in Chrome.** Zepper fetches Chrome's CRLSet itself (the certificates Google blocks or revokes when a certificate authority's keys leak or it misissues), at launch and every 6 hours, from Google's update server as Chrome does, and refuses connections through anything it lists. A block reaches Zepper within hours, without an update. About Zepper shows which CRLSet it has.
- **Protections, on by default.** Each can be turned off in Settings → Privacy, and all of them for one site from the lock icon:
  - **Cookie banners hidden**, with Brave's cookie notice blocker (Fanboy's and uBlock Origin's cookie lists, and Brave's).
  - **Fingerprinting protection,** as in Brave: each site sees its own values this session, so they can't be used to recognise you across sites. Tiny noise on canvas, WebGL and audio readouts; a CPU core count between half your real one and all of it (never more, so sites still use your cores); two made-up plugins after Chrome's PDF viewers; on Apple silicon, one of the common chips as the graphics card. The page, its frames and its workers all see the same values (sign-in checks compare them). WebRTC is kept to the public network interface, and Do Not Track isn't sent (only Global Privacy Control). EFF's Cover Your Tracks reports a randomized fingerprint.
  - **Cross-site cookies blocked:** third-party requests can't set or send cookies (sign-in frames from Google, Microsoft and Apple still work).
  - **HTTPS upgrades** for plain-HTTP pages, falling back for sites without HTTPS.
  - **Clean links:** click identifiers (fbclid, gclid, msclkid…) are removed and Google AMP pages open on the real site.
- **HTTPS first:** typed addresses go to HTTPS, falling back to HTTP only when a site has no HTTPS; plain-HTTP pages show an open padlock ("Not secure").
- **Secure DNS:** DNS over HTTPS, automatic or through Cloudflare, Quad9 or Google.
- **Certificate errors** get their own page, and sites asking for a client certificate let you choose (or send none).
- **Clear browsing data:** history (by time range), cookies and site data, cached files and the downloads list, across every space.
- **Downloads:** opening a program or installer asks first.
- **Pop-ups** have no address bar, so their title shows the site you're on.
- **Pop-up floods blocked:** windows you open by clicking are never blocked, and a site can open a couple on its own (sign-in, payment, a call's companion window); one that keeps opening them is stopped, with **Always Allow** on the notice. Per site, from the lock icon: Allow, Auto (the default) or Block (only after a click).
- **Site permissions** in Settings → Privacy: what you've allowed or blocked for each site, with a reset, and whether macOS lets Zepper use the camera, microphone and screen (with a shortcut to System Settings).
- **Pop-up blocking:** pages can open tabs and windows only right after a click or key press; blocked ones can be opened from a notice.
- **Private windows** with an in-memory session.
- **Global Privacy Control** and Do Not Track.
- **Browser identity:** Chrome, Edge, Firefox, Safari or custom, with matching client hints.
- **Site panel:** certificate viewer, permissions, and cookies and site data per domain.
- **Page dialogs** name the site asking, block spam, and include HTTP sign-in.
- **Force Paste** in a text field's right-click menu types the clipboard in, for sites that block pasting.

## Passwords and passkeys

- **A password manager, built in.** Saved logins appear under sign-in fields (↓ and Return work too), including email-first sign-in steps, forms inside web components and sign-in frames embedded in a page; other pages of the same site get them as well. After you sign in with a new or changed password, Zepper offers to save it. Everything stays on your Mac, encrypted with a key kept in your Keychain.
- **Strong passwords:** sign-up and change-password fields offer a generated one (in Apple's style, like `xetbaz-fikmo4-Rykgub`), filled into both boxes and saved once you sign up.
- **Passkeys:** sites can create and use passkeys saved in Zepper, confirmed with Touch ID or your Mac's password, and passkey autofill under username fields works too.
- **Passkeys from your phone:** choose **Use a phone…** on a passkey sheet and scan the QR code with your iPhone or Android phone; its passkeys (iCloud Keychain, Google Password Manager) sign you in. Bluetooth checks the phone is nearby. Builds signed with Apple's browser entitlement can also hand a request to macOS for iCloud Keychain, a phone nearby or a security key.
- **Import** straight from Chrome, Brave, Edge, Arc, Vivaldi, Opera, Helium or Chromium on this Mac, or from a CSV export from Apple Passwords and Safari, Firefox, 1Password, Bitwarden, LastPass, Proton Pass and others. **Export** as CSV.
- **Settings → Passwords:** search, show (after Touch ID), copy, edit and delete passwords; delete passkeys; and the sites where you chose never to save.

## Apple Intelligence (on the Mac)

Everything here runs on your Mac with Apple's on-device models (macOS 26 and later); nothing is sent anywhere.

- **Summarise or ask the page** (⇧⌘A, or ⋯ in the address pill): a summary streams in as soon as the panel opens; follow-up questions are answered from the parts of the page most related to them.
- **Translate pages:** when a page isn't in your language, ⋯ in the address pill offers to translate it. Paragraphs on screen are translated first, links and formatting are kept, text added later is translated too, and the original comes back with one click. The faster model is used when its languages are downloaded (System Settings → General → Language & Region → Translation Languages).
- **Search history by meaning:** on the History page, a query of a few words shows Best matches by meaning, re-ranked by Apple Intelligence. The index lives with your history and goes when history is cleared.
- **Tidy Tabs** (see Tabs).

## Developer Mode

- On by itself for local sites (localhost, `.test` and `.local` addresses, 127.0.0.1 and your network); turn it on for any other site with ⌥⇧⌘D or from its tab's menu. It stays on for that host from then on (Settings › Developer lists them)
- A bar over the page: the full address (scheme, host and port, path), and buttons to copy it, capture in Portrait Mode, take a capture, open the Console, Network or Inspect, extensions, split view, and turn Developer Mode off for the site
- DevTools (on any tab) dock in the tab as in Chrome, with the device toolbar, and DevTools' own menu to dock them on another side or in a window of their own (remembered). ⌥⌘I for Elements, ⌥⌘J for the Console, ⌥⌘C to pick an element; the developer bar's buttons switch panels, and the panel that's showing closes them. The page's corners are square while DevTools are open
- **Portrait Mode:** the page framed like a window on white, a colour from the slider, or your desktop picture; copied to the clipboard, with Save, Show in Finder and drag
- Its tab has a caution-tape outline in the sidebar

## Captures

- ⇧⌘2 freezes and dims the page. Hover to highlight an element and click to capture it, or drag a region; Visible (V) and Full page (F) take the screen or the whole page; Esc cancels.
- Captures are copied to the clipboard and marked with their pixel density (Retina captures open at their real size). A card offers Save (full pages save straight to Downloads), Show in Finder and Retake, and the thumbnail drags into other apps.

## Media

- **Now-playing card** for audio in other tabs: play/pause, mute, hide. It offers to pause other tabs when something new starts. Only media counts (a video or audio player, or a page that says what's playing), not notification sounds or call audio.
- **Picture-in-picture:**
  - automatic when you leave a playing video; leaving a call (camera or microphone on) opens the site's own floating call window instead, as Chrome does (Google Meet), and it closes when you come back;
  - a rounded, resizable floating player that you drag from anywhere, shaped to the video (Shorts upright), for a video in the page, in an embedded player (another site's, in a frame) or in a web component; the page keeps its size, so Shorts stay on their video;
  - controls laid out as Chromium's: the site, Back to tab and close; ±10s and play/pause; the time, mute and a progress bar to seek with, and previous and next when the site has them; plus keyboard shortcuts.
- **Protected video:** opt-in Google Widevine, through castLabs' Electron, with VMP signing.
- **Screen sharing** (Meet, Zoom, Teams…): a picker with your other tabs, windows and screens.
  - A tab can share its sound (and keeps playing for you).
  - A window or screen can share your Mac's sound, minus Zepper's own, so a call doesn't hear itself back (macOS 14.2 and later; macOS asks the first time).

## Updates

- Zepper checks for a new version in the background and downloads it. An **Update** button then stays at the top of the sidebar until you click it, which restarts into the new version; quitting installs it too. Until then it takes the place of the extensions, back and forward buttons (⌘[ and ⌘] still work).
- About Zepper (or Zepper › Check for Updates…) checks straight away and shows where it's at; so does Settings → General, which can also turn background downloads off.
- Installed somewhere Zepper can't replace itself (straight from the disk image, say), the button opens the download page instead.
- About Zepper › Credits: everything Zepper is built on, with each license in full, and Chromium's own credits in a tab.

## Extensions, downloads and history

- **Extensions:**
  - Chrome Web Store installs and an extensions panel with pinning.
  - Settings → Extensions to turn extensions on or off, open their options, or remove them.
  - An optional extensions row.
  - Extensions that work on the page you use them on (Chrome's activeTab) reach it once you click them, as in Chrome: that tab, until it goes to another site; not your other pages, and they don't send your cookies to other sites.
  - Tested with popular extensions: password managers (1Password, Bitwarden, LastPass), MetaMask, uBlock Origin Lite, Privacy Badger, Dark Reader, Grammarly, Vimium, GoFullPage, ColorZilla, Google Translate, SponsorBlock, Return YouTube Dislike, Video Speed Controller, Wappalyzer and React Developer Tools. Tampermonkey (it needs Chrome's user scripts API) and Adobe Acrobat don't work yet.
- **Downloads window:** progress, pause/resume, open, Show in Finder, Move to Trash, and the site each download came from. A toast says what's downloading as it starts. You choose the save location, or have Zepper ask each time.
- **History page** (⌘Y): search, delete entries, and clear the last hour, today or everything. History can also be cleared on quit.
- **History import** from Chrome, Brave, Edge, Arc, Vivaldi, Opera, Helium, Chromium, Firefox and Safari (in the welcome and setup). Pages you'd already visited keep the higher visit count, so importing twice changes nothing.

## On Linux

- The same Zepper, on x64 and arm64: an AppImage (which updates itself), a `.deb` for Ubuntu, Debian and Mint, and an `.rpm` for Fedora and openSUSE.
- The sidebar starts on the right, so the window's buttons (minimise, maximise, close) are at the end of its top row, in the window's top-right corner, and the window's corners are rounded. **Settings → Appearance → Use the system title bar** gives windows your desktop's own title bar and borders instead, showing the page you're on (Alt shows the menu bar, as in Firefox), with a sidebar button beside Extensions.
- Shortcuts use Ctrl where a Mac uses ⌘, and the few that would clash on Linux take Chrome's Linux keys: Ctrl+H for history, Ctrl+J for downloads, Ctrl+Shift+I and F12 for DevTools, Ctrl+Shift+J for the Console, Ctrl+Page Down and Ctrl+Page Up for the next and previous tab, Ctrl+Alt+Page Down and Up for spaces, Ctrl+Alt+1–9 for a space, Ctrl+Alt+= and Ctrl+Alt+− for split panes. F5, Ctrl+F5, Alt+← and Alt+→ work too. Every label in the app shows the Linux keys.
- Saved passwords are encrypted with a key in your desktop's keyring (GNOME Keyring or KWallet). Showing them doesn't ask first, as in Chrome on Linux.
- As your default browser (Settings → General, through `xdg-settings`), links and files from other apps open in Zepper, in the window that's open.
- History and open tabs import from Chrome, Brave, Edge, Vivaldi, Opera, Chromium and Firefox (and the Snap and Flatpak Firefox); passwords from a CSV export.
- Memory Saver reads how much memory is left from `/proc/meminfo`.
- macOS's own features aren't there: Apple Intelligence, passkeys through macOS (iCloud Keychain, a phone, security keys), Touch ID, the app icon styles and sharing the computer's sound with a screen.

## Gestures

- Two-finger swipe on a page to go back or forward, as in Chrome: an arrow slides in from the page's edge with your fingers, a ring filling as you go, and fills in the space's colour once letting go will navigate
- Two-finger swipe on the sidebar to switch spaces
