# Architecture

Zepper is an Electron app: Chromium renders the pages and the browser's own UI is HTML. This page explains how it's put together.

## Processes and layers

Each window is a `BrowserWindow` with three kinds of content stacked on top of each other:

1. **Chrome** (`src/renderer/src/chrome/`): the window's own web contents. It draws the sidebar, the window background and the empty "content card" behind the page.
2. **Tabs**: one `WebContentsView` per loaded tab, placed over the content card (one view, or several in split view), with rounded corners.
3. **Overlay** (`src/renderer/src/overlay/`): a transparent `WebContentsView` on top. It hosts everything that must float above pages: the command bar, popovers, settings, dialogs, toasts, the floating sidebar in compact mode. Its size changes with what it shows (`hidden`, `corner` for toasts, `peek`, `full`), so pages stay clickable when it isn't needed.

The picture-in-picture player (`src/main/pip.ts`) moves a tab's view into a small floating panel window, with its own controls view (`src/renderer/src/pip/`).

## State flows one way

The **main process owns all state**. Renderers never change it directly:

- Main sends each window's renderers a **snapshot** (`Snapshot` in `src/shared/types.ts`): spaces, tabs, folders, settings, downloads and so on. Snapshots are coalesced to at most one per frame.
- Renderers send **commands** (`Command`, a tagged union) over IPC. Main applies them and sends a new snapshot.
- One-off UI events (open the command bar, start renaming) go from main to a renderer as `UiEvent`s.

`src/preload/index.ts` exposes this as `window.zepper`. When the UI is opened in a plain browser during development, `src/renderer/src/bridge.ts` substitutes a mock with sample data.

## Main process

| File                                     | Responsibility                                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                               | Startup: user agent, Widevine wait, opening the first window, quitting                                                                                                                        |
| `hub.ts`                                 | Services shared by all windows (history, settings, ad blocking, extensions, downloads, Widevine), IPC routing to the window that owns the sender, and setting up each browsing session        |
| `browser.ts`                             | One window: spaces, tabs (Essentials, pinned, normal), the pinned-area folder tree, split view, layout, menus, permissions, page dialogs, gestures, persistence                               |
| `compat.ts`                              | Browser identity (user agent and client hints) and site-compatibility switches handed to pages                                                                                                |
| `adblock.ts`                             | Ghostery's engine, Brave's lists (rules it misreads left out: filter-safety.ts); blocking, hiding, allowlist                                                                                  |
| `extensions.ts`                          | Chrome extension APIs (`electron-chrome-extensions`) and the Chrome Web Store, plus enable/disable/remove                                                                                     |
| `downloads.ts`, `history.ts`, `bangs.ts` | The download list, browsing history, and local DuckDuckGo bang resolution                                                                                                                     |
| `site.ts`                                | Per-site permissions, captured certificate chains, and the certificate check (Chromium's, then Chrome's CRLSet, `crlset.ts`)                                                                  |
| `updater.ts`                             | Zepper's own updates: checks GitHub Releases, downloads and unpacks the new version, and installs it when Zepper quits                                                                        |
| `ai.ts`, `tidy.ts`, `semantic.ts`        | The on-device intelligence helper (started on demand, stopped when idle), Tidy Tabs, and history search by meaning                                                                            |
| `shields.ts`, `zoom.ts`, `capture.ts`    | Privacy protections (link cleaning, HTTPS upgrades, fingerprinting seeds), per-site zoom, and screen captures                                                                                 |
| `vault.ts`, `importers.ts`               | The password manager's encrypted store (passwords and passkeys), and importing from other browsers and CSV exports                                                                            |
| `autofill.ts`, `password-settings.ts`    | The password popup (dropdown, save offers, passkey sheets) and Settings › Passwords                                                                                                           |
| `authenticator.ts`, `passkeys.ts`        | Zepper's passkey authenticator, and checking pages' WebAuthn requests (with macOS's passkeys as an option)                                                                                    |
| `native.ts`, `hybrid.ts`, `cbor.ts`      | The credentials addon (`native/credentials`: Touch ID, Keychain reads, Bluetooth, macOS's passkeys), passkeys from phones, and CBOR                                                           |
| `sync.ts`, `sync-model.ts`               | Zepper Sync: the main window's spaces, pins and folders, sealed (`shared/sync-protocol.ts`) and sent through the sync server (`shared/sync-relay.ts`, `sync-server/`); see [SYNC.md](SYNC.md) |
| `persist.ts`, `settings-store.ts`        | Atomic, debounced JSON files under the user data folder                                                                                                                                       |
| `archive.ts`, `load-progress.ts`         | Archived Tabs (auto archive's, `archive.json`), and how far each page has loaded (its requests counted per session) for the bar above it                                                      |
| `easels.ts`, `arc-routes.ts`             | Easels' items and images (`easels/`), and reading Arc's Air Traffic Control routes for Settings › Links                                                                                       |
| `devtools-server.ts`                     | Development-only debug endpoint (see below)                                                                                                                                                   |

### Windows

- **The main window** is persisted (`zepper-state.json`): spaces, tabs, folders, splits, sidebar width and window bounds.
- **New windows** (⌘N) open on the current space (its look and sign-ins) with no tabs, at the size of the window you're in. They aren't saved. Closing the main window leaves other windows open; ⌘N then brings the main window back.
- **Private windows** get an in-memory session that is cleared when the window closes.
- **Little Windows** (`BrowserKind` `'little'`, ⌥⌘N, or a link Air Traffic Control sends there) hold one page under a slim bar (`chrome/LittleBar.tsx`) instead of the sidebar. They aren't saved, new tabs they open go to the main window, and "Open in" moves the page, still running, into a space there (`Hub.moveLittleTab`, the same `releaseTab`/`adoptTab` as dragging a tab between windows).

### Easels

An Easel is a pinned tab at `zepper://easel/<id>`. Its view isn't a web page: it loads Zepper's own `easel.html` in the UI session, with only the Easel preload (`preload/easel.ts`), and `Hub` answers its requests (load, save, images, refreshing a capture) only from that page, showing that easel, in its top frame. Images and captures are files in `easels/<id>/`, served by the `zepper-easel` scheme in the UI session only. A capture keeps where it came from (address, the area in CSS pixels, the window's width, its profile), so Refresh loads the page out of sight in that profile and captures the same area again.

### Sessions and profiles

Each space has a `profile`. `'default'` is Electron's default session, which Essentials and extensions also use. Any other value is a persistent partition (`persist:space-<id>`) with its own cookies, storage and cache. `Hub.profileSession()` creates sessions on demand, and `Hub.attachSession()` wires every one up the same way: ad blocking, permissions, certificates, the page preload, headers and downloads.

Permission requests (camera, microphone, location, notifications…) show Zepper's prompt unless the site already has a decision. Electron's permission checks can only answer yes or no, so a page would see every undecided permission as "denied", and sites that look before they ask (Google Meet, Zoom, Teams) would report themselves blocked. The page preload makes undecided permissions read as "prompt" in `navigator.permissions` (and `Notification.permission` as "default"), from the list of the site's refusals it's given at load; device names stay hidden until you allow. Allowing the camera or microphone also asks macOS for access, or points you to System Settings if it was refused there.

Filter fixes reach every Zepper without an update: `filter-fixes.json` in this repository (`dropRules`, rules containing any of the texts; `dropLists`, a Ghostery CDN list's name or part of a list's address; `paused`, ad blocking off). `AdBlock` reads it soon after starting and every hour, and builds its engines again when it changes (each saved engine records the fixes it was built with). It, and the update feed, come through `zepper-fetch.ts`'s session, which no page uses and the ad blocker doesn't watch. Every new engine is also checked against requests no list should block (`filter-safety.ts`); the rules that do are left out. In an emergency, edit the file on `main`: Zepper 0.2.7 and later pick it up within the hour. `ZEPPER_FILTER_FIXES_URL` points a development copy at another file.

Links to other apps (`claude:`, `zoommtg:`, `mailto:`; `shared/app-links.ts` says which) go through `Browser.requestAppLink`: Electron's `openExternal` request is always answered no, and Zepper asks and opens the app itself, so the answer doesn't depend on the page still being there. It also catches what Electron doesn't ask about: windows opened on such a link, and new tabs redirected to one. A prompt belongs to its tab: it's withdrawn when you switch away, and shown again when you're back.

A tab's page can't change session. When a tab moves to a space with a different profile, it is reloaded in the right one (`Browser.rehome`).

Each profile also has its own data (`profiles.ts`): history and history by meaning, saved passwords and passkeys, and site permissions, in `profiles/<id>/` (the default profile's files stay at the top of the user data folder). Downloads are one list, each marked with its profile. A page uses its own profile's data, found from its session (`Hub.profileOf`): autofill and passkeys, permission prompts and checks, history visits, downloads. The window's UI (command bar, history page, downloads panel, Settings › Passwords and site permissions) shows the active space's. When no space uses a profile any more, its passwords and passkeys move to the default profile and the rest is deleted (`Profiles.retire`). Spaces with their own profile from before this started with a copy of the shared passwords and site permissions (`Profiles.separate`, once).

### Pinned area and folders

A space's pinned area is a tree: `space.pinnedItems` and each folder's `items` hold tab and folder ids in order. That tree is the source of truth. `this.tabs` keeps pinned tabs in the same flattened order, so code that walks tabs in sidebar order (cycling, ⌘1–9) works unchanged. Every move goes through `Browser.dropItem`, which drag and drop and the context menus both use.

## Pages: `src/preload/page.ts`

This runs in every frame of every page (iframes too: `nodeIntegrationInSubFrames`, still sandboxed and isolated) before the page's own scripts. Per-site protections follow the top-level site, so an embedded frame gets that site's fingerprinting noise:

- **Cosmetic filtering.** Hiding rules and scriptlets are fetched synchronously, so they apply at document start (that's what defeats YouTube's ads). Generic rules follow as the page renders.
- **Compatibility.**
  - Hides Chromium-only APIs when presenting as Firefox or Safari.
  - On Google's sign-in page, fills in `window.chrome` (and hides passkeys when the system's can't be used).
  - Refuses Widevine while it's turned off, and notices which sites ask for it.
- **Dialogs.** `alert`, `confirm` and `prompt` are routed to Zepper's own dialog through a synchronous IPC call that main answers when you respond.
- **Swipes.** Two-finger horizontal swipes are classified (vertical scroll, horizontal scroller, page-handled, or a swipe) and reported for back/forward.
- **Sign-in fields.** Focus on a username or password field is reported (with the field's position) so Zepper can show the passwords dropdown; the chosen login is filled through the native value setter, so frameworks notice. A sent password is reported only so Zepper can offer to save it.
- **Passkeys.** `navigator.credentials.create()` and `get()` for public-key credentials go to Zepper (`src/preload/webauthn.ts`), which answers with real `PublicKeyCredential` objects. Conditional requests (passkey autofill) wait for you to pick a passkey under the username field.

Code run in the page's main world goes through `contextBridge.executeInMainWorld` and must be self-contained.

## On-device intelligence

`native/zepper-ai/main.swift` is a small Swift program built with `npm run build:native` and bundled as `Resources/bin/zepper-ai`. `ai.ts` starts it when needed and talks to it over stdin and stdout, one JSON request per line; it exits after a few idle minutes. It uses:

- **Foundation Models** (Apple Intelligence) for Tidy Tabs (guided generation with `@Generable`), page summaries and answers (streamed), and re-ranking history matches.
- **NaturalLanguage** contextual embeddings for history search by meaning, and language detection.
- **Translation** for translating pages, a paragraph at a time as attributed text, so each translated piece maps back to the text node (and link) it came from.

Everything runs on the Mac. Where Apple Intelligence isn't available, Tidy Tabs groups by site and the other features stay hidden.

## Passwords and passkeys

- **The vault** (`vault.ts`) is one file in the profile, `passwords.vault`, encrypted with Electron's `safeStorage` (the key Chromium keeps in the macOS Keychain). Logins are matched to pages by origin, then by site (`tldts`): accounts.example.com is offered what was saved on example.com, and an `http` login is offered on the `https` page of the same host, never the other way round. If the file can't be decrypted (the Keychain key changed), it's set aside rather than overwritten.
- **The popup** (`autofill.ts`, `src/renderer/src/autofill`) is a small borderless child window, so it has a real shadow and never takes focus from the page; the page passes arrow keys and Return on while the list is open. A login is filled only when you choose it, only into the frame it was listed for, and only on HTTPS (or local development) pages. A password typed into a form is held until the page navigates (a failed sign-in usually doesn't), then offered for saving; one Zepper suggested is saved without asking.
- **Passkeys** (`authenticator.ts`): P-256 keys made and kept in the vault, with a "none" attestation, Zepper's own AAGUID, and the signature counter left at 0, as other passkey providers do. User verification is Touch ID or the Mac's password through LocalAuthentication (`native/credentials/system.mm`), asked when the site prefers or requires it. Main checks every request itself (`passkeys.ts`): the origin comes from the frame, the relying party must be that site or a parent domain (never a public suffix), and only a visible tab's top frame gets a sheet.
- **Phones** (`hybrid.ts`, FIDO's hybrid transport, "caBLE v2", as in Chromium's `device/fido/cable`): the QR code carries a fresh P-256 identity key and a secret; the phone advertises a short message over Bluetooth, encrypted with a key derived from that secret (`native/credentials/ble.mm` scans for it); both connect to the phone maker's relay (`cable.auth.com` for Apple, `cable.ua5v.com` for Google, or a hashed name), run a Noise KNpsk0 handshake keyed by the QR secret and the advert, and the request goes over it as CTAP2 (makeCredential or getAssertion). The client data is built in main, as for Zepper's own passkeys.
- **macOS's passkeys** (iCloud Keychain, a phone nearby, security keys) are offered as "Use another device…" when Zepper is signed with `com.apple.developer.web-browser.public-key-credential`, which Apple grants on request (`npm run dist:browser`, see Packaging). They run through AuthenticationServices in the main process (`native/credentials/passkeys.mm`), the process holding the entitlement.
- **Importing** (`importers.ts`): Chromium browsers keep logins in a SQLite file (`Login Data`) with passwords encrypted by AES-128-CBC under a key derived from a Keychain item (for Chrome, "Chrome Safe Storage"). Zepper reads that item through Security.framework, so macOS asks you to allow it, and reads a copy of the database with `node:sqlite`. Some browsers' folders are protected by macOS until you give Zepper Full Disk Access. CSV exports are matched by column names, so most password managers' files work.
- **Showing or exporting passwords** in Settings asks for Touch ID (or the Mac's password) first, then not again for two minutes (`password-settings.ts`).

## Protected video

Zepper uses castLabs' Electron build. Widevine is opt-in: while it's off, `components.updatesEnabled` stays false so nothing is downloaded. castLabs' updater can only install on a launch where updates were on from the start, so turning Widevine on restarts Zepper once. Streaming services also need a production VMP signature (see the README).

## Development

- `npm run dev` runs Zepper with hot reload for the UI. Main-process changes need a restart.
- In development, a debug server listens on `127.0.0.1:9876`. It answers local tools only (requests from web pages are refused):
  - `/snapshot` and `/state`: what the window holds.
  - `/command`: send a command.
  - `/capture`: screenshots of each layer.
  - `/eval`: run code in the active page.
  - `/move`, `/drag`, `/wheel`: input.
- A second, isolated instance can run alongside your own: `ZEPPER_PROFILE=<folder> ZEPPER_DEBUG_PORT=9877 node_modules/.bin/electron .` (after `npm run build`). Stop it by the process listening on its port: `kill $(lsof -ti tcp:9877 -sTCP:LISTEN)`. It keeps animating when other windows cover it, and its background tabs stay at full speed; with `ZEPPER_BENCH=1` too, they go to the background as for everyone else (for measuring memory).
- `npm run check` runs type checking, ESLint and Prettier; CI runs the same on every push.

## Screen sharing

`getDisplayMedia` requests go to `Browser.chooseShareSource()`, which gathers your other tabs and, through `desktopCapturer`, windows and screens with previews, then shows the picker (`SharePicker.tsx`) in the overlay. A tab is shared as its `WebFrameMain`, with its sound if asked (`enableLocalEcho` keeps it playing for you). A window or screen can carry the Mac's sound: Chromium's Core Audio tap (`MacCatapLoopbackAudioForScreenShare`, macOS 14.2+, which needs `NSAudioCaptureUsageDescription` in Info.plist), asked for as `loopbackWithoutChrome` so Zepper's own sound (a call's other voices) isn't sent back.

## Updates

`updater.ts` reads electron-builder's `latest-mac.yml`, published as `Zepper-update-mac.yml` (so the release page, which lists files alphabetically, shows the `.dmg` first), from the latest GitHub release a few seconds after launch and every four hours. A newer version's zip is downloaded, checked against the feed's sha512, unpacked with `ditto` (which keeps the signature intact) into `Updates/` in the profile, and checked again (bundle id, version, `codesign --verify`). The sidebar then shows Update. Installing happens on quit: a small shell script waits for Zepper to exit, swaps the app bundle (restoring the old one if that fails), and reopens it when you clicked Update. This avoids Squirrel.Mac, which only trusts updates signed with a Developer ID. `ZEPPER_UPDATE_FEED` points a build at another feed (a local folder served over HTTP, for trying an update), and `ZEPPER_PROFILE` gives a packaged copy a profile of its own.

## Packaging

`npm run dist` builds the app with electron-builder. Its `afterPack` hook (`scripts/after-pack.cjs`) flips Electron's fuses (no running as Node, no Node debugging flags, app code only from the integrity-checked asar, cookies encrypted on disk) and then VMP-signs, in that order, because the signature covers the framework binary the fuses change. Last, it re-seals the app with an ad-hoc signature, since VMP signing adds a file inside the framework; Apple code signing, when there's a Developer ID, replaces it. electron-builder packages a copy of the Electron runtime staged by `scripts/stage-electron.mjs`, because `npm run brand:dev` renames the development copy. Hardened-runtime entitlements (`build/entitlements.mac.plist`) allow JIT, the Widevine library, and the camera, microphone and location for sites you allow. The app registers for `http`/`https` links and web page files, so it can be the default browser.

Each release should include `Zepper-update-mac.yml` (which `npm run dist` copies from `latest-mac.yml`) and the `.zip` alongside the `.dmg`: they're the update feed. For Linux, the Linux workflow adds the packages and `latest-linux.yml` and `latest-linux-arm64.yml` (see Linux).

`npm run dist:browser` (with `ZEPPER_PROVISIONING_PROFILE` pointing at the Developer ID profile Apple issues with the browser entitlement) adds the app identity and `com.apple.developer.web-browser.public-key-credential` to the main app's entitlements only. Electron's helper apps have no profile, and macOS stops any process claiming a restricted entitlement without one.

## Linux

The same code runs on Linux; the differences are kept to a few places.

- **Window:** `Browser.start()` gives Linux windows the desktop's frame when `systemTitleBar` is on (with the menu bar auto-hidden, and the page's title as the window's), or none, with `WindowButtons.tsx` at the end of the sidebar's top row and a see-through window outside the corners `.window[data-rounded]` rounds. The renderer knows the platform from `document.documentElement.dataset.platform` (set in `bridge.ts`) and `isLinux`/`isMac` in `util.ts`; the window is solid there (no vibrancy). `defaultSettings()` puts the sidebar on the right on Linux.
- **Shortcuts:** `src/shared/shortcuts.ts` has the Linux keys for the shortcuts that would clash (`LINUX_SHORTCUTS`). The menu takes its accelerators from it (`linuxAccelerator`), and every label goes through `shortcut()` in `util.ts`, which writes "⇧⌘T" as "Ctrl+Shift+T".
- **macOS-only parts** check `process.platform`: the native helpers (`build-native.mjs` builds nothing on Linux, and `native.ts` returns null), Apple Intelligence (`ai.ts`), macOS's permission checks, the Dock, and traffic lights. Passwords use `safeStorage`'s async calls, which reach the Secret Service (GNOME Keyring, KWallet) on Linux.
- **Links from other apps** arrive on the command line (`linksIn()` in `index.ts`), at launch and through `second-instance`.
- **Packaging:** `npm run dist:linux` stages castLabs' Linux runtimes (`stage-electron.mjs linux`) and builds the AppImage (with electron-builder's static runtime, `toolsets.appimage`), `.deb` and `.rpm` for x64 and arm64. The `.deb` and `.rpm` install an AppArmor profile, which Ubuntu 24.04 and later need for Chromium's sandbox. The Linux workflow (`.github/workflows/linux.yml`) builds them and tries each on Ubuntu, Debian, Fedora, openSUSE and Arch (`scripts/smoke-linux.sh`), then adds them to a release.
- **Updates:** the AppImage replaces itself (`updater.ts`, from `latest-linux.yml` or `latest-linux-arm64.yml`); a `.deb` or `.rpm` gets the Download button.

## License

Zepper is licensed under the GPL-3.0 (only). Its dependencies are under permissive or GPL-compatible licenses (MIT, BSD, MPL-2.0); `electron-chrome-extensions` (`src/main/extensions.ts`), once GPL-3.0, is MIT since 4.10.
