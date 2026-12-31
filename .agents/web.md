# The browser page (`web/`)

A static page in the manner of a macOS desktop, drawn in the DOM: windows
(the page's own window manager) on a wallpaper, a Dock at the bottom, a
transparent top bar (menus, resource meters, the Control Center) and a
launcher with the apps in folders. The kernel's console and the other
terminals ([wterm](https://wterm.dev/); more sessions over vsock) are
tabs of Terminal windows; the guest's display, the guest preview
(Browser), Settings and System, an app's installer and the guest's
Wayland apps are windows too. Built with React and Tailwind (v4, a dark
and a light theme after Vercel's Geist), Vite (client) and Nitro (server and route
rules), on the SDK from source. The top-level README.md describes it for
users.

## Files

`web/index.html`: the inline error bootstrap, the wallpaper's first paint
(from localStorage `kw.wallpaper-hint`, before any module runs) and a
splash (a small ring on the page's background, the same under every
desktop theme; it turns red for a failure before the page module runs),
which React replaces with the desktop. In `web/src/` (most files are described at
their top):

- Entry and state: `main.tsx` (entry: config, renders the app, preflight
  with the SDK's `checkSupport()`), `config.ts` (the settings, kept in
  localStorage, documented at its top), `store.ts` (the UI state, read
  with `useStore()`), `ui.ts` (`KW.ui`: the imperative API boot.ts and
  main.tsx drive, plus `nextSettings()`), `kw.ts` (`window.KW`),
  `prefs.ts` (the page's small preferences, localStorage `kw.<name>`),
  `focus.ts` (whether keys typed somewhere are the guest's or the page's),
  `hooks.ts`, `format.ts`.
- The machine: `boot.ts` (terminal and boot, a separate chunk loaded only
  after the preflight passes), `sdk.ts`, `net.ts` (Wisp, and the
  plain-HTTP hosts answered with `fetch()`), `tailscale.ts` (the Tailscale
  option: its saved keys, login link and status), `apk.ts` (apk index
  prefetch), `download.ts` (files the page fetches for the guest),
  `drop.ts` and `upload.ts` (host files dropped on the page, into the guest),
  `transfers.ts` (the record of what moves between the host and the guest),
  `sudo.ts` (root in the guest: `SUDO_SH`, `execAsRoot()`), `data.ts` (the
  data disk), `session.ts` (the suspended session), `autosuspend.ts`
  (suspending in the background and the question on leaving: when,
  decided without a DOM), `display.ts` (the guest display's window, the
  mode offered, keyboard routing), `stats.ts` (the resource sampler),
  `ports.ts` (the guest's listening TCP servers, from the sampler's read),
  `preview.ts` and `preview-ws.ts` (the guest preview's page side),
  `open.ts` (the guest's `open` and `xdg-open`, host commands: a URL on the
  guest's own address in the preview, any other http(s) URL in a new tab,
  each only after the user confirms), `serial.ts` (Web Serial devices on the
  guest's `/dev/ttyACM0..3`), `bluetooth.ts` (the adapter behind the guest's
  hci0: Web Bluetooth's devices through an emulated LE controller), `wayland.ts` and `wayland/` (the guest's Wayland apps: wland
  on vsock and kwshm), `sw.ts` (the service worker's registration and the
  update check), `profile.ts` (`/profile.html`), `android-main.tsx`,
  `android-ui.ts`, `android.css`, `android.ts`,
  `android-manifest.ts`, `android-gpu.ts`, `android-input.ts`,
  `android-term.ts` and `android-wterm.ts` (the root terminal),
  `android-apk.ts`, `zip-read.ts` (the zip reader for app bundles: directory
  and one entry at a time through Blob.slice), `android-bundle.ts` (the bundle
  reader: the format by content, the parts for 64-bit ARM, the refusals), `share-key.ts` (a share link's secret and
  what it derives by HKDF: the room id, the MACs, the check words), `share-words.ts` (the 256 check words),
  `share-signal.ts` (a share's room client: its messages, the socket's ping and way back, the SDP rules),
  `share-wire.ts` (a share's transfer over the data channel: its messages, the parts with back-pressure, each
  part's checks), `share.ts` (a share's two sessions: the order over the room, the checks, Send, the transfer and its
  resume), `sha256-stream.ts` (SHA-256 fed piece by piece),
  `android-cpus.ts`, `android-theme.ts` and
  `android-view.ts` (`/android.html`: The android page, below).
- Desktop themes (`themes/`, `types.ts` tells what one is): the page's
  own look (`unkernel`), `gnome/` and `kde/`, each a stylesheet under
  `:root[data-desktop="<id>"]` and React parts that take the place of the
  top bar, the Dock, the launcher and a window's title bar (`App.tsx`,
  `Window.tsx`). `themes/index.ts` lists them and switches without a
  reload: Settings, Desktop, kept as `kw.desktop-theme`; `?desktop=<id>` for one
  load; without a choice, by the device (`DEFAULT_THEME`): iOS on an iPhone or iPad, Android on an Android device, else KDE. The colour theme (dark or light, `data-theme`) is apart from it.
- The desktop's headless core (`core/`: window manager, commands and
  shortcuts, app registry, Dock pins, stores; no React, no CSS, nothing of
  the SDK but types, so `test/desktop.test.ts` runs it under plain Node).
- The desktop: `wm.ts` (the window manager: the headless core's, `core/`, on
  the page's `desktop`, bound to React and the page's DOM), `wmsnap.ts`
  (the tiles' geometry, re-exported from `core/snap.ts`), `wmfx.ts` (the windows' effects), `appwindows.ts` (which
  launcher app a window stands for, and what the chrome calls it),
  `winmenu.tsx` (a window's menu items, shared by its Dock tile and the
  top bar's app menu), `desktop.ts` (the wallpaper), `pins.ts` (the Dock's
  pins: the desktop's, `core/pins.ts`, in the page's types; `apps/index.ts`
  registers the apps in the desktop's registry), `keys.ts` (the page's commands, registered in the desktop's command
  registry, and its dispatch: the core's `desktop.shortcuts`), `terminals.ts`
  (the terminal actions), `termtabs.ts` (the Terminal windows and their
  tabs), `wterms.ts` (terminals 1-9), `bottom.ts` (keeps a terminal, or
  System's Kernel log, at its bottom when it gets shorter, and tells the
  log whether to follow new lines), `sysapps.ts` (the Settings and System windows),
  `launcher.ts` (how an app runs), `docs.ts` (the Docs window: the docs
  site in a credentialless iframe, in the page's theme), `installer.ts` (an app's install, out
  of sight), `showcase.ts`.
- `apps/`: the launcher's apps (Launcher, below); `apps/sdlwl.ts`,
  `apps/xkms.ts` and `apps/xwl.ts` are what the SDL Wayland games, the
  apps on X on the DRM device and the Xwayland apps share.
- `style.css` (Tailwind theme, the chrome's materials, wterm's colours).
- `components/`: `App.tsx` (layout, viewport, key bar visibility, pinch),
  `Workspace.tsx` (the windows' area; it opens the console's window),
  `Window.tsx` (a window's frame), `SnapPreview.tsx`, `Wallpaper.tsx`,
  `DesktopMenu.tsx` (the bare desktop's menu), `Dock.tsx`,
  `DockStack.tsx` (a pinned group's popover), `TopBar.tsx`,
  `BootIndicator.tsx`, `ControlCenter.tsx` (the Control Center and
  `BarPopover`), `applets/` (the top bar's applets: `Applet.tsx`, what
  they share; `Cpu.tsx`, `Memory.tsx`, `Disk.tsx` and `Resource.tsx`,
  their shared parts; `Network.tsx`; `Ports.tsx`; `Display.tsx` and `Gpu.tsx`, its GPU
  renderers' sections; `Media.tsx` (sound, microphone, camera); `Bluetooth.tsx`,
  `Serial.tsx`, `Usb.tsx` and `Devices.tsx`, their shared parts;
  `Transfers.tsx`),
  `TailscalePanel.tsx` (Tailscale's part of the Network applet),
  `Glance.tsx` (resource helpers the Overview, the widget and the
  applets share), `Charts.tsx`, `Launcher.tsx`, `Installer.tsx`,
  `TerminalTabs.tsx` and `Tabs.tsx`, `KeysHud.tsx`, `KeyHint.tsx`,
  `Keys.tsx` (the key bar), `Menu.tsx`, `Apps.tsx` and `AppShell.tsx` (the
  system apps' portals and frame), `SplitView.tsx` (a sidebar that
  collapses to a drawer in narrow windows), `Settings.tsx`, `Options.tsx`,
  `DesktopSettings.tsx`, `SystemInfo.tsx`, `Overview.tsx`, `About.tsx`,
  `Display.tsx` and `Pad.tsx` (the display's content: rotation, mouse and
  touch input, touch controls), `Preview.tsx` (the Browser's content), `Docs.tsx` (the Docs window's),
  `Ring.tsx` and `ToastView.tsx` (the boot ring of `BootIndicator.tsx`
  and the toast's markup of `Overlays.tsx`, in files of their own so that
  a page without the desktop shows them too),
  `WaylandOutput.tsx`, `Dialog.tsx`, `Overlays.tsx` (the confirm and paste
  dialogs, the Resume card, the toast), `icons.tsx`; `android/`, the
  android page's (The android page, below).

`src/env.d.ts` declares `__KW_BUILD__`,
which `vite.config.ts` defines: the Linux release read from the committed
kernel's banner, the kernel's release tag and the page's commit (empty
where git is missing or the clone is too shallow). `web/public/vm-sw.js` is the page's
service worker (the preview's relay), `web/public/vm-ws.js` the preview's WebSocket shim, `web/server/vm.ts` the preview's server fallback,
`web/server/distros.ts` the built Node server's `/distros/` handler and
`web/server/range.ts` the Range logic it shares with the dev server,
`web/scripts/kernel.ts` what the page runs (below).
`web/public/manifest.webmanifest` makes the page installable (standalone, black); its icons
`icon-192.png`, `icon-512.png` (the whole logo at 6x and 16x), `icon-maskable-512.png` (inside the
border, corners filled, opaque) and `apple-touch-icon.png` are `assets/logo.svg` rendered at 32 px
and scaled nearest neighbour (`magick -filter point`).
`web/vite.config.ts` holds the COOP/COEP headers (Nitro route rules, plus
the dev server's own responses), `__KW_BUILD__`, `virtual:unkernel-kernel`
(the kernel's URLs, the GL renderer's URL and the list of images),
`virtual:unkernel-android` (what the android page runs), the dev
server's `/distros/`, `/_gl/` and `/_android/` middleware, and the build
step that copies the images into the output (below). `web/android.html`
is the android page's document, a page input of the build as
`profile.html` is.

## The page's kernel and distro images

The page runs the base bundle `unkernel.wasm` (the kernel and the base
initramfs, with the data disk template and the SMP patch section) and boots
it with a read-only distro image (`alpine.erofs`, `debian.erofs`) that it
attaches by URL and reads lazily with Range requests (the SDK's
`createKernel({ distro })`, js.md, Disks). `pageSource()` in
`web/scripts/kernel.ts` (described at its top) picks both when the dev
server starts or a page build begins (the `unkernel:build-info` plugin's
`config` hook in `vite.config.ts`, before anything is served or built), and
logs which and why (a build between two lines of `=`). Building or
deploying the page needs no kernel toolchain.

- The source, in this order:
  1. `KW_KERNEL=<file>` and/or `KW_DISTROS=<dir>` (relative to `web/`):
     that base bundle and the images in that directory (`<name>.erofs`, or
     `<name>.ext4` where there is no `.erofs`; `distros.json` there gives
     image ids), the other part from the local build, whatever `KW_LOCAL`
     says.
  2. A local build, when one may be used: `KW_LOCAL=1` forces it,
     `KW_LOCAL=0` forbids it, and by default it is used unless `CI` or
     `VERCEL` is set (a deploy or CI build has no `vendor/` and must ship
     a release). It needs `vendor/build/bundle/unkernel.wasm` (`kernel/build.sh
     base`) and at least one image in `vendor/build/distro/`
     (`kernel/build.sh distro`; both from `kernel/build.sh all`).
  3. Else the newest non-draft release of `pithings/unkernel`
     (`.github/workflows/release.yml`; `KW_KERNEL_RELEASE=<tag>` picks
     one), which must carry `page.json` (`web/scripts/page-assets.ts`, which
     the workflow runs). A release without it (every one before
     v0.2.0-261127-3b71fa5) fails the build with what to do: build locally
     (`kernel/build.sh all`), cut a release, or name a release that has
     it. So a deploy (Vercel) and CI ship a release, never a local build.
  1 and 2 show as "local build" in About (Settings), 3 as the release's tag.
- A release: the build (or a dev server, when it starts) downloads only
  `page.json` and the page loads everything from the release mirror,
  `https://mirror.unkernel.dev/github/pithings/unkernel/releases/download/<tag>/<file>`
  (`KW_MIRROR=<url>` another base), because GitHub serves release assets
  without CORS and the mirror with: Range, one ETag on 200 and 206,
  immutable, for the origins it knows (unkernel.dev, localhost, LAN
  addresses, `*.vercel.app`). The kernels and the Vulkan translator are
  their `.wasm.gz` (the mirror sends files as they are; the SDK gunzips a
  body that starts with gzip's magic, `js/core/load.ts`), the GL renderer
  and the images as they are, and nothing goes into the output;
  `page.json`'s ABI must be this checkout's. The GitHub API gives the
  newest release (60 requests an hour per IP without `GITHUB_TOKEN` or
  `GH_TOKEN`; on any API failure the build follows `github.com`'s
  `/releases/latest` redirect). `KW_GITHUB_API` and `KW_GITHUB` replace
  `https://api.github.com` and `https://github.com`, for a stand-in
  server. The hashed assets and `/distros/` below are local builds' only.
- The kernel must match the page: a local base bundle whose kwemu ABI is
  not `KW_ABI_VERSION` only gets a warning, a release is refused (above).
  The page's texts and apps (the Ubuntu app's arm64 tarball, the
  launcher's aarch64 packages) are written for this checkout's guest.
  Order after an ABI or guest change: merge, cut a release (the workflow),
  then deploy the page; a page build that takes the newest release before
  then (CI, Vercel, `KW_LOCAL=0`) fails (or give `KW_KERNEL` and
  `KW_DISTROS`, `KW_LOCAL=1` or a matching `KW_KERNEL_RELEASE`). A
  release changes a deployed page only once the page is rebuilt.
- The kernel's URLs (`virtual:unkernel-kernel`'s `kernelUrl` and
  `kernelSmpUrl`, which `src/sdk.ts` exports): `baseSplit()` takes the
  SMP patch section off the bundle: the UP kernel is the bundle without it
  (byte for byte the bundle when it has none), the SMP one the kernel the
  patch makes with the same initramfs, command line and data disk template
  (js/core/kpatch.ts; `kernelSmpUrl` is null without the section). A build
  emits both from memory as hashed assets (`unkernel-<hash>.wasm`,
  `unkernel-smp-<hash>.wasm`), so it never touches the dev server's files;
  the dev server writes them to `web/kernel/page/<16 hex digits of the
  bundle's sha256>/` (`splitBase()`; the four used last are kept, so dev
  servers of different bundles do not overwrite each other) and serves
  them as `/@fs/` files, split again when a local bundle changes. UP
  visitors download only the UP kernel (8.4 MiB, about 4.7 MiB
  compressed); only a load with several CPUs fetches the SMP one (Several
  CPUs, below).
- The images' URLs and caching, with `virtual:unkernel-kernel`'s
  `distros` list (`{ name, url, size, imageId? }`, debian first;
  `imageId` where `distros.json` gives it, else the page reads it from
  `/run/kw-base`):
  - A build names each image by its content,
    `/distros/<name>-<16 hex digits of its sha256>.erofs`, and copies it
    (a real file with the source's mtime; never anything else from its
    directory, whose tar and ext4 files are 100 MB and more) into the
    output's `public/distros/` (`.output/public/distros/`, on Vercel
    `.vercel/output/static/distros/`) in the `unkernel:distro-images`
    plugin, whose `buildApp` hook runs after Nitro's. That is after Nitro
    compressed its public files and listed its static assets:
    `compressPublicAssets` has no filter and compresses every file whose
    type it does not know as text, and Nitro's static handler (which does
    answer single ranges) would then send the `.br` variant. Such a URL
    never changes content, so it is `cache-control: public,
    max-age=31536000, immutable`, with the strong ETag
    `"<hash>-<size in hex>"`, the same on every server and deploy. A new
    image is a new URL, so a session suspended on the old one is not
    resumed (Suspend and resume).
  - The built Node server answers them in `web/server/distros.ts` (a Nitro
    handler for `/distros/**`, reading `../public/distros/` next to its
    `index.mjs`). On Vercel the CDN serves them as static files (its
    `config.json` has the `filesystem` handle before the function's
    `/distros/` route), with its own Range support and ETag; the
    `/distros/**` route rule adds CORP, and `unkernel:distro-images` adds
    a route in the `hit` phase (a request a static file answered) that
    sets the immutable Cache-Control, so a 404 from the function is never
    cached. Checked 2026-11-19 in the build output only, not on a
    deployment.
  - The dev server answers `/distros/<name>.erofs` itself (the
    `unkernel:kernel` plugin's middleware, `scripts/kernel-plugin.ts`; Nitro's dev handler answers
    public files br-compressed, in full and without Range support) from
    the files the list names, wherever they are. A local image is rebuilt
    in place, so these plain names are `cache-control: no-cache` with an
    ETag from size and mtime. The SDK's opening request revalidates (a 304
    while the image is unchanged); its other requests take the browser's
    cached copy anyway (`force-cache` ignores `no-cache`), and after a
    rebuild their old ETag fails the check against the opening one, so
    they are fetched again (below). The list's sizes are read again when
    an image changes (on the next page load). Earlier dev servers linked the images into
    `web/public/distros/` (gitignored); that directory is unused, and in
    Nitro's `ignore`.
  - What the SDK asks of the server (js/core/block.ts `HttpBase`): it
    opens an image with one Range request for its first 256 KiB with
    `cache: "no-cache"` (the one request that revalidates), then reads the
    prefetch the image's distro header names (Alpine: the whole image, one
    plain GET; Debian: one streamed Range request of its first 4 MiB), the
    background tier it names once the guest first reads in it (Debian: the
    warm set, apt's files, from 4 MiB, in 4 MiB Range requests one at a
    time),
    and lazy and read-ahead ranges (256 KiB-aligned; read-ahead up to 4 MiB),
    all `cache: "force-cache"` (unless `httpCache: false`: every read is
    `cache: "no-store"`, as the android image's, so Chrome's per-URL cache
    lock cannot queue the phone's reads), comparing each response's
    ETag with the opening one's and fetching a mismatch again with
    `cache: "reload"`. So every response for an image, 200 and 206 alike,
    must carry the same strong ETag, be cacheable (never `no-store`) and
    not be content-encoded (a 200's Content-Length is checked against the
    image's size).
  - The dev middleware and the Node handler share `web/server/range.ts`:
    no compression, 200 for a request without Range, 206 with
    Content-Range for one range (a malformed or multi-range header gets
    the whole file), 416 with `bytes */<size>` past the end, one ETag per
    image on every response (a rebuilt image changes it, and the SDK's
    strict `HttpBase` then refuses reads instead of mixing two images),
    If-None-Match before Range (RFC 9110: a cached range revalidates with
    a 304), If-Range, COOP/COEP/CORP, and 404 (`no-store`) for anything
    else under `/distros/`. Vercel's CDN sends its own ETag; whether it is
    the same on a 200 and a 206, and across its edges, is not checked (a
    differing one costs a refetch, never a mixed image).
  - Measured 2026-11-19, headless Chromium (Playwright's build), one
    profile, the same load twice, `?data=0`, to the prompt: on the built
    Node server Debian made 20 requests, 18.9 MiB, the first time (prompt
    2.2 s); the second time only the opening request reached the network
    (a 304, 423 bytes) and 19 came from the HTTP cache (prompt 0.52 s);
    Alpine 2 requests, 4.1 MiB (0.36 s), then 1 on the network (304) and 1
    from the cache (0.34 s). The dev server: the same counts (Debian's
    second load 0.67 s).
- The guest GL renderer (`virgl.mjs` and `virgl.wasm`, gl/wasm; Guest GL,
  below), optional, picked with the kernel (`withGl()` in
  `web/scripts/kernel.ts`): `KW_GL=<dir>` (`KW_GL=0`: none), else with a
  local kernel `vendor/build/gl-wasm/` (`gl/wasm/build.sh`), else the
  release's on the mirror (`page.json`'s `gl`; none there, and the page
  builds without GL). The build log's `GL renderer:` line says which. `virtual:unkernel-kernel`'s
  `glUrl` (null without one; `src/sdk.ts` passes it to `webKernel()`):
  a release's is the mirror's `virgl.mjs`; a local one's, in a build,
  both files emitted under fixed names into
  `/assets/virgl-<16 hex digits of their sha256>/` (virgl.mjs loads
  `./virgl.wasm` next to itself, so neither may be renamed alone); the dev
  server answers `/_gl/virgl.mjs` and `/_gl/virgl.wasm` itself (`serveGl()` in `scripts/kernel-plugin.ts`,
  `no-cache` with an ETag, untransformed: Vite would rewrite the module).
  Either is fetched only by a load with GL on, on the guest's first GL use
  (the SDK imports the module then; Guest GL, below).
- `web/src/sdk.ts` imports `js/core/index.ts`, `js/web/memory.ts` and
  `js/web/platform.ts`, not `js/web.ts`, whose own bundled kernel would
  become a second 10 MB asset. Its `kernelUrl` is a release's
  `unkernel-up.wasm.gz` on the mirror (the download percentage counts its
  compressed bytes), or with a local build a hashed Vite asset, which the
  Node server sends precompressed (br, zstd, gzip); compressed responses
  have no decoded length, so that has no download percentage.
- `vite.config.ts` keeps the dev server from watching `.output/`,
  `.vercel/` and `kernel/page/`: a page build rewrites
  `index.html` there, which would reload an open dev page and end its VM.

## Rules

- Settings live in localStorage `kw.settings` (config.ts `SETTINGS_KEY`:
  the parameter names and values, only those that differ from the
  defaults; secrets are no settings: Tailscale's, below). Reboot saves the options there and loads the bare URL; a URL
  parameter of the same name overrides the saved one for that load (the
  browser tests use that), and the page never writes the URL (where
  localStorage refuses, Reboot puts them in the URL instead). Every saved
  setting except `?shared` has a control in Settings (`Options.tsx`'s
  groups, shown in Settings' sections; the store's `options`,
  `nextSettings()`); `?simulate`, `?showcase` and `?routes`
  are URL only, and so are the this-load-only `?gpu`, `?shm`, `?wlgpu`,
  `?glload` and `?glwait`. A new setting needs a control too. The desktop
  test checks the mapping. The fields are controlled, and also read by
  native listeners on the form, because React drops change events for a
  value set from script (the test does that).
- `window.KW` is what the browser tests read (`KW.windows`, `KW.wm`,
  `KW.wayland`, `KW.ui`...), together with the element ids: `#desktop`,
  `#workspace`, `#term` and `#term-tab-N`, `#topbar` with `#tb-status`
  (the Control Center's item; red on an error) and `#tb-cc-system`,
  `#dock`, `#dock-launcher`, `#dock-wayland`, `#launcher-grid` and
  `#launcher-folder` (tiles by `data-folder` and `data-app`),
  `#installer-<app>` and its parts, `#system` and `#settings` (class
  `open` while their window shows), the options' `#opt-*`, `#confirm`,
  `#keys`, `#fb-layer`, `#wl-desktop`. Keep them working.
- Safe areas are the CSS variables `--st`, `--sr`, `--sb`, `--sl` (style.css). On iOS,
  `--sb` is three quarters of the bottom inset: the Dock's tiles sit that far above the
  bottom edge, its bar going on under the home indicator, and its ends move in
  by `--sc` (half the bottom inset) for the round corners. While the on-screen keyboard
  is up (`App.tsx` sets `kb` on the root when the visual viewport is well below the
  layout viewport) both are 0 and the top bar and the Dock are hidden (the key bar
  stays). In an iOS home screen app `--st` is 24 px more than the top inset: iOS fades
  the page's top 20 px or so there.
  On macOS outside fullscreen, `main.tsx` sets `mac-window` on the root and `--sc` is
  8 px, for the window's round bottom corners, which the Dock would run into.
  In a home screen app (standalone) `App.tsx` sizes `#app` to the layout viewport's height
  unless the keyboard is up (the visual viewport can stay short after it closed). The
  status bar style is `black`, or `default` (white) in the light theme (index.html's
  first script and ui.ts `showTheme()`), never `black-translucent`: with that, iOS 26+ makes the
  viewport shorter than the screen by the status bar and shows nothing below it (WebKit
  bug 301108). iOS reads the style when the app is added to the home screen, so the bar
  keeps the theme shown then.
- The tab's title is `<mark> unkernel`: one character for the machine's
  state (ui.ts `titleMark()`, from the store's state, label and
  `suspended`, set in the store's listener, so synchronously with each
  change and before a hidden page may be frozen): `▶` (U+25B6 with U+FE0E,
  text presentation) running, `‖` paused (held in the background or by
  Pause) or suspended, `…` starting, resuming or suspending, `■` halted or
  powered off, `!` failed. Only that mark is replaced; the rest of the
  title is kept as found.
- An unknown or failed boot step must end in `ui.fail(...)`, so the top
  bar's status (and the boot indicator, while the boot is not over) turns
  red and System's window opens on Errors. The page must never stay blank.
  `index.html` installs `error`/`unhandledrejection` handlers first and
  reports the page module if it has not run after 8 s; `main.tsx` imports
  the boot chunk only after `checkSupport()` passed. A missing feature, a
  module that fails to load, a 404, a failed allocation, a panic or a trap
  all end there.
- Memory: the default is the SDK's `autoMemoryMiB()` (2 GiB on desktops,
  512 MiB on phones, less with a low `navigator.deviceMemory`); if the browser
  refuses the allocation the runtime retries with
  `DEFAULT_MEMORY_FALLBACK_MIB` (1024 down to 64, `js/web/memory.ts`).
  Alpine boots in 48 MiB.
- Keyboard shortcuts (`keys.ts`, described at its top: the page's
  commands in the desktop's registry, `core/commands.ts`, dispatched
  by its `desktop.shortcuts`; the core has no keys of its own, so `wm.ts`
  gives the desktop the prefix, its rules and the window commands' arrows;
  `COMMANDS`, the page's and the desktop's window commands, is what
  Settings' Keyboard section and the shortcuts HUD list):
  Ctrl-A is a prefix as in GNU screen, ⌘J on Apple devices (where Ctrl-A
  always reaches the guest and ⌘A is select all; "Ctrl-A" in these docs
  stands for either); Ctrl-A
  twice sends one Ctrl-A on (⌘J twice only disarms), and in a text field
  with text in it Ctrl-A is select all. Digits are terminals, as windows are in
  screen and tmux (0 the console; also Ctrl-Shift-digit, which terminals
  and browsers leave unused), and the arrows snap the focused window, so
  new shortcuts use letters. A new tab is n or c (as in tmux), a new
  Terminal window N, x closes the current terminal; the launcher is o,
  also ⌘K on Apple devices (a command's `meta` code; Ctrl-K is
  readline's kill-line, so not that elsewhere) and Ctrl-Shift-O; p the
  Browser, d the Display, w the Wayland windows, z Suspend, r Reboot, y
  Copy diagnostics, and s, g, i, l, e, ?, `,` and a open the system apps
  on a section. Controls name their command by its id (`keyFor()`), so
  the hints on the Dock, the top bar, the tabs and the menus follow the
  table. The listener is on window in the capture phase and is added
  before display.ts's, so the shortcuts work while a program holds the
  evdev keyboard; key-ups always pass, so a Ctrl the guest saw go down
  comes up. In a system app's window Esc closes it.
- Questions use `ui.ask()`, a native modal `<dialog>` (`#confirm`,
  Dialog.tsx `Alert`), never `confirm()`; it releases pointer lock first,
  and keys typed in it go no further. One the guest asks (`untrusted`:
  `open.ts`) takes OK, Enter and y only after a moment, so a key meant for
  the terminal cannot confirm it. Options are real inputs, so keyboards
  and screen readers work on them.
- Display and input (`display.ts`, `Display.tsx`, both described at their
  top): the guest's display is a window (id `display`, Dock tile
  `#dock-display`, Ctrl-A d) that opens, focused, when a program attaches
  it and goes when it lets go; closing or minimizing it only hides the
  picture. The mode offered to the guest is the window's content box in
  CSS pixels (before the window exists, the box it would open at: its
  last geometry, else a 4:3 box in the workspace's middle; turned while it
  covers a portrait phone turned), and the canvas is scaled to fit. kwfb
  takes it at a program's first open; virtio-gpu (guest GL) is told when
  the box settles at another size while shown (a ResizeObserver,
  `vm.updateDisplaySize()` 300 ms after the last change: the window
  resized or maximized, the page resized, full screen, rotation), a
  hotplug with the new preferred mode; the canvas follows the mode the
  guest then sets (gl.md, Display size). While the Display window has the
  focus and a program has the evdev keyboard open, keys go to it; other
  windows keep theirs. With the tablet open the pointer goes there as
  absolute positions and nothing locks; this wins when both mice are open.
  Otherwise a click with the relative mouse open takes pointer lock. On
  touch devices the window may cover the whole page, Dock and top bar
  included (`#fb-cover`: a quarter turn while the page is portrait and the
  rotate option is on, or unturned in full screen). Phone keyboards send
  no usable keydowns, so a hidden input's value is diffed against a
  sentinel and sent as US-layout key presses. Pointer positions under
  rotation go through `unturn()`/`localPos()` (display.ts). Touch layout
  choices are in localStorage (`kw.*`).
- Terminals (`wterms.ts`): 0 is the console (hvc0, boot.ts), 1-9 are
  `vm.spawn()` sessions (js.md), each its own wterm (`.term-pty`), each a
  tab of a Terminal window (The desktop, below). Output is read all the
  time, shown or not, since an unread `Pty` blocks its programs (a hidden
  terminal only has its painting paused); the reader takes the next chunk
  only after `write()` returned and yields a task (a MessageChannel, which
  background tabs do not throttle) every 16 ms or 256 KiB. A tty N tab is
  titled with its foreground program (one `vm.exec()` a second reads them
  from /proc while such a terminal is open). The shell exiting closes its
  tab; the kernel stopping closes them all. `KW.windows` is their API
  (named so for the tests: its windows are the terminals), which
  `test/wland/page-check.mjs` types through. Every session is detachable
  (`detachable: true`), so it survives Suspend and resume (below).
- Worker mode (the default where the page is cross-origin isolated, else
  off; `?worker=0` / `?worker=1` pick; implied by several CPUs) boots through the SDK's worker mode (js.md):
  the page compiles the kernel and passes the `WebAssembly.Module`; disks
  and the network are specs built in the worker. The data disk in worker
  mode follows data-disk.md (Persistence in the browser): in OPFS by
  default where OPFS works (`?datastore=idb|opfs` for one load, config.ts
  `datastoreFor()`), with the migration prompt for a saved IndexedDB disk
  before the boot, one way (a required question: Migrate, with its
  progress on the boot line and in toasts, or Start fresh; then the
  IndexedDB blocks are removed in the background, the fenced meta kept),
  and no data disk in a tab that starts without it (the next item); the jobs outside the kernel worker (a
  migration, an import, the removal) run in `data-worker.ts`. `KW.kernel` and
  `globalThis.kernel` stay unset, so the browser tests (whose
  `page.type()` uses `kernel.sendInput()`) run inline only: lib.mjs
  `goto()` adds `?worker=0&cpus=1` unless the URL has them (and
  `?desktop=unkernel`: the tests are written against the page's own
  desktop theme). A default
  worker (no `?worker=`) that does not start (a `support` BootError, or
  no report within 20 s) reloads once on the page's thread
  (`bootUpOnce(..., inline)`, sessionStorage `kw-inline-once`); every
  other way an asked worker can fail ends in `ui.fail`.
- The data disk open in another tab (boot.ts claimDisk(), first in the
  boot; data-disk.md, Persistence in the browser): a required question
  (`#confirm`: "Open in another tab", Start without the disk or Close this
  tab; only its buttons answer). Without the disk the tab boots with no
  `/data` in either mode, and Settings' Storage says "No data disk: open in
  another tab" in amber, with Disk size disabled. Close this tab calls
  `window.close()`; where the browser refuses, `#other-tab-card`
  (Overlays.tsx OtherTabCard, over the desktop like the Resume card) says
  the system runs in the other tab and has Try again (`#other-tab-retry`),
  and nothing boots behind it. The question and the card go, and the boot
  goes on with the disk, once the other tab let go of it (Web Locks only).
  No question with `?data=0` or in the tab that has the disk (a reload or
  Reboot there takes it back). The browser tests open a second tab only in
  `data.mjs`, which answers Start without the disk; `lib.mjs` `waitFor()`
  names an open dialog when it times out.
- Serial ports (`serial.ts`, described at its top; js.md, Serial ports):
  every boot offers the guest `/dev/ttyACM0..3` (`serial: true`, nothing
  until a program opens one; not one of the session's devices, since a
  restore does not check it). Settings > Serial ports, a section of its own
  (`#serial-status`, `#serial-connect`, `#serial-ports` with
  `#serial-port-N`): Connect… calls `navigator.serial.requestPort()` from
  the click and attaches the port to the first free ttyACM (a toast names
  it); a guest program that opens a port with no device (`vm.serial.onWanted()`)
  gets a toast with a Connect… button for the same chooser (once in 20 s,
  not while a device is attached); each attached port shows its ttyACM, `USB vvvv:pppp` from
  `getInfo()` and its use (the guest's speed and framing while open), with
  Disconnect (detach, a hangup for a program using it, and
  `SerialPort.forget()`). Once the machine runs, the ports `getPorts()`
  gives that are plugged in are attached, and navigator.serial's `connect`
  attaches one plugged in later; unplugging is the SDK's hangup and frees
  the slot. Without Web Serial (not Chromium-based, an insecure context, a
  permissions policy without `serial`; `webSerialBlocker()`) the section
  says why and has no button. The page sends no Permissions-Policy, so
  `serial` keeps its default allowlist (`self`); COOP/COEP do not affect
  it. Checked 2026-11-28 on the built server and the dev server with
  headless Chromium (a scratch script, not in `web/test/`; inline,
  `?worker=1`, `?cpus=2`): the section, a SerialBackend object of the
  page's attached through `KW.vm.serial`, bytes through the guest's
  `/dev/ttyACM0`, detach. `requestPort()` with a real device: by hand only.
  A port's Terminal button runs the Serial Monitor app on it
  (`apps/tools/serialmon.ts`, Tools folder; `serialTerminal()`): picocom in
  a terminal (Debian and Alpine, where picocom is in community), escape key
  Ctrl-B; its serial.sh takes a port and a speed, else the first ttyACM
  with a device. Checked 2026-11-29 under Node on a loopback port (Debian);
  the button not in a browser.
  The GTKTerm app (`apps/tools/gtkterm.ts`, Tools folder) is a serial
  terminal started on the first ttyACM with a device; not run yet
  (2026-11-29).
  The Thonny app (`apps/tools/thonny.ts`, Tools folder, described at its
  top; Debian, X through xwayland-satellite; `needs.serial`) is for
  MicroPython boards on these ports (ESP32, Raspberry Pi Pico): its
  thonny.sh waits until a port has a device (Connect… in Settings), and its
  kwthonny.py points Thonny's interpreter at one (Thonny lists the four
  ttyACM ports itself, through pyserial, attached or not); esptool and
  picocom come with it. Checked 2026-11-29 with a loopback for a board (no REPL, so
  Thonny gave its connection advice): on the CLI (a fresh data disk, Xvfb
  in place of the page's X, `--serial`) its packages (137, 88 MB to
  download) installed in 5.6 min; in the page (headless Chromium, the dev
  server, a fresh profile, a SerialBackend object attached through
  `KW.vm.serial` while thonny.sh waited) the tile's install took 8 min,
  and Thonny's window mapped 8 s after the port was attached, its ESP32
  interpreter on `/dev/ttyACM0` (open at 115200, DTR and RTS up). The tile
  is dimmed, with why, on an insecure page. With a board: by hand only.
- Bluetooth (`bluetooth.ts`, described at its top; js.md): every boot
  offers kwbt (`bluetooth: true`; no hci0 until a controller is attached,
  not one of the session's devices), and once the machine runs (each new
  one, a resumed session's too) the chosen adapter is attached to
  `vm.bluetooth`. The choice is a page preference (`kw.bt-adapter`, not a
  setting: it applies at once, a detach and an attach) from `ADAPTERS`,
  a table of controller kinds (each a label, a blocker and a factory), or
  Off; the one kind is Browser Bluetooth (BLE devices), a
  `VirtualLeController` over `WebBluetoothCentral` (js/web/bluetooth.ts)
  at a BD_ADDR made once per browser profile (`kw.bt-address`). Settings >
  Bluetooth, a section of its own (`#bt-status`, `#bt-adapter`, `#bt-add`,
  `#bt-devices` with `#bt-device-N`, `#bt-uuids`): the state (attached,
  powered, scanning, links), Add device… (`requestDevice()` from the click,
  `acceptAllDevices` with the built-in services plus the custom service
  UUIDs, `kw.bt-uuids`, which apply to the next Add device), the devices
  (connected or in range, Forget: `device.forget()`). The devices allowed
  before come back where the browser has `getDevices()`, and their
  advertisements are watched while the guest scans where it has
  `watchAdvertisements()` (both behind flags in Chrome in places). A guest
  scan with no device added gets a toast with an Add Bluetooth device
  button for the same chooser (once in 20 s). Without Web Bluetooth (not
  Chromium-based, an insecure context, a permissions policy without
  `bluetooth`; `webBluetoothBlocker()`) nothing is attached and the
  section says why; `getAvailability()` false is a warning under the
  state. Not run against a real device yet (2026-11-29).
  The Bluetooth app (`apps/tools/bluetooth.ts`, Tools folder, described at
  its top; Debian and Alpine; `needs.bluetooth`) installs BlueZ and runs
  bt.sh, a walk with bluetoothctl: it starts dbus and bluetoothd where
  nothing has, waits for hci0, scans (which brings up the toast when no
  device is added), connects to the device picked, prints its services and
  characteristics with their flags, the readable values, and one
  characteristic's notifications; `./bt.sh shell` is bluetoothctl and
  `./bt.sh mon` btmon. Checked 2026-11-29 under Node on a fake peripheral
  (Debian and Alpine, without a terminal); not run in a browser.
  The section's Terminal buttons (`#bt-terminal`, and one per device) run
  the app as `./bt.sh shell [ADDR]` (`bluetoothShell()`): bluetoothctl,
  after a scan and a connect to the device's guest address
  (`deviceAddress(id)`) when it is a device's button. An app runs once at a
  time, so with the app's terminal open a button shows that terminal.
- Sound is the SDK's `createAudioOut()` (js.md): an AudioWorklet fed by
  postMessage, because the kernel calls the import from a busy main thread
  (inline); scheduled buffers are the fallback where there is no secure
  context. On the page itself it is checked by hand only.
- The microphone (Settings, Display and sound: Microphone, `#opt-mic`;
  `?mic=0` turns it off, saved only then; it needs Sound, and `?sound=0`
  turns it off too) is the SDK's `createAudioIn()` (js.md) as the sound
  card's capture source: the guest has `/dev/snd/pcmC0D0c` from boot, but
  the browser asks for the microphone only when a program starts
  recording, and lets it go when the program closes the device (or the
  machine stops: Suspend, Reboot); the
  guest records silence until it is granted, and after a refusal (asked
  again at the next open). Its worklet writes the capture ring (the page
  is cross-origin isolated). `node test/mic-check.mjs` (the dev server on
  port 8093, headless Chromium with a fake microphone playing a 440 Hz
  tone) records it with kwrec and `/dev/dsp` in worker mode, worker mode
  with `?shared=0` and inline.
- The camera (Settings, Display and sound: Camera, `#opt-cam`; `?cam=0`
  turns it off, saved only then) is the SDK's `createCamera()` (js.md) as
  the kernel's camera source: the guest has `/dev/video0` (kwcam) from
  boot, but the browser asks for the camera only when a program starts
  streaming, and lets it go (the tracks stop, its indicator goes off) at
  STREAMOFF, when the program closes the device or when the machine
  stops; the guest gets black
  frames until it is granted, and after a refusal (asked again at the next
  start). A resumed session keeps the camera it was saved with (as kwshm;
  Suspend and resume; one saved with H.264 offered resumes only where the
  browser's encoder makes it again). In worker mode its frames reach the kernel through
  the frame mailbox (the page is cross-origin isolated), with `?shared=0`
  as messages. Where the browser's `VideoEncoder` makes H.264 at kwcam's
  three sizes (probed before the boot), the guest is offered H.264 too:
  the browser encodes the camera, the guest copies the stream (`ffmpeg -f
  v4l2 -input_format h264 -i /dev/video0 -c:v copy out.mkv`), black frames
  through the same encoder until the camera is granted, tagged with the
  camera's colour space as the page last saw it (localStorage
  `kw.camera-colour`, from createCamera's `onColorSpace`), so the stream's
  SPS stays the same when the camera starts; its chunks go
  through the chunk ring (js.md, Compressed camera streams). Headless
  Chromium 151 here has OpenH264 (software only, no-preference;
  2026-11-29). `node test/camera-check.mjs` (the dev server on port 8094,
  headless Chromium's fake camera) streams it with kwcap in YUYV, NV12 and
  I420 in worker mode, worker mode with `?shared=0`, inline, inline without
  MediaStreamTrackProcessor (a `<video>` element's frames as VideoFrames)
  and inline without MediaStreamTrackProcessor and VideoFrame (the `<video>`
  and canvas path of other browsers), and, but in the last, H.264: 45
  chunks copied in the guest, then decoded by the page's VideoDecoder
  (Chromium's fake camera gives 20 fps for 30 asked; the raw formats and
  the H.264 stream repeat frames), every SPS of that stream with the same
  colour description through the switch from black to the camera. Both checks start Chromium with
  `--disable-dev-shm-usage`: a container's 64 MiB `/dev/shm` runs out by
  the second page load, and the kernel worker's script then fails with
  `net::ERR_INSUFFICIENT_RESOURCES` (2026-11-29).
- Every response carries COOP/COEP. A secure context is therefore
  cross-origin isolated, which worker mode's shared transport needs (the
  kernel's own memory is not shared). Anything cross-origin that the page
  loads must send CORP or be fetched with CORS (the wallpaper photos);
  WebSockets are exempt.
- The guest network is Wisp, plus `fetch()` for the plain-HTTP hosts of
  `DEFAULT_ROUTES` (config.ts: deb.debian.org through the page's CORS
  mirror, apt.ladybird.org through its /ladybird, and mirror.unkernel.dev
  itself, whose other paths are asked before the upstreams: /github and
  /ollama (llama.cpp's and Ollama's release files, Ollama's registry) by
  the llama.cpp and Ollama apps' scripts, and /claude, /nodejs, /opencode,
  /astral and /github/astral-sh/uv by the install shim, only where the
  name resolves to a routed address (it checks nothing against a
  checksum), and /ppa (Launchpad) and /ports (ports.ubuntu.com) by VLC's
  script, where it does too; the Ubuntu app's tarball is the page's own
  fetch of /ubuntu, VLC's libraries of /ports; `?routes=0` sends the guest's
  through Wisp too). A page served from an origin outside the
  Wisp server's allow list needs its own Wisp server (js.md): built with
  `KW_WISP=<url>[,<url>...]` (`vite.config.ts` defines `__KW_WISP__`,
  which `net.ts` makes `DEFAULT_WISP_SERVERS`; a relative URL such as
  `/wisp/` is on the page's own origin, `ws:` or `wss:` as the page is
  `http:` or `https:`), or loaded with `?wisp=`, which overrides it.
  Without `KW_WISP` the default is the project's server. Debian's route
  (mirror.unkernel.dev/deb) answered another origin with
  `Access-Control-Allow-Origin: *` (2026-11-28), so apt needs no build
  setting of its own. A `ws://`
  server is blocked as mixed content on an `https://` page.
- Tailscale (`?tailscale=1`, off by default; Settings, Network;
  `tailscale.ts`, described at its top): the network becomes a spec with
  the SDK's `tailscale` in both modes (js.md, Network), the node on the
  page's thread. Its client is a chunk of its own, which only a load with
  the option fetches (`tailscaleSpec()`, before the boot): web/src imports
  only its types and `loadTailscale()`. `?tsserver=`, `?tsserverkey=` and
  `?tshost=` are settings; the auth key, the node's keys
  (`onTailscale`'s state) and the exit node are not: localStorage `kw.tailscale` only, never
  the URL, a log (the login link is replaced there too) or a session, each
  kept for the login server (origin) it belongs to and given only to that
  one (a node per server; one auth key, saved by Reboot only with Tailscale
  on and dropped when it is turned off, the server changes or a login
  succeeds). Unlike the other settings, a URL parameter alone does not turn
  Tailscale on or change its server or key (config.ts `tailscaleAsk`): that
  load starts no node, and the status line and a toast offer "Enable and
  reboot", which names the server and asks first. The login link is linked
  and opened only when it is http(s). A login server the page cannot reach
  (config.ts `tailscaleBlocker()`: plain http from an https page, loopback
  excepted) or a client that does not load boots with Wisp only and says
  why. Settings' section (`TailscaleSettings.tsx`, described at its top)
  is a setup form (the box, then the login server, its key only for a
  custom server, an optional auth key, and Reboot and join) until
  Tailscale was on this boot or a device is saved, then the node's status,
  the box, the exit node and the server and keys under a disclosure; a
  change that takes a reboot is named there with Reboot now. The exit node
  (Settings' select, `#opt-tsexit-select`: None, the peers that offer
  themselves once this load's node knows them, the other devices shown but
  disabled, an unlisted choice as the value with its problem, and without
  a list a name typed instead; the panel's list, below) is kept per login server and given
  to its node at boot (the SDK's `exitNode`), applied at once to a running
  node of the server chosen (`setExitNode()`, which saves it), else saved
  by Reboot; Log out keeps it. While it cannot be used the guest's internet
  traffic is refused rather than sent through Wisp: the item needs
  attention, the panel's pill says "Internet blocked" and a toast says why.
  Checked 2026-11-29 with headless Chromium (a scratch script) on a built
  page over http on 127.0.0.1, inline and worker mode, against the SDK
  tests' headscale with a real tailscaled offering itself as an exit node: a
  name typed before the first boot, then the list, switching and clearing
  in the panel (HTTP through the exit node or Wisp, by the guest's net
  stats and the target's log), an unknown name and an offline exit node
  (refused at once), the saved choice after a reload.
  Checked 2026-11-28 with headless Chromium (scratch scripts, not in
  `web/test/`) on a built page over http on 127.0.0.1: off (the chunk not
  fetched), a login server with nothing behind it (inline and worker mode:
  the guest boots with Wisp), a blocked server, `?net=0`; and against the
  SDK tests' headscale (`test/tailscale-fixture.ts`, embedded DERP) with
  saved settings: the interactive login, the same node after a reload, a
  URL naming another server (no request reached it until the prompt was
  accepted), Log out, and an auth key typed in Settings through Reboot. Not
  against Tailscale's own server, nor on an https page.
- The distro (above): `?distro=<name>` (default `debian`, else the first
  image; an unknown name boots the default, with a warning line, a toast,
  the Distro row in System's Environment and the option's note; `none` attaches
  no image: the base shell). Its option is Settings' Distro radios
  (`#opt-distro-<name>`, `#opt-distro-none`, `#opt-distro-note`). Inline,
  boot.ts opens the image with `openDistroDisk()` while the kernel
  downloads, so the resume check sees the snapshot's disks (`[distro,
  data]`); worker mode passes the URL. The image is the read-only
  `/dev/wda`, the data disk `/dev/wdb`. The bundle's own command line is
  used unless `?append=` gives one (`?root=` appends `kw.root=`). Once
  user space runs, boot.ts reads `/run/kw-base` (guest/base/initramfs/init)
  for the Distro and Root rows, About (the image id) and diagnostics'
  config line (`distro=`, `image=`). Where a feature or text is Alpine's
  (apk, wget), it is gated on `cfg.guest === "alpine"` (Rules,
  Launcher). Failures: an image that does not open (404, a
  server without Range, not erofs/ext4) is `ui.fail` (kind `distro`, with
  a hint); a read that fails later (the image changed or the server
  stopped; the guest gets EIO) is a non-fatal `KW.report`; the base's
  base shell (`unkernel base shell (...): why` on the console) is a
  warning row and a report. Checked 2026-11-19 with headless Chromium (a
  scratch script, not in `web/test/`) on the built Node server and the dev
  server, from a scratch build of the current sources: both distros, the
  switch through the Distro option and Reboot, per-distro changes on the data disk,
  `?data=0`, `?worker=1`, `?cpus=2`, `?root=initramfs`, `?distro=none` and
  an unknown name, suspend and resume (inline and worker) and the refusal
  across distros, the data disk reset (`KW.resetData()`), and the
  failures above (404, no Range, a changed ETag, by request interception).
  To the prompt, Debian 0.9 s and Alpine 0.3 s on the Node server with a
  cold cache (caching above).
- apk index prefetch (`apk.ts`, described at its top): on the alpine
  image only. Once user space
  runs, the page pushes the guest's missing or stale APKINDEX files into
  `/var/cache/apk` through `vm.exec()` (as root: `execAsRoot()`, sudo.ts), so apk skips its own index download.
  That covers the enabled repositories and the lazy ones in
  `/etc/kw-apk-lazy` (community), which kw-apk-install reads before it
  enables one (kernel/guest.md). It fetches them as plain http over its own Wisp connection (the mirrors
  send no CORS headers; apk checks the signature on every load) and keeps
  them in the Cache API (`kw-apk-index-v1`), revalidated after 1 h. The
  pushed file's mtime is the time the mirror last confirmed it. Off with
  `?net=0`.
- `~/README` (intro notes) comes from the image, not the page
  (kernel/guest.md); its section on the page names the page's shortcuts
  and options: keep them in step with the page.
- The safe-mode explanation comes from watching the console for
  `kw-overlay: SAFE MODE:` (`boot.ts`, see data-disk.md): the base's check
  of the root with the data disk's changes failed, so this boot runs the
  plain image on a tmpfs upper; the changes stay in
  `/data/distros/<name>/upper`, and every boot checks them again. The
  note in Settings' Storage section (`#data-safe-note`), a toast and the
  Root row say so, with `kw-overlay status` and `kw-overlay discard`.
  `?root=initramfs` (Storage's Safe mode button, `#data-safe`; the Control
  Center's Leave safe mode ends it) is the same for one boot by choice.
- A guest `reboot` (halt code 2) reloads the page once the last data-disk
  save has committed, at most 3 times a minute per tab (sessionStorage
  `kw-auto-reboot`); then the page stays halted and says why.
- Kernel messages go to System's Kernel log; during boot only the newest
  shows on a transient line, and IMPORTANT ones (`js/core/console.ts`) are
  written in full. Once user space prints, "Started Linux" (the kernel until
  it runs `/init`), "Started Alpine" (the base mounting the image and the
  distro's init; "Started the base shell" without one), the "Booted
  in" summary, two notes (the repository as an OSC 8 link, and how to
  open the app launcher; not on a resumed session), with Pip from the
  logo (`assets/logo.svg`) in truecolor half blocks to their left when
  the terminal is wide enough, and the buffered
  user-space output follow; nothing is scrolled away or erased. The desktop test checks the order.
- wterm (`@wterm/dom`, Apache-2.0; xterm.js was dropped because its touch
  scrolling had no momentum) renders rows as DOM text, and `#term` (and
  each `.term-pty`) is itself the scroll container, so it must not set
  `overflow`. When one gets shorter while scrolled to the bottom, it is
  put back at the bottom before wterm refits (`bottom.ts`: App.tsx for the
  console, wterms.ts for the others; wterm would otherwise show the prompt
  behind the keyboard). Workspace.tsx makes `#term` once, in the console's
  window, and nothing touches it again. A Terminal window's tabs are
  stacked in one box (`.term-stack`), the inactive ones hidden with
  visibility, so they keep their grid and size. wterm takes the row
  height from `--term-row-height`, so `setTermFont()` sets both together.
  `KW.screenText()` reads its core directly, because `readText()` is async.
- Phones never zoom the page: a pinch on the desktop (not over the
  display) sets the font size, two-finger touchmoves and Safari's
  `gesture*` events are cancelled (iOS ignores `user-scalable=no`), and
  wterm's hidden textarea is 16 px, because iOS zooms on focusing a
  smaller field.

## The desktop

- Window manager (`core/wm.ts`, described at its top, and the page's
  additions at the top of `wm.ts`; React only draws it:
  Workspace.tsx, Window.tsx, Dock.tsx). The modules that own windows open
  and drive them through `wm` (termtabs.ts, display.ts, preview.ts,
  sysapps.ts, installer.ts, wayland/), never through React, each with a
  `WindowSpec`: a stable id; `meta` (apps/types.ts `AppMeta`: the name,
  icon and key the top bar, its Dock tile and its title bar show); a
  frame (`normal`, or `none` for an app that draws its own decorations and
  starts moves and resizes itself); content (an element mounted once and
  never recreated, so an app may keep state in it, or a React node);
  geometry in workspace px; `closable`, `resizable` (a fixed-size window:
  an installer); and callbacks (`onClose` may refuse, `onFocus`/`onBlur`,
  `onVisible`: a hidden window's app stops painting, `onResize`). Windows
  stay in the order they opened (the Dock's and the DOM's) and z-index is
  the z-order, so raising one moves no DOM node. One window has the focus:
  the top one that is not minimized. A minimized window keeps its box
  (visibility, inert), so a terminal keeps its grid and its size and the
  API reads it as before.
- The workspace (`#workspace`, in `#desktop`) is the area between the top
  bar and the Dock, inside the safe areas. Compact mode (phones,
  `KW.config.mobile`, and viewports below 640 px, `COMPACT_PX` in
  Workspace.tsx): every window is drawn maximized with a slim strip for
  its title, only the top one shows, and the Dock is the switcher, a lower
  bar across the page; the geometry is kept for when the viewport widens.
  Outside it, while a maximized window is shown (`dockHides()` in wm.ts) the
  Dock hides itself and the workspace goes on to the page's bottom; the
  pointer at the bottom edge (`#dock-edge`, `useReveal` in Dock.tsx) brings
  it back over the windows.
- Snapping (`core/snap.ts`): a window dragged by its title bar to the
  workspace's sides or corners tiles to a half or a quarter (to the top
  edge: maximized), with a preview under it (SnapPreview.tsx); Ctrl-A and
  an arrow does the same from the keyboard. A window's own geometry is
  kept apart from its tile, so Restore, a drag out and the keys go back
  to it, and tiles follow the workspace's size. Not in compact mode.
- Effects (`wmfx.ts`): macOS-like open, close, maximize and a genie-like
  minimize into the window's Dock tile, transforms and opacity only (the
  Web Animations API on the window's element, so its content rides one
  composited layer unpainted). The WM's state changes at once; a closed
  window's ghost is drawn until its effect ends. Off with
  prefers-reduced-motion, in compact mode, during a move or resize, in a
  hidden tab and for the first render's windows.
- Terminal windows (`termtabs.ts`, `terminals.ts`): a Terminal window (id
  `terminal-K`, Dock tile `#dock-terminal-K`) holds an ordered set of
  tabs, one per terminal (`#term-tab-N`, TerminalTabs.tsx: in its title
  bar, or under it as the desktop theme's terminal has them, Konsole's
  toolbar and tab bar, Ptyxis's header bar and AdwTabBar), and a terminal
  is a tab of exactly one window. The
  console's window (`terminal-1`) is opened by Workspace.tsx when it
  loads, with `#term` in it, and never goes: its tab cannot be closed or
  moved, and it has no close button or Close Window entry (only minimize). Any
  other window goes with its last tab. A new terminal (Ctrl-A n, the tab
  strip's +) goes into the Terminal window that last had the focus;
  Ctrl-A N, or a right click, Shift-click or long press on +, into a new
  one. A Terminal window whose only tab is a terminal app's terminal is
  shown as that app (its icon and title on the Dock and the top bar).
- Dock (`Dock.tsx`, whose header lists its ids): the launcher
  (`#dock-launcher`), the pinned apps and groups (`#dock-group-<id>`,
  `#dock-settings`; a pinned tile has its window's id where it stands for
  one, `#dock-terminal-1` for Terminal, else `#dock-app-<id>`), then a
  tile per other open window (`#dock-terminal-K`, `#dock-display`,
  `#dock-preview`, ...), and while wland's relay is connected
  `#dock-wayland` (Ctrl-A w). Pins (`pins.ts`, the core's on the page's
  `desktop`, configured in `wm.ts`): localStorage `kw.pins`, an
  ordered list of app ids and `group:<id>` (by default Terminal, Settings
  and Docs; a default added later, Docs, goes into a stored list once,
  `kw.pins-added`), changed from the
  tiles' and the launcher's menus (Keep in Dock, Remove from Dock, Move
  Left, Move Right); an entry the registry no longer has is kept but not
  shown. A pinned app's tile stands for its window (`appwindows.ts`
  `windowApp()`: a page app's own window, a terminal app's Terminal or
  Wayland window, its installer), which then has no tile of its own; a
  pinned group's tile opens its apps in a stack above it (DockStack.tsx,
  `#dock-stack`: a macOS Grid stack, the group's title over its apps on
  a panel of the Dock's glass with a notch pointing at the tile, growing
  out of it). A mouse resting on a group's tile (within 5 px) for 500 ms
  opens its stack without moving the focus, and with one open, resting on
  another group's tile for 130 ms switches to it (500 ms on the way from a
  tile to its stack); it closes 300 ms after the pointer has left the tile
  and the stack (`OPEN_DELAY`, `SWITCH_DELAY`, `GRACE` in Dock.tsx). A click opens
  it pinned (or pins a hovered one) until a click on the tile, a press
  elsewhere or Esc; a tap (touch, a pen) and Enter or Space toggle it as a
  click does, the keyboard's putting the focus in it. A tile's menu or the
  launcher closes it (Dock.tsx's header has the rules). Tiles magnify under
  a mouse and show a label above them at once (`#dock-label`: the name,
  the state, the key; no native tooltip; a group's tile shows its stack
  instead), a running dot (busy faint, error red) and an install's bar. A
  click shows a window, or minimizes the focused one (not in compact
  mode); a right click, a long press or Shift-F10 opens the tile's menu
  (`winmenu.tsx` `windowItems()`, the same items as the top bar's app
  menu). The tiles scroll sideways when they do not fit.
- Top bar (`TopBar.tsx`, `#topbar`): no background over the wallpaper,
  nearly opaque while a maximized window is shown (`data-dark`) and in
  compact mode. The current app, one control (its icon, as
  on its Dock tile, the focused window's `meta` title, then its own title
  in a quieter tone; unkernel's mark and "Desktop" with none), a menu of
  the window's items (`#tb-app`), and in its place until user space prints the
  boot indicator (BootIndicator.tsx, `#tb-boot`: a ring with the boot's
  progress and the step, red with the failure's title, a press opens
  System); on the right Errors (`#tb-errors`) while there are any, the
  applets (`applets/`, each a status item `#tb-<id>` and its own panel
  `#tb-<id>-panel`), left to right CPU (`#tb-cpu`), Memory (`#tb-mem`),
  from sm up Disk (`#tb-disk`, with a data disk), Network (`#tb-net`), from
  sm up Ports (`#tb-ports`, while a server listens), from sm up Display (`#tb-display`, always: a monitor, and while guest GL's or
  guest Vulkan's renderer is loaded a bar of the share of the page's time
  the two took together, red while one is lost), Sound and media (`#tb-media`, from sm up, and always while a
  program has the microphone or the camera open), Bluetooth (`#tb-bt`), Serial (`#tb-serial`) and USB
  (`#tb-usb`; the three device items only where the browser has the API, Bluetooth also only where the
  browser sees a Bluetooth adapter on the computer),
  Transfers (`#tb-transfers`, also available when idle),
  then the Control Center's item (`#tb-status`, `#tb-status-label`). The
  resource items are an icon and a slim bar (amber from 85 %, red from
  95 %, the figures in the tooltip). The right side sits on a plate over
  the wallpaper (`.tb-right::before`: a tint, `--tb-plate`, over a backdrop
  blur; a light tint with dark icons over a light wallpaper; none while the
  bar is solid), its icons at full strength, 16 px, strokes a little
  heavier. The bar always shows.
- The bar's popovers (`ControlCenter.tsx` `BarPopover`, `data-tb-pop`,
  which `TopBar.tsx` and `focus.ts` look for): the Control Center or one
  applet's panel at a time, lightly glassy as the menus are (`.popover`:
  the `--popover-*` tokens, a nearly opaque tint over a backdrop blur,
  solid without backdrop-filter). Every item opens its own the same way: under
  the mouse after 130 ms (`HOVER_DELAY`; a sweep across the bar opens
  nothing), gone 300 ms after the mouse has left the items and the popover;
  with one open, the mouse on another item switches at once; a click or
  a key pins it, a second click closes it (the mouse resting there does not
  reopen it). Esc gives the focus back as the menus do. An applet's panel
  whose item goes (the data disk, a device API) closes.
- Control Center (`ControlCenter.tsx`, `#tb-cc`), opened from
  `#tb-status`:
  the state and the uptime, quick buttons for what applies at once (full
  screen, the next random wallpaper, the Display window), Settings…, System…
  (`#tb-cc-system`), the kernel log, the shortcuts and About, and the
  power items (`#tb-suspend` or
  `#tb-resume`, `#tb-reboot`: "Reboot to apply" while Settings' options
  differ from this boot's, and it asks first; Leave safe mode in safe
  mode). Boot options stay in Settings.
- An applet's panel (`applets/Applet.tsx` `AppletPanel`): a header with
  the icon, the name, the state as a pill (`#tb-<id>-state`) and two icon
  buttons, Monitor (`#tb-<id>-monitor`: System's Overview, or for the
  device applets the kernel log, so named, with its icon) and Settings
  (`#tb-<id>-settings`: the applet's Settings section); the applet's
  content; a footer with its own actions (text buttons) when it has some.
  The resource panels sample at the full rate while open:
  - CPU: the busy history, each CPU's share with several, load averages,
    CPUs, tasks, context switches, JIT compiles (and kwemu's instruction
    rate on a stats kernel), the busiest processes; Settings is Machine.
  - Memory: the in-use history, one bar of in use, cache and free, in use,
    available, cache, free, shared, swap, the machine's memory, the
    largest processes; Settings is Machine.
  - Disk: /data's use (df, else the blocks written), the root's own
    changes, the block I/O history and rates (all disks), where the data
    disk is kept and its state, the root image; Settings is Storage.
  - Display (`Display.tsx`): the theme as a segmented control
    (`#tb-display-theme-auto`, `-dark`, `-light`: at once, the panel
    stays), the guest display (its mode while a program has `/dev/fb0`
    open, with Show or Minimize for the Display window,
    `#tb-display-window`; else a line why not), then a section each for
    guest GL and Vulkan while loading or loaded (`Gpu.tsx` `GlSection`,
    `VkSection`: the state, the activity history, the renderer's share of
    the page's time and its figures, errors and device losses in red), a
    quiet line for one off this boot or not loaded yet (`#tb-display-gl`,
    `#tb-display-vk`); Settings is Display and sound, and the footer's
    Theme and wallpaper… (`#tb-display-desktop`) opens Settings' Desktop.
  - Sound and media (`Media.tsx`, `#tb-media`; `media.ts` makes the SDK's
    sink and sources and follows their state as it happens: AudioOut's
    `playing` and onPlaying, AudioIn's and Camera's onChange): in the bar a
    speaker, dim without a sound card, with waves while the guest plays
    (more than silence), crossed while muted; while a program has the
    microphone or the camera open its glyph follows, with an orange
    (`warn`) or green (`ok`) dot while the host stream is live, and the
    item shows under sm too. The panel: Sound (`#tb-media-sound-state`,
    Mute `#tb-media-mute`, at once, kept in `kw.sound-muted`; the stream's
    and the output's format), Microphone and Camera (`#tb-media-mic-state`,
    `#tb-media-cam-state`: the state, the site's permission, the device's
    name, formats; Allow… `#tb-media-mic-allow`, `#tb-media-cam-allow`
    from the click: the source's `retry()` for a program refused, else
    asked and let go at once while the site is undecided); a device off
    this boot is a quiet line. Monitor is the kernel log, Settings is
    Display and sound.
  - Network (`Network.tsx`): a pill only while eth0 is down (Link down);
    the mode (`#tb-net-mode`, radios `#tb-net-mode-wisp`, `-off`,
    `-tailscale`: Wisp tunnel is the network on and Tailscale off, Off no
    network device, Tailscale both on, its segment with a dot in the
    node's state and amber while an exit node blocks the internet). They
    are boot options: this boot's mode is drawn filled, a different one
    picked for the next boot is checked with a dashed amber outline, a note
    and Reboot to apply (`#tb-net-reboot`, `ui.confirmReboot()`); a pick
    sets the same options as Settings, Network (`ui.setOption()`) and the
    panel stays; Tailscale not set up opens its setup in Settings. Under it
    a sketch of the traffic's path (`#tb-net-path`: Guest, Page, the Wisp
    host, Internet; a branch to the tailnet with Tailscale on; through the
    exit node when one is in use, cut in amber when it blocks; the guest
    alone when off; `PATH_SKETCH = false` gives a line, `#tb-net-via`,
    instead); the traffic (rates, history, interfaces, totals since boot,
    the HTTP mirrors); then Tailscale's section
    (`TailscalePanel.tsx` `TailscaleSection`, `#tb-net-ts`: a compact row
    with Set up… while off and not set up; else its state pill
    `#tb-ts-state`, a label/value grid with copy buttons
    `#tb-ts-copy-<key>`, the devices `#tb-ts-devices`, the exit node
    `#tb-ts-exit` with its rows `#tb-ts-exit-none`, `#tb-ts-exit-<node
    id>`, `#tb-ts-exit-chosen` that switch at once, and its actions:
    Tailscale settings… `#tb-ts-settings`, Log out… `#tb-ts-logout`, the
    state's action `#tb-ts-login`, `#tb-ts-ignore`, `#tb-ts-accept`). In
    the bar, Tailscale's mark follows the globe and the bars (a span with
    `data-ts`, its kind) while it is set up and not off; the item takes
    the warn tone while Tailscale needs the user (then also under sm) and
    the err tone on its error. Nothing of the client loads for it.
  - Ports (`Ports.tsx`, `#tb-ports`, from sm up, only while a TCP server
    listens in the guest; `ports.ts` parses): the item a broadcast glyph
    and the count; the panel a row per port (`#tb-ports-port-<port>`): the
    owner's process name (another user's process is not visible to the
    sampler: its uid instead), the port, all interfaces (the tailnet too
    while Tailscale runs), loopback only or the addresses, the port in the
    Browser now (else the one opened last), and Open (`#tb-ports-open-<port>`,
    `openPreview()`, closes the panel) and Copy URL (`#tb-ports-copy-<port>`,
    `previewUrl()` on this page); only for ports the Browser reaches (it
    connects to the guest's 127.0.0.1: not ::1 or eth0's address only) and
    not a well-known non-HTTP service (SSH, PostgreSQL, HTTPS, ...: its
    label instead). The guest's own helpers listen on vsock and unix
    sockets, so nothing is filtered. Monitor is the Overview, Settings is
    Network.
  - Bluetooth (`Bluetooth.tsx`): a "Bluetooth" row with an on/off switch
    (`#tb-bt-power`, `role="switch"`; off shows only the switch and a
    hint), when on the adapter (`#tb-bt-adapter`, a select with more than
    one kind) and its status (`#tb-bt-status`), the devices added
    (`#tb-bt-dev-<id>`: a quiet Terminal icon button and Forget), Add
    device… (`#tb-bt-add`) in the footer.
  - Serial (`Serial.tsx`) and USB (`Usb.tsx`): the attached devices
    (`#tb-serial-dev-<slot>`, `#tb-usb-dev-<slot>`: what they are doing,
    Disconnect; serial ports also a Terminal icon button) and Connect…
    (`#tb-serial-connect`, `#tb-usb-connect`) in the footer, which opens
    the browser's chooser and keeps the panel open.
  - Transfers (`Transfers.tsx`, `#tb-transfers`; the record is
    `transfers.ts`, in memory, the last 20 finished): uploads
    (`drop.ts` `uploadFiles()`: drops, Wayland drags, pasted files, Send
    files…), an install's downloads (`launcher.ts`) and saves to the host
    (`wayland/copyout.ts`). The item shows, on phones too, while one or an
    install runs (a bar of the overall share, a count with more than one)
    and for 2 min after one finishes until the panel was open (a tick, red
    after a failure). At rest, the icon remains visible. The
    panel: Now (each with its bar, rate and Cancel where that stops it: an
    install's download cancels the install; the installs, Show), Recent
    (where it went, selectable, with a copy button; errors in red),
    Clipboard (whether wland's bridge is on, what the guest's clipboard
    holds, read while open: an app's text as a one-line preview, Copy to
    the host; Paste into the terminal…, the key bar's Paste), and Clear
    and Send files… (a file picker, into `~/Downloads`) in the footer.
- Resource widget (`Widget.tsx`, `#desk-res`), on the wallpaper in the
  workspace's top right corner, under the windows: a sparkline and a value
  per resource, hidden until its button (`#desk-res-toggle`) shows it (kept
  in `kw.widget`, `widget.ts`); none in compact mode.
- Resources (`stats.ts`): one sampler for the applets' items and panels,
  the resource widget and System's Overview, never two reads at once: a `vm.exec()` of a POSIX
  sh snippet of builtins only (nothing read from the image) that prints
  the guest's `/proc`, the listening sockets of `/proc/net/tcp` and `tcp6`
  included (every few samples also `df`, and once per new listening socket
  an `ls -ln` of `/proc/<pid>/exe` and `fd/` for its owner, as the
  default user),
  with the SDK's host counters, guest GL's (`vm.gl`) and guest Vulkan's
  (`vm.vk`: status and stats, read only, never `load()`; without `vm.vk`,
  the option off or no WebGPU, no Vulkan row or panel, as for GL; before
  the guest's first VkInstance its state, "not loaded"). Vulkan's rates
  per sample: presents (all, and by external buffer: zero-copy; the rest
  read back), draws, dispatches, submits, bytes to the GPU and read back,
  and the renderer's share of the page's time (its parse, translate and
  encode ms); a new renderer after a device loss gives no rates across it.
  Its errors and device losses show in red. A light sample every 5 s
  for the bar's items and the widget, a full one every 2 s while a
  resource applet's panel or the Overview shows; only while the page is visible and the machine runs; the
  last 90 samples kept for the charts.
- Shortcuts HUD (`KeysHud.tsx`): 180 ms after the prefix is armed, a
  drawn keyboard with every bound key lit (its word and its group's
  colour; a click runs it through `keys.ts` `runKey()`), a list on compact
  screens; it takes no focus and no keys. While the prefix is armed the
  Dock, the top bar and the tabs show each control's key (KeyHint.tsx).
- Settings and System (`sysapps.ts`): one window each, their content
  (Settings.tsx, SystemInfo.tsx, in AppShell.tsx's frame: a sidebar of
  sections as ARIA tabs; under 600 px of window width, SplitView.tsx's
  header with a menu button, `#settings-menu` or `#system-menu`, and the
  section's name, the sections in a drawer over the window that Esc, the
  scrim, a swipe or a choice closes; the themes style its `split-*`
  classes, listed at its top) rendered once for
  the page's life through a portal, into the window's body while it is
  open and the hidden `#apps-parked` while not, so their ids (`#opt-*`,
  `#data-status`, `#copy-area`, `#reboot`...) are always in the document.
  Settings: Machine, Distro, Storage (the data disk, its size in whole GiB
  up to what the site's storage can hold, one block with the disk's state
  and the site's storage quota as a bar with the disk's share, the size and
  why the size is limited (StorageQuota.tsx), and the disk's actions),
  Network (Wisp, the preview), Display and sound (the microphone, the camera, the serial ports,
  Bluetooth and the font size),
  Desktop (DesktopSettings.tsx), Session, Keyboard, About; its footer
  says what changed and has Suspend (`#suspend`, Resume once suspended)
  and Reboot (`#reboot`). System: Overview (a resource monitor: the
  state, CPU, memory, disk, network, GPU with guest GL, Vulkan with guest
  Vulkan, the emulator, the
  busiest processes, the boot timeline with `#stages`, the machine's
  facts; Overview.tsx), Environment (the checks), Kernel log, Errors; its
  footer Copy diagnostics (`#copy`). Each section has a short name (the
  store's `Tab`: boot, distro, storage, ..., about; System's status, env,
  log, errors; guest is an alias of storage), which `openSection()`, the
  tabs' `data-tab` and the tests use.
- Wallpaper (`desktop.ts`, Wallpaper.tsx, Settings > Desktop): kept in
  localStorage `kw.desktop`, applied at once. The default is Random: a
  photo from Lorem Picsum (`picsum.photos`: Unsplash photos, no key, sent
  with CORS, so they load under COEP require-corp) on every load. With
  Random or a chosen photo the page contacts picsum.photos on every load;
  with the built-in wallpaper (style.css: a gradient and the mark) or a
  CSS preset only while Settings > Desktop shows its thumbnails. Requests
  carry no credentials and no referrer. The photo shown last is kept in
  the Cache API (`kw-wallpaper-v1`) as the next load's placeholder, and
  `kw.wallpaper-hint` lets index.html paint it first. The luma of its top
  band, under the top bar, sets `data-wallpaper` (light or dark) for the
  chrome. Photos have Dim and Blur and a credit in the page's bottom
  right corner, in the Dock's strip (in compact mode the workspace's).
- The bare desktop's menu (`DesktopMenu.tsx`, a right click or a long
  press on `#desktop` or `#workspace` itself): New Terminal, Settings…,
  System…, Change Wallpaper…, Apps….

## Guest GL

The Guest GL option (`?gl=`, the `#opt-gl` box in Settings' Display and
sound; on by default on Debian where the display is: `?gl=0` turns it off, `?display=0` too
unless `?gl=1`; config.ts `glDefault()`, saved only where it differs)
boots with the SDK's `createKernel({ gl: true, gpu: true })` (js.md, Guest
GL, virtio-gpu 3D; gl.md, The DRM path): the guest's Mesa renders through
virglrenderer compiled to wasm on a WebGL2 context of the page's thread (in
worker mode too: vsock and the renderer are served there), through the
virtio-gpu device's `/dev/dri` (stock Mesa, no variables; a KMS client's
frames go to the display from the renderer's texture, `drawFrame()` in
Display.tsx) or the vtest link (frames come back to the guest by readback).
The renderer (`virgl.mjs`, `virgl.wasm`) is fetched and started only on
the guest's first GL use (gl.md, Loading on first use), so a visitor who
never runs a GL program fetches nothing of it; before the boot the SDK
only tries a WebGL2 context (a few ms). `?glload=eager` (this load's URL
only) loads it before the boot (`gl: { eager: true }`). `?gpu=0` (this
load's URL only, like `?glwait=`; also `?display=0`) leaves the device
out, so the guest has the vtest link alone, for comparison.

- Only on Debian (`GL_DISTROS`, config.ts: Alpine's Mesa has no virgl
  driver) and only where `glBlocker()` passes: the page's build has the
  renderer (`glUrl`, above) and the page's thread has `OffscreenCanvas` and
  `WebGL2RenderingContext`. Otherwise the box is unticked and disabled with
  the reason in its note (it follows the Distro radios as chosen), its
  saved value kept; a load that cannot have it boots without and says why
  in the Guest GL row of System's Environment (`cfg.glWhy`: a warning where the
  option was set, `cfg.glAsked`, information where it is the default,
  as on Alpine).
- With GL on the page appends `kw.gl=1` to the command line;
  `/etc/profile.d/kw-gl.sh` (the base's kw layer, kernel/guest.md) then
  exports `GALLIUM_DRIVER=virpipe LIBGL_ALWAYS_SOFTWARE=1` in every login
  and interactive shell (the console, terminal windows, `bash -l`) where
  there is no DRM render node (`?gpu=0`, or a kernel without kwvirtio), so
  a plain `eglinfo` or `glmark2-es2` uses virgl either way; with the
  device `GALLIUM_DRIVER=virpipe LIBGL_ALWAYS_SOFTWARE=1 cmd` runs one
  program on the vtest link. Mesa is not in the image:
  `sudo apt-get install` it (deb.debian.org goes through the page's
  CORS mirror). Programs `vm.exec()` starts without a shell do not get the
  variables.
- `showGl()` (boot.ts): the Guest GL row says "starting", then, once the
  forwarder is linked, "on, not loaded yet" (`vm.gl.status`) until the
  guest's first GL use, "loading" while it loads, then the WebGL2 renderer
  (the unmasked name, `WEBGL_debug_renderer_info`, as the SDK logs it) and
  how long the load took and when (`vm.gl.loaded`, `status.loadMs`), with
  the forwarder links and GL clients (`vm.gl.stats`, every 2 s
  while they change) in its note, and from the renderer's counters
  (`vm.gl.stats.renderer`) where a frame's time went in the renderer over
  the last 2 s with readbacks (`glFrameTimes()`: per readback, time parked
  in busy waits, reading back, issuing GL, uploading; how busy waits were
  answered; gl.md, Stats), and with the device its counters
  (`vm.gl.stats.gpu`, `gpuFrames()`: presents a second and parks over the
  last 2 s, then in all presents, commands, fenced commands parked and the
  time parked, readbacks, errors). `?glwait=strict` passes `gl: { strictWaits:
  true }` (busy waits answered as vtest does) for comparing frame times,
  and the note says so. A software renderer (SwiftShader,
  llvmpipe, WARP...) is a warning row and a toast. The browser console
  gets `[unkernel] guest GL: WebGL2 renderer ...`, the Kernel log the
  SDK's `[host] gl:` lines. No WebGL2 context before the boot is an
  "unavailable" row (information, or a warning and a toast where the
  option was set): the device is 2D and GL programs use llvmpipe. A
  renderer that fails at first use, or a `vm.gl.ready` that rejects
  otherwise (no forwarder in an older bundle), is a failed row and a
  toast, not fatal. A lost WebGL2 context (status "lost", or
  `stats.gpu.contextLost`) is a warning row "WebGL context lost": the GL
  programs that were running fail and must be restarted, the next one
  gets a new renderer, no reload (gl.md, Context loss); "loading" while
  that renderer is made, then the ready row again, whose note counts the
  losses and new renderers.
- A suspended session records GL with the device options (`gl` and `gpu`
  in `SessionDevices`; absent in older records: off), since its kernel's
  command line has `kw.gl=1` or not and its devices differ. It is matched
  with its own GL devices (`sessionDevicesFor()`) and resumed with them
  (`adoptSessionGl()`: `cfg.gl` and `cfg.gpu` become the session's for
  that boot, the row says "off: the resumed session was saved without
  it"), unless this load's URL names `?gl=` or `?gpu=` (then they must
  match) or the session had GL and this load cannot; a resume that fails
  boots fresh with this load's own (`dropSessionGl()`). So a session saved
  before GL was on by default resumes as it was, and a fresh boot uses the
  options. The renderer being loaded or not changes nothing in a session
  (gl.md, Loading on first use). The SDK refuses a snapshot while the
  device holds resources or 3D contexts that submitted commands (a running
  GL program or KMS client; gl.md, The DRM path), before the guest parks, and Suspend then says that a program is
  using the GPU and to quit it (`refusal()`, boot.ts; the same text in
  the auto-suspend and Pause notes). The renderer's state is not saved: a
  resume ends the guest's GL clients, and the forwarder relinks by itself
  (gl.md, unkernel).
- Trying it: `sudo apt-get install mesa-utils libegl-mesa0 libgles2` and
  `eglinfo -B -p gbm` (with the device; `-p surfaceless` either way: the
  GLES renderer must be `virgl (<the WebGL2 renderer>)`); KMS clients on
  the display: `sudo apt-get install kmscube glmark2-es2-drm`, each with a
  stdin that stays open (gl.md, The DRM path: `mkfifo /tmp/h; exec
  3<>/tmp/h; kmscube <&3`, `glmark2-es2-drm --visual-config
  red=8:green=8:blue=8:alpha=0 <&3`); X with glamor on the device: `sudo
  apt-get install xserver-xorg-core xserver-xorg-input-evdev
  libgl1-mesa-dri libglx-mesa0`, then the kw layer's
  `/etc/X11/kw-kms.conf` (kernel/guest.md), `sudo
  Xorg :0 -config kw-kms.conf -nolisten tcp &`, then `DISPLAY=:0
  glxgears`; after the page resized, `xrandr; xrandr --output Virtual-1
  --auto` (x11-xserver-utils; X hears no hotplug without udev; the X +
  glamor app's start.sh, `apps/xkms.ts`, follows by itself: gl.md, Display size). Without the device (`?gpu=0`) X runs on kwfb (kernel/guest.md,
  X.Org on the framebuffer: `xserver-xorg-video-fbdev`, `sudo Xorg :0
  -nolisten tcp &`) and GL clients on it go through the vtest link,
  reading each frame back; for frame rates without the display,
  `sudo apt-get install xvfb xauth glmark2-es2-x11` and `xvfb-run -a -s
  "-screen 0 640x480x24" glmark2-es2`. Installed packages live in Debian's
  upper layer on the data disk (data-disk.md).
- Checked 2026-11-21 with `test/gl/page-check.mjs --suspend` (testing.md):
  the dev server, headless Chromium (Playwright's) on SwiftShader, the
  default URL (GL on by default, no request for the renderer until the
  first GL program; suspend and resume before GL use; Suspend refused
  while kmscube runs; a session saved with `?gl=0` resumed with GL off),
  worker mode, one CPU, `?data=0`, the device (gl.md, The page); and with
  the default CPU count (`--cpus 0`: 4 CPUs here), eglinfo and kmscube on
  the device. Not checked: X on
  kwfb with virgl (`?gpu=0`; a picture on the page's display, its frame
  rate), packages kept across reloads on the
  data disk, the built server's
  `/assets/virgl-*/` files in a browser.

## Guest Vulkan

The Guest Vulkan option (`?vk=`, the `#opt-vk` box in Settings' Display
and sound, under Guest GL; on by default, saved only as `vk=0`) boots with
the SDK's `createKernel({ vk: true })` (vk.md): the base's ICD
(`/usr/lib/kw/libvulkan_kw.so`) talks over vsock port 1018 to a renderer on
the page thread's WebGPU, in worker mode too. Nothing of it (the
renderer's chunks and `kwvk-naga.wasm`) is fetched before the guest's
first VkInstance. Vulkan windows on the Wayland desktop come as external
buffers where the guest's relay has them (Wayland desktop, Vulkan apps by
external buffer), else as wl_shm windows (frames read back).

- Only on Debian (`VK_DISTROS`, config.ts) and where `vkBlocker()` passes:
  the page's build has the translator (`vkShaderUrl`) and the page's
  thread has `navigator.gpu`. Otherwise the box is unticked and disabled
  with the reason, and System's Environment row says why (`cfg.vkWhy`; a
  warning where the option was set). A browser with `navigator.gpu` but
  no adapter (`vkAdapterBlocker()`: `requestAdapter()` gives none, e.g.
  Chrome on Linux without its WebGPU flags; asked once at boot, no device
  made) boots without guest Vulkan the same way: the row and the option's
  note say why and the launcher's Vulkan apps are disabled. Sessions record nothing of it: the
  command line is the same, and the renderer is not in snapshots (a resume
  resets the guest's Vulkan links).
- The translator is picked like the GL renderer (`withVk()` in
  `web/scripts/kernel.ts`): `KW_VK=<dir>` (`KW_VK=0`: none), else with a
  local kernel `vendor/build/vk/kwvk-naga.wasm` (`vk/naga/build.sh`), else
  the release's `kwvk-naga.wasm.gz` on the mirror (`page.json`'s `vk`). The dev server answers
  `/_vk/kwvk-naga.wasm` (`serveGl()`), a build emits
  `/assets/kwvk-naga-<16 hex digits of its sha256>.wasm`;
  `virtual:unkernel-kernel`'s `vkShaderUrl`, which `src/sdk.ts` passes to
  `webKernel()`. The build log's `Vulkan
  translator:` line says which.
- `showVk()` (boot.ts): "on, not loaded yet" (`vm.vk.status` idle),
  "loading", then the WebGPU adapter (`status.adapter`), the load time and
  from `vm.vk.stats` the instances now and in all and, from the current
  renderer's counters (`stats.renderer`) over the last 2 s, frames
  presented a second and draws a frame, its totals, and its errors where
  there are any (a warning row), every 2 s while they change; a software
  adapter (SwiftShader) is a warning row; a lost WebGPU device (status
  "lost", `stats.losses`) a warning row "WebGPU device lost" (the running
  programs must be restarted, the next one gets a new device); a failed
  load a failed row and a toast. Once wland has a link the row also says
  how Vulkan windows reach the page (`KW.wayland.externalBuffers()`):
  "zero-copy presentation" with the external commits, pictures and the
  renderer's `externalPresents`, or "by readback into wl_shm" and why.
- The vkcube app (`apps/gl/vkcube.ts`, Graphics folder; `needs.vk`):
  `libvulkan1 vulkan-tools`, then `vulkaninfo --summary` and `vkcube --wsi
  wayland` on the Wayland desktop. The vkmark app (`apps/gl/vkmark.ts`):
  `vkmark --winsys wayland`. GTK on Vulkan (`apps/gl/gtkvk.ts`):
  `gtk-4-examples`, `GSK_RENDERER=vulkan gtk4-demo`.
- D3D12 gears and D3D12 triangle (`apps/gl/d3d12gears.ts`, described at
  its top, and `d3d12triangle.ts`; Graphics folder, `needs.vk`): vkd3d's
  Direct3D 12 demos, native Linux programs on D3D12 without Wine (vkd3d
  turns D3D12 into Vulkan, kwvk Vulkan into WebGPU). Debian's
  `vkd3d-demos` (vkd3d 1.2: `/usr/bin/vkd3d-gears`, `vkd3d-triangle`;
  with libvkd3d1, libvkd3d-shader1 and libvkd3d-utils1 about 230 kB to
  download, 880 KiB installed) and the Xwayland packages (`xwl.ts`): the
  demos are xcb only, so each window is a window of the page through
  xwayland-satellite, its frames read back and put with XPutImage
  (vk.md, Presentation). vkd3d makes four pipelines at start-up that WebGPU cannot
  run (texel buffers, 1D-array storage images) and the demos never bind:
  kwvk prints a "cannot run on WebGPU" line for each, and the row counts
  them as renderer errors; the README they print first says these are
  expected. Esc quits either, and X with it. Clicked on the dev server on
  2026-11-24 (headless Chromium, SwiftShader, one CPU): on the default
  disk the installer put in vkd3d-demos and the Xwayland packages over
  the page's network and the gears drew about 2 min after the click
  (95 s with vkd3d-demos already on the apps disk), at 28-35 frames a
  second by the row, 6 draws a frame; the triangle's window then came
  within seconds of its click (it presents a few frames, then waits for
  events: no frame rate in the row); both pictures as on lavapipe, no
  device lost.
- The llama.cpp app (`apps/agents/llama.ts`, in the AI folder, described at its top; a Terminal
  window of its own): a language model with every layer on kwvk. The
  installer puts in `libvulkan1 vulkan-tools libgomp1 libssl3t64 curl
  ca-certificates` and fetches the model, stories260K (F32, 1.1 MiB, from
  Hugging Face, which sends CORS headers; `downloads`) into
  `~/.apps/llama/models/`. Its `llama.sh` checks that `vulkaninfo
  --summary` names kwvk, fetches llama.cpp's own release build (Ubuntu,
  arm64, Vulkan; pinned tag and SHA-256, 29 MiB, 77 MiB unpacked into
  `~/.local/share/llama.cpp/<tag>`) itself over https on its first run,
  since github.com sends no CORS headers (Debian 13 has no llama.cpp), and
  runs `llama-completion -ngl 99`: stories without end until Ctrl-C (no
  token limit, the context shifted when full, end-of-text ignored; the
  model has no chat template), `TURNS=1` a story the user continues a
  turn at a time, and a model with a template chats.
  `MODEL=stories15M|PATH|URL` picks another GGUF; quantized ones run too
  (2026-11-24; mixture-of-experts models abort: vk.md, Unsupported). Only
  llama's errors and timings reach the terminal (the rest is in
  `llama.log`), and a refused shader or a lost device gets a one-line
  hint. Nothing to deploy for it: both downloads come from their
  upstreams, but the release build's shaders need the translator's
  member-decoration rule (vk.md, Translator), so a page whose
  `kwvk-naga.wasm` predates it loses the device at llama's first submit.
  Driven by a scratch harness on 2026-11-24 (the tile clicked on the dev
  server, headless Chromium on SwiftShader, one CPU, the prepared disk):
  the installer about 1 s (the model; the packages were on the disk), the
  llama.cpp fetch and unpack about 9 s, the first story under 40 s after
  the click; eval 5.1-6.9 tokens/s, prompt 1.1-1.3 (its first batches
  wait for pipelines); a later launch's text after 8-10 s at 5.2-6.1
  tokens/s;
  `MODEL=stories15M` aborted with the hint (rms_norm_mul_f32_512).
- The Ollama app (`apps/agents/ollama.ts`, in the AI folder after
  llama.cpp, described at its top; a Terminal window of its own) runs
  Ollama's server and `ollama run` on kwvk. Ollama 0.40 runs models in
  llama.cpp's llama-server, so its GPU path is ggml-vulkan, as in the
  llama.cpp app. The installer adds `zstd` to llama.cpp's packages and
  fetches the same stories260K into `~/.apps/ollama/models/`. On its first
  run `ollama.sh` checks kwvk as `llama.sh` does, then fetches over https,
  pinned by tag and SHA-256:
  - Ollama's `bin/ollama` (with its Go code's `GO_LICENSE`), from the first
    12 MiB of Ollama's linux-arm64 archive by an HTTP range. The archive is
    1.6 GiB, mostly CUDA, and has no Vulkan backend (Ollama builds that for
    amd64 only).
  - llama-server, libllama and ggml, from llama.cpp's Ubuntu arm64 Vulkan
    build of the tag that Ollama pins (b12651).

  Both go into `~/.local/share/ollama/<version>` (97 MiB; the Vulkan
  backend in `lib/ollama/vulkan/`). The script then starts `ollama serve`
  in its own session (log in `ollama.log`) with these settings:
  - `OLLAMA_IGPU_ENABLE=1`: Ollama drops integrated GPUs, and kwvk is one.
  - `LLAMA_ARG_FIT_TARGET=64`: llama-server's `-fit` keeps 1 GiB of device
    memory free, more than kwvk's heap was (half the guest's RAM then; 4 GiB of device-only memory now), and would
    otherwise put every layer on the CPU.
  - `OLLAMA_NO_CLOUD=1` and `OLLAMA_KEEP_ALIVE=-1`.

  It stops with a message unless three checks pass: Ollama's "inference
  compute" line names kwvk, a Vulkan0 model buffer exists after `ollama
  create` (F32 kept) and a load, and llama-server reports offloaded
  layers. Its "On kwvk" line gives the load time (the load request: the
  weights read and uploaded, the first pipelines made), and `ollama run
  --verbose` ends each reply with Ollama's timings (eval rate: tokens per
  second), the numbers to compare GPUs and builds by. On a terminal ollama.sh asks which model (a numbered list; Enter takes
  the first, Qwen3 0.6B, which is also the default without a terminal;
  `MODEL=` skips the question); a model with a chat template gets `ollama
  run`'s chat. `THINK=0` runs a thinking model without its reasoning,
  `TEMP=N` serves a derived model with that temperature, a model that does
  not fit the data disk is refused before its download, and the server is
  started again when Ollama's GPU discovery (30 s) times out on a cold
  start. The list's models are the registry's quantized tags (2026-11-24;
  the fp16 ones before quantized types ran on kwvk), by short name:
  `qwen3` (`qwen3:0.6b`, Q4_K_M, 498 MiB), `qwen3-1.7b` (`qwen3:1.7b`, 1296
  MiB), `qwen` (`qwen2.5:0.5b`, 379 MiB), `qwen1.5` (`qwen2.5:1.5b`, 940
  MiB), `qwen-coder` (`qwen2.5-coder:0.5b`, 379 MiB), `qwen3.5`
  (`qwen3.5:0.8b-q8_0`, 971 MiB with its vision projector; not
  `qwen3.5:0.8b`, whose MTP draft makes Ollama start llama-server with
  speculative decoding, whose gated_delta_net replay pipelines kwvk
  refuses), `llama3.2` (`llama3.2:1b`, Q8_0, 1259 MiB), `smollm2`
  (`smollm2:135m-instruct-q4_K_M`, 100 MiB, served as
  `smollm2-tools:q4_K_M`: a ChatML template with a tool section),
  `stories260K`. Models:
  - `MODEL=stories260K`, the story model, the fastest on software WebGPU:
    the script writes a story from "Once upon a time" and reads the user's
    story starts, sending each as `ollama run --verbose stories260k
    "TEXT"` (Ollama's generate path), not through `ollama run`'s own
    prompt, which chats through llama-server's chat endpoint with a
    template this model does not know.
  - The chat models run on SwiftShader too, at a token every few seconds
    or slower. Checked 2026-11-24 with llama.cpp b12651's own Vulkan build
    (x86-64, natively through `test/vk/relay.mjs` on SwiftShader,
    `llama-completion -ngl 99 --temp 0`; Ollama's GGUFs): `qwen3:0.6b` and
    `qwen3.5:0.8b`'s Q8_0 weights with every layer on kwvk, no pipeline
    refused, 2 graph splits (only the token embeddings' lookup on the
    CPU); Qwen3 0.6B gave the CPU backend's text for 4 tokens, then a
    sane text of its own, at 0.08 tokens/s, Qwen3.5 0.8B the CPU backend's
    for all 11 tokens it made, at about 0.04 (two runs at once). On the host's CPU Ollama reports tools and
    thinking for Qwen3 and Qwen3.5 (and vision for Qwen3.5), tools for
    Qwen2.5, neither for SmolLM2's own template (Llama 3.2's template has
    a tool section). Not yet run
    through Ollama in the guest; on the user's GPU SmolLM2 F16 loaded and
    answered (2026-11-24).
  - `MODEL=[user/]name[:tag]` takes any model of Ollama's registry (an
    fp16 tag too).
  - `MODEL=PATH.gguf` takes another GGUF.

  `ollama pull` cannot work in the guest. It refuses redirects to hosts
  that resolve to non-public addresses, and the page's network answers DNS
  with synthetic ones (198.18.0.0/15). So the script fetches registry
  models with curl instead, into Ollama's store as a pull would:
  - The manifest goes byte for byte to
    `manifests/registry.ollama.ai/<namespace>/<name>/<tag>`, a path the
    server reads on each request, so it needs no restart.
  - Each blob goes to `blobs/sha256-<hex>`, checked against its digest and
    resumable.

  The script's exit status says why it stopped: 3 a download failed, 4
  guest Vulkan refused a shader, 5 the WebGPU device was lost, 1 anything
  else.

  `SERVE=1` runs the server only, for other apps. Once the model is on
  kwvk, the script writes its Ollama name to `ollama.ready` and waits;
  Ctrl-C or a TERM stops the server and removes the file. The script never
  sets `OLLAMA_CONTEXT_LENGTH`, so the server inherits it from the caller.
  `ollama.ts` exports `OLLAMA_MODEL`, `OLLAMA_MODEL_CTX` and
  `OLLAMA_MODEL_TOOLS` (stories260k, 2048, false).

  When the script ends it stops the server. A refused shader or a lost
  device gets a hint like llama.sh's. Nothing needs deploying: all
  downloads come from their upstreams. Driven by a scratch harness on
  2026-11-24 (the tile clicked on a dev server of its own, headless
  Chromium on SwiftShader, one CPU, 1 GiB, the prepared disk):
  - The installer took 2 s (the model); the two fetches and unpacking 24 s.
  - The server answered 3 s later. The model was on kwvk ("offloaded 6/6
    layers to GPU", `ollama ps` "100% GPU") 44 s after the click.
  - The first story's eval ran at 2.7-4.8 tokens/s. A typed story start
    ("The little dragon": 8 prompt tokens) ran at 5.1 tokens/s.
  - Ctrl-D ended it with no ollama or llama-server left.
- The fx (local model) app (`apps/agents/fx-local.ts`, in the AI folder
  after fx, described at its top; a Terminal window of its own) runs fx
  against the Ollama app's server as fx's custom connection `local`. It
  repeats nothing of Ollama: it writes the Ollama app's files and
  downloads into `~/.apps/ollama` (shared models, log and `ollama.pid`, so
  one server at a time), installs its packages plus `jq`, and its
  `fx-local.sh` runs `SERVE=1 ./ollama.sh` there in the background with
  `OLLAMA_CONTEXT_LENGTH=CTX`, waits for `ollama.ready`, and stops it when
  fx quits. The connection (protocol `openai-chat-completions`,
  `http://127.0.0.1:11434/v1`, auth none, long `timeouts`, and
  `model_metadata` with `context_window`, `max_output_tokens`,
  `supports_tool_use` and `supports_vision`) is merged with jq into an
  app-private `FX_HOME` (`~/.apps/fx-local/fx-home/settings.json`), so the
  user's `~/.fx` is untouched; fx runs with `FX_PROVIDER=local`,
  `FX_MODEL` and `FX_AUTO_UPGRADE=0` in `~/.apps/fx-local/work`. fx-local.sh
  asks which model on a terminal as ollama.sh does, runs it at temperature
  0 (`TEMP=`) and a thinking model with `reasoning_effort: "none"` in the
  connection's per-model request fields (`THINK=1` for thinking; untested
  in fx). The
  first and default model is `MODEL=qwen3-1.7b` (Qwen3 1.7B, `qwen3:1.7b`,
  Q4_K_M, 1296 MiB; CTX 16384, whose KV cache is 1.75 GiB of kwvk's 4 GiB;
  guest memory 3 GiB or more), then `qwen3` (Qwen3 0.6B, 498 MiB): on the
  host's CPU (2026-11-24, fx 0.0.17, temperature 0, no thinking) Qwen3 0.6B
  wrote a requested file with a real `write_file` call (one task tried).
  As fp16 tags then, Qwen2.5-Coder 0.5B (`MODEL=qwen-coder`) answered fx
  with JSON in a code block instead of tool calls (3 tasks of 3; Qwen2.5
  0.5B, `MODEL=qwen`, called tools in 2; host CPU, 2026-11-24). fx sends
  its tools with every request whatever `supports_tool_use` says, and
  Ollama answers HTTP 400 for a model without them (SmolLM2, the story
  model), so fx-local.sh stops before fx with such a model. The
  `context_window` never exceeds the trained context that Ollama's
  `/api/show` reports, and tool use follows its capabilities
  (`OLLAMA_MODEL_TOOLS` for the story model; `TOOLS=0|1` overrides). On
  a real GPU (the user's, 2026-11-24) SmolLM2 loaded and fx reached it
  (and got that 400), and Qwen2.5 0.5B (fp16) answered fx but described or
  invented tool results more often than it called a tool; Qwen3 with fx on
  a GPU is untried. The field names
  follow fx's docs for 0.0.17.
- The page needs a base bundle with the ICD (vk.md). `test/vk/page-check.mjs`:
  the dev server on a free port with `KW_KERNEL=$KW_BUILD/vk/base/unkernel.wasm`
  where it exists (`--kernel FILE`; `--built`: web/.output, whose kernel
  the build took), the Playwright Chromium with the WebGPU flags (vk.md,
  Testing), the prepared disk `$KW_BUILD/vk/debian-vk.img` imported (as the
  `.kwsparse.gz` next to it, made once; `--fresh`: apt instead), the
  default URL; checks the option on by default with the renderer idle and
  nothing fetched, `vulkaninfo --summary` naming kwvk, the row naming the
  adapter, the vkcube tile's window and its pixels and the row's frame
  rate, how vkcube's frames came (external buffers with no byte read back
  where the guest's relay has `--external-buffers`, `--relay FILE`
  pushing an aarch64 wlandr over the image's and restarting the boot's
  relay; else readback), then the vkmark and GTK on Vulkan tiles' windows where the disk
  has them (`--disk $KW_BUILD/vk/debian-vk-apps.img`, debian-disk.mjs
  --apps; `--no-vkmark`, `--no-gtk`), then the D3D12 gears and triangle
  tiles' Xwayland windows where the disk has vkd3d-demos or with
  `--vkd3d` (their installer then installs it over the page's network;
  `--no-vkd3d`): pixels, the gears' change between two screenshots 1 s
  apart, the row's frame rate printed (`--no-tile`, `--inline`,
  `--shots DIR`). A reload of the page during the checks (the
  dev server reloads it when a source in the tree changes, which ends the
  VM) makes the run "could not run" (exit 2), not a failure.
- Checked 2026-11-24 with `test/vk/page-check.mjs`, one CPU, a base built
  with the ICD (Vulkan 1.2; `KW_BASE_OUT` and `kernel/tools/bundle.mjs`,
  with the SMP patch): worker mode and `--inline` with `--disk
  debian-vk-apps.img` pass (vulkaninfo apiVersion 1.2.314; the translator
  loaded in about 30 ms on "google swiftshader"; vkcube 500x500 at 34-45
  frames a second by the row, 1 draw a frame; vkmark's window 800x600 and
  gtk4-demo's 828x598 with GTK's Vulkan renderer drawing, non-blank); and
  `--built` (that base as the local bundle, the default disk). Two earlier
  `--inline` failures came from the dev server reloading the page for
  another session's edit of `js/core/vk-host.ts`. The built server sends
  the translator as `application/wasm`, br-compressed, immutable. Also
  2026-11-24, the default disk, the image's relay (wland
  0.1.0-261124-3c987e5): worker mode and `--inline`, vkcube by external
  buffers (every present an external commit resolved to a picture, 0 bytes
  read back; resolve 0.13 ms; 32 frames a second by the row); with a relay
  without external buffers, by readback (1 MB a frame).

## Wayland desktop

Wayland apps in the guest show as windows on the page, through
[wland](https://github.com/pithings/wland) (npm `wland`, pinned exactly
in `web/package.json`; `src/wayland.ts`, `src/wayland/`,
`components/WaylandOutput.tsx`): its
compositor (wasm) runs on the page's thread, its relay in the guest. The
page boots with `createKernel({ shm: true })` (kwshm; js.md, shm) and
`kw.wayland=1` on the command line (with kwshm only, as `kw.gl=1` with
GL; a resume keeps the saved kernel's command line) and, once the kernel
runs, listens on vsock port 1023 (`WAYLAND_PORT`). Wayland is always
there in a Debian guest (its image carries the relay, kernel/guest.md;
Alpine and the base shell have none, so nothing starts and `wland` says
why; with a relay that has `--link-on-demand`: wland after the pinned
release, below): with `kw.wayland=1` the kw layer's rc starts the relay
`/usr/lib/kw/wlandr --link vsock:2:1023 --buffers kwshm --link-on-demand`
for the image's user (with `--dmabuf virtgpu:/dev/dri/renderD128
--no-fence-wait` where guest GL's render node is: GL apps, below), which
binds `/run/user/UID/wayland-0` and dials the page only when an app
connects, and every login and interactive shell has the variables that
make toolkits pick Wayland (`WAYLAND_DISPLAY`, `XDG_SESSION_TYPE=wayland`
and the rest; Debian's chromium gets `--ozone-platform=wayland`), so
`foot` started plainly maps a window (kernel/guest.md, the kw layer).
`wland CMD` (`/usr/lib/kw/bin/wland`) still works: it starts a relay
where none runs (killed, or a relay without `--link-on-demand`, which
the boot leaves out: it would dial at once and load wland at every page
boot) and runs CMD in the session. The relay tells its features with
`wlandr --version` (a `features:` line; a relay without it, the pinned
release, is read from `--help`). The apps' buffers stay in guest memory: the
relay exports each through `/dev/kwshm` and the compositor reads it in
place wherever `ShmFile.inPlace` (inline, and worker mode on several CPUs:
the SMP kernel's memory is shared with the page, js.md, shm): wland takes
the export's page runs (its `view`: `ShmFile.views()`, no copy of ours; a
single run is presented as it is, several have the damaged spans
gathered). Else (one CPU in worker mode) every damaged span of a commit
goes in one `readv`, a `ShmFile.read()` each, posted together through the
shared transport's ring and served at the kernel's next clock read (about
0.6 ms), and with `?shared=0` (or no cross-origin isolation) as messages
answered at the kernel's next yield.

- Loaded on first use: the relay's first connection (at the first app)
  imports wland (its own chunk) and `wland.wasm` (passed by URL:
  `wland/wland.wasm?url`, since the dev server's dep optimizer breaks the
  package's own `import.meta.url` lookup); a page that never runs a
  Wayland app fetches neither. After a change of wland's version restart
  the dev server: its pre-bundled `wland/client` otherwise stays the old
  one next to the new `wland.wasm`, wland fails to load with a LinkError
  and every Wayland client is refused (the reason is only in the Kernel
  log). The relay's next connection after a drop
  goes to the same wland (a fresh compositor; the apps of the old link are
  gone). The relay counts a completed connect as the compositor attached
  and the SDK's listener completes every connect, so the page takes a
  connection only where wland serves it: one at a time (a second
  relay's is reset, its apps fail at once instead of waiting), none once
  wland failed to load (the listener closes, so dials are refused), and
  one that went away before wland took it (a dial that timed out while
  wland loaded) is skipped. After the last window the link stays up and
  wland loaded: closing it frees only the compositor's state (the module
  stays) and races an app connecting meanwhile.
- Costs when unused (2026-11-22): the relay's RSS 904 to 908 KiB, its
  start at boot about 35 ms of guest time (`wland --boot` 0.11 s against
  0.08 s for `sudo true`, Node CLI; whole boots to a prompt 1.05 s
  without, 1.09 s with the flag, within the noise), nothing fetched and no
  compositor until the first app (`page-check.mjs`, "idle before an
  app"). Plain foot maps 1.1 to 1.2 s after its start in a fresh page,
  wland's chunks and wasm fetched 0.3 s after it.
- Failure: outside the page (the Node CLI, which never adds the flag) no
  relay starts and shells get no session: `foot` fails at once as on any
  machine without a compositor (`failed to connect to wayland`). Where
  the relay runs but nothing takes its dial (the CLI with `--shm` and
  `wland`, an app before the page listens) the app fails within 0.3 s:
  the host refuses the connect, the relay closes the waiting app and logs
  `wayland client refused: no engine on link vsock:2:1023
  (ConnectionRefused)`; foot prints `no compositor` and `failed to flush
  wayland socket` (exit 230), and `wland CMD` adds that the page did not
  take the link.
- Windows (`wayland/host.ts`, described at its top): each toplevel is a
  window of the page's window manager (wm.ts, `wl-<key>`, in the z-order
  the terminals and the other windows share), wland's window element (its
  canvases) at the window's body's origin. createWland runs as an
  embedder's window manager wants it: `decorations: 'server'`,
  `autoFocus: false`, `manageDisplay: false`, and the `mount`, `unmount`
  and `interactive` hooks. wland answers xdg-decoration with server-side:
  apps that ask (foot; SDL, through libdecor) are `decorated` and get the
  page's frame (frame "normal": the title bar with minimize, maximize and
  close), the others (GTK) draw their own title bars (frame "none": no
  border, background or shadow, style.css); a change after the window
  maps (the `decoration` event) adds or drops the frame, the element
  keeping its size. Nothing clips a Wayland window, so the app's shadows
  and popups reach past it. The WM owns the position and the z-order, the
  app its size: the element's size (the window geometry wland applies)
  is copied into the WM window, plus the frame, and a size the WM gives
  it (an edge drag, the workspace shrinking) is asked of the app
  (`requestResize`). Each such request's token is matched to the app's
  ack of the configure it caused (or of a later one); until then the
  sizes the app commits are not taken, so a stale answer never wins over
  a newer request. Maximized, a window fills what `setBounds()` gave
  wland: the workspace, less the title bar for a decorated window;
  compact mode (wm.ts) configures every Wayland window maximized, and a
  fullscreen app maximizes its WM window while it lasts.
- Moves, resizes, tiles: xdg_toplevel.move and resize (a press on a GTK
  app's own title bar or border) and Alt+drag reach the page through
  `interactive` and become the WM's own move or resize, the pointer
  grabbed from the apps meanwhile. wland's window manager keeps popup
  grabs, drag and drop and Alt+F9/F10/F11 (minimize, maximize,
  fullscreen), whose states the WM window mirrors (and the reverse:
  minimize and maximize from the page reach the app). Snapped to a tile
  (a drag to the workspace's edge, Ctrl-A and an arrow), the app is told
  it is tiled on the tile's outer sides, with the tile's size
  (`setTiled`; no edges once it leaves the tile), and the size it takes
  is drawn against the tile's outer side and corner (`wm.fitTile`).
  Where each element is in the workspace (wland's output) goes to wland
  after each change of the WM (`setWindowPosition`), so popups (menus,
  tooltips) near the output's edges flip or slide to stay on it.
- Close: the title bar's button, Close Window in the Dock's and the top
  bar's menus, and the compact strip's button send xdg_toplevel.close:
  the app decides (it may ask first, or ignore it), and the WM window
  goes when the toplevel unmaps.
- Focus: the WM's focus is the authority (`autoFocus: false`). A Wayland
  window focused (a press in it, its Dock tile, Ctrl-A w) is raised in
  wland and gets its keyboard (`input.focus`: wland's hidden editable
  sink); any other window focused takes it away (`input.blur`), so keys
  typed in a terminal never reach an app and the reverse, and a press in
  the focused Wayland window whose keyboard went (the page's focus taken
  outside the windows) gives it back before the app sees the press. A
  window maps focused unless it maps minimized. display.ts takes keys only
  while the Display window has the WM's focus, and the terminals ignore
  wland's elements (termtabs.ts); the page's shortcuts (Ctrl-A) still
  come first, and Ctrl-A Ctrl-A sends Ctrl-A on to the app (on Apple
  devices one Ctrl-A does). Ctrl-A w and
  the Dock's `#dock-wayland` (there while the relay is connected: the
  store's `wayland.attached`) go to the top Wayland window (restoring the
  top one when all are minimized), or, from a focused one, back to the
  top other window (winmenu.tsx `toggleWayland()`). wland's container
  `#wl-desktop` (`components/WaylandOutput.tsx`) covers the workspace,
  over every window, and takes no pointer: the output the apps get (what
  maximize and fullscreen fill), with the keyboard sink, drag icons and
  the cursor image in it; `data-shown` while a Wayland window has the
  focus.
- Minimized and hidden: minimized follows both ways (the Dock, the title
  bar, Alt+F9, the app). wland leaves the window elements displayed
  (`manageDisplay: false`), so a minimized window flies into the Dock with
  its last frame (wmfx.ts), and a window the WM does not show (minimized;
  in compact mode, any but the top one) is not rendered for (`setVisible`,
  from the WM window's `onVisible`).
- What the Dock and the top bar show of a window: its tile
  (`#dock-wl-<key>`) and the top bar's detail are labelled with the app's
  title (else its launcher app's name, its app id, "Wayland window"). By
  its app id (xdg_toplevel.set_app_id): a launcher app's (appwindows.ts
  `waylandApp()`: the app's id or one of its `waylandIds`, any case, or
  the last part of a reverse-DNS id; foot, thunar, chromium, the games)
  gives the window that app's descriptor, so it is drawn as the app's
  pinned tile (its running dot; a click shows it) or with its icon, and
  gets Keep in Dock; any other app id gets the guest's own icon for it
  (`wayland/icons.ts` `guestIcon()`, described at its top: the app id's
  .desktop file and its `Icon=` in the hicolor and Adwaita themes or
  `/usr/share/pixmaps`, one `vm.exec()` per app id, never while the
  machine is held, only an SVG or PNG of at most 256 KiB, kept for the
  page's life), the generic icon while it is read, the app id's letter
  when the guest has none, the generic icon without an app id.
- The clipboard works between the apps (wl-copy, foot, GTK), and wland's
  bridge (its `clipboard` option, left on) joins it to the page's for
  plain text: a paste chord while a Wayland window has the keyboard
  (Ctrl+V, Ctrl+Shift+V, Shift+Insert) gives the focused app the page
  clipboard's text (from the browser's paste event), and an app's copy is
  written to the page clipboard around a click or key in a Wayland
  window. On because it asks for
  no permission: it reads the page clipboard only from a paste event (or
  on focus where clipboard-read was granted already) and writes only
  around a gesture, so no browser prompts; a relay without the bridge
  (0.1.0) turns it off for its link. Pasted HTML, images and files are
  `wayland/paste.ts` (described at its top), which takes those paste
  events before wland and sets the Wayland selection itself; host to
  guest only. A page cannot put files on the host clipboard, so files
  copied in an app show a toast that saves them through the browser
  (`wayland/copyout.ts`; a folder or several as a .tar.gz), and their
  paths are kept off the host clipboard (the bridge clears it instead).
- Drags from the host (`drop.ts`, described at its top): files dropped on
  an app go into the guest's `~/Downloads` (`upload.ts`; a name taken
  gets " (2)") and reach it as text/uri-list, dragged text, HTML and
  links as they are. createWland's own bridge is off (`dnd: false`): it
  asks its container what is inside, and the apps' elements are not in
  `#wl-desktop`. On a terminal whose shell is at its prompt they go into
  the shell's directory instead (`promptDir()`); where a program runs,
  it gets their quoted paths. A drop elsewhere on the page only copies.
  Every other drop is cancelled, since the browser would open it over
  the machine. Folders are not copied.
- Sessions: kwshm is a device of the snapshot, so a session records it
  (`SessionDevices.shm`; absent in older ones: off) and resumes with its
  own (`adoptSessionGl()`); a fresh boot has it unless `?shm=0` (this
  load only, config.ts), which boots without it as the page did before
  the desktop. Without kwshm the page does not listen, the foot tile is
  dimmed with why, and `wland` says there is no `/dev/kwshm`; no
  `kw.wayland=1`, so no relay at boot. A resume resets vsock: the
  relay's apps of the old link are gone and it dials again at the next
  app (`link ... closed; dialing again for the next app`); the resumed
  page fetches nothing of wland until then. A session saved before the
  relay started at boot resumes as it was (its relay, started by `wland`,
  dials at once and the page loads wland).
- **GL apps by GPU resource** (`gpuSource()`): with guest GL's virtio-gpu
  device (gl.md, The DRM path) the relay starts with
  `--dmabuf virtgpu:/dev/dri/renderD128` where that node exists and the
  relay has the mode (`dmabuf:virtgpu` in `--version`, else its `--help`;
  0.1.0 has not), with `--no-fence-wait` where it has that, and the page gives
  wland a `gpu` source where `vm.gl.gpu` exists (the `gl` and `gpu`
  options, WebGL2), unless `?wlgpu=0` (this load only, config.ts). wland
  then offers linux-dmabuf v4 (AR24, XR24, AB24, XB24, each with the
  implicit modifier and LINEAR), the relay names each GL client buffer by
  its virtio-gpu resource, and `resolve()` is `vm.gl.gpu.image(resource,
  { width, height, opaque: XR24 or XB24, flipY: y_invert })`: an
  ImageBitmap blitted in the renderer's WebGL2 context, no readback (a
  promise only while the renderer loads; a buffer at a plane offset gives
  null, logged once), which wland draws into the window's canvas and
  `release` closes. After a lost WebGL2 context `image()` gives null for
  the buffers of the GL clients that ran then (restart them); the relay's
  own context never submitted, so the new renderer makes it again, and GL
  clients started after the loss show (gl.md, Context loss). Without the source wland leaves linux-dmabuf out, also
  in front of a relay with `--dmabuf`, and GL apps render in software
  (llvmpipe) into wl_shm buffers like any app: GL off (no render node, no
  flag), `?gpu=0` (the vtest link: with `GALLIUM_DRIVER=virpipe
  LIBGL_ALWAYS_SOFTWARE=1` Mesa's software winsys shows virpipe's frames
  in wl_shm buffers), a 2D device (no WebGL2 at boot: the node and the
  flag are there, the source is not), `?wlgpu=0`. A relay started without
  the flag (a session resumed from a boot without the node) keeps GL apps
  in software; `wland` says so and that `pkill -x wlandr` (which ends its
  apps) lets the next `wland` start one with it.
- Ordering: in both modes a GL client's SUBMIT_3D reaches the renderer
  before the relay's commit naming its buffer reaches wland (in worker
  mode virtio-gpu requests and vsock packets share the worker's one
  message channel to the page, which runs a submit as it arrives), so the
  blit sees the frame. So the relay runs with `--no-fence-wait` where it
  has it; a relay without (the pinned release) waits up to 100 ms per
  commit for the dmabuf's write fence (signalled once the device answered
  the submit), which only adds latency, and logs `still being written
  after 100 ms` once per connection at GTK 4's first frame (shader
  compiles on SwiftShader); the window is right either way. An on-demand
  relay started without its render node warns (`linux-dmabuf off for
  now`) and looks the node up again at each dial (page-check `--gpu`).
- **Vulkan apps by external buffer** (`gpuSource()`'s `resolveExternal`,
  where `vm.vk` exists, unless `?wlgpu=0`): the guest's `wland` launcher
  starts the relay with `--external-buffers` where its `--version` lists
  `external-buffers` (the pinned release's relay does not: Vulkan windows
  then come by readback), and wland then offers
  `wland_external_buffer_manager_v1`; the kw ICD names each swapchain image
  by an id instead of sending its pixels (vk.md, Presentation), and
  `resolveExternal()` is `vm.vk.externalImage(ref)`: an ImageBitmap copied
  from the image's GPUTexture on the Vulkan renderer's device, synchronous
  (a promise would stall every window of the link), null for an id no
  running program made (the window keeps its last content); `release`
  closes it, for both kinds. `KW.wayland.externalBuffers()` is wland's
  `engine.externalBuffers()`; `KW.wayland.stats()` counts `extCommits`,
  `extImages`, `extMs`, `extMaxMs`, `extDrawMs`; the Guest Vulkan row says
  which way Vulkan windows come. A relay started without the flag (an
  older image, a resumed session's) keeps them on readback.
- What Mesa picks (Debian 13, Mesa 25.0.7; 2026-11-22): EGL's Wayland
  platform on the `virtio_gpu` DRI driver, window configs in B8G8R8A8 and
  B8G8R8X8 only (no R8G8B8A8 one), so ARGB8888 with alpha and XRGB8888
  without, always with the LINEAR modifier (0), never y_invert, plane
  offset 0, stride width x 4. GTK 4.18 draws with GskGLRenderer (its default;
  `GSK_RENDERER=vulkan` uses guest Vulkan, vk.md), which needed renderer
  patch 14 (gl.md, Patches).
- One wland release on both sides: the npm version in `web/package.json`
  and the relay's `WLANDR_VERSION` (guest/distro/debian/pins.sh) change
  together (the link protocol is theirs). The relay comes with the Debian
  image, so it matches the page only where the image is the same
  release's (the page's own images are); nothing checks the link's
  version, and `wland` reads only the relay's features for its own flags. The page needs wland
  0.1.0-261122-6617578 or later (createWland's embedder
  options and hooks, `setBounds`, `setTiled`, `setVisible`,
  `setWindowPosition`, besides the `gpu` source, `view`, `readv` and the
  clipboard bridge); older packages lack that API. The
  relay asset is `wlandr-link-linux-arm64.tar.gz` (the `--link`-only
  build, its entry `wlandr`). The relay at boot needs `--link-on-demand`
  (and `--version`, `--no-fence-wait`), and Firefox's input the core that
  sends seat events to every pointer and keyboard of a client: both in
  wland 0.1.0-261122-632f589. Both pins are 0.1.0-261124-3c987e5. With an older relay the boot
  starts none and shells get no session (plain apps fail as outside the
  page; `wland CMD` works as before). A new release: `WLANDR_VERSION` and
  `WLANDR_SHA256` in pins.sh and the npm version in `web/package.json`
  (and the lockfile), then `kernel/build.sh distro debian`
  without `KW_WLANDR`. To try a local wland build:
  `KW_WLANDR=<wland>/zig-out/release/wlandr-link-linux-arm64 kernel/build.sh
  distro debian` (guest/distro/debian/build.sh; refused with
  `KW_RELEASE=1`), and for the
  page a build against that checkout's package: copy its `package.json`,
  `LICENSE`, `README.md` and `dist/` to a directory of their own, then
  `KW_WLAND_PKG=<dir> node node_modules/vite/bin/vite.js build` in `web/`
  (`unkernel:wland-pkg` in vite.config.ts resolves `wland` and its
  subpaths through that package's exports; build only) writes
  `web/.wland-local/output/`, and `node test/wland/page-check.mjs --output
  web/.wland-local/output` (any case) or `PORT=<port> node
  web/.wland-local/output/server/index.mjs` runs it. It leaves
  `web/node_modules` (Nitro's `last-build.json` is put back), `web/.output`
  and a running dev server alone: never replace `web/node_modules/wland`,
  a pnpm store link (a swapped package broke a running dev server's page).
- The launcher's foot app (`apps/gl/foot.ts`, Debian: foot,
  fonts-dejavu-core, fontconfig; `needs.wayland`: dimmed without the
  desktop) runs plain `foot` (the session is in every shell, the relay
  runs from boot); its README suggests wl-clipboard, wayland-info and a
  GTK 3 app (l3afpad). The GL windows app (`apps/gl/wlgl.ts`, Debian:
  mesa-utils; `needs.wayland`) runs `es2gears_wayland` after `eglinfo -B
  -p wayland`; its README suggests glmark2-es2-wayland and
  gtk4-widget-factory (GTK 4). Other Wayland apps are in the Browsers,
  Desktop, Games, Media and Tools groups: SDL games (what they share: `apps/sdlwl.ts`), X11 apps
  each a window of its own through xwayland-satellite (Fedora 43's
  aarch64 build; `apps/xwl.ts`), except Xfce's, one rootful Xwayland
  window (`XWL_ROOTFUL`). Started from the
  launcher, a Wayland app's terminal is its log (`launcher.ts`): its tab
  opens selected, as any app's, and shows until the app's window maps and
  takes the focus (with `terminal: "window"` its own Terminal window is
  minimized at once instead); it closes when run.sh ends with status 0
  and stays after a failure. While a launcher app's window is open the
  app's tile stands for that window, not for the terminal.
- `KW.wayland`: `windows()` (key, title, appId, decorated, focused,
  maximized, fullscreen, minimized), `container()` (the workspace,
  `#workspace`, which holds the window elements and `#wl-desktop`),
  `loaded()`, `popups()` (how many are mapped now) and `popupKeys()`
  (their canvases' `data-wland`), `stats()` (buffer handles opened; reads, how many in
  place and of those views, bytes, the reads' total and longest time;
  commits; GPU commits, images, waits for the renderer, image()'s total
  and longest time, and resolve to release, which includes wland's draw),
  `gpuLast()` (the last GPU buffer a commit named), `log()` (wland's
  last 500 wire-level lines: the apps' decoded requests), `wland()`
  (wland itself, for debugging).
- Frame pacing (2026-11-22, `page-check.mjs --built --pacing`, headless
  Chromium at 61 rAF/s, worker mode): weston-simple-shm (250x250, redraws
  everything) 60 commits/s on 1 CPU (readv through the ring, 0.25 ms) and
  on 4 (in place, 0.01 ms); inline 60 (0.01 ms). foot under `yes` output
  (696x468, 116x36 cells of DejaVu Sans Mono 8 pt) redraws its whole
  window each commit (1272 KiB: more than a screenful arrives between
  frames, so every row is dirty): 13.5 to 14.8 commits/s on 1 CPU (reads
  0.9 ms, 1% of the time; 12.0 to 12.5 while the page's vsock packets
  went as messages, below), 19 on 4, 11 to 15 inline (repeated runs).
  Where a frame goes (2026-11-22, one CPU, worker mode, timestamps at
  each hop: the packets in the worker's VsockDevice and the page's
  VsockHost, wland's commit event, rAF, and foot's `WAYLAND_DEBUG` and an
  LD_PRELOAD shim on its reads, the guest's clock aligned to the page's
  within about 2 ms): foot's commit to the relay's packet leaving the
  guest 1 to 3 ms, to the page 0.1 to 0.2 ms (posted at the kernel's next
  task switch), to wland's commit event 1.5 ms (the readv), to the frame
  callback at the next rAF 0 to 16 ms (8 on average: wland answers at the
  first rAF after it presents, as it should), into the guest 0.2 ms (the
  shared transport's vsock ring; as messages 0.6 to 20 ms, 12 on average,
  waiting for the kernel's yield), the guest takes it within 0.3 ms; then
  about 25 ms until foot reads its Wayland socket and 30 to 40 ms to its
  next commit. That last part is foot: between commits it reads the pty
  in 4 KiB pieces, each parsed in about 1.4 ms here, up to ten per pass of
  its event loop, and handles the Wayland socket after them, so the frame
  callback waits one or two such passes (`nice -n 19 foot` changes
  nothing). weston-simple-shm next to a `yes > /dev/null` keeps 60
  commits/s (49 while the packets went as messages). Inline the page runs
  only at the kernel's 20 ms yields (about 48 rAF/s under foot's load),
  and the packets need no crossing. The page's counters are every
  window's: the pacing check fails while another window is open (60 to 75
  commits/s at about 430 KiB measured once for foot were 13 of foot's
  plus about 47 of a weston-simple-shm that the cleanup had missed;
  both together give 61 at 429 KiB). With `?shared=0` each read is a
  message that waits for the kernel's next yield, as are the vsock
  packets: a read about 11 ms under foot's load, foot 10 commits/s
  instead of 13.5 to 14.8; weston-simple-shm keeps 60
  (0.22 ms: the idle kernel yields soon). wland processes nothing else
  while a read is pending (a synchronous read never leaves one pending).
  Not taken: the engine in
  the kernel's worker, an early yield on request (a kernel change), the
  SMP kernel on one CPU (js.md, Worker mode).
- wland issues: the two seen with 0.1.0 and reported upstream are fixed in
  the release after it (checked with the local build, 2026-11-22): a GTK
  window's popups (l3afpad's context menu) open at the pointer (the menu
  1 px right of and below the click; it was about 20 px up and left), and
  a quick click on foot's resize border (its request comes after the
  release) no longer starts a resize that follows the pointer (a drag on
  the border resizes by the drag, foot rounding to whole cells).
- Not wland's: l3afpad (GTK 3) ignored a right click in its text about
  every other time (2026-11-22: 6 of 12 and 4 of 6 attempts, its menu
  never came) when the left click before it had its press and release
  sent back to back, as the DevTools protocol does: both reach the app in
  one read, and l3afpad's own `button-press-event` handler (`view.c`,
  `cb_button_press_event`) calls `gtk_clipboard_wait_for_text(PRIMARY)`,
  a nested main loop, which dispatches the release before GtkTextView's
  gestures have seen the press (traced with an LD_PRELOAD shim on GTK's
  calls into GLib and GDK). Those gestures stay pressed, and the next
  right press goes to cancelling them instead of the context menu. With
  the button held 60 ms, as a hand does, 14 of 14 menus opened, and 10 of
  10 with clicks held 80 ms while `yes` kept the guest's CPU busy, so
  people do not meet it unless the app is too busy to read the press
  before the release arrives. page-check's clicks hold the button 60 ms
  (`holdMs`). The strip GTK redraws at the window's right edge after the
  pointer moves is its overlay scrollbar fading in and out (about a
  second).
- Checked 2026-11-22 with `test/wland/page-check.mjs` (testing.md): the
  dev server and the built page, headless Chromium (Playwright's) on
  SwiftShader (wland's 2D path: it uses WebGL only on hardware), the
  prepared disk imported into the fresh profile's data disk, worker mode
  on 1 CPU and on 4, and inline: nothing of wland fetched before the tile
  (its chunk nor its wasm), foot's window mapped about 1 s after the click
  (33 s from a fresh Debian, apt over the page's network), its pixels on
  the page, typed keys reached its shell and not the terminal, `exit`
  closed its window and the focus left it, the relay ran on, a second `wland` reused
  it, a killed relay was replaced by the next `wland foot`; two foot
  windows (focus by click, keys to the focused one, closing one gives the
  other the keyboard), Alt+F10 and the page resized while maximized,
  Alt+drag, the clipboard from wl-copy to foot and from foot to wl-paste;
  l3afpad (GTK 3): typing, its context menu (a popup) and Escape, Ctrl-A
  Ctrl-A then Ctrl+C to wl-paste; foot's keys (Ctrl-C, Up, Left, Alt+.,
  Ctrl-U, auto-repeat: 24 x for a 1.13 s hold, Ctrl-A Ctrl-A), Ctrl-A w
  both ways, with the focus following;
  Suspend with foot open (worker mode) and a plain load resumed, the relay
  reconnected, a new foot mapped; a session saved with `?shm=0` resumed
  without kwshm and the next boot had it. Again with wland's release
  after 0.1.0 (the local build, `--built`, worker mode on 1 CPU and
  inline): all of that, plus the bridge to the page's clipboard both ways,
  the two fixes above and edge resizing by drag; and `--gpu` (worker mode
  on 1 CPU and inline; on 4 CPUs the pacing run): the relay
  with `--dmabuf virtgpu`, linux-dmabuf v4 offered, the renderer loaded on
  the first GL frame (not before), weston-simple-egl by resource (no shm
  reads) with its translucent background kept (alpha 128) and the right
  way up, `-o` opaque, a stopped client's window equal pixel for pixel to
  its last resource's picture taken afresh, foot and a GL window updating
  together, gtk4-widget-factory (GskGLRenderer) with no renderer errors,
  a relay without `--dmabuf` (wland's note; GL apps in shm windows),
  the GL windows tile (es2gears by resource), Suspend refused while
  es2gears ran and done after, es2gears by resource
  after the resume, `?wlgpu=0` (linux-dmabuf not offered although the
  relay has `--dmabuf`; llvmpipe frames in shm windows) and `?gpu=0`
  (virpipe frames over the vtest link in shm windows). Not checked: real
  GPUs (wland's WebGL path; the GPU path's cost there), Safari,
  phones (touch, the on-screen keyboard), the guest's Display window next
  to Wayland windows. By hand on the page (2026-11-22, wland
  0.1.0-261122-6617578, the embedder API above): it runs, and foot's
  window has the page's frame.
- Firefox (Debian's firefox-esr 153, 2026-11-22, headless Chromium,
  worker mode on 4 CPUs, `debian-disk.mjs --firefox`): WebRender on
  virgl, its window by GPU resource (ARGB8888, one buffer reused, as wland
  releases it after the image), renders a page since renderer patch 15
  (gl.md, Patches; before, the window stayed fully transparent and the
  guest's kernel flooded with failed transfers). 512
  MiB is too little: the guest thrashes (about 20 MiB left, half the CPU
  time in I/O wait) and the first page takes minutes; with 2 GiB (the
  page's default on desktops) its window maps in about 45 to 65 s (a new
  profile; 24 s for the next start in the same boot). Its input
  needs wland 0.1.0-261122-632f589 or later; before it Firefox took none,
  on the GPU path and in software alike: wland
  0.1.0-261122-f36330a kept one wl_pointer and one wl_keyboard per client (the
  last made; `pointer_id`, `keyboard_id` in its compositor.zig), while
  Firefox binds wl_seat twice (GTK's at v5, then its own at v8 for serials
  and pointer constraints), so the events go to Firefox's own objects and
  GTK's get none (seen with WAYLAND_DEBUG: `wl_pointer#36.button`,
  `wl_keyboard#37.key`, nothing for GTK's `wl_pointer#8`,
  `wl_keyboard#19`). wland now sends each seat event
  to every pointer, keyboard, relative pointer and data and
  primary-selection device of a client (WAYLAND_DEBUG: `wl_pointer#8` and
  `#36` both get the motion, button and frame, one enter serial for
  both), and Firefox takes
  clicks, typing, Ctrl+L and a typed URL, its context menu (a click on an
  item, Escape), the wheel, a drag selection (the primary selection) and
  Ctrl+C and Ctrl+V with wl-copy and wl-paste, on the GPU path and with
  `?wlgpu=0` (`page-check.mjs --firefox`). Ctrl+A is the page's prefix
  there as everywhere but on Apple devices (Ctrl-A Ctrl-A sends it on). Guest memory with
  Firefox on a page: 730 MiB used of 1978, its processes' RSS 1.4 GiB
  (shared pages counted in each).
- Chromium (Debian's chromium 156, 2026-11-22, headless Chromium on
  SwiftShader, worker mode on 4 CPUs, 2 GiB): renders on the GPU path,
  its window by GPU resource (ABGR8888), with two conditions. Mesa's EGL
  must be installed: the package's recommends bring the DRI driver, GBM
  and GLX but not `libegl1` and `libegl-mesa0`, which its ANGLE loads
  as `libEGL.so.1` (without them the GPU process cannot start;
  `/etc/chromium.d/kw-wayland` then prints the apt-get line where the
  render node is; `libgles2` is not needed). And the renderer needs
  multisampling (gl.md, patch 17): Chromium's ANGLE (its GL backend on
  the native EGL, `gl=egl-angle,angle=opengl`) offers OpenGL ES 3.0 only
  where each required colour and depth format takes 4 samples, and
  Chromium 156 asks for ES 3.0 and nothing less. Before the patch the
  guest's Mesa offered no multisampling on any WebGL2 host (WebGL2 has
  no multisample textures, the GPU or SwiftShader alike), so its GPU
  process logged `eglCreateContext: Requested version is not supported`
  (ANGLE's EGL refusing ES 3.0 on its ES 2.0 cap, not Mesa: virgl's
  context is ES 3.0) and `ES version fallback is disabled`, exited three
  times, and Chromium composited in software into wl_shm buffers
  (chrome://gpu all "Software only" or "Disabled", WebGL too; seen the
  same on an M4 Pro with ANGLE Metal). Now chrome://gpu has Compositing,
  Rasterization, Canvas and WebGL hardware accelerated, `GL_RENDERER
  ANGLE (Mesa, virgl (ANGLE (...)), OpenGL ES 3.0 Mesa 25.0.7)`, GL_VERSION
  OpenGL ES 3.0 (one more `Requested version is not supported` is a
  context of a higher version, WebGPU's, which stays unusable). Measured
  (one run each, a fresh profile once started before): a CSS animation
  (a 200x200 gradient moving and turning) 54 rAF/s and 51 to 53 commits/s
  by resource against 45 to 49 rAF/s and 44 to 47 commits/s with
  `--disable-gpu` (3084 KiB a commit read in place); a WebGL2 page
  (antialias, 4 samples) 54 rAF/s by resource, while with `--disable-gpu`
  (as before the patch) Chromium has no WebGL; the window maps 10 to 14
  s after the start either way (9.1 to 9.3 s with `--disable-gpu`). No
  flag is needed or set by default (`page-check.mjs --chromium` checks
  the GPU path). Not measured on a GPU.
- GL frame rates (2026-11-22, `page-check.mjs --built --gpu --pacing`,
  headless Chromium on SwiftShader, so a floor; 61 rAF/s; worker mode;
  weston-simple-egl -o, which redraws everything each frame; one run
  each):

  | weston-simple-egl -o | 1 CPU | 4 CPUs |
  | --- | --- | --- |
  | by resource, 250x250 | 60.0 commits/s, 0.15 ms | 60.0, 0.35 ms |
  | by resource, maximized (1280x772) | 55.6, 0.17 ms | 56.1, 0.18 ms |
  | software (`?wlgpu=0`), 250x250 | 59.9, reads 0.44 ms | 60.0, in place 0.01 ms |
  | software (`?wlgpu=0`), maximized | 13.9, reads 1.33 ms (1938 KiB) | 30.7, in place 0.01 ms |

  By resource the page's cost per commit is resolve to release (image()'s
  blit and wland's drawImage of it, as issued: their GPU work runs later
  in Chromium's GPU process and is not counted); image() alone 0.07 to
  0.16 ms. In software the
  guest renders with llvmpipe and the page reads the buffer. glmark2-es2-
  wayland (800x600 windowed, by resource, 1 CPU): build 110, texture 125,
  phong 103 FPS (it swaps without waiting for frame callbacks, and every
  frame is an image).

## Several CPUs

The CPUs option (Settings, Machine, the `#opt-cpus` slider; `?cpus=N`,
config.ts) boots the SMP kernel on N CPUs (kernel/smp.md; js.md, CPU
threads). Default in worker mode where the page can boot the SMP
kernel: the suggested count (`cfg.cpuDefault`); else 1, the UP kernel.
`?cpus=1` is the UP kernel (the same files and code paths as before
the option). The Worker thread and CPUs options are saved only
where they differ from these defaults. It applies on Reboot, like the
other options.

- Choices: 1, 2, 4, 8 and 16 up to `navigator.hardwareConcurrency`, and
  that count itself (the kernel's limit is 16, `NR_CPUS`), plus the suggested count,
  hardwareConcurrency / 2 up to `SUGGESTED_CPUS` (4 on desktops, 2 in
  Firefox and on phones; config.ts, with the
  /profile.html numbers behind it), marked
  "(suggested)" (none below 4 threads; desktop Safari as Chrome: testing.md, Profiling CPUs and worker mode).
  A count past the suggestion (past one where there is none) is there to
  try: selected, the slider, its value and its note turn red (`Stop.warn`).
  Half the host's threads stay free for the page, the browser and other
  tabs: a guest CPU whose thread the host deschedules stalls the CPUs
  that wait for it (status.md, SMP, under host load). A larger `?cpus=` is
  capped at the thread count.
- `smpBlocker()` (config.ts) disables the slider, with the
  reason under it (`#opt-cpus-note`) and in the "Guest CPUs" row of
  System's Environment: no SMP kernel in the page's bundle (`kernelSmpUrl`
  null: a bundle without the SMP patch), no cross-origin isolation (a plain-http
  LAN page), no Web Workers or no `Atomics.waitAsync`
  (`webCpuBlocker({ worker: true })`), or one host thread. Such a load
  with `?cpus=N` boots on one CPU as usual and says why.
- With several CPUs, boot.ts loads `kernelSmpUrl` instead of `kernelUrl`
  (streaming compile; the UP bundle is not fetched) and boots in worker
  mode (`cfg.worker` is set, not `?worker=1`; Settings shows the Worker
  thread box ticked and disabled, keeping its own value for one CPU), with
  `cpus`; the kernel worker starts the other CPUs as nested Web Workers.
  The download starts only after the suspended session was offered
  (below), since the answer picks the kernel. The SMP bundle is a hashed
  `/assets/` file like the UP one: the service worker (scope `/vm/`) never
  sees it, and the HTTP cache keeps each file on its own.
- `/profile.html` (testing.md, Profiling CPUs and worker mode) measures
  the configurations the defaults choose between; `SUGGESTED_CPUS`
  carries the numbers it is based on.
- Falling back: a failed SMP download or compile, or a `createKernel()`
  that rejects (the worker, its JSPI, the shared memory), calls
  `bootUpOnce()`: it stores the reason in sessionStorage `kw-up-once` and
  reloads; that load boots on one CPU the usual way (in worker mode
  where that is the default) and shows the reason (`cfg.smpWhy`: the Guest CPUs row,
  the CPUs note, diagnostics). The saved CPUs setting stays, so the next
  load tries again. If sessionStorage refuses, the failure is reported
  instead (no reload loop). A kernel worker that cannot start CPU threads
  (`webCpuBlocker()` there) runs the SMP kernel on one CPU: the Guest
  CPUs row warns, from `stats().cpus`. A failure after the kernel started
  (a CPU's trap or fatal error) ends the session like any other, with a
  hint to set CPUs to 1.
- The console with several CPUs: every CPU's output comes through the
  console ring the page itself reads (js.md, CPU threads), not through
  the kernel worker, so the terminal gets a few hundred chunks for
  `seq 1 200000` instead of one message per write, and output from a task
  on CPU 1 is not held up while CPU 0 runs user code. Headless Chromium,
  `?cpus=2` (2026-11-17, before, then after): `seq 1 200000` on CPU 1
  37.7-38.4 s and 2.8 s (CPU 0: 2.3-2.5 s); echo of a shell on CPU 1
  while CPU 0 spins, median 9.4 and 0.57 ms; lines printed in turn on
  CPUs 0 and 1 in order either way; the default load unchanged.
- Suspend works with several CPUs (Suspend and resume, below). The
  session records its CPU count (none in sessions saved before: one), and
  resumes only on as many, with the kernel for that count. A load whose
  count differs offers it before the download (`offerResumeCpus()`):
  "Resume on N CPUs" reloads once on N (sessionStorage `kw-cpus-once`,
  config.ts `resumeCpus`; for one CPU `bootUpOnce()`, both with
  `kw-resume`) and resumes it; "Boot on M CPUs" boots this load's count
  and, when the session has a data disk, deletes it (that boot changes the
  disk), else keeps it. Where the page cannot start N CPUs now
  (`smpBlocker()`, this tab's fallback to one CPU, fewer host threads) it
  is not offered: with a data disk the page asks first ("Boot on M CPUs",
  which deletes it, or "Keep it", which stops without booting,
  `keepSession()`), without one it boots M with a warning and keeps it. A
  resume whose CPUs do not start (`createKernel()` rejects, other than for
  a disk or device) keeps the session and reloads on one CPU
  (`bootUpOnce()`), which then asks as above; a resumed SMP session is
  deleted only once user space answers an `exec()` (its tasks resume only
  after every CPU is back, so until then a CPU that fails leaves the disk
  as saved). The SMP kernel on fewer CPUs than asked (the worker could
  not start their threads) refuses Suspend: no load boots that again.
- The boot summary says "on N CPUs"; diagnostics' config
  line has `cpus=`.
- Checked in headless Chromium (Playwright's build, the built page from
  the l2 patch bundle, 2026-11-17, a scratch script, not in `web/test/`):
  the default load fetched only the UP bundle and ran on one CPU; `?cpus=2`
  and `?cpus=4` fetched only the SMP bundle, `nproc` gave 2 and 4, a
  terminal window, glimmer's test pattern, key and sound through worker
  mode worked, the JIT compiled on every CPU, and n parallel awk loops
  took 1.14x (2 CPUs) and 1.20x (4) the time of one; a plain-http LAN
  load disabled the option and booted on one CPU; a blocked SMP download
  reloaded on one CPU; a UP session resumed from a `?cpus=2` load ("Resume
  on 1 CPU") and was deleted by "Boot on 2 CPUs"; a page from the newest
  release (no patch) showed the option disabled and booted UP. Also the
  Vite dev server (nested worker from source).
- Checked by hand on a deployed build (2026-11-17): several CPUs work in
  desktop Chrome, in Firefox and on iOS. Desktop Safari and Android: not
  tried.

## Suspend and resume

Suspend (Ctrl-A z, the Control Center's `#tb-suspend`, the top bar's mark
menu, Settings' footer `#suspend`, or `KW.suspend()`; `ui.suspend()`, no question: the machine stops only once its
session is stored, and Resume brings it back) saves the running machine with the SDK's
`snapshot({ commit })` (js.md, Snapshots), inline or in worker mode: the
kernel waits at its snapshot point while the page writes the session, and
stops only once that transaction committed. A write that fails, or that
takes longer than 20 s of awake time (`SUSPEND_COMMIT_MS` in boot.ts; a
page frozen meanwhile does not use it up), leaves the machine running and
the saved session as it was (`SuspendSaveError`, autosuspend.ts: "the
session was not saved (why); the system runs on"); a record written but
given up after all (the timeout came first) is deleted. The page then shows "Suspended" (an `[  OK  ]` line, not a red
notice; the "Suspending…" toast goes), the store's `suspended` is set,
and a Resume card (`#resume-card` with `#resume`, Overlays.tsx: "The system
is saved in this browser (N MiB).") sits in the middle of the desktop,
over every window (App.tsx renders it after the desktop), whose last
screen shows dimmed behind it (the dim takes no clicks, so a terminal
still scrolls), and the power items say Resume (`#tb-resume`, Settings'
`#resume-settings`). Resume takes the focus when
the card appears (not from a field or dialog the user is in), so Enter or
Space resumes; toasts keep their corner, below it. Resume (`ui.resume()`)
sets sessionStorage `kw-resume` and reloads the same URL; the load reads it
once and resumes. A plain load resumes a session it can resume as it is too,
without a question. Every resume of a saved session (the Resume button, a
plain load, a suspend in the background, the reload on the session's CPU
count) is quiet (below) and ends in the same informational toast, "Resumed
the session suspended …" (`sayResumed()` in boot.ts, 5 s,
`RESUMED_TOAST_MS`; a hidden tab gets it once shown); a machine that goes
on in place (a hold in the background ended, Continue) never stopped and
shows nothing. Reboot sets
`kw-resume` to `fresh` and first deletes any record of the running machine
still saved (held, the resumed one, one a given-up save left;
`KW.beforeReboot`); the load after it boots fresh and, for a session it
could resume (one kept from before), keeps it without a data disk (the next
plain load resumes it) and asks with one (Resume, or Boot fresh, which
deletes it: the fresh boot changes the disk; autosuspend.ts
`resumeChoice()`). So Reboot never leads to the same session again.

- `session.ts` keeps one session in IndexedDB `kwsnap:session-v2`, its own
  database (the first open on a page deletes `kwsnap:session-v1` and any
  other older version, unawaited): `meta` (time, the page's kernel URL, UP
  or SMP, the CPU count, the banner, the device
  options, the disks' snapshot state, the console's last 64 KiB, the
  Browser window (port, path, shown), the terminals 1-9 whose sessions
  the snapshot lists (number, name, session id, the Terminal window they
  were tabs of and whether shown there) and the current terminal) and
  `bytes` (the `encodeSnapshot()` Blob, made before the
  transaction opens), written in one transaction with strict durability
  (where the engine has it), which a given-up commit aborts. It never opens
  `kwdisk:kwdata-v1`.
- Resumed only when the CPU count (another: Several CPUs, above), the
  kernel URL (a hashed asset: another release cannot
  resume), the distro image's URL (`meta.distro`; a build's names its
  content, so another build of the same distro cannot resume) and the device
  options (Display, Sound, Microphone, Network, Data disk) are
  as saved (the camera and kwshm follow the session's instead:
  `sessionDevicesFor()`), and inline when `snapshotDiskMismatch()` passes on the opened
  data disk. A disk that changed makes the session useless, so it is
  deleted then. In worker mode the worker checks the disk; a tab without
  the disk lock is not offered it. Any refusal (a disk, a device, another
  kernel build) boots fresh with a warning line and a toast. A resumed or
  refused session is deleted.
- On a resume the terminal shows only the console's saved tail (the guest
  redraws nothing; below); where the boot lines showed after all (a plain
  load whose session took over 2 s to read), "Resumed the
  session suspended …" and the summary come first.
  Terminals 1-9 survive: their sessions are kwtty's detachable ones
  (js.md), which the restore's reset of their vsock connections detaches
  instead of hanging up, so their shells and programs run on. The resume
  opens each saved terminal again with its number and name, as tabs
  grouped in Terminal windows as they were (older records: all in the
  console's window), `attach()`es its session (`wterms.ts` `reattach()`)
  and selects the terminal that was current at the suspend. The screen comes from kwtty: it replays the last 64 KiB of the
  session's output into the fresh wterm (from a line start, behind the
  terminal modes in force there), and a full-screen program on the
  alternate screen gets two SIGWINCHs and redraws (busybox vi does not use
  the alternate screen: its last full draw in the replay is what shows).
  The guest keeps a detached session for 60 s; one gone by then gives a
  tty N terminal a new shell with a gray line saying so, and an app's
  terminal shows that it ended; a record without terminals reopens none. Not yet
  checked in a browser (the SDK side: `test/api.test.ts`). Network
  connections do not survive (their TCP ends are reset), nor do
  `vm.exec()` pipes. A guest server keeps running and listening, but
  its connections from the old page (the preview's requests) are reset. The
  Browser window open at the suspend (port, path, shown) opens again
  once its port answers (`reopenPreview()`, `waitPort()` from launcher.ts,
  at most 15 s; else a toast says Ctrl-A p opens it), on the new kernel's
  vmId: the old iframe could not have been kept, since the resume is a
  reload.
- Suspend in the background (`autosuspend.ts`, wired in boot.ts;
  `?autosuspend=now|<seconds>|0`, Settings' Session radios
  `#opt-autosuspend-<value>`): once the tab has been hidden that long, the
  page saves the session as Suspend does (written while the kernel waits at
  its snapshot point), but holds the kernel there instead of stopping it
  (`KW.suspend({ hold: true })`, the SDK's `snapshot({ commit, hold })`,
  js.md), for as long as the tab stays hidden; the status is "Paused". As
  soon as the session is stored it sets `kw-resume` to `auto`.
  - Shown again with the page alive (the common case on a phone: a short
    switch to another app), the machine goes on where it was
    (`continueHeld()`): no reload, every terminal window, vsock connection,
    the preview and the guest's state as they were, its clocks moved on by
    the hold (js.md, Snapshots). `kw-resume` is cleared in the same task as
    the release, and the session saved for the hold is deleted after it (by
    its time, as a given-up save's; stale once the guest writes its disks
    again). A page killed between the release and that deletion leaves a
    stale record: the next load resumes it (with its toast), and refuses it
    once the data disk changed, as for a record a given-up save could not
    delete. Quiet: only
    the status ("Paused", then "Running"), the Kernel log and the
    Environment row ("held for N s, continued"). Wisp connections may have
    been closed by their servers meanwhile; the guest's TCP connections over
    them then fail when it goes on (acceptable: a resume loses them too).
  - Killed or discarded by the browser while held: the session is stored,
    so the next load resumes it quietly (`kw-resume` `auto`; Reboot
    deletes the record). After `AUTO_SUSPEND_HOLD_MS` held (10 min, autosuspend.ts;
    counted by the page's timers, so not while the page is frozen) the hold
    becomes the stop, which frees the machine's memory (a held machine keeps
    it all, which may make a phone kill the page sooner); so does a kernel
    or worker that ended while held. The tab, when shown, then resumes it
    (`ui.resumeAuto()`, the Resume reload).
  - The resume is quiet: the suspend wrote nothing to the terminal and showed
    no Resume card (the status is "Suspended", the Kernel log and the
    Environment row say it), and with `kw-resume` `auto` (or `1`, after the
    Resume button: every resume is the same, autosuspend.ts `quietStart()`)
    the load shows "Resuming" (the boot indicator, and the console window's
    placeholder: BootIndicator.tsx `useBlank()`) and holds back
    the host's boot lines until the restore, whose first paint is the screen
    as it was, then the toast; a load that boots fresh or fails after all
    shows them (`unquiet()` in boot.ts). A plain load does the same once
    the session's meta says it can resume it (CPU count, kernel, image,
    devices; else, or after 2 s without an answer, the boot lines show at
    once).
    Real failures still say so (a toast and the row; a machine
    stopped without its session saved, a red notice).
  - During a hold the guest runs nothing: console and terminal input queue
    until it goes on, `sync()` (hiding, `pagehide`, Reboot's) answers at
    once (the disks were sealed at the snapshot point), Suspend (by hand or
    `KW.suspend()`) turns the hold into the stop, and Reboot deletes the
    record and boots fresh. Closing the page asks nothing (the session is
    stored).
  Default
  `now` (at once on `visibilitychange`) where `cfg.mobile` (pointer coarse
  or a mobile user agent): phones and tablets freeze or discard background
  tabs when they like, and iOS stops a hidden page's scripts within
  seconds, so a timer may never fire there. Off on desktops, where a
  background tab keeps running and a machine working there (a build, a
  server used from another tab) is the user's work. Saved only where it
  differs from the device's default.
  - Only a machine worth keeping: one the user typed into, tapped or
    clicked since it booted (trusted `keydown`, `pointerdown`, `input`,
    `paste` outside the page's own controls, focus.ts `isPageChrome()`:
    the system apps, the Dock, the top bar and their menus, `#confirm`),
    or a resumed one. An
    untouched machine boots again in about a second.
  - Shown again before the snapshot started, nothing happens (the timer is
    cancelled); while it saves, it finishes and then goes on. A refusal
    before the copy (a task that does not park, I/O in flight; the machine
    runs on) is tried again while the tab stays hidden, at most 3 times
    1 s apart, then the page syncs the disks as hiding does otherwise; the
    Environment row "Suspend in the background" and a toast once the tab is
    shown say why. A suspend that starts at once skips that sync: the
    snapshot seals the disks at its consistent point.
  - A save that fails (`SuspendSaveError`: the transaction aborted, the
    commit's timeout, a disk seal that did not become durable) leaves the
    machine running as it was (its tasks resume as after a snapshot without
    stop; the guest's clocks move on by the wait), and the disks synced as
    hiding does otherwise; nothing is held. It is not tried again while the tab stays hidden,
    but the next time it is hidden; after 2 failed saves
    (`AUTO_SUSPEND_SAVE_FAILURES`) it stays off for the page load. The row
    and a toast once the tab is shown say why.
  - It never does what doing nothing would not: it does not replace a
    session kept from before (the load after Reboot keeps one without a data disk;
    only Suspend by hand replaces it; a record of this machine's own, the
    resumed one or one a given-up save could not delete, does not count),
    and it does not start when `navigator.storage.estimate()` reports less
    free space than twice a session's usual size (`sessionRoom()`: 80 MiB on
    one CPU, 192 on 8), where the save would only fail after parking the
    machine and writing tens of MiB. The estimate is the browser's own and
    approximate; insecure contexts have none. The checks run at once (a
    hidden page may have seconds), and the snapshot is encoded before its
    transaction opens.
  - What can still be lost: a page that the browser kills (not just
    freezes) while the session is being written loses the running machine,
    as it would have without the suspend; the data disk is then as sealed
    at the snapshot point and the record the earlier one (one transaction).
    A page frozen during the write and woken later goes on: the commit's
    timeout counts awake time, so the transaction's own result (committed,
    or aborted by WebKit) decides. A record given up after all whose
    removal also failed stays: the next load resumes it, a machine with a
    data disk refuses it once the disk changed.
  - WebKit (Safari, every iOS browser): on 2026-11-20 an iPhone lost the
    machine twice before the commit existed (it saved after the stop), once
    with "IndexedDB transaction aborted" for the page's session write
    (Chrome on iOS), once with the worker's exit ahead of the snapshot
    (Safari, worker mode, a data disk: most likely the worker's IndexedDB
    seal had not settled within the exit's 10 s, which then counted wall
    time, so a freeze used it up; reproduced with a slow seal under Node,
    js.md, Worker mode). WebKit is widely reported to drop the IndexedDB
    connections and transactions of pages it suspends in the background
    ("Connection to Indexed Database server lost"); nothing the page does makes a hidden
    page's transaction commit, so those failures now leave the machine
    running instead. Not yet tried on an iPhone with the commit.
- Closing or leaving the page while such a machine runs or is being saved
  asks first (`beforeunload`; `?askleave=0`, the `#opt-askleave` box, turns
  it off). Browsers show their own text and only after the user
  interacted with the page; most phone browsers never ask. The page's own
  reloads and navigations (Reboot, Resume, `bootUpOnce()`, the reload on
  another CPU count, data disk import and reset) call `allowLeave()`
  first. Nothing can be saved from inside the question and no browser
  shows the page's text, and a user who stays (Cancel, Stay) may simply
  want to go on working, so staying changes nothing by itself: once the
  page's timers run again (`LEAVE_STAYED_MS`) and it has the focus back
  (Firefox asks from its parent process, where the page's timers keep
  running), a toast offers "Pause to save this session before closing?"
  with a Pause button (`#toast-action`; the toast's one optional action,
  `ui.toast(msg, { action, run, ms })`, which does not take the focus) for
  `LEAVE_OFFER_MS` (9 s), or until a key is typed for the guest. Doing
  nothing keeps it running. `pagehide` cancels the wait.
- Pause (that button; `KW.pause()`, autosuspend.ts `Pause`) is the hold of
  a suspend in the background with the tab shown: the session committed,
  `kw-resume` set to `auto`, the kernel held at its snapshot point, the
  status "Paused" and the title mark `‖`, and the Resume card shows
  "paused: The session is saved in this browser: you can close this tab."
  with Continue (`#continue`), which does not take the focus: it stays in
  the terminal, where any key continues (Tab reaches the button; the
  display's keyboard routing leaves the card's keys alone). Closing the tab then asks nothing (held), and the next
  load resumes it quietly, as after a hold in the background. Continue, or
  any key typed for the guest (a terminal or the display; not the
  shortcut prefix, the page's own windows, bars and fields: focus.ts
  `ownsKeys()`), goes on in place
  (`continueHeld()`, which deletes the record, as when a held tab is
  shown). Unlike that hold, hiding and showing the tab does not end it
  (AutoSuspend leaves a held machine alone). After `AUTO_SUSPEND_HOLD_MS`
  (10 min of awake time) paused it becomes the stop, and the page shows
  the Resume card as after Suspend (so does a kernel or worker that ended
  while paused, or Suspend pressed meanwhile). A save that fails is a
  toast, "Not saved: why; the system runs on", and the machine runs on.
- No save at the moment the tab closes: a save needs the kernel to park,
  the memory copied and encoded (about 150 ms with the CLI, 2026-11-15)
  and about 30 MiB committed to IndexedDB, and a closing page has no
  guarantee that a transaction it starts commits (with several CPUs
  more: 35 MiB on 2, 54 on 4, 90 on 8; kernel/parking.md, SMP). A
  suspend started by the `visibilitychange` of a closing tab does not
  finish; on a phone the tab is usually hidden (the tab switcher) before
  it is closed, and that suspend has finished by then. A snapshot without
  `stop` would not help: the guest writes `/data` within seconds, which
  makes it unrestorable.
- Checked by hand only (no browser test); suspending in the background
  (with the hold) and the question on leaving not yet on a real phone or
  desktop browser (their decisions: `web/test/autosuspend.test.ts`; the
  SDK's commit, hold and their failures, inline, in worker mode and on
  several CPUs: `test/api.test.ts`).

## Service worker and updates

The page's one service worker (`public/vm-sw.js`, registered by `sw.ts`)
has scope `/vm/`, in dev and in a build alike, and serves only the guest
preview (below). It does not control the page: `/`, `/assets/` (the
kernel among them) and everything else the page loads go to the network
and the HTTP cache, so a reload always runs the newest deploy. There is no
offline copy: a cache-first page stays old whenever caching a new build
fails.

- Its own updates: `register()` with an unchanged script URL does not
  look for a new one, and loads of `/` are outside the scope, so the
  browser's own check on navigation never runs. `sw.ts` therefore calls
  `registration.update()` on every load (the first `serviceWorker()` call,
  when the preview attaches) and again when the tab is shown after an
  hour. `/vm-sw.js` is `no-cache` and registered with
  `updateViaCache: "none"`. A new script activates at once (`skipWaiting`,
  `clients.claim`), so the relay's messages must stay compatible.
- Legacy scope `/`: earlier builds registered the same script at `/` and
  answered `/` and `/assets/` from the Cache API `kw-app-v1`. The browser
  checks that registration's script on each navigation to `/`, so it gets
  the new `vm-sw.js`, which then answers nothing outside `/vm/` (as at
  any scope), deletes `kw-app-*` caches on
  activation, and (`LEGACY` in the worker) answers the old page's
  `{t: "kw-check"}` with `update`,
  so that page's status line offers a reload. The load that brought the
  new script still ran the old cached page; the next one comes from the
  network, and its `boot.ts` calls `dropLegacyScope()`, which unregisters
  `/`. Activation never deletes other caches (`kw-apk-index-v1` is apk.ts's).

## Guest preview

A web server running in the guest (say on port 8000) shows in the Browser
window (`preview.ts`; its content `Preview.tsx`: reload, the address as
`localhost:PORT/path`, which takes a port, a port and path or a path, a
link that opens the same URL in a new tab, over an iframe), or in a tab of
its own, at `/vm/<vmId>/<port>/<path>`. The vmId is random per booted
kernel. Ways to open it: Ctrl-A p (on the last port, localStorage
`kw.previewPort`, else 8000; pressed again it brings the window to the
front, or minimizes it when it is in front), an app's `ports` once the
first answers, the preview in Settings' Network section (`#preview-open`),
`KW.preview.open(port)`, and in the guest `open` or `xdg-open
http://localhost:<port>/<path>` (`open.ts`, after a confirm). It opens in
the right part of the workspace, beside a terminal, with its Dock tile
`#dock-preview`, and the guest's Display window goes under it
(minimized). Closing it unloads the page; minimized, it stays loaded. The
address follows the page (read from the iframe on each load and
navigation), and the page's title is the window's. Inside the iframe the
page sees no keys, so the Ctrl-A prefix needs a click on the toolbar or
the title bar first. It is no URL parameter, so it has no Settings
option.

- Relay: `public/vm-sw.js`, a plain script served at `/vm-sw.js`, outside
  the TypeScript build: the page's one service worker (scope `/vm/`;
  Service worker and updates). The relay is stateless, because
  browsers stop idle service workers. For each request it posts
  `{t: "kw-vm-fetch", vmId, port, method, path, headers, body}` (path
  includes the query, body is an ArrayBuffer or null) with a
  MessagePort of its own to every window client that is not under `/vm/`
  (`clients.matchAll({type: "window", includeUncontrolled: true})`). The
  page whose vmId matches answers `accept` at once, and other tabs
  ignore the message. Then come `head` (status, statusText,
  headers), `chunk` messages (transferred ArrayBuffers), and then `end`, or
  `error` (an HTTP status before `head`). The worker sends `more` when its
  body stream pulls and `cancel` when the stream is cancelled. The page
  may send 4 chunks ahead of `more`. Transferable streams are not used,
  because Safari lacks them. With no `accept` within 5 s the worker
  answers 502 with a short text. If the guest sends no head within 60 s
  after the accept, it answers 504. `/vm/<id>/<port>` without the slash
  gets a 308 to the slash.
- Page side (`preview.ts`): boot.ts calls `attachPreview(vm)` once the
  kernel runs, and `attachPreview(null)` at exit; requests then get 503. The
  first call registers the worker (`sw.ts`), only where `navigator.serviceWorker`
  exists (secure contexts). The window waits until the worker is
  active. It does not use `navigator.serviceWorker.ready`, which never
  resolves, because the scope `/vm/` does not control the page. Requests go
  to `vm.fetch("http://localhost:<port><path>", {method, headers, body,
  redirect: "manual", signal})` (the SDK's, js.md, which follows no
  redirects and does not decode bodies). preview.ts needs only its
  `GuestFetcher` interface. At most 8 relayed requests run at once and the rest queue,
  because each guest connection forks a server process. Request headers
  lose hop-by-hop ones and `host`/`content-length`. `accept-encoding` is
  `identity`, because the browser does not decode a synthesized response.
  `origin` becomes `http://localhost:<port>`, so CSRF checks see the guest's
  own origin.
- Response headers: the worker drops hop-by-hop headers, the guest's own
  COOP/COEP/CORP, and Set-Cookie (a synthesized response cannot set
  cookies). It adds `Cross-Origin-Embedder-Policy: require-corp` and
  `Cross-Origin-Resource-Policy: same-origin`. A document in the
  isolated page's iframe needs a COEP. `credentialless` would also
  let a guest page's CDN assets load in Chrome and Firefox, but Safari
  does not implement it and would block the iframe. With require-corp a
  guest page's cross-origin subresources load only if they send CORP or
  CORS. A redirect to `/x` or to `http://localhost:<port>/x` is rewritten
  under the prefix.
- Root-relative URLs: a preview document's own requests outside `/vm/`
  (`/style.css`, Vite's `/@vite/client`) reach the worker too, since it
  controls that document. It relays them to the document's port
  (`clients.get(clientId)` names it), except `/vm-ws.js`. Navigations
  outside `/vm/` (a link to `/about`) are outside the scope: they reach
  the server, which sends the page, and `main.tsx` sends them back under the
  prefix (`previewEscape()`: the iframe's `data-kw-preview`, or in a tab the
  referrer) instead of booting a second kernel.
- WebSockets never reach a service worker. The worker puts
  `<script src="/vm-ws.js" data-kw-vm data-kw-port>` into each relayed
  navigation answered with HTML (2xx, not 206, no `content-encoding`), right
  after the doctype (else at the start, after a BOM), drops its
  `content-length`, and copies a `'nonce-…'` from the guest's CSP header
  onto the tag. That shim (`public/vm-ws.js`, plain script, `no-cache`)
  replaces `window.WebSocket`. URLs reaching the guest are
  `ws://localhost:<port>` (or 127.0.0.1), this origin's
  `/vm/<vmId>/<port>/…`, and other same-origin paths, which go to the
  document's port. Other URLs get the browser's own WebSocket (`instanceof`
  holds for both). The shim talks to the page over the BroadcastChannel
  `kw-vm-<vmId>` (message format at the top of `vm-ws.js`); the page side
  is `preview-ws.ts`. Each socket is `websocketOver()` (`js/core/ws.ts`,
  RFC 6455 over `vm.connect()`, no extensions) with `origin` set to
  `http://localhost:<port>`. At most 32 sockets are open at once, apart
  from the 8 relayed requests. The guest's messages go out 16 ahead of the
  document's acks, so a slow document holds the guest back. Web Locks
  tell each side when the other is gone: the document holds `kw-ws-<id>`
  while a socket lives, the page holds `kw-vm-<vmId>`. A page that does not
  take a socket within 5 s (none runs that kernel, or an older build) fails
  it: `error`, then `close` 1006. `attachPreview(null)` ends every socket.
- Server: `/vm/**` reaching the server (a shift-reload bypasses the worker,
  or the worker is not installed) gets a 503 page from `server/vm.ts` that
  says the preview needs the page open, not the app. Its link to `/` is
  `rel="noreferrer"`, so `previewEscape()` does not send it back.
  `/vm-sw.js` is `no-cache`, and the worker registers with
  `updateViaCache: "none"`. In `pnpm dev`, Vite serves `public/` and Nitro
  the handler; both carry COOP/COEP.
- Limits: same-origin and trusted content only, since the guest's pages can
  script the unkernel page (`parent.KW`). A sandbox without
  `allow-same-origin` would take the iframe out of the worker's control. A client-side
  router sees the `/vm/<id>/<port>` prefix in `location`. WebSockets opened
  in workers, `about:blank` or `srcdoc` frames, or pages whose CSP (a
  `<meta>` one, or a header without a nonce or `'self'`) blocks the shim
  do not reach the guest. Cookies are not set. A tab on the URL works only while the page that
  owns the vmId stays open, and a reload gives a new vmId. There is no
  back-pressure beyond the 4 chunks ahead plus one per pull. A long
  stream may be cut when the browser stops a worker whose event runs for
  minutes. Checked by hand only, plus a Node harness of the
  relay against a fake `vm.fetch`, and `pnpm test:ws` for the WebSocket
  client. No browser test.
- Trying it by hand: the image's busybox has no httpd. In a terminal
  window, run `sudo apk add busybox-extras`, then `mkdir -p /tmp/www && echo hi >
  /tmp/www/index.html && httpd -f -p 8000 -h /tmp/www`. Or run `sudo apk add
  python3`, then `cd /tmp/www && python3 -m http.server 8000`. Then Ctrl-A
  p, and "Go" after changing the port.

## Launcher

The Dock's first tile (`#dock-launcher`), ⌘K on Apple devices,
Ctrl-Shift-O or Ctrl-A o open the launcher (`#launcher`, `Launcher.tsx`,
described at its top; the store's `launcher`; only while the system
runs): an overlay in the manner of the iOS home screen, the page blurred
behind a search field and a grid: the page's own apps first (Terminal,
Settings, System: the inline `system` group), then a folder per group,
whose face is a fan of its first apps' icons and which opens in place
(`#launcher-folder`). Typing searches every app in one flat grid. The
focus stays in the field (tiles take none), so display.ts never routes
its keys to a program holding the guest's keyboard; arrows select, Enter
opens a folder or runs an app, Esc closes the folder, then clears the
search, then closes the launcher; a click on the backdrop closes it. On
touch devices the field is not focused. A tile's or a folder's menu (a
right click, a long press, the ContextMenu key or Shift-F10;
`#launcher-menu`) has Open, and Keep in Dock or Remove from Dock (the app,
or the folder's group). A running app (a terminal named after it, or a
page app's open window) has a dot under its tile, and picking it shows
that window: an app runs once at a time. One being installed has a bar,
and picking it shows its installer. One the page cannot run
(`unavailable()`: its `needs`, display, net, sound or wayland, ruled out
by the page's options, serial by a browser without Web Serial
(`webSerialBlocker()`), `cpus` by a boot on fewer CPUs, or `packages`
that leave out this boot's distro)
is dimmed, with why. An app with `hidden` set is left out (Browser, which
opens by itself, among them).

The apps are in `src/apps/` (`apps/types.ts`, described at its top): one
file per app in its group's folder, whose `index.ts` declares the group
with `defineGroup()` (title, icon, colours; `inline`: at the top level)
and lists its apps in order; `apps/index.ts` lists the groups (`GROUPS`)
and every app (`APPS`). An app's `kind` is `page`, one of the page's own
windows, which it opens itself (Terminal, Browser, Settings, System; the
same declaration is its window's `AppMeta`), or `terminal` (the default),
which `launcher.ts` runs. An app's `icon` is a glyph or a pictogram as
inline SVG markup (static strings in the app file, set as inner HTML):
project logos from Simple Icons (CC0, the slug in a comment), else the
project's own mark from its site (the source in a comment), crafted ones
otherwise. Apps on the guest's display (the Display window) use its
framebuffer, or X on its DRM device (`apps/xkms.ts`: X + glamor and the
games without a Wayland backend that works here); the other graphical
apps are Wayland windows (Wayland desktop, above).

The page ships no assets for terminal apps, so one is text only
(`TerminalApp`, `launcher.ts` described at its top). `launch()` first
checks in one `vm.exec()` what is missing: the `packages` it names for
this boot's distro (`{ alpine, debian }`) not installed yet, and
`downloads` not in the guest (unless their `unless` test passes). With
nothing missing the app starts at once. Else its installer does the
preparation out of sight (`installer.ts`, `Installer.tsx`, both described
at their top): a small fixed-size window of its own (`install-<id>`,
`#installer-<id>`) with the app's icon, one progress bar, the current
step, a Log disclosure (the real output) and Cancel, while the app's Dock
and launcher tiles show the bar; the user can keep working, minimize it
or start another install meanwhile. It closes when done and the app
starts; a failure stays, with the error, the log and Retry. Progress is
weighted stages and never goes back; the package manager's output is
parsed for it (`packageParser()`: apk's `(3/12) Installing` lines, apt's
`APT::Status-Fd` lines). Cancel only while stopping is safe (the page's
own work and the package manager's downloads; never while packages
unpack, which would leave them half installed); the close button cancels
then, else minimizes. A machine held (Pause, a suspend in the background)
shows as Paused.

The preparation: the app's `files` written under its directory
(`~/.apps/<id>` unless it sets `dir`; an old `~/demos/<id>` is moved
there first) with one `vm.exec()` each (or a function that loads them at
launch with a dynamic import, which keeps their text out of the page's
main chunk), a generated `run.sh` and, when it has packages,
`install.sh`; the downloads; then `install.sh` on pipes (`vm.spawn()`, no
terminal) in a login shell: on Alpine `/etc/kw-apk-enable` when the app
sets `community`, then `apk add`; on Debian `apt-get install`, again
after `apt-get update` when the baked lists name a version the mirror
dropped. `run.sh` runs `./install.sh` first too (a no-op once installed,
so the app's terminal shows only the app; it installs again when the
user removed something), then the `commands`, each printed before it
runs, under `set -e`. The files, the scripts and the terminal are the
session's user's (`user` on the distros): the scripts start with
`SUDO_SH` (`sudo.ts`) and run the package manager, and the commands an
app writes as `$SUDO cmd` (nginx's server, PostgreSQL's `start.sh`,
Ubuntu's chroot, sshfs's mount), with sudo, printed as `sudo cmd`; where
they run as root (the base shell, which has no sudo) both are plain. An
app directory outside the user's reach (nginx's `/srv/nginx`) is made and
handed to the user with sudo, and a file the user cannot write
(PostgreSQL's `createcluster.d` file under `/etc`) is written with sudo.
An app runs only on the distros its `packages` name; its scripts handle
what else differs (Ubuntu's, with no `packages`, runs on both). Files
with absolute paths land outside the app's directory, and files from an
earlier launch are never removed. The distros' nginx default site also
listens on `[::]:80`, which fails in the guest (no IPv6), so the nginx
app replaces it.

Then the app's terminal, named after it: a tab of the Terminal window
that last had the focus, or with `terminal: "window"` (a REPL, an agent,
a full-screen program) a Terminal window of its own, shown with the
app's icon and title while that is its only tab. It runs `sh -lc` with a
wrapper in place of the login shell: `cd <dir> && ./run.sh`, then `exec`
the login shell, so the terminal stays to edit and rerun (an INT trap
keeps the wrapper alive through Ctrl-C). Typing the command into a fresh
shell lost the start of the line, because the login discards input typed
ahead of its prompt. A Wayland app's terminal (`needs.wayland`) is its
log: it closes when run.sh ends with status 0 and stays after a failure.
The preview opens once the guest answers http on the first of its
`ports`.

A terminal app's `downloads` (url, SHA-256, size, guest path, an optional
`unless` shell test) are fetched by the page in its installer
(`download.ts`, described at its top): the sites send no CORS headers and
the page is cross-origin isolated, so it speaks plain http over its own
Wisp connection, as apk.ts does, follows redirects as http (a site that
redirects to https only fails; a download with `cors`, for a site that
sends Access-Control-Allow-Origin such as releases.fx.sh, is a direct
`fetch()` instead), checks the SHA-256 and keeps the file in the Cache
API (`kw-files-v1`), then pushes it with one `vm.exec()` (through a
`.part` file, size checked). A failure is a line in the installer's log,
not fatal, so the app's script checks the file itself and downloads it
when it is missing (Ubuntu does). A `bundle` is many files fetched so,
each from its `mirror` (a CORS site, `fetch()`) first when it names one
(VLC). On 2026-11-15 (Node, the default Wisp
server) the riscv64 Ubuntu Base tarball (31 MB) took 1.5 to 4.4 s to
fetch and 0.2 s to push; the arm64 26.10 one (35 MB) took 0.3 s to push
(Node SDK, 2026-11-18). Launch failures are toasts. The installer is
driven by `test/wland/page-check.mjs --fresh` (the foot tile's apt path);
the rest is checked by hand.

Every app's run.sh then in the launcher (it installed the packages
itself) was run on the aarch64 guest through the Node SDK on 2026-11-18:
a fresh data disk per app, 512 MiB, the files written with `vm.exec()`
and run.sh in a pty session (the terminal's command without the wrapper),
the host's network instead of Wisp, a display or sound card where the app
needs one, and the Ubuntu tarball
pushed as `downloads` does (a scratch harness, not in the repository).
Each reached its working state: the
servers answered over `vm.fetch()` (nitro's echo POST), postgres's `select version()` said aarch64, glimmer drew
frames, radio and speak played sound, sshfs mounted Rebex's server.
Seconds from run.sh's start, the `apk add` step (indexes and packages
over the host's network) first, then the time to the working state:
htop 1.6/1.7, tmux 1.8/2.6, mc 2.6/3.0, Neovim 6.8/7.7 (community), Git
2.8/4.9 (clone 1.6 s), sshfs 2.9/4.6 (mounted, tour done), nginx
1.8/2.1, Nitro 5.9/39.4 (upm install 16 s, `nitro dev`
14 s), PostgreSQL 5.7/19.6 (initdb and start 13 s),
SQLite 1.7/2.9, Valkey 2.1/3.3, radio 1.7 (sound about 1 s after a
station is picked), speak 2.4 (the introduction starts at once),
asciiquarium 6.7/6.8 (community), glimmer 0.1 (no packages), Ubuntu 28
(extracting the pushed tarball; 0.2 later, `apt-get update` 28 s in the
chroot).
The REPL and toolchain apps (Claude Code, fx, Bun, Node.js, Python, Go,
Rust), Doom (Debian's dsda-doom, a Wayland window) and the Browsers,
Desktop and Games groups came after that run and have not been through it.
Docker (Debian only: `docker run --rm hello-world` through the image's
docker shim, kernel/guest.md) came later too: with Docker installed, its
command pulled and ran hello-world in 6 s (Node SDK, 1 GiB, data disk, the
host's network, 2026-11-19); the first run adds the shim's install
(about 1 min).

Kubernetes (`apps/linux/k3s.ts`, described at its top; Debian, `needs.cpus`
2: k3s refuses to start without the cpuset controller, which only the SMP
kernel has, kernel/config.md) is k3s's arm64 binary, which the page
fetches from its mirror (71 MiB), and `k8s.sh`, a menu: Run a node (`k3s
server` with traefik, servicelb, metrics-server, local-storage and the
Gateway API CRDs left out; the node and pods, then a sample nginx
Deployment with a NodePort Service on 30080, opened in the Browser with
the guest's `open`) or Join a cluster (a server URL and token, then `k3s
agent`). k3s runs in its own session (log `/var/log/k3s.log`), with its
data directory on the data disk (`/data/distros/debian/k3s`, else a
tmpfs). Joining: the guest only connects out, which is enough to register
and run pods (logs and exec go through k3s's tunnel to the server); pod
traffic between nodes is flannel's VXLAN over UDP, which Wisp does not
carry, so it needs Tailscale (the script then sets `--node-ip` and
`--flannel-iface tailscale0`), and the script says so. Measured with the
CLI (2 CPUs, 2 GiB, data disk, the host's network, 2026-11-30): node Ready
57 s after the first start (which unpacks k3s, 214 MiB), CoreDNS running
at 63 s, the sample rolled out 28 s later; a restart 25 s to CoreDNS
running; about 450 MiB used with the sample running (k3s-server 450 MiB
RSS, containerd 185 MiB), 450 MiB on the data disk. In the page (headless
Chromium, the dev server, 2 CPUs, 2 GiB, a new data disk, Wisp; a scratch
script, not in the repository, 2026-11-30): the installer took 2 s, the
node was Ready in 59 s, CoreDNS running at 102 s, the sample answering 20 s
later and shown in the Browser after the `open` question. Two CLI guests (one the
server, its 6443 forwarded to the host, `advertise-address` and `tls-san`
set to 10.0.2.2; the other joined through the app's join): the agent
registered in 25 s, a pod ran on it, logs and exec worked; cross-node pod
traffic did not (both guests are 10.0.2.15 to flannel). Not tried:
joining a real remote server, over Wisp or Tailscale.

`?showcase` runs `src/showcase.ts` once the guest is up: a
fast, hands-off tour of the apps, leaving out the web servers (described at its top).
Each step shows a caption and launches its app.
It waits for a process (`pgrep -f`), a pattern on the screen, the display or
the preview, then plays it: keys typed into the terminal, or the evdev
keyboard for glimmer. Then it closes the app. A bar along the top
shows progress, and the tour ends on a title card. `?showcase=a,b` runs only
those steps. The tour does not wait: an app not ready within 30 s is
skipped and logged, as is a step that fails. `?showcase=warm` launches each
app and waits until it is ready, without captions, so apk and npm
installs come from the data disk on later tours. `KW.showcase` has
`skip()`, `pause()` and `resume()`.

## The android page

`/android.html` runs LineageOS 24 (Android 17), the android image
(guest/README.md, The android image), on the kernel's android variant
(kernel/config.md, The android variant), in GPU mode only: Android's Mesa
draws with its virgl driver, which the GL renderer runs on the page's
WebGL2, and Android's composer page-flips on the virtio-gpu scanout,
which the page draws as the renderer presents it (gl.md, LineageOS on the
android page). It is a page of its own, not the desktop's and not listed
on it, in unkernel.dev's look (`style.css`; the theme, below).
Its first script, before every other and anything of another origin,
takes a share link's secret out of the address bar (`#get=`) and hops:
it puts the secret in `sessionStorage` `wasmdroid.share-get`, stops the
load (`window.stop()`, so nothing else runs) and loads the same URL
without the fragment (`location.replace`), because the browser keeps the
opening URL where any script of the page can read it (the navigation
timing entry's `name`, `navigation.activation.entry.url`); storage that
refuses the write means no hop. Across the hop or the page's own reload
it takes the secret out of that key (removed at once), and keeps it in
its closure until
`src/android.ts` takes it once (`share-key.ts` `takeShareSecret`), the
first statement of its module, before `main()` loads the human check.
`android.html` has two module scripts, which the browser downloads at
once and runs in their order: `src/android-main.tsx` renders the page
(`src/components/android/`, `src/android.css`) and keeps full screen in
the store (`full`, from `fullscreenchange`), then `src/android.ts`
runs, so every element exists when that module takes it by id;
`src/android-ui.ts` is the page's store, which `src/android.ts` feeds
(the status lines at most once a frame; `web/test/android-ui.test.ts`).
React renders `#row-back`, `#row-home`, `#row-apps`, `#row-power`,
`#row-apk`, `#row-off`, `#save`, `#sync`, `#stop` and
`#cpus` once (`#cpus` disabled and `#save` hidden at first) and never
writes their `disabled`, `hidden` or value again: `src/android.ts`
does. An element `src/android.ts` wires with `.onclick` has no React
`onClick`: React sets the `onclick` of an element that has one.
`src/android.ts` is the page's machine (its
header lists the URL parameters); `src/android-manifest.ts` holds its
rules without a DOM
(how a visit starts, a restore's checks, night mode, the quiet and the
wake), which `web/test/android-manifest.test.ts` runs in Node;
`src/android-gpu.ts` the GPU mode (LineageOS's command line, the GL
options, the scanout's painter, Save); `src/android-input.ts` the touch
input's rules (`web/test/android-input.test.ts`); `src/android-term.ts`
the root terminal without a DOM (its guest scripts, the line console's
parser, the key bar's bytes and the session, `termSession`;
`web/test/android-term.test.ts`); `src/android-wterm.ts` the panel's
terminal, the only module that imports wterm (`@wterm/dom`), loaded with
`import()` (its import guard in `web/test/android-term.test.ts`);
`src/android-apk.ts`
the APK install (`web/test/android-apk.test.ts`); `src/android-files.ts`
the guest side of the files portal (send, the folders' counts, list, read, index;
`web/test/android-files.test.ts`, which, with `web/test/android-ids.test.ts`, draws the Files
panel's tree with React's server renderer, the component loaded by `web/test/load-tsx.ts`),
`src/android-drop.ts` the drop's routing (`web/test/android-drop.test.ts`),
`src/files-flow.ts` its transfers (`web/test/files-flow.test.ts`),
`src/android-transfers.ts` the Transfers tab's rows (`web/test/android-transfers.test.ts`) and
`src/zip-write.ts` the stored zip of Get as .zip (`web/test/zip-write.test.ts`);
`src/android-cpus.ts`
the CPUs selector and the status line of a per-CPU memory failure
(`web/test/android-cpus.test.ts`); `src/android-theme.ts` the page's
theme, unkernel.dev's `kw.theme` (`web/test/android-theme.test.ts`);
`src/android-look-loop.ts` the wake of the image's look service
(`web/test/android-look-loop.test.ts`);
`src/android-idle.ts` the idle phone's tweaks (`web/test/android-idle.test.ts`);
`src/android-view.ts` what the page shows for its status lines: an
event's toast, the lines as text, and the status bar's facts
and its internet (`stateLine()`, `uptimeText()`, `netOfLog()`;
`web/test/android-view.test.ts`). The page's sentences are in
`src/wasmdroid-text.ts` (`downloadRow` included); the state line's
machine facts (Running, Starting, Ended, "internet on") live with
their rule in `src/android-view.ts`, and the short labels of the
panel's rows, tiles and settings with their components.

- **Layout** (`Page.tsx`; `src/bench.css`, loaded after `src/android.css`):
  one DOM tree on a grid over the window (`#android`, fixed to it, both
  layouts padded clear of the safe areas).
  `#android`'s `data-layout` is `setLayout()`'s (`src/android-ui.ts`:
  `chooseBench()` of `src/android-layout.ts`, for the window, `#android`'s
  border box and the screen's native size in CSS px, `nativeSize()`;
  measured before the first paint, by a ResizeObserver, and when the screen
  size, the side panel or the bottom panel changes;
  `web/test/android-layout.test.ts`): `wide`, the workbench, from a window
  of 900 x 560 px (`WIDE_MIN_W`, `WIDE_MIN_H`), else `stack`, the phone
  layout. Wide, the grid's columns are the rail (`--rail-w`, 64 px), the
  side panel (`--panel-w`, 280 px, while it pushes) and the stage; its rows
  the top bar (`--top-h`, 44 px), the work area, the bottom panel's tab row
  (`--tabs-h`, 32 px) and the status bar (`--status-h`, 24 px); an open
  bottom panel (`data-bottom="open"`) takes a third of the room between the
  bars. A person can size the side panel and the open bottom panel (its tab
  row in it): the store's `bench.panelW` and `bench.bottomH` (`uiPanelW`,
  `uiBottomH`; null, the defaults; `resetPanelSizes` sets both back), which
  Page.tsx sets as `#android`'s own `--panel-w` and `--bottom-h` only while
  not null (`data-bottom-h` then makes the open bottom row `--bottom-h` and
  the stage's row the rest, and the panes and the side panel over the stage
  follow it). The limits are `android-layout.ts`'s (`clampPanelW`,
  `clampBottomH`): the side panel 240 to 480 px and never so wide that the
  stage beside the rail gets under 360 px (the 240 px floor wins on a
  narrower window), the bottom panel 120 px to 70 % of the room between the
  bars, floored to whole px. Each is kept in this browser
  (`wasmdroid.panel-w`, `wasmdroid.bottom-h`), read once at load; each
  layout pass (`setLayout`) clamps the size as set to its window and passes
  it to `chooseBench()` (the stage and the phone follow the size; a width
  set always pushes the stage, and the phone shrinks to the stage left,
  360 px at least), so a size from a bigger screen fits a small
  window, and a window that grows back gets the size as set again; a size
  set lays the page out again with the last pass's window. A browser that
  refuses storage keeps the sizes for the visit (no NO_STORAGE card;
  `web/test/panel-size.test.ts`); a size that is not a number (NaN) changes
  nothing, and the infinities give the limits. Two handles size them on a
  wide page (`Splitter.tsx`, `.b-split`: a focusable `role="separator"`
  with its name and values; `web/test/splitter.test.ts`): the side panel's
  in it, on its right edge, pushing or over the stage, and the open bottom
  panel's on its top edge, before the panel in the bottom row (the panel
  clips its own box), hidden while that panel is closed. Each is an 8 px
  zone over the panel's line, the line ink on hover, focus and drag; on a
  coarse pointer the side one is `--hit` wide (while the side panel
  pushes, it stops at the bottom row's top, the tab row's or the open
  panel's, so no bottom tab lies under it) and the bottom one `--hit`
  high, all of it above the panel's top edge (its line stays on the edge
  and takes no tap), so the bottom tabs keep their whole height, and the
  stage's legal links lie over it (`z-index`), so each keeps its whole
  press area. A drag sets the size from the one it started at, at most
  once an animation frame and once more on the release; a cancel or a lost
  capture ends it where it was last set (a pending frame dropped), and so
  do a crossing into the phone layout and a mouse move with no button held
  (its release went to another window; the capture is let go). While it
  runs the handle and `#android` carry `data-drag`: no text is selected
  and the drag's cursor holds over the page. The arrow keys move a handle 16 px (Shift: 64; up
  makes the bottom panel taller), Home and End go to the limits, and Enter or a
  double-click forget that panel's size; each key it takes is kept from the
  page, so none scrolls. Their values are the layout pass's, never the
  DOM's: `bench.ranges` (`panelRanges`: each size as drawn, the default
  280 px and the 2 : 1 split's bottom row in whole px too, and the largest
  the window allows), from each wide pass, so a window that moves only the
  limits still updates them; the phone layout keeps the last wide values
  and has no handle (both stay rendered, hidden and inert). The command
  list's Reset panel sizes (`resetPanelSizes`, both back) is a wide page's
  only. The phone layout's rows are the top bar
  (44 px, one row at 390 px), the stage, the open sheet's row and the tab bar (`--bar-h`, 56 px,
  `BAR_H`, with the window's safe bottom edge); the rail and the status bar
  are not shown. Its panels are sheets (`Sheet.tsx`, `.b-sheet`): the side
  panel, an open bottom tab and the AI's accept card, one at a time, in the
  flow between the stage and the tab bar, at most half the window high and
  less on a short window, so the phone keeps 120 px whenever the window
  holds that and the sheet's floor of 160 px (`--sheet-max`, `clamp()` of
  `sheetMax()`'s numbers: the room is the window less the AI strip's 56 px
  band while it shows (`--band-h`), the notices' height over the phone
  (`--notes-h`), the bars, the safe
  areas, the stage's padding and the key pill; the sheet's body scrolls);
  while a sheet shows the legal line under the phone is not drawn
  (`data-sheet`, `sheetShows()`; the line console, fixed over the keyboard,
  is no sheet here), so the stage keeps the rest and the phone, sized by
  `#left`'s box, stays in view above; a sheet
  slides up from under the tab bar (not under reduced motion; a bottom
  tab's sheet slides as one, its head with its pane, and a switch between
  its tabs does not slide it again), has a grab
  handle at its top, and a drag down on the grab or its head past a
  quarter of its height (80 px at most, `dragCloses`) closes it, a shorter
  one springs back; a sheet that goes during a drag (lost capture, a
  crossing, the accept card) keeps no offset (`settleSheets`) and closes
  nothing. Before Start the cards of a share that arrives, of an older
  release's save and of a save this page cannot read are in the Phones
  sheet, so in the phone layout one that appears opens it (`cardCame` in
  `android-ui.ts`): once, so a sheet the person closed stays closed until
  the next new card, and after the human check where the check is asking.
  A crossing keeps the open part: a panel's sheet is the
  side panel on a wide page and the sheet again back on a phone, More is
  Settings on a wide page and More again; a wide page with both a panel and
  a bottom tab open shows only the bottom tab's sheet in the phone layout
  (`setLayout`), and the crossing back opens that panel again while the
  bottom tab's sheet still shows, no panel is open there and the panel
  is on (`railOn`). After a crossing a focus the new layout does not draw goes
  to its twin there (`crossingFocus` in sheet-focus.ts, from Page.tsx's
  `useCrossingFocus`): a rail button and its tab bar item, a bottom tab and
  its sheet's item (and back to the tab while its pane shows), the status
  bar's save and notice count and the chip's, a sheet head's tab and its
  bottom tab, a More row and Settings; in a panel the crossing closed, the
  shown sheet's Close, else its item; else the stage (`#android-stage`).
  `bench.css` draws with `src/android-layout.ts`'s numbers (the test reads
  both). The parts:
  - The top bar (`TopBar.tsx`, `.b-top`): the brand row (`BrandRow.tsx`: the
    wordmark, `Wordmark.tsx`, the mascot then "wasmdroid" as one word in
    Jersey 10, `kw-wordmark`, "wasm" in ink and "droid" in the mascot's
    aqua; then About `#android-about`, Source and What's new, whose news
    sign stands on the bar's lower edge; while it shows, What's new keeps
    its width, `signWidth`, clear after it) and, in `.b-top-apk` right
    after it, once Android runs, Install APK `#row-apk` (34 px, the download
    sign) with its file input `#apkfile` (while an install runs: its step and
    a green fill line of the bytes sent along its foot) and "?" (Will my app
    work?, `#apk-panel` under the bar, its right edge on the group's). The
    markup's order is the order shown in both layouts (no CSS `order`): the
    two buttons are keyed, so a change of layout moves them. In the phone
    layout the wordmark is 20 px, About, Source and What's new are More's,
    the group stands at the bar's right with "?" first and Install APK last,
    as its 34 px icon (its name kept for screen readers), and the chip
    stands before it in the status bar's place (`.b-chip`, in mono): its LED and what
    runs, `chipText` ("no phone yet", "17 · saved", "17 L · not saved", "AI
    link on" while an AI's link is on; the LED is the AI's dot, blue only
    while it acts and amber while it needs the person or lost its link, else
    green while the phone runs); a press on `#chip-save` is Save my phone's
    command (as `#status-save`: Phones opens, then `#row-save`'s own press;
    its name card `#save-name` scrolls into the sheet's view whole, the
    field focused), disabled without a phone or a save, aria-disabled while
    a save runs;
    beside it `#chip-bell`, the count of the open notices, the phone
    layout's bell (pressed while any shows; a press holds them behind it or
    shows them, `uiBell`). The chip's words end in an ellipsis inside it
    (`.b-chip-t`), so at 360 px they never spill over its count.
  - The rail (`Rail.tsx`, `#android-rail`, named "Panels"): Phones
    `#rail-phones`, Files `#row-files`, Debug `#row-debug` (a red count of
    the crashes not seen in the Crashes tab yet; that tab shows the same
    count), AI `#row-ai` (`agentDot`: a blue dot while an
    AI acts or connects, an amber one while it needs the person or lost its
    link), Internet `#rail-net`, then Settings `#settings` right below it. Each
    opens its panel; a press on the open one closes it. Files, Debug and AI
    are dim and off until Android runs (`filesOff`, `debugOff`, `agentOff`).
  - The tab bar (`TabBar.tsx`, `#android-tabbar`, named "Panels"), the
    phone layout's rail: Phones `#tabbar-phones`, Files `#tabbar-files`,
    Debug `#tabbar-debug` (the rail's count), AI `#tabbar-ai` (the rail's
    dot) and More `#tabbar-more`, each 56 px high and a fifth of the bar.
    Each opens its sheet, a press on the lit one closes it; More is the
    Settings panel headed More, with Internet, Terminal, About, What's new
    (while there is news, a tag with the newest version, its name saying
    so, as the top bar's sign) and Source over Settings' rows and the legal
    line at its foot (mounted in both layouts, drawn in this one; Help's
    What's new and Legal rows give way there). An item
    is lit while its sheet shows, a bottom tab's too (`tabBarShown`: Logcat
    and Crashes Debug's, the AI's steps AI's, Transfers Files', the
    terminal and Internet More's). While the AI's accept card is the sheet
    (`acceptSheet`, the one condition of `data-accept` and of the badge's
    sheet, so Page draws again only when it changes, not at each AI step;
    in full screen the card stays in `#left`'s strip), AI alone is lit,
    expanded with the card's sheet (`aria-controls` `ai-accept-sheet`), and a
    press on an item does nothing, so a press does not put another sheet in
    the card's place; the sheet open before it comes back once the card
    goes (an open bottom tab's sheet under it takes no room meanwhile). Files, Debug and AI
    are off as on the rail. Rendered on a wide page too, not shown.
  - The side panel (`SidePanel.tsx`, `#android-side`, named "Side panel"):
    every panel is mounted from the first paint (`#phones-panel`,
    `#files-panel`, `#debug-panel`, `#ai-panel`, `#net-panel`,
    `#android-settings`); the open one is `data-on`, the others inert and
    not shown (the store's `bench.panel`, one at a time). Each has a head
    with its name and Close; Close, or Esc inside it, closes it and gives
    the focus back to its rail button, in the phone layout to its tab bar
    item (`focusOpener`; Esc in a text field does not: a
    search field clears, a name edit cancels; `escCloses`, which a radio, a
    checkbox or a closed select passes). In the phone layout a panel's head
    also holds the bottom tabs it opens as their own sheets (Debug: Logcat
    and Crashes; AI: AI steps; Files: Transfers), with the tab row's counts
    (`TabCount.tsx`). Wide, at its default width it pushes the stage
    (`data-side="push"`) while the stage beside it still holds the phone at
    the stage's height, else it lies over the stage's left edge (`overlay`),
    ending above the bottom panel's tabs (and above the open bottom panel),
    so that panel never takes from the phone; a width a person set always
    pushes (see Layout). Its last part is the handle on
    its right edge that sizes it (`Splitter.tsx`, see Layout).
  - The stage (`Stage.tsx`, `#android-stage`): the dot grid with `#left`
    (`Phone.tsx`: the frame, the screen `.android-screen` with `#fb`, the
    AI's strip over the phone (its pill and its cards, `AgentBadge.tsx`; in
    the phone layout the accept card is a sheet instead, `.ai-sheet` in
    `#android`, the one sheet while it shows, `data-accept`; not in full
    screen, where it stays in the strip)
    and its tap mark on the screen (`TapMark`: each AI tap's place for
    `TAP_MARK_MS`, from `onTap`; a still dot under reduced motion; the
    strip's focus rings are the ink, its blue only the AI's), the files portal; Full screen shows `#left`
    alone), the phone as large as the room allows at the screen's ratio, at
    most its native size. Before Start the start block (`StartBlock.tsx`) is
    in the screen, over the chosen phone's hatched outline (two greys in
    both themes): the version
    line (breaking only after a dot, `wrapAtDots`, as the download's line
    under Start), a first visit's headline and lead (`leadText`), Start `#start`
    with its Enter cap (Enter presses it: The page's keys below) and its
    states (Checking, Getting Android N ready
    with a green fill line, Starting), under it the human check `#ts`
    (compact where its room is under 300 px, `turnstileSize`; as it starts
    to ask the person, `humanAsks`, the phone layout's open sheet closes, a
    focus in it going to the sheet's tab bar item (else the stage), and
    New phone's sheet opened meanwhile says the check is on the phone) and the
    states' controls (`#download-again`, `#boot-fresh`, `#copy-link`,
    `#copy-link-text`, `#retry`, the report's links); where the browser, the
    GPU or the phone cannot run it, a sentence in the outline's place. Under
    the phone the key pill (Back `#row-back`, Home `#row-home`, Apps
    `#row-apps`: a press takes no focus, so a focused screen keeps Esc as
    Back and typing; then a divider and Power `#row-power`, `PowerKey.tsx`;
    its room is kept before Start, so the phone does not move) and the legal
    line. A press on Power counts as the person's own, as Back does, and
    opens its menu above it (`#power-menu`, mounted always and hidden while
    closed; drawn over the notices, the drop targets and the toast):
    Lock screen `#power-lock` (`input keyevent KEYCODE_SLEEP`;
    while the screen is off, the next press on Power, a touch or a key on
    the screen first sends `KEYCODE_WAKEUP`, and that press of Power opens
    no menu; every save sends that wake first and waits for it, so no save
    keeps a screen Lock screen turned off), Restart Android
    `#power-restart` (`#restart`'s question) and Turn off `#row-off` (Off's
    stop, as in v12). Down and Up move, Enter chooses, Esc closes it and the
    focus goes back to Power; Tab and Shift+Tab close it and go on from Power
    to the next (or the previous) control, as from a menu button (`menuKey`
    "leave": Power takes the focus and the browser's own Tab moves it on).
    Where Turn on shows (below) the key reads Turn on, has no menu, and its
    press is Turn on; on a phone the AI opened that ended the key is hidden. A
    file dragged over the page while the
    phone runs shows the drop targets over the stage (`DropTargets.tsx`; see
    Files below).
  - The bottom panel (`BottomPanel.tsx`, `#android-bottom`): the tabs Logcat
    `#tab-logcat`, Crashes `#tab-crashes` (Debug's red count), Terminal `#row-term`,
    AI steps `#tab-steps` and Transfers `#tab-transfers`, one Tab stop:
    Left, Right, Home and End move along the tabs that are on (`rovingStep`)
    and show the reached one while the panel is open; a press on the shown
    tab closes the panel. Open on a wide page, the handle on its top edge
    sizes it (`Splitter.tsx`, before it; see Layout). AI steps lists the
    AI's steps newest first, the newest tinted and the person's own acts
    green. Transfers
    (`src/android-transfers.ts`, the store's `transfers`) lists this tab's
    file transfers (in, Get, Get as .zip) and APK installs, newest first, at
    most 50, in memory only: each row its direction, its name (plain text,
    never in the status file), a green fill line and "18 MB of 300 MB", "120
    of 600 files", done (green), failed (red) or cancelled (plain); a zip the
    entry limit cut ends with how many of the folder's files went in
    ("65,534 of 70,000 files", amber, as its HUD); a running Get as .zip has
    Cancel; a row past the 50 no longer kept stays out. An install's row is
    done once Android installed it (opened or not), else failed. Its tab
    counts the running ones in grey, not red (`TabCount.tsx`, the one count
    element of the tab row and the sheets' heads).
    Each tab has its pane (`#pane-logcat`,
    `#pane-crashes`, `#pane-terminal`, `#pane-steps`, `#pane-transfers`);
    the terminal's pane keeps its size and only hides. Debug's readers run
    while Debug, Logcat or Crashes shows and Android runs (`debugReading`),
    and Logcat says Live only while its reader runs; the crash count clears
    when the Crashes tab shows, and no crash opens the panel by itself.
    Logcat (`LogPane.tsx`): the live line with its app, the filter, Pause
    and Clear over the picked app's lines. Crashes (`CrashesPane.tsx`): the
    picked app's crashes listed at the left (each one's exception, its root
    cause, the last "Caused by:", where it has one; a signal or "Not
    responding" over its app and time; `crashTitle`), the other apps' under one fold
    "Other apps · N", every crash while no app is picked; the open one's
    text at the right (stacked, the list over the text), its exception
    line red and the app's own frames (`ownLine`: Java frames in its
    package, native ones in its installed code) on a soft yellow; each crash
    opens at its text's top with the first of them scrolled into view (the
    last crash's scroll does not carry over), or so once its hidden tab
    shows (`showFirstOwnOnce`), with Copy
    and Download full log. Each showing opens the newest listed, and while
    the tab shows the open one stays (a newer crash joins the list, not its
    place); Down and Up move along the list. In the phone layout the tab row
    is not shown: the open tab is a sheet with its own head (its name, the
    tabs of its tab bar item when it has two, Debug's Logcat and Crashes,
    `SheetTabs` with the open one pressed, drawn sunk in the track's grey,
    and the counts of `TabCount.tsx`,
    a press showing that tab in its place with Debug still lit; and Close,
    which, as Esc, closes it and gives the focus to its tab bar item; a
    press on the lit item closes it too); Logcat's bar wraps there, the live line and its app over the
    filter, Pause and Clear.
  - The status bar (`StatusBar.tsx`, `.b-status`, in mono): `#status-box`
    (the phone's light: neutral while it starts, green while it runs,
    `stageDot`; Android N, or no phone yet; a press opens Phones), the AI's
    part while an AI uses the phone (`statusAi`: "AI driving" on the AI's
    blue while it acts, "AI paused · your turn" in grey while it is paused,
    asks the person (the hand-over card) or the phone is the person's), the
    facts
    (`stateLine()`: the CPU count, the screen size, "internet on" or
    "internet off" when the page knows it, the uptime, counted each second,
    and "1 transfer" or "N transfers" while transfers run;
    the store's `net` and `runningSince`, which `src/android.ts` sets: `net`
    off without a Wisp server, on once the Wisp answers and whenever the
    guest's Wisp client connects, off when it cannot reach a server, unknown
    again once its connection closed, `netOfLog()`; `runningSince` when the
    phone turns touchable, null again when the machine ends or the start
    fails), `#status-relay` (the relay; a press opens Internet),
    `#status-save` ("saved 1 min ago" with a green LED, `savedAgo()` of this
    tab's phone's last save, `tabSavedAt()`: its row, the saved phone it
    continued or its newer save; "saved" when that time is not known yet;
    "not saved" only without a save; while the
    session can save; a press is Save my phone's command, as ⌘S: Phones
    opens, then `#row-save`'s own press, or with the Save card open the
    card's own Save (`answerSaveName`); it
    is aria-disabled while a save runs), `#status-bell` (the count of the
    notices open; pressed, `aria-pressed`, while any of them shows; a press
    then holds every open one behind it, else shows those it holds:
    `uiBell`, `heldOf`, `stackShows`) and
    `#status-keys` ("⌘K every action", Ctrl+K off Apple devices; a press
    opens the command list).
  The notices (`Notices.tsx`) are cards in the stage: in the wide layout
  stacked at its bottom right, over it and above the key pill and the
  legal line (before Start, with no key pill drawn, at the stage's foot, so
  never over Start); in the phone layout in the flow above the phone (at most half
  the stage, so a card shows whole over an open sheet too: the phone takes
  the rest of `#left`'s box; their height, `--notes-h`, is kept out of a
  sheet's room). In the document they come after the phone, so Tab
  reaches the AI's Stop first. While a file drag shows the drop targets a
  drag over a card reaches the target under it. The toast is at the
  stage's top right, under the AI strip's band while it shows. They are the card of a visit that cannot run Android
  (`#android-error`: "Android did not start", no WebGL2, no Android to
  serve, or a page that did not load), `#fresh` (a restore whose screen
  failed its check, with the link that boots fresh), `#saved` (a Save's
  three files and how to restore them), `#relay-down`, `#last-stopped` (the
  last visit stopped), `#phones-warn` and `#low-memory`. Each card but an
  error's (`#android-error`, `#fresh`) has Close, which hides it until its
  cause comes again; the bell's hold ends
  the same way, so a notice whose cause comes after the bell's press (a
  failed start's card, say) shows while those it holds stay behind it. In
  the phone layout the chip's count `#chip-bell` is the bell, and the hold
  stays across a crossing. A Close gives the focus to the next open
  notice's Close, else to the bell that shows (`#status-bell`, or
  `#chip-bell`), else to the stage (`#android-stage`, which Tab does not
  reach).
- **The page's keys and its two lists** (`src/commands.ts`,
  `CommandList.tsx`, `Shortcuts.tsx`; `web/test/commands.test.ts`): ⌘S, ⌘K
  and ⌘/ (and Ctrl+S, Ctrl+K and Ctrl+/, on every computer) are the page's
  wherever the focus is but a dialog (`Dialog.tsx` keeps a dialog's keys;
  the power key's menu and the AI's cards count as one: there the three
  do nothing, and the browser's own action for them, such as Save Page As,
  neither: `dialogKeyDown`, in the document's capture phase, before the
  dialog's own listener), also while the phone's screen has
  the focus: `src/android.ts`'s forward to Android (`onKey`) leaves them
  out (`pageKeyOf`, `ScreenKeys.kept`: their press, and their release
  unless Android has that key down, as for S typed just before ⌘), so an
  Android app does not get Ctrl+S; every other key
  reaches Android as before (Esc is Back), and the terminal's Ctrl keys stay
  the shell's (wterm takes them first). Enter presses Start only before
  Android runs, with the focus on the body, the stage or the Phones panel
  off any control (a focused button's Enter is its own press; on `#fb`, in a
  field or in a dialog Enter is not Start's). The document's `keydown`
  (`pageKeyDown`, from the load on) runs them and keeps the browser's default
  (no Save Page As); a held key runs once. ⌘S is Save my phone (as
  `#status-save`; nothing while Save cannot run); with the Save card open
  it is the card's own Save with the typed name, as Enter in its field (a
  name the card refuses keeps it, as Enter does), never a cancel, also
  while the phone has the focus. ⌘K opens the command list
  (`#command-list`), ⌘/ the shortcuts list (`#shortcuts`); the lists write ⌘
  on macOS, iPadOS and iOS and Ctrl elsewhere (`core/commands.ts` `isApple`,
  `modKey`). The command list is a search field (`#command-search`,
  Settings' rule: `matchCommands`) over the page's actions (`commandsOf`):
  Start or Continue before Android runs; Save my phone, Install APK and Add
  files once it runs; each panel and each bottom tab (opened, as their
  control's first press opens them); Theme Auto, Dark and Light; Reset
  panel sizes on a wide page; Full screen and Restart Android once it runs;
  Keyboard shortcuts, What's new and About. Each runs the function its own
  control calls (`runCommand`;
  `src/android.ts` gives Start's, Save my phone's and Install APK's through
  `pageAction`), never a click on that control; one that takes no press now
  is listed dimmed with why, in the page's words for that state where it has
  them (a save runs, the session ended, Start's own waiting words). A press
  on a row, or Enter in the field on the first match, closes the list (the
  focus goes back where it was, `useFocusReturn`, else, as for a list
  opened from More's sheet, to the tab bar's More) and runs it; Down and Up
  move along the field and the rows; Esc in the field clears it first, then
  closes the list, and so does ⌘K. The shortcuts list names Esc (Back),
  Enter, ⌘S, ⌘K and ⌘/ with the platform's modifier, and that Android does
  not get the page's three; Close, Esc or ⌘/ closes it. In either list the
  page's other two shortcuts close it and run (`listKey`: the lists are
  dialogs, whose keys the document never sees). The row the keys reach is
  marked apart from the one under a resting pointer (an ink bar at its
  left). With a coarse pointer the field and the rows are touch-sized
  (`--hit`).
- **The legal footer and the Legal page**: `LegalFoot.tsx`
  (`.android-legal`) is the stage's foot in both phases (`Stage.tsx`, under
  the key pill; `--legal-h` with the stage's padding, its own height on a
  stacked page, not drawn there while a sheet shows; More's foot has it
  too, `SidePanel.tsx`, drawn in the phone layout only; with a coarse
  pointer each link's press area is 40 px high and at least as wide): `LEGAL_FOOT` (the not-affiliated sentence, word for word as
  approved; the README has it too) and the links Legal (`SITE.legal`),
  Licences (`SITE.licenses`) and the contact. The Legal page is
  `web/public/legal.html`: static (no script, no outside resource),
  following `prefers-color-scheme`, its own links relative (a release
  folder's copy leads to that release's page and licences) and its source
  links equal to `SITE`'s (`web/test/wasmdroid-text.test.ts`).
  The site serves it at `/<release>/legal` and its latest copy at
  `/legal` (the site assembly refuses a build without it). Its privacy
  lines state only what the Worker, the share rooms and the relay
  design show; `THIRD-PARTY.md`'s "The Android image" section, which
  `/licenses.md` carries, has the written offer and the list of sources
  we keep.
- **The panels** (each a region of the side panel; every control
  `src/android.ts` takes by id is rendered once from the first paint and
  never unmounted, `web/test/android-ids.test.ts`). Links that leave the
  page open a new tab, so a click never ends the running phone. With a
  coarse pointer, in both layouts (a tablet can be wide), the rows,
  buttons, fields, links and segmented parts are touch-sized (`--hit`,
  40 px; an icon button as wide), and so are the power menu's items; the
  key pill's keys keep their size and the pill its height (chooseBench's
  `NAV_H`): a key's press area is 40 px high, past its own edges, and so
  is the top bar's links' (About, Source, What's new keep their 26 px);
  About's Licences and Legal links, inside their sentences, get it from
  padding on each of their lines, positioned so the sentence's next line does not cover it (`.about-legal`). The status bar and the bottom tabs' row are 40 px high, their top line drawn
  inside them, and the legal line under the phone has 31 px for 28
  (`--status-h` and `--tabs-h` are `var(--hit)` there, `--legal-h` 31 px;
  Page.tsx reads the three and chooseBench takes them in place of
  `STATUS_H`'s 24 px, `TABS_H`'s 32 px and `LEGAL_H`'s 28 px, so the phone
  gives up that room; a legal link's area ends 11 px under it, so it fits
  after a sentence of one line or two), the status bar's controls (`#status-box`,
  `#status-relay`, `#status-save`, `#status-bell`, `#status-keys`) fill its
  height and no press area reaches past it, so none lies over a bottom tab,
  the rail's Settings or a pane's foot. A segmented control's items are
  its track's height less the rim (the screen size switch's,
  `.android-res`, 34 px in a 40 px switch); each item's press area takes
  the rim, so it is the track's 40 px.
  - Phones (`PhonesPanel.tsx`): before Start a share's `#receive-card`,
    then Recent (the saved phone's row `#welcome`: its name, Continue
    `#continue-saved` and Delete save `#delete-saved`, its facts under them
    across the row, `recentFacts()`, breaking only after a dot; then Start a new phone `#start-new` and Choose another
    phone; or the update, gone or unreadable card), New phone (the version list `AndroidSwitch.tsx`:
    `#android-15` to `#android-17` and 17 L `#kind-lite`, each with its
    LineageOS and memory, `phoneItem()`, the number in Jersey 10; a pick of
    the page's own phone sets the stage to Start Android N,
    `pickNewPhone()`, `stageContinues()`, and another one reloads with
    `?android=N` or the kind, the pick kept for that load; then Screen, the
    size switch `#res-480` to `#res-1440` with its one note, CPUs
    `CpuSeg.tsx`, a view of Settings' `#cpus` that sets it and fires its
    change, `pickCpus()`, and Download, `downloadRow`; in the phone layout
    the versions are a 2 x 2 grid with Start under them, the sheet's own
    with no id, whose press is the stage's `#start` command, kept at the
    sheet's foot on a foot of the sheet's background (`.b-sheet-foot`, so
    no row shows through or round it; it sticks at the sheet's own bottom
    edge, over the body's bottom padding; the body's `scroll-padding-bottom`,
    the foot's height, keeps a focused row clear of it; on a window under
    493 px high, where the sheet's scroller is under about twice the foot,
    it stays under the versions instead; while it waits it is the page's greys
    with its words, no opacity) while the stage's Start gives way), Saved phones
    (`PhonesDrawer.tsx`, `#phones-drawer`, folded while there are none) and
    Load from file (`#load-file`, its input `#loadfile`) with "about 400
    MB once" (`LOAD_FILE_ONCE`). While Android
    runs, This phone (`ThisPhone.tsx`): its card (the name `#phone-name`,
    which its pen edits in place, `renameTabPhone()`, with the drawer's
    Rename's own edit, `NameEdit.tsx`; Android, Setup and Running; the
    save's age with its LED; Save `#row-save`, named Save my phone, across
    the card, while a save runs its step and a green fill line of its share
    along its foot (`FillLine.tsx`), then Download `#row-download` and Share
    `#row-share`, not on a local build),
    the save and share cards under it (`SaveCards.tsx`, `ShareCards.tsx`),
    then one framed list (`.b-list`) of 40 px rows (`.b-item`: icon, name,
    chevron), split by hairlines: Full screen `#row-full`; Restart Android
    `#restart` (under its name a short line, `restartShort()`; the whole
    `restartNote()` its title and description; it asks first:
    `#restart-ask`, Restart `#restart-ask-ok`, Cancel `#restart-ask-cancel`
    or Esc); Advanced `#advanced`, its rows opening under it inside the list
    (closed at first: Save snapshot `#save`, Sync disk `#sync`, Stop `#stop`
    and Delete download `#delete-download` with its question, each a row with
    its icon and what it does; Turn off is the power key's); and Other phones
    (the drawer's fold as the last row, with its count, the saved phones
    opening under it). Under the list, New phone in a new tab
    `#new-tab-phone`. Open here's reload opens Phones once the phone runs
    (on a wide page; never a sheet in the phone layout), its toast then.
  - Files (`FilesPanel.tsx`): its head has Add files `#files-add` (it
    opens the picker `#filesinput` at once) and Refresh before Close. The phone's shared folders are a tree:
    Download, DCIM with Camera under it, Pictures, Documents, Music and
    Movies, each with its count and size (`folderLine`: "3 files · 12.4
    MB", "1 file · 48 MB" with a whole ".0" left out, or "empty"). A
    folder opens in place, one at a time, its files under it (the name,
    then the sub-path, size and age). DCIM shows Camera's line and folds
    open to show Camera (`filesDcimOpen`; closing it closes an open
    Camera); its Get as .zip is Camera's. A hover or the focus on a row
    shows Get on a file and Get as .zip on a folder that holds files over
    its size (a file's name then ends before it; the row has a hairline
    ring; always shown where nothing hovers, and with a coarse pointer
    Get as .zip is its icon, its name for screen readers; an empty folder
    has none); a running one stays shown, reading "Getting…" (on touch
    beside its icon; `aria-busy`, `filesZip`). The room left and the
    keep note are under the tree; the drop area `#files-drop` ("Drop
    files here · They go to Download · or choose files") is at the foot.
  - Debug (`DebugPanel.tsx`): the app picker (the app under test first,
    then the launcher apps; the app Logcat and Crashes show, `pickApp`),
    Device and adb, each under its label, their rows the panel's own (no
    card; a field too wide to sit beside its name goes under it, whole); at
    its foot Download status (the status file) and Details
    `#android-details`. The relay guide's link in
    adb opens Internet at the guide (`openGuideFrom()`, guide-focus.ts),
    whose back link comes back to Debug with the focus on that link
    (`relayBack`).
  - AI (`AgentPanel.tsx`): the mode's switch, the link's start with Copy
    (its copy icon, a check once copied), the link's state line (while the
    hand-over card asks, “<the AI's name>” asks for you and "Answer on the
    card over the phone. Stop ends it.", `linkTitle` and `linkHint` with
    `agentWait`'s "asks"; once the card goes, its words as the AI acts), the folds
    Set up your agent and What your agent sees (every fold's chevron before
    its title, nested ones' too), and where the internet goes, after a
    globe; a phone the AI opened shows its card.
  - Internet (`NetPanel.tsx`): at its top `#net-back`, "Back to Debug" or
    "Back to About" while the relay guide was opened from Debug's adb link
    or About's (`openRelayGuide()` with `relayBack`; it stays at the panel's
    top; `openGuideFrom()` puts the focus on it and scrolls Your relay's card
    under it, `backFromGuide()` (both in guide-focus.ts) gives the focus back
    to that link; another
    panel or closing Internet ends it, `relayBackShown()`; none from the
    rail or `#status-relay`). Then the route line `#net-route`: the phone
    (`lanAddress()`), Wisp, the relay in use (`routeOf()`: wasmdroid's in
    Finland, your relay on this computer, your server by its host, an own
    address named by `ownRelayCard()` as the cards and `#status-relay`
    name it) or the AI's computer in the AI's blue while its link carries the internet,
    then the internet and its cap. `RelayRow.tsx` (`.cc-relay`): `#relay`,
    a radiogroup of three cards (`role="radio"` buttons stretched over
    their card: arrows move, Space or Enter choose): wasmdroid's relay
    `#relay-tile-ours` (web ports, 3 MB/s, no UDP), which stores at once;
    Your relay `#relay-tile-own` (this computer, no cap, UDP, adb), which
    shows the relay guide's steps under it (`RelaySheet.tsx`
    `#relay-guide`: for macOS or Linux or for Windows `#relay-os-*`, the
    command `#relay-run` with Copy, then `#relay-use-mine`, which stores
    the script's address and asks Restart's question while a phone runs,
    else reloads with it, `chooseMyRelay()`; the relay's state line with
    Check again, the AI panel's look for it, `checkAgentRelay()`); and
    Your server `#relay-tile-server` (`wss://` behind HTTPS), which shows
    `#relay-url` and `#relay-use`; those store a typed address only
    through `chooseOwnRelay` (a refusal is `#relay-refusal`). A picked card
    stores nothing (`relayPick`); the cards show what a restart runs
    (`relayRow()`, `cardOf()` by `ownRelayCard()`: exactly the script's
    address is Your relay, any other Your server, one on this computer or
    a link's relay too), a choice made there
    (`uiRelayChosen()`) takes `?wisp=` off the address, and while what the
    group shows is not the relay in use, a banner in the warning tint says
    "Restart Android to switch to your relay" (or to your server, or to
    wasmdroid's relay, by the card; for
    a private relay on this computer, also to allow local network access
    when the browser asks), with `#relay-restart` (Restart's question) and
    `#relay-later` (`RELAY_PENDING` as one line instead, until what the
    group shows changes); `#relay-note` names the relay in use; a local
    build shows the route and the note, and Your relay's steps once the
    guide is asked for (`relayPick`, which Use my relay leaves open; how to
    stop the relay in the local build's words; no cards, no folds); a
    private relay that does
    not answer (`relayDown`) shows the notice `#relay-down` with
    `#relay-ours`, which forgets the choice, takes `?wisp=` off the address
    and asks Restart's question. Then the guide's other parts, folded (by
    hand with the script's link `#relay-link`, Your server only for
    another port, a phone or a server, an AI
    agent, what the relay sees; on the test site its commands name the
    test site's own scripts), and at the foot the local network `#net-lan`:
    this phone while it is on the LAN and the phones of the browser's other
    tabs by their address (`runningPhones()` from the tabs' held locks, read
    while the panel shows, every 5 s and when the tab shows again;
    `lanPhones()` never counts this tab's own phone as another tab's, and
    until the tab holds its number, `numbered`, every running one is
    another tab's).
  - Settings (`SettingsPanel.tsx`): a search over its rows (a magnifier
    in the field, its text in the sans; `settings-search.ts` `settingsMatch`: case and accents ignored, every
    word starts a word of the row's `SETTINGS_WORDS`; rows are hidden, never
    unmounted, and Esc in the field clears it). The groups are the
    panel's own rows (no card), a soft line between the rows in view. Then
    Phone: Android (the
    version switch where more than one version is served; a pick asks first,
    `AndroidQuestion.tsx` `#android-ask`: Save and switch
    `#android-ask-save`, Switch `#android-ask-switch`, Cancel
    `#android-ask-cancel` or Esc; Save and switch's own dialog
    `#android-switching` has a progress bar for the save and one for the
    picked version's download, `FillLine.tsx`), CPUs (`CpuSeg.tsx`'s 4 | 8, a view of
    the hidden native select `#cpus`), Screen,
    Kind (17 while a phone runs; Restart's question, then `restartAsKind`),
    the amber restart line (only while a phone runs) and Theme (Auto, Dark,
    Light: the store's choice, which the command list's Theme sets too).
    This browser: each
    served version's download with its size (`storedBytes`, read while the
    panel shows; the running one's as Delete download counts it, with
    `#settings-delete-download`, a trash icon named Delete download at the
    row's end, which opens This phone's Advanced and presses
    `#delete-download`), the saved phones' total, and before Start Delete
    everything `#delete` with its question and `#download-first`. Help:
    Keyboard shortcuts (with its key, ⌘/ or Ctrl+/; it opens the shortcuts
    list), What's
    new, Will my app work?, Report a problem `#android-report-open` (whose two
    links `src/android.ts` makes at each click) with the report's box
    `#android-report`, Details `#settings-details`, Legal and Licences.
- **Terminal** (`src/android-term.ts`, `src/android-wterm.ts`,
  `BottomPanel.tsx` `#row-term`, `TermPanel.tsx`, `TermKeys.tsx`,
  `TermSheet.tsx`; the store's `term`): a root shell in the phone through
  kwtty (`vm.spawn` and `vm.exec` with `user: 0`), one session per page, in
  the shape of the layout; both shapes live in the bottom panel's Terminal
  pane (`#pane-terminal`). In the phone layout it opens from More's
  Terminal row, and its Close gives the focus to the tab bar's More. Wide:
  a pty in `#term-panel`, drawn by wterm in `#term-host` (12 px on 14 px
  rows, the grid fit to the pane,
  `xterm-256color`, the colours of `style.css`'s two terminal palettes by
  the page's theme), with the key bar under it while the shell runs (Esc,
  Tab, Ctrl latched for one key, ^C, the arrows, `|`, `/`, `-`, `~`); Esc
  goes to the shell, Close is a button. Stacked (every stacked page, 640 px
  and wider too): the line console's sheet (`#term-sheet`, along the bottom
  edge below 640 px, a centred 560 px card from 640 px, on the on-screen
  keyboard: `useKeyboardInset` sets `--kb-inset` and `--vvh`), its output as
  lines, a prompt and one input line (`#term-input`, 16 px on touch so
  nothing zooms; its hint in the sans at 12.5 px, so it shows whole beside
  the prompt at 390 px), Stop while a command runs, New shell once the shell ended.
  A layout change keeps an open terminal open and ends a session of the
  other shape (its note says so): the new layout's view shows the end's line
  and New shell (`termView`), never the other shape's shell; one of the new
  layout's shape stays. The wide panel stays laid out on the phone layout
  too (hidden, a box of its own), so no crossing sizes wterm to nothing. Both
  show the guard note (`TERM_NOTE`) at the top (the panel's beside Close);
  no command is filtered. The tab is
  off until the exec path serves (where Install APK turns on), after the
  machine ended and while a save runs (`termOff`); it starts a shell when
  none ran yet; after an end (a save, a share, the layout, Stop, Off, the
  shell's own) it shows the end's line and New shell, and only New shell
  starts the next. A phone replaced by another machine (a restore:
  `term.ready()` with a new machine) leaves no end line: the tab starts a
  fresh shell at `/`, as after a reload. Close (or the tab) only hides it:
  the shell runs on, its output is still read, and the hidden panel stays
  laid out (`visibility: hidden`), so wterm keeps its grid. Files is a side
  panel and the terminal a bottom tab (`bench`), so both can show. In the
  phone layout the side panels and the bottom tabs are sheets that show one
  at a time: opening one closes the others (`uiPanel` and `uiBottom`;
  `uiFiles`; `showTerm`), and a crossing from a wide page with both open
  keeps the bottom tab's; the terminal's sheet only hides, its shell runs
  on.
  The environment: zygote64's (`ENV_SH`: `ZYGOTE_SH` finds it, then its
  `/proc/<pid>/environ`) without `ANDROID_SOCKET_*`, `ANDROID_FILE_*`
  and `TERM`, then root's (`HOME=/`, `USER=root`, `HISTFILE` empty: no
  history file); the pty's prompt `root@wasmdroid:/ #` (`PS1`, with
  `ENV=/dev/null`: no mkshrc), the console's `TERM=dumb`; the shell
  starts in `/`. Without zygote64's environment, or with one over 48 KiB
  (`ENV_MAX`: kwtty's OPEN holds 64 KiB), kwtty's own plus ours, and one
  gray line says so. The line protocol: the console runs one
  `sh -c LINE_SH` on pipes; each line goes as `<id> <line>` (one line;
  the id is a random nonce and a count), is checked in a child shell
  (`-n`: a typo cannot end the loop), runs with stdin from `/dev/null`
  and stderr into stdout, and a marker line `\036<id> <status> <folder>\036`
  ends it (the prompt's folder; printed with `command -p printf`, so a
  command that changes `PATH` or defines a `printf` function keeps the
  markers); one command at a time. Its output (`ConsoleFeed`) is plain
  text: escape sequences dropped (an unterminated OSC ends at a line's
  end or a marker), a lone CR ends a line, at most 1000 lines of at most
  2000 characters, into the store at most once a frame; each stream
  holds back its own unfinished escape or marker, and only stdout ends
  a command (the shell's own stderr never does). Stop sends SIGINT to the shell's process
  group (`STOP_SH`; the shell traps it and lives on); a second Stop 2 s
  or more after it (`STOP_KILL_MS`) sends SIGKILL to the other
  processes of the shell's session (`pgrep -s`: the guest's toybox
  `pgrep -g` matches nothing), and a third 2 s or more after the KILL ends the shell
  ("Stop ended the shell.", then New shell): a command whose marker
  never comes (`exec >/dev/null`, a process in a session of its own)
  cannot hold the console. Once the command ends, a Stop still on its way is aborted
  (it does not reach the next command), and "Stopped." shows only for a
  status above 128. The end before a snapshot: every save (Save my phone,
  Download, the room line's copy, Share, Advanced's Save snapshot)
  awaits `GpuSaveContext.beforeSnapshot` after its look check and
  before the quiet (the save's facts: `shellMs`); the page's `term.end()` closes
  the connection (kwtty hangs the session up), then runs `END_SH` as
  root: it waits up to 1 s for the shell, then kills every process left
  in its session (each pid `pgrep -s` lists: the guest's toybox `pkill
  -s` with no pattern kills nothing), within `END_MS` (3 s) whatever the
  guest does (`term`'s `endMs` says how long). A save refused before it
  (a blocker, the replace question's No, the look) leaves the shell
  running. Advanced's Save snapshot, which does not set the store's
  `saving`, ends the shell with Off's note and, in the same task, takes
  the terminal's machine away (`machineEnded`, while `END_SH` runs), so
  neither the tab nor New shell starts one from its hook on; a refused
  one gives it back (`ready`). A shell that exits on its own gets `END_SH` too before its end
  shows (a `cmd &`, then `exit`, leaves no job into a later save), and a
  save meanwhile waits for it. A session that ended with no `END_SH`
  that answered (its connection lost, a failure after its spawn, an
  `END_SH` past `END_MS`) is kept, and the next `term.end()` sweeps it:
  `END_SH` for its pid beside that end's own, within `END_MS`, once
  one answers (a new machine drops the old one's). Off and Stop end the session with the
  machine (`machineEnded`: no `END_SH`, no wait), as the machine's own
  end does; no spawn is detachable and nothing attaches, so a restore
  (Continue, Load, a received phone), Restart or a reload starts with
  none. The lazy chunk: `@wterm/dom` and its CSS are imported by
  `src/android-wterm.ts` alone, which `src/android.ts` loads with
  `import()` on the first wide open (the session's sink), so the landing
  and a stacked page load no wterm byte; the page never imports
  `wterms.ts`, `termtabs.ts`, `keys.ts`, `ui.ts` or `kw.ts` (they pull in
  the desktop). Never recorded: what is typed and printed stays in the
  terminal (wterm's screen, the console's lines in the store): it is in
  no status line (`term`: `opening`, `open: pid N`, `ended: <why>`,
  `failed: <why>`, and `unavailable: <why>` on a visit that cannot run,
  only once the terminal was opened: a visit that never opens it has
  no `term` line), log line, toast, report,
  `facts` or `window.android` entry (`term` holds the sessions' shape,
  times, end, whether Android's environment came and `endMs`). The
  promise is narrow: the shell, its processes, its history and its
  screen are not saved; a save or share keeps the phone's memory as it
  is, like everything typed into any app (bytes the kernel already
  freed, its tty and vsock buffers or zram, can hold some). It covers
  what is typed and printed, not a command's effects: the files a
  command writes, Android's logcat lines and the kernel's messages it
  causes are the phone's, saved and shared as any app's.
- **Toasts and sheets**: events show as a toast (`#toast`, `toastFor()`,
  in the status lines' words without their times: for example "Installed
  and opened: <package>", each stage of a Save, "Saving: compressing the
  snapshot: N of M MiB", Sync disk's result, or that a Save's files are
  in the downloads): a Save's stage shows until the next toast; the end
  of an APK install or of a Save, a Save's refusal and the per-CPU
  memory failure stay 15 s, or until a press on the phone; others go
  after 6 s. Once the session ends (a Save, Off, Stop or a failure),
  Back, Home, Apps, Install APK, Terminal, Files, Debug and AI dim, and
  Sync disk and Stop in Advanced. The screen then holds Turn on
  (`TurnOn.tsx`) with Restart's note, over the last picture: not while an
  error notice is set, and not on a phone the AI opened, which shows why it
  ended. Turn on, there or on the power key (`turnOn`), is Restart
  Android's yes with no question (`reloadWith("restart")`), so a save or a
  share that sends still holds it. About (`#about`) is a sheet for visitors
  (how to use the
  phone, the six apps and microG with their licences and F-Droid pages, APKs,
  what it needs), with no URL options or numbers; Details (`#details`)
  holds what runs, the status lines, "For developers" (closed at first:
  the URL options, Save and restore with the sets' formats, the CPUs,
  the measurements and the memory, as below) and the console's log
  (`#log`, which stays mounted while the sheet is closed); a sheet that
  closes gives the focus back to the button that opened it, else to the
  rail's Settings, in the phone layout the tab bar's More
  (`sheet-focus.ts`). What's new (`#whatsnew`) is a sheet of `WHATS_NEW`
  (`src/wasmdroid-text.ts`, newest first: each release adds its entry on
  top, with the day as ISO and its version; a card per release, the
  newest marked NEW, and the days without a version in Earlier, closed).
  While there is news the mascot peeks out of the brand row's What's new
  with the newest version in a bubble
  (`NewsSign.tsx`; the store's `news`, set at the start of `main()`)
  until this browser has opened the sheet since the newest entry:
  localStorage `wasmdroid.news-seen` holds that entry's date
  (`src/wasmdroid-news.ts`; a refused read shows no sign, a stored value
  that is not a date counts as unread), and the button's name says
  "What's new: new version v13.1" while it shows. The sign rises once and
  winks every 7 s; with reduced motion it is still. Before React draws the
  page, `#root` holds a loading line; a failure before that (a script or
  a module it imports that does not load, a first render that throws,
  nothing drawn within 15 s) puts why there, with Reload: the page is
  never blank. Below 640 px About, What's new and Details are sheets along
  the bottom edge.
- **The theme** (`src/android-theme.ts`): unkernel.dev's, from
  localStorage `kw.theme` ("auto", "dark" or "light", read and written
  in try/catch), the main page's key, so on one origin a choice made on
  either page holds on both (a `storage` event from another tab too).
  Auto follows `prefers-color-scheme`. `android.html`'s script applies it
  before the first paint (`data-theme` and the `theme-color`,
  `color-scheme` and Apple status bar metas, as `applyTheme()` does);
  Settings' Theme changes it. Android's night mode and the snapshot a
  set restores follow the theme the page shows (Night mode and A
  snapshot set, below); `?dark=1` or `?dark=0` wins for Android and the
  snapshot, and the page keeps its own theme. The workbench's tokens
  (`bench.css`, per theme) keep every text colour at 4.5:1 or more on every
  background of both themes (`--dim` a step further from the backgrounds
  than the design's, darker on light and lighter on dark, and light's
  `--ok-text` darker, for it); `--faint` colours no words to read: only
  icons, the LED that is off, the dot between the check words and the name
  of a command that cannot run now (its reason beside it in `--dim`).
  White words sit on a fill made for them (`--err-fill` under the crash counts, `--ai-fill`
  under "AI driving"), and a tinted line's tint is mixed into the paper
  (Settings' amber line, Phones' "This tab" chip), so they keep 4.5:1 too
  (`web/test/bench-style.test.ts`). `android.css` writes a text colour by
  value only in a rule that paints its fill too, or on a part whose fill
  is known (the files portal's label, card and HUD, and the words of a
  phone the AI opened that ended), at 4.5:1 there; Settings' Delete
  everything question is the panel's muted words, from its left.
  Every keyboard focus ring in `#android` is its theme's ink (`#android
  :focus-visible`, the fields' border and ring too), as the AI strip's
  are, so blue means only that the AI acts (the save and share cards'
  links and the drawer toast's icon are the ink too). Over the phone's
  picture and on Full screen's black a ring is the ink between two bands
  of the paper, so it reads on any colour: everything in Full screen and
  the HUD's button on the screen, and the screen's own (`#fb`) drawn
  inside its edge, which clips what is outside; outside `#android` the site
  keeps style.css's accent ring (`web/test/agent-badge.test.ts`).
- **No pills**: every control on the page is unkernel's `.btn` / `.btn-sm`
  (a rounded rectangle, 8 px or 6 px corners, a quiet tint, a hairline edge;
  `.btn-primary` for the one main action, a danger style for Off) or a
  segmented control with 8 px corners. No other control has round ends
  (`border-radius: 999px`, `rounded-full`, or a radius of half its height or
  more) than the keys of the key pill under the phone. Only those keys and
  their pill, status dots and lights and the count badges are round;
  popovers (14 px corners), bottom sheets (16 px top corners) and cards are
  panels, not controls.
- **Page-stage decisions** (2026-12-09: page-stage redesign): the save cards
  (Save my phone and Download), Continue (Phones' Recent `#welcome`,
  `#continue-saved`), Load from file (in the Phones panel) and the two cue cards are the save
  feature's (android.ts, SaveCards.tsx, wasmdroid-file.ts); the
  Auto/Dark/Light radio group is Settings' Theme; Restart
  `#restart` is one of This phone's links, under its card.
- **What the tools read**: `window.android` (`state`, the status lines;
  `marks`, `facts`, `taps`, `apk`, `files`, `term`, the terminal's sessions with no
  typed or printed text, `error`) and `globalThis.vm`; `#fb`, a
  2D canvas of the screen size (480x854, 720x1280, 1080x1920 or 1440x2560), focusable, the first canvas on the page, with no
  border or padding of its own; `#left`; `#log`, one element whose text
  holds the console's last lines, there before `DOMContentLoaded`;
  `#cpus`, a native select (its options, value, `disabled` and its
  `change` event), filled before the snapshot is decoded; `#save`,
  `#row-back`, `#row-apk`, `#apkfile`, `#fresh` and `#saved`; the files
  portal's `#files-portal` (while files move), Files' `#files-add`, `#row-files` and
  `#filesinput`;
  `#row-home`, shown in both layouts while the phone runs (the restore
  check clicks it). Save sits under Advanced in the Phones panel: in both
  layouts a tool opens Phones (`#rail-phones`, when `#phones-panel` is not
  `data-on`), then `#advanced` when its `aria-expanded` is false, before it
  clicks `#save`.
  The CPU question is the dialog `#cpu-ask` (below), never `confirm()`.
- **What it runs** (`androidSource()` in `web/scripts/kernel.ts`,
  `virtual:unkernel-android`): the variant's bundle `KW_ANDROID_KERNEL`
  (default `vendor/build-android/bundle/unkernel.wasm`), the image
  `KW_ANDROID_DISTRO` (default `vendor/build/android-17/android.erofs`, its
  id from `android.id` beside it) and the page's GL renderer, which must
  be local files (`KW_GL=<dir>`, or `vendor/build/gl-wasm/` with a local
  kernel): the page compares the renderer by SHA-256, and a release's
  renderer on the mirror comes without them. Without one of the three
  the page has no Android and says why, as does the dev server's or the
  build's log line `android page:`. Neither file is the main page's or
  goes into a build's output (the image is almost 900 MB): the dev server
  serves them itself, `/_android/unkernel.wasm` and
  `/distros/android.erofs` (`serveAndroid()`, revalidated as a local
  image is), and a build takes only what the page checks of them (their
  sizes and SHA-256s, the kernel's build id, the image id) and the URLs
  a deployment serves them at, `KW_ANDROID_KERNEL_URL` and
  `KW_ANDROID_DISTRO_URL` (absolute, or relative to the page; the image
  with Range requests, one strong ETag and CORP, as `/distros/` files
  have). A build without both has no Android.
- **Android 15 and 16** (`src/android-versions.ts`: each version's
  LineageOS, its browser names and its site paths; 17 keeps v9's) are
  served beside 17 by their images alone, with 17's kernel and renderer
  (`AndroidPage.versions`; `servedFor`, `servedVersions` in
  `src/android-manifest.ts`). A build takes `KW_ANDROID_DISTRO_15` and
  `KW_ANDROID_DISTRO_16` with `KW_ANDROID_DISTRO_URL_15` and
  `KW_ANDROID_DISTRO_URL_16` (`versionFiles()`, `androidVersions()`;
  a file without its URL, a URL without its file, or a file that is not
  there fails the build). The dev server also serves the local build's,
  `vendor/build/android-<v>/android.erofs` when it is there (never in a
  build), at `/distros/android-15.erofs` and `/distros/android-16.erofs`.
- **A remapped image** (`servedImage()` in `web/scripts/kernel.ts`): with
  `<image>.remap.json` (`{ chunkSize, served, front, apps, imageSha256 }`,
  `guest/tools/image-remap.py`) beside the served file, the front is
  `[0, front)` of that file, the pieces start there and the json's map
  goes to the page as `Served.distro.remap`; the page passes it to the
  disk (`HttpDiskSpec.remap`). The build refuses a map that
  `checkChunkMap` rejects for the file's size, a `chunkSize` other than
  the page's 256 KiB (`REMAP_CHUNK_BYTES`, HttpBase's chunk), a `front`
  that is not whole chunks (at least one, at most the file), and a json
  without `imageSha256` or whose `imageSha256` is not what the file read
  through the map gives. Without the json, `imageParts()` as before; only a
  json that does not exist means no map, one that cannot be read or
  parsed fails the build (a remapped file read as the image is a corrupt
  phone).
  `Served.distro.sha256` is the sha256 of the served file (its front's and
  pieces' files are its bytes); `Served.distro.imageSha256` is the image's
  the guest sees (the json's; without a remap, `sha256`). A save records
  `imageSha256` as the manifest's `distro.sha256`, and `planOf()` and the
  restore's disk check (the distro spec's `sha256`, the snapshot's stamp)
  match a snapshot to it, so a snapshot restores on any chunk order of its
  image. The image id still comes from `android.id`.
  `KW_SITE_TRACE=1` builds a trace page (`Served.distro.trace`): no front,
  no pieces, no map and no read-ahead (`readAhead: false`), for clean read
  traces; the build log's first android line names the mode. It refuses
  an image with a `.remap.json` beside it: a trace records the chunks it
  reads as the guest's, so it traces the image itself.
- **A visit** (`startOf()`): without WebGL2 nothing starts and the page
  says so (`WEBGL2_TEXT` names the browser's graphics acceleration setting); a page that serves no Android says why; `?restore=URL`
  restores; else LineageOS boots fresh: the visit's CPU count (CPUs,
  below; 4 by default), 2048 MiB by default, worker mode, a GPU snapshot session
  (`?snapshots=0`: none, and no Save), a new data
  disk (the IndexedDB store `kwdisk:android-gpu1`, reset by each fresh
  boot; the Web Lock `kwdisk:android` keeps it to one tab), the image
  read lazily over HTTP with no prefetch (it has no distro header), and
  LineageOS's command line. The status line `home screen` is the image's
  `unkwatch: home screen` line.
- **Input**: LineageOS boots with `kwinput.touch=1`, so kwinput's tablet
  is Android's touchscreen (kernel/devices.md, kwinput), and the
  screen's Pointer Events are one finger (`TouchScreen`, by
  `touchActions()`): a press, a drag and a release of the mouse's main
  button, a finger or a pen. The pointer is captured during a press; a
  cancel, a lost capture, the window's blur or a hidden tab lifts the
  finger. A right click is Back, a wheel step a short swipe at the
  pointer (`wheelSwipe()`; a press during it is a finger of its own, and
  steps during a held press are dropped at its release), Ctrl and the
  wheel or a trackpad's pinch stay the browser's zoom, and keys go to
  Android while the screen has focus. Android's Caps Lock follows the
  computer's lock state, not the Caps Lock key (`keyEvents()`): Chrome on
  macOS sends a keydown when Caps Lock turns on and a keyup when it turns
  off, while Android toggles on each press, so the page sends one press
  and release of Caps Lock when the two states differ at a key event.
  A Meta press (⌘, the Windows key) waits in `ScreenKeys` for the next key
  but Ctrl, Shift and Alt that goes to Android and goes down just before
  it, so ⌘C and ⌘⇧C stay chords; released with none, it is one tap, or
  nothing after a page key (⌘S, ⌘K, ⌘/: Android takes a lone Meta tap for
  All apps) or a Ctrl, Shift or Alt in its hold; the screen's blur lets a
  waiting Meta go unsent. A page key's press lets go of every key Android
  has down (Shift, Ctrl, Alt, a Meta that went with a key, which waits
  again), so ⌘⇧S or Ctrl+S never starts a Save with a key held in
  Android; while a Save runs only releases go, never a Meta's press. No
  pointer lock. The page is
  touchable once the touchscreen is open. A Save ends a wheel swipe and
  refuses while a finger is down (the snapshot would keep it, and its
  release would reach the restored Android as a tap); while it runs, no
  press, right click, wheel step, key or Back and Home button reaches
  Android.
- **Network**: Wisp, the SDK's NetStack in the worker, without the
  main page's `fetch()` routes. The relay is decided once at load
  (`wasmdroid-relay.ts` `relayFor()`): `?wisp=0` none; a local build
  its own relay (`KW_WISP`, `?wisp=` by today's rule) and never a typed
  one; else the person's private relay, chosen under Internet (Your
  relay's Use my relay, or Your server's address; localStorage
  `wasmdroid.relay`, read with `readRelay()`;
  wasmdroid's where storage throws), as the only server: a `?wisp=`
  that names any server is not used then (the status line `relay`
  says so), except a link whose servers are all on this computer (the
  relay script's printed link), which is the relay for that visit and
  is not saved; else `?wisp=URL[,URL...]` from the page's own host or a
  loopback host (any host on a test or dev build: `wispServersFor()`),
  else the build's `KW_WISP` servers (a link that names the page's own
  host is wasmdroid's relay, whatever else it names). No fallback: a typed relay that
  does not answer leaves the phone without internet until the person
  chooses again and Android restarts. A typed relay's address shows
  only in the page's UI: `log()` and `status()` pass every line through
  `hideRelay()` (the SDK's `[net] wisp connected: <url>` and a
  WebSocket error's message too; the whole address with its path and
  query, and a bare name that is a word of the label or the page's own
  host only after ws:// or wss://), the status line `network` names it
  by `relayLabel()` ("your private relay on this computer", "... on a
  server"), `facts.relay` (every relay) and a typed relay's
  `facts.wisp` hold `relayFact()` (kind, loopback, typed; `facts.wisp`
  with the handshake time), `window.android.error` is hidden too, and
  a report's `what` is hidden and its `relay` line is `relayReport()`
  ("own (a server)", ...). A link's relay and ours keep their address in those
  lines and `facts.wisp.url`. The store holds the relay in use, the
  stored choice and what `relayFor()` took besides it (`uiRelay()`;
  `uiRelayStored()` for another tab's choice, `uiRelayChosen()` for one
  made on the page, which takes `?wisp=` off the address;
  `relayPending()`: what the Internet group shows is not the relay in
  use, so it applies when Android restarts; `relayUseOf()`).
- **Night mode** (`nightOf()`, `nightToSet()`, `setNight()`,
  `NightMode`): `?dark=1` or `?dark=0`, else the theme the page shows
  (`watchTheme()`: unkernel.dev's `kw.theme`, Settings' Theme, Auto
  following `prefers-color-scheme`; the status line `look` names the
  reason: this computer's mode, the page's Theme, or `?dark=`), set with
  `cmd uimode night yes|no`
  through the exec path once boot completes, after a restore's wake (not
  when the snapshot's manifest names the visitor's look, its `scheme`)
  and whenever the shown theme changes, one command after another in the
  order asked; the image's look follows it. A fresh boot also names the
  visitor's look on the kernel command line (`lineageCmdline()`:
  `androidboot.kw_look`), so Android starts in it (guest.md, The android
  image). A theme change while a Save runs waits for its end. The look
  service's console lines (`lookLine()`: `unkwatch: look <look>`, the
  look in place at its start; `kwlook: <look>`, a switch begun; `kwlook:
  <look> set in N s`, done) give the status line `look applied`, and go
  through `NightMode.seen()`: a switch the service began (its bare
  `kwlook: <look>` line; a first look's lines and a failed switch's are
  no begin) with no command of the page running or asked since is
  Android's own (a theme set inside Android, `cmd uimode night`), so
  once its look is in place the
  page takes it as Android's mode (a Save no longer waits for the look
  of the page's older one). The page sends nothing then; its theme goes
  at its next ask (a theme change or a wake). An ask while such a switch
  runs, or the first ask after one was taken, sends the page's theme
  even if Android seems to have it: the switch's line may show a mode
  read before the page's last command, and a pending switch is leaving
  the mode the page knew. A command for the mode Android has costs one
  exec, not a look switch.
- **The look service's check** (`src/android-look-loop.ts`): from v9
  the image's kwlook (`/usr/lib/kw-android/look.sh`) checks the night
  mode every 20 s itself: its loop sets a USR1 trap first, and its wait
  is 20 s, cut short by USR1 (`LOOP_LINE_20`, `SLEEP_LINE_20`, which
  android-look-loop.test.ts finds in the repo's look.sh). The page
  binds nothing over look.sh and restarts no service (/v7/'s page, which
  bound a 20 s copy over the 2 s loop of v6's image, keeps doing so for
  its saves). After each night mode the page sets (`nightThenWake()`, in
  the night chain), `wakeLookLoop()` sends USR1 to a kwlook whose
  `/proc/PID/status` SigCgt has USR1 (bit 9; `init.svc_debug_pid.kwlook`;
  an older image's 2 s loop traps none and would end on it), and again
  0.3 s later, for a wake that lands between the loop's `$woke` test and
  its `wait`. The page's switch applies at once; one from Android's
  quick settings within about 20 s. A Save whose night mode is not the
  look the service reported wakes it before the refusal
  (`GpuSaveContext.wakeLook`), so the wait is the switch itself.
  Outcomes go to the host log.
  Counting the loops in a guest (`ps` is not used there): each pid of
  `pidof sh` whose `/proc/PID/cmdline` is `/system/bin/sh
  /usr/lib/kw-android/look.sh` and whose PPid is 1 (a forked subshell
  has the same cmdline and the loop's pid as its PPid).
- **The look prefetch** (`src/android-look-prefetch.ts`): a phone's first
  switch to a look reads tens of MiB of the image its snapshot never
  touched, nearly all in look.sh's `wall()`, one or two chunks at a time
  on demand (v9's image: dark 82.5 MiB in 330 chunks past the front of
  the served file, light 52.5 MiB in 210; v6's: 90-110 MiB in 240-300
  ranges). At the live site's ~0.4 s per request that held Save refused
  for about a minute (v6's image, measured 2026-12-11 with a local server
  adding 400 ms a request: the switch's look set in 62 s, `wall()` 52 s).
  A list starts only on a
  real switch: `applyNight()`'s ask that sends a mode other than the one
  the page knew (`asked(a, was)`, `was` = `night.android` before the
  ask: a Theme press, a wake whose visitor's look is not the set's, a
  change held by a Save; a mode not known, a fresh boot's or a manifest's
  with none, starts nothing), or the look service's bare begin line
  `kwlook: dark|light` (`begun()`, `LookSeen.begin`: a theme set inside
  Android; not a fresh boot's `, the first look` lines, not a failed
  switch's). Once per look and machine, that look's ranges go into the
  image disk's chunk cache (`WorkerKernel.fetchRange()`,
  `HttpBase.fetchRange()`: where the guest's reads look before they make
  a request), in the order the guest first read them, both looks sharing
  8 lanes (4 when the page's navigation is HTTP/1.1, `lanesFor()`:
  Chrome's six connections a host keep two for the guest's own reads;
  `facts.lookLanes`). Chunks in the front (the stored pieces), cached or
  on their way are skipped (the range "needed no request"), so a list may
  hold more than a given phone needs at no cost but bytes. A look's
  front list (`LookList.front`: its switch's reads inside the image
  front, `frontBytes`) is spread over its list in proportion
  (`withFront()`): a visit with a set has its front stored before
  Android starts, so the disk answers those ranges with no request; a
  received phone (a share opened with no download) has none, and its
  first switch reads them on demand (v9's image: 83-99 chunks, 20.8-24.8
  MiB; v6's: 85-121 ranges, 32-42 MiB). A look's
  ranges stop at its `set in` line (`placed()`: the rest are not needed,
  and a Save, allowed from that line, waits for none), at the machine's
  end or when another machine runs; a failed range is skipped, and a
  refusal (403, 429) or 16 failures in a row stop the rest (Android reads
  them on demand; twice the lanes, so one dropped connection, which fails
  every range in flight at once, does not). The ranges are data, one file
  per served image (`src/look-ranges/android-<sha prefix>.ts`, listed in
  `src/android-look-ranges.ts`, found by `Served.distro.sha256`; only the
  images the release's page serves are listed; an image without one has
  no prefetch: the build logs it, and the status line says so at a
  switch). They are made by `look-ranges.mjs` (kept with the set-rebuild
  runs, under `sets/`) from serve-local's `READ_LOG` of guest runs and
  each switch's window (press to its `set in` line; `--add
  LOOK:LOG:FROM:TO[:cold]`): the on-demand reads in 256 KiB chunks, merged
  into runs of 4 MiB at most, ordered by first read. The served image's
  name, SHA-256, size and front come from its serve folder (`--serve`);
  `--remap FILE` maps a trace site's guest offsets to served ones through
  the image's chunk map (`served[]`): a trace site serves the image
  unremapped, with no front, no pieces and no read-ahead, so every read
  reaches the server. A `cold` record (such a run, nothing of the image
  stored, no prefetch: the page had no ranges for the image) makes its
  look's list complete and its reads inside the front its front list; a
  record that is not cold adds only its reads past the front, and its
  look's list stays `partial` until a cold record of that look is added
  (the status line and `facts.lookPrefetch` say so). Each look's list
  holds only its own switches' reads. v9's image
  (`android-520b858574f927b5.ts`, one cold record per look on the 1080/4
  set, 2026-12-11; switches of 12.4 s and 11.4 s on a local trace site):
  dark 121 ranges (82.5 MiB) and a front list of 45 (20.8 MiB), light 106
  (52.5 MiB) and 57 (24.8 MiB), both complete. Status line `look
  prefetch` (both looks' states), `facts.lookPrefetch`.
- **The idle phone** (`src/android-idle.ts`): once per wake (a boot's
  completion; a restore's wake: a set's, a Continue, a Load, a received
  phone), `tweak()` runs `wakeTweaks()`: the night mode and
  `setScales()` at once, which for
  `window_animation_scale`, `transition_animation_scale` and
  `animator_duration_scale` runs `settings get global`, then `settings
  put global <name> 0.5` only when the answer is `null`, `1.0` or `1`.
  The page closes no app (a test pins that no android module holds `am
  kill`, `kill -9`, `kill-all` or `wait-for-broadcast-idle`): the apps
  the wake's clock step starts stay cached. On a guest (2026-12-11),
  closing them set off Android's low-memory report (`am_low_memory`,
  `onLowMemory` and a GC every 5 s in every app) and its critical memory
  state at each wake, and freed no browser memory: the tab keeps the
  pages the guest gave back. Save snapshot and Save my phone (a
  Download's and a Share's too) wait for the tweaks to end
  (`waitForTweaks()`, `WakeWait`) before the night chain, the status
  line `save` saying `SAVE_WAITS_WAKE` ("waiting for the phone to finish
  starting") meanwhile. A restore's wait begins before its wake, so a
  Save pressed before the wake's callback waits too; the wake's own end
  without its tweaks, or 60 s, ends it. Each command is an
  `execWithin()` of 10 s; a failure is a host-log line (`the idle phone:
  ...`), never thrown, never retried.
- **Sound**: kwsnd's card, played through the page's Web Audio from the
  first tap, click or key on the page (`?sound=0`: no card).
- **An APK** dropped on the screen or picked with Install APK is
  installed and opened, one at a time and none while a Save runs; it
  lasts until the page is reloaded. The file is told by its content
  (its zip directory, `zip-read.ts`, `android-bundle.ts`), not its
  extension: an .apk goes in as before (`cmd package install -g -S
  SIZE`, the file on its stdin, through the exec path; an .apk the zip
  reader cannot read goes the same way); a bundle (.apks, .xapk,
  .apkm) goes in as one install session (`installSession`:
  `install-create`, one `install-write` per part, its bytes read from
  the zip and inflated on stdin, `install-commit`), with the parts for
  64-bit ARM only (splits for other CPUs are left out and recorded in
  `ApkRun.left`; the base is never taken for one; bundletool's
  `--mode=universal` set, `toc.pb` plus `universal.apk`, installs
  `universal.apk` alone). A file that is no zip and has no bundle name
  is refused as unknown. The page counts the bytes it sends for each part,
  because Android answers Success with the declared size even when
  fewer came; a failure before the commit ends the session with
  `install-abandon`, and one idle limit (`IDLE_MS`, 600 s without a
  chunk or an answer) kills a stuck write. An .xapk's game data (its
  `Android/obb/` files) is copied after the commit (`writeGameData`),
  once `freeBytes` (`df -k /data`, the Available field) has shown room
  for the parts and the data: as root (the guest's tty server runs only
  root), UID first (`cmd package list packages -U PKG`), then through a
  root-only stage (`OBB_STAGE`, /data/local/tmp/wasmdroid-obb, `mkdir -m
  700`): one `dd` per file into the stage, held to the entry's size
  (more bytes stop the stream and fail the install as damaged), `chmod
  660` and `chown UID:1079` on the staged files; the app's folder
  (`mkdir -m 2770` and `chown -h UID:1079` when it is not there; one
  that is a link is refused, an existing one is left as it is, the app
  owns it); then `mv -T` renames each file into it (never following a
  link at the target), so no root call opens or changes a path the app
  can change. Only `Android/obb/PKG/<name>` entries are game data, each
  name once. When the
  package Android installed is not the one manifest.json names, nothing
  is written. A failure removes the stage, the files moved and the folder
  this install made, keeps the app
  installed, and the message names the package (a cleanup call that
  fails is added to it, here and for `install-abandon`); uninstalling the app removes its OBB folder. A file the page cannot use
  (an .aab, a locked or damaged zip, a bundle with no 64-bit ARM part)
  is refused before anything is sent, with the "Will my app work?"
  panel opened. Install APK shows a green fill line of the bytes sent while
  it runs, full while Android installs (each install is a row in the
  Transfers tab), and the
  toast says how it ended ("Installed and opened: <package>"). When the
  data disk's changed blocks (`dataBlocks`, the worker's `overlayBlocks`)
  plus the install's bytes (a plain .apk, or a bundle's parts and game
  data) would pass `DATA_RAW_MAX` (`saveRoomAfter`), the install goes on
  and the status line `apk room` says, once the free-space check passed
  and before the install starts, with both sizes (`saveRoomLost`), that
  the phone can no longer be saved (without "Remove the app to save
  again." when the phone was over already); a refusal or an install that
  fails before it ended removes the line; its toast
  stays, `ApkRun.saveRoom` records the size, and removing the app frees
  the room again (the data disk is mounted with discard, measured).
  The words are in `wasmdroid-text.ts`: the Will my app work? panel's
  lines (`APK_WORKS`: single .apk files, app bundles .apks, .xapk and
  .apkm with only the 64-bit ARM parts installed, microG apps;
  `APK_DOES_NOT`: Aurora's anonymous login, Play Integrity, .aab files,
  several files at once, new Vulkan or GL ES, camera and calls, 32-bit
  apps, a save past `DATA_RAW_MAX`), Install APK's tip
  (`INSTALL_APK_TIP`), and What's new; the picker (`#apkfile`) accepts
  `.apk,.apks,.xapk,.apkm` and the types
  `application/vnd.android.package-archive`, `application/zip` and
  `application/octet-stream`, because a browser may grey out an
  extension it has no type for (pinned in `wasmdroid-text.test.ts`).
- **Files** (`src/files-flow.ts`, the guest side `src/android-files.ts`):
  files go into the phone's Download folder (Add files' picker
  `#filesinput`, a drop), and the Files panel's Get and
  Get as .zip save the phone's files to the computer; the portal
  `#files-portal` beside the phone (`FilesPortal.tsx`) shows only while
  files move, in or out; its label is cyan on the dark stage and on Full
  screen's black, a dark cyan on the light stage. A file drag shows the
  drop targets over the stage (`DropTargets.tsx`, the store's `drop`
  through `uiDrop`) while the
  phone runs, its session goes on and no save runs, in both layouts
  (`dragWatch`: dragenter and dragleave depth, a 1000 ms dragover timer
  as a fallback): "Install the app" and "Add to Download" for one app
  (`.apk`, `.apks`, `.xapk` or `.apkm`; not an `.aab` or a saved phone's
  file), else "Add to Download" alone (`dropTargetsOf`; while dragged the
  browser shows no names, only each item's type, so one file item whose
  type an app may have, an APK's, none or `application/octet-stream`,
  stands for an app: `dragTargets`). The target under the pointer is drawn
  solid, as a primary button; the targets are neutral and hold still. A
  drop goes where its target says (`routeDrop`, `android-drop.ts`):
  Install the app takes the drop's files as Install APK takes a pick (a
  saved phone's file loads), Add to Download sends all of them, app files
  too, and so does a drop on Files' drop area (`#files-drop`), which
  lights no stage target; outside a target the page keeps its default:
  app files to the APK install, a saved phone's file alone to its load,
  the others to the flow (`splitDrop`). A folder is refused
  (`FOLDER_REFUSED`). A file goes in as `File.stream()`, piped and counted,
  never whole in page memory, through a temp name and a rename to a free
  `NAME (1).EXT` in Download, as the user `shell` (uid 2000), never root
  (kwtty finds it in a copy of `/etc/passwd` with its entry added, staged
  in root's `/data/local/kw` and bound over it once per machine); the same
  rule binds the other direction: only regular files, read as that user,
  so no root call opens or changes a path an app can change. Each landed
  file is queued for Android's index (MediaStore `scan_file` as root, with
  the environment of the zygote64 under init): one scan at a time, files
  that waited together in one scan of Download, a failed scan (an error,
  or an answer whose STREAM is null: nothing listed) tried once more, and
  a file it still did not take named in the status line
  `files index` (its toast stays). Until the queue is empty a save of the
  phone (Save my phone, a share's, Save snapshot) is refused
  (`indexing()`, `FILES_INDEXING`), so a saved phone never keeps a file
  the Files app and Gallery do not show; the HUD's tap waits at most
  3 s for it (`OPEN_WAIT_MS`). The Files tree reads the six folders'
  counts and sizes with one command (`listFolders`, `FOLDERS_SH`: it
  prints only sizes, so no file name can change what the page reads) and
  the room (`freeBytes`) when the panel opens, on Refresh, and while it
  shows after files went into the phone (whatever the transfer's end, once
  one landed) or a Get or Get as .zip failed (a Get or a zip that saved,
  or a cancelled zip, reads nothing again); an open folder's files come from one more command
  (`listShared`: up to 3 subfolders deep, no dot files, the newest 500; a
  subfolder find cannot read is left out and logged; the counts follow
  the same rule). Get saves one file, Get as .zip a folder's files as a
  stored zip (the open folder's list when it shows them all, else the
  folder listed first, past the list's 500 up to `ZIP_MAX_ENTRIES`; no
  zip64; at most `SAVE_MAX`, 1 GiB, and fewer than 0xFFFF entries; a
  zip that limit cuts says "the newest N of M files" on the status line
  `files` and in the HUD, in the warning tone): the
  listed sizes are checked first and the read stops once it passes the
  cap (a file that grew since the list), and a path that is no plain
  file now is refused before any read. A file's path is one argument of
  `test` and `cat`, never part of a script. A Save's Blob URL lives until the next Save
  starts. The phone's room is checked first (`freeBytes` less
  `FILES_MARGIN`, 256 MiB), and the data disk's Save limit
  (`saveRoomAfter` over `DATA_RAW_MAX`) sets the status line `files room`
  and lets the files go (its toast stays). The move (`MOVE`: suck, ring,
  beam, close) and the HUD (over the phone for files in, over the stage
  for files out; its tap opens Download) run on the store (`portal`,
  `hud`, `files*`); with `prefers-reduced-motion` they only fade. A click
  on the sending portal cancels (`FILES_CANCEL_HINT`); a file whose last
  byte went before the cancel still lands and is counted. Each transfer is
  a row in the Transfers tab (`startTransfer`): its bytes, or for Get as
  .zip its files counted; that row's Cancel stops the zip before its next
  file, or once the zip is built when it came after the last file's read,
  keeps no zip ("TRANSFER CANCELLED", "NO ZIP SAVED") and frees the
  transfer for the next. One transfer
  runs at a time, in either direction (`transferring()`): it holds back a
  Get, Get as .zip, Save my phone, a share and a change of CPUs, and is
  refused while a Save runs and after the session ended; Files' tree,
  Get, Get as .zip, Add files and Refresh are off then too (`filesOff`). The status line `files`
  carries its progress and end (toasts only for a failure, a Save's
  failure and a refusal); `window.android.files` lists the runs. Files
  that went in stay only if the phone is saved (`FILES_KEEP`, toasted
  once, not over the `files room` toast).
- **Save** (Save snapshot in This phone's Advanced, in Phones; a fresh boot's
  session, from the home screen on, once the
  look service has the look of the night mode the page asked for in
  place: `NightMode.saveWaits()`, which the status line `save` names
  until then; `saveGpuSnapshot()`): `quietForSnapshot()`, then
  `vm.snapshot({ dropCaches: true, commit, hold })`: the commit exports
  the data disk, the hold encodes the snapshot, gzips both, hashes them
  and writes the manifest, then the machine stops. The page downloads
  `home.kwsnap.gz`, `data.kwsparse.gz` and `manifest.json` (format
  `unkernel-android-snapshot 1`: the kernel's banner, the machine's
  CPUs, memory and devices, the look the snapshot holds, `scheme` `dark`
  or `light`: the night mode, read before the quiet with `cmd uimode
  night` (`readScheme()`), and refused unless the look service has
  reported that look in place (`schemeRefusal()`); left out when Android
  answers neither yes nor no; and the size and SHA-256 of each file and
  of the kernel, image (the one the guest saw) and renderer it ran). A
  refused save says why in plain words (`saveRefusalText()`), and the
  machine goes on.
- **A restore** (`?restore=` of a manifest on the page's origin, its
  files beside it, no redirect, fetched within 20 s): `planOf()`
  refuses, before any download, a manifest of another format than
  `unkernel-android-snapshot 1`, one whose machine is no machine (CPUs
  and memory not positive integers), one of another kernel build (the
  `#id` of its banner), image or renderer (`virgl.wasm`, `virgl.mjs`),
  by SHA-256 (the image's the guest sees, `Served.distro.imageSha256`),
  or of another network (the page must have one exactly when
  the snapshot has one), and LineageOS boots fresh with the reason. A
  link to one manifest restores on that manifest's own CPU count, which
  must be 4 or 8 (`plainCpus()`). The link names one snapshot, so its
  count is not capped at this machine's cores. A manifest of another
  count is refused the same way, before any download or kernel start.
  Else the page decodes the snapshot as it downloads
  (`decodeSnapshotStream()`), seeds the data disk and restores on its
  own kernel, image and renderer, with the snapshot's own CPUs and
  memory. After the download, a snapshot whose own CPU count is not its
  manifest's is refused (`snapshotMismatch()`, as for another kernel),
  with no second try. Memory the browser could not allocate, a failed
  download of the snapshot or the data disk (a network failure, a
  server's error), or the SDK's refusal gets one more try (0.5 s after
  the first, when that one started a kernel worker), and a file that is
  not there (an HTTP 4xx) or any other failure boots fresh, the status
  line `snapshot` saying why. A kernel or data disk that fails to
  download stops the snapshot's download. Then `restoreWake()`
  (`android-renew.ts`): for a phone restored from wasmdroid's saved phones
  (a set's: `renewFor`; a visitor's own saved phone, a loaded file and a
  received share keep their IDs) first the ID step, one root command with
  values from `crypto.getRandomValues`: a new legacy `android_id`, a new
  IPv6 stable secret (netd's kept one and eth0's) and microG's
  `device_profile_serial` deleted with microG stopped; it is tried as the
  wake is (3 tries, 2 s apart), prints and logs no value, and
  `facts.renew` holds only whether it ran and its ms. The kernel renews
  the boot_id at the resume (kernel/parking.md). Then `wakeAfterRestore()`: the
  scanout wake (`SCANOUT_WAKE`) and, when the snapshot has a network, its
  renewal (`NETWORK_RENEW`: eth0 down and up, so Android makes a new
  network and validates it at once); then for 5 s the renderer must
  refuse none of Android's commands and a new picture must reach the page
  (`screenCheck()`), else the status line `snapshot` says so with a link
  that boots fresh. Once a restored phone is touchable, the page sends
  Android's wake key on its own keyboard (Linux `KEY_WAKEUP`, which
  Android makes `KEYCODE_WAKEUP`; no command, so nothing on the time to
  touch): a phone saved asleep restores asleep, its screen check still
  passes, and a touch would not wake it. An awake phone ignores the key.
- **A snapshot set** (`restoreManifest()`, `snapshotSetOf()`,
  `pickSnapshot()`): `?restore=` of a manifest `{ "format":
  "unkernel-android-snapshot-set 2", "cpus": { "4": { "dark": URL,
  "light": URL }, "8": { "dark": URL, "light": URL } } }`, which names,
  per CPU count, the manifests of a snapshot saved in Android's dark look
  and of one saved in its light look. It restores the one of the visit's
  CPU count (CPUs, below) and of the visitor's look (the night mode's
  choice; dark when the browser names no scheme). Its keys are "4" and
  "8" only: a set with any other key is refused. Version 1, `{ "format":
  "unkernel-android-snapshot-set 1", "dark": URL, "light": URL }`, still
  reads, as count 4 only. A count without the visitor's look, or whose
  entry for it cannot be fetched (an HTTP error or a network failure, not
  a refusal), restores the other look of the same count, never another
  count's. The look a snapshot holds is its manifest's `scheme`, not the
  set's key: the night mode is set after the wake when that differs from
  the visitor's, or when the manifest names none. Each entry is a
  manifest URL relative to the set, on the page's origin as a
  `?restore=` link is, the two of a count different and none a set; its
  manifest then goes through `planOf()` as any other, so a set of
  another build is refused before any download. The entry's manifest
  must also name the chosen count (`cpusMismatch()`): else the restore
  is refused before any download, the status line `snapshot` naming both
  counts, and LineageOS boots fresh. The set and its entries are plain
  files, served as a manifest is. Every manifest a restore link names,
  the set's or a snapshot's, is fetched within `fetchManifest()`'s 20 s,
  the status line `snapshot` naming it meanwhile; the status line `look`
  names the set's entry once its plan is made, and goes when the page
  boots fresh instead.
- **CPUs** (`cpusChosen()`, `cpusOffered()`, `cpusSelect()`): Android
  runs on 4 or 8 CPUs, 4 by default. `?cpus=N` picks the count; else the
  visitor's last choice (localStorage `kw.android-cpus`, every read and
  write in try/catch: where the browser refuses it, as in a private
  window, there is no stored choice); else 4. A count is offered when it
  is not more than this machine's cores
  (`navigator.hardwareConcurrency`) and, on a restore of a set, the set
  has a snapshot of it. 4 is always offered. A count that is not offered
  gives the nearest offered count below it, and the status line `cpus`
  says why, for example
  `?cpus=16: this page offers at most 8 CPUs, so 8 CPUs`. A restore runs
  on its snapshot's CPU count (the kernel has no CPU hotplug), so each
  count has its own pair of snapshots, one per look. The CPUs selector
  lists the offered counts as soon as they are known: before a fresh
  boot, and once a restore's manifest is read, before its download
  (again for the fresh boot after a failed restore); it is disabled when
  there is only one. A change asks once, in the page's dialog
  (`#cpu-ask`, "Restart Android with N CPUs?"; its text `#cpu-ask-msg`,
  "Android restarts from its home screen with N CPUs.", after a Save
  also that the Save's download links go away with the restart;
  Restart `#cpu-ask-ok`, Cancel `#cpu-ask-cancel` or Esc), and on
  Restart stores N and loads the page's URL with
  `?cpus=N` (`cpusLink()`: `?restore=` and the rest kept as written). A
  change is refused while a Save or an APK install runs, also one that
  started while the question was open (`cpusBusy()`, the status line
  `cpus refused`), and the selector goes back, as it does on a no; after
  a Save ended the session, a change is taken. The page offers at most 8
  CPUs: at 16 CPUs the kernel often cannot find one free block large
  enough for new per-CPU memory, so services fail to start (5 of 5
  boots, 2026-12-04).
- **Measured** (2026-12-04; the pieces, machine and runs of gl.md,
  LineageOS on the android page): a fresh boot's `home screen` line at
  53.0 to 56.8 s (8 boots); a restore touchable in 3.4 to 3.6 s on the
  Mac's GPU and 3.8 to 4.0 s on SwiftShader. Chrome's peak, all its
  processes: 4744 to 4794 MiB in a fresh boot, 5866 to 6696 MiB at a
  restore (6070 to 6784 MiB on SwiftShader) and 8806 to 8859 MiB at a
  Save. The look after a restore of a snapshot set: the visitor's own,
  with no night mode command; a scheme changed after the restore gives
  the other look complete 12.3 to 12.8 s later, and a set whose entry
  for the visitor's look could not be fetched gives it 15.3 s after
  touchable.
- **Measured on 8 CPUs** (2026-12-04, the same pieces, on the same
  18-core M5 Pro Mac, each run started at a 1-minute load of 4 or less).
  Fresh boots, 3 per count, with the guest's network limited to a test
  page and Android's connectivity checks: the `home screen` line at
  44.1 s (43.2 to 46.6), against 54.3 s (54.2 to 56.3) on 4 CPUs; the
  launcher's icons at 46.9 s, against 61.6 s. Cold app starts
  (`am start -W -S`) were 9 to 15 % sooner for Firefox and Calendar, and
  about the same for Settings (5 % sooner to 3 % slower). A heavy web
  page in Firefox loaded 8 % sooner (6213 against 6723 ms; the ranges
  overlap). An app start keeps only 1.3 to 2.6 guest CPUs busy at either
  count, so more CPUs help it little. Restores through the set, on the
  Mac's GPU: touchable in the same time as on 4 CPUs (medians 3572 and
  3536 ms, dark and light, against 3574 and 3598 ms). A tap on Firefox's
  icon had its window over the icon sooner (medians 429 and 403 ms,
  against 511 and 520 ms). The app drawer ran at 56.3 and 57.0 presents
  per moving second (goal 50). Chrome's peak: 4793 to 4895 MiB in a
  fresh boot, 5965 to 6790 MiB at a restore (medians 700 to 800 MiB
  above 4 CPUs' on the same page) and 8706 to 9030 MiB at a Save. The
  8-CPU snapshots hold the thread layout of gl.md (LineageOS on the
  android page) on CPUs 0 to 3, every mask given back to all 8 CPUs. A
  boot on 8 CPUs can still leave SurfaceFlinger's main thread on a CPU
  with RenderEngine or the allocator (seen in 2 boots), so the placement
  is still needed. Each count's pair of snapshots is 611 to 613 MB on
  the server; a visitor downloads one snapshot and its data disk, 304 to
  308 MB.
- **Measured on this layout** (2026-12-05, the same pieces and Mac).
  Both pages were built and served by one static server, without
  compression. There were 5 pairs of restores through the set on
  4 CPUs: the page before this layout, then this one. Each run started
  at a 1-minute load of 4 or less. Touchable came at a median 3581 ms
  (3541 to 3627) against 3544 ms (3500 to 3627). The median pair was
  53 ms later (-86 to 75 ms; later in 4 of 5 pairs). The manifest is
  read at 85 ms (65 to 87) against 45 ms (43 to 49), 16 to 42 ms later
  in every pair. Both pages have all their scripts by 10 ms. About
  10 ms of the gap is React's evaluation and first render, before the
  page's machine runs: DOMContentLoaded comes at 28 to 29 ms against
  18 to 21 ms. About 30 ms more is the machine's start-up before the
  set's fetch, a median 54 ms against 24 ms. It shares the main thread
  with React's first style, layout and paint, and is not profiled yet.
  From the manifest to touchable the pages differ only by run-to-run
  noise. The app drawer ran at a median 54.4 presents per moving second
  against 53.6, and a drag on the home screen at 54.9 against 56.1
  (goal 50). The dev server serves React's development build as
  separate modules, so the gap is larger there: the manifest 65 to
  71 ms later and touchable 128 ms later in the median pair (3 pairs).
  On this layout alone, on the dev server: a restore on 8 CPUs
  touchable in 3.73 s; a change from 4 to 8 CPUs through the dialog
  touchable 4.8 s after the reload; an APK dropped on the screen (Etar)
  opened 7.6 s after the drop; a Save from Settings > Advanced took
  15.3 s with its stages shown, and a Save's files restored from a
  folder under `web/public/`.
- **Known limits**: the memory above; with less of it free a restore can
  fail (the page tries it once more, then boots fresh) or the browser
  can end the tab. A fresh boot's `home screen` line comes before the
  launcher shows its icons, 6.0 to 7.7 s after the line, and a tap before
  them opens nothing (1.0 s after the line Android still showed "Phone
  is starting…"). The visitor's look is complete 1.8 to 3.4 s after the
  line, but SystemUI applies its palette a second time a few seconds
  after its start (guest.md, The android image), and the launcher then
  redraws itself once (5 of 6 fresh boots, from 0.9 s before to 3.3 s
  after the line), before its icons appear: a tap on an icon as soon as
  it appeared, or 0.6 s later, opened its app in 4 of 4 fresh boots (2
  light, 2 dark; page, 2026-12-04). Save is enabled once the look is in
  place, so 3 to 6 s before the icons show: a Save clicked then holds a
  machine that is not at its home screen yet, and its restore is still
  announced as one at its home screen. On 8 CPUs Chrome needs about 700
  to 800 MiB more at a restore (above). A fresh boot on 8 CPUs (no
  snapshot, or after a refused restore) can run out of the kernel's
  per-CPU memory: 1 of 12 fresh 8-CPU boots (2026-12-04) logged
  `percpu: allocation failed`, then fork and unshare failed with "Out of
  memory", and some services and apps did not start (the look service,
  idmap2d, app processes) until a reload. The page then shows the status
  line `kernel` (`percpuStatus()`, once per session): "this boot ran out
  of the kernel's per-CPU memory; reload the page". Every 8-CPU restore
  was clean (12 of 12, 2026-12-04).

### The wasmdroid build

Below, "the circle" is the visit's state before Android runs (the store's
`circle`, its words `circleWords()`), which the start block draws in the
phone's screen (`StartBlock.tsx`).

`src/wasmdroid.ts` holds wasmdroid.dev's rules for the android page. A
visit with no `?restore=` restores its Android version's set of the chosen
screen size at the visit's CPU count (`defaultRestore`, `VERSIONS[v].set`:
17's `/lineage/v12/17/1080/set.json` or `/lineage/v12/17/1440/set.json` at 4 or 8
CPUs, and its 720 and 480 sets with 4; 15's and 16's at 1440, 720 and 480 with 4; a
fresh boot at 15's and 16's 1080, or at a count a size has no set of (the table `VERSIONS[v].saved`
and `.set` per size; `variant` "full" or "lite", the lite phone's own
`liteSet`);
the count comes from `visitCpus` before any fetch: over 17's sets' counts,
and over a fresh boot's for 15 and 16, which their CPUs selector also offers
after their set's restore;
`localStorage` `wasmdroid.res`; a release whose kernel, renderer or image
changes has a folder of its own, so the live site's set stays whole while
the next one is uploaded) on the page's own origin (`?fresh=1`
boots fresh, and the "boot fresh" link of a failed restore, `freshHref`,
is that URL). `main()` goes: the refusal of an iPhone or iPad (`phoneRefused`:
the user agent, or Macintosh with more than one touch point, as iPadOS says;
no request; they do not run it yet), the refusal of an app's built-in browser that is not
cross-origin isolated (`inAppBrowser`: Android WebView's `; wv)` and the
Instagram, X, Facebook, Line, Snapchat and LinkedIn apps; the circle's
`inapp` kind says to open the link in Chrome, with no report), the
browser checks, the tab's phone number and its locks (below; before any Worker request), the human
check (Turnstile, `wasmdroid-flow.ts` `captchaIn`) and `POST /session`
(`wasmdroid-session.ts`), the download into the browser's storage
(`wasmdroid-store.ts`, `downloadItems`: the circle), Start, and the
restore from the stored files (the image's front is read from OPFS, the
rest over HTTP with the cookie). The two refusals' circles have Copy link
(`copyLink`): where the browser has no clipboard or refuses the write,
the link shows as text to copy by hand (`#copy-link-text`). `?start=1`
presses Start by itself. A
dev server (`import.meta.env.DEV`) skips the check and the session and
presses Start by itself unless `?start=0`. The page keeps the cookie's
real end (12 h from the answer of `/session`) and renews when under
30 min remain, checked against the wall clock on focus, `online`, a tab
becoming visible and a 60 s tick (`?renew=SECONDS` shrinks the period for
a check). A 403 on a range the running phone reads asks the page too
(`HttpBaseOptions.onRefused`, the worker's `renew-session` message): the
page renews and the range is asked once more; a 429 there sets the status
line `resting` once. After the restore's screen check the image after its
front comes in as 8 MiB pieces, one at a time, each once the disk has had no
new request for 1 s (10 s at most); each stored piece extends the front, and
the first failure or refusal stops the rest (`facts.visit.pieces`: total,
stored, fetched, stopped; marks `pieces_start`, `pieces_stored`). The build takes the human
check's site key from `KW_TURNSTILE_SITE_KEY` and refuses a production
android build without it, or with Cloudflare's test key unless
`KW_TURNSTILE_TEST=1` (`scripts/turnstile.ts`); a local run
(`KW_WASMDROID_LOCAL=1`) needs no key. The snapshot sets the
page restores (`web/public/lineage/v12/<version>/<size>/set.json`, `sets.json` and the
folders beside them) are untracked: they come from the snapshot sets a release
is saved into, and a checkout without them boots fresh (the set's JSON is a 404).

On a local run, `?memory=2048`, `?memory=3072` or `?memory=4096` chooses the MiB for a new Full
phone, ahead of `KW_WASMDROID_MEMORY_MIB` (the same choices, default 2048). New phone in a new tab
keeps the URL choice. A larger Full phone skips the 2048 MiB set and boots fresh. A restore takes
the snapshot's own size, shown in Phones' Recent row. All three sizes can run side by side. Lite stays at
1536 MiB. Hosted builds reject the build setting and ignore the URL choice.

A build with `KW_WASMDROID_LOCAL` unset or `0` is the live page, `1` is a local run, and any other value (including an empty one) stops the build. A build with `KW_WASMDROID_LOCAL=1` is a local run (`LOCAL_RUN`, `scripts/local-build.ts`): the person's own computer runs the relay, so the phone's internet goes through their own connection. A malformed `KW_WISP` entry stops the build with the `KW_WISP` message. The Will my app work? list (`apkDoesNot(LOCAL_RUN)`) leaves out Aurora's anonymous login on a local run, where it works; the live list is unchanged. The build fails unless `KW_WISP` names only relays on this computer (one leading `/`, or `ws://` on a loopback host, `isLoopbackHost`) and fails with `KW_WASMDROID_TEST=1`. A local run posts `LOCAL_SESSION_TOKEN` (the always-passing test key's token) in place of the human check, and gets no daily-limit hint (`limitHintFor`, `limitHintIn`); `localRelayHost` names the relay's host for the page's words.

The lite phone and each saved phone's memory. The kind a visit of 17 starts (`visitKind`; 15 and 16
always run full) is, in this order: a new tab's (`newTabHref(path, v, { res, variant })`,
`&screen=<res>&lite=1`; `takeNewTab` takes `new` and `screen` out of the address once and leaves
`lite=1`, so Restart runs a lite phone again), `?lite=1` (also beside `?fresh=1`), else the stored
choice `localStorage` `wasmdroid.kind` (`KIND_KEY`: "lite", else full). A continued phone (Continue, the
drawer's Open, a loaded file, a received share, an agent's continue) runs its manifest's kind: the page's
cards and the settings' new-tab link show the running phone's kind (`uiKind`), and the stored kind and
screen stay the person's. On the landing New phone's 17 (`#android-17`, full) and 17 L (`#kind-lite`)
items (`AndroidSwitch.tsx`, `KIND_NOTE_FULL` or `KIND_NOTE_LITE` in its note) store the pick and reload
without `lite`, `cpus` and `restore`
(`pickKind`; `start` and `fresh` stay as written, and where storage refuses a Lite pick reloads with
`lite=1`), not while a save writes or a share runs. A lite phone is 480p and 4 CPUs (`LITE`): under Lite
the Screen switch keeps 480p on and the other sizes off ("Lite always runs at 480p.", `LITE_SCREEN_NOTE`;
a press on one changes nothing), and the CPUs selector offers 4 alone, shown disabled (`kindCpus`, also
for a continued lite phone). It has 1536 MiB, and a fresh boot's `lineageCmdline(night, dpi, true)`
ends with `androidboot.kw_lite=1` (a full phone's line has no such word). The page runs the pairs of
`PHONE_KINDS` (full 2048, also 3072 and 4096 locally, lite 1536; `runsHere`, `memoryRefusal`), a lite file, share or continue only
of Android 17 at 480p on 4 CPUs (`liteRefusal`), and a plain `?restore=` only of the visit's kind's
memory (else it boots fresh). The manifests of Save my phone and of Advanced's Save snapshot name
`variant: "lite"` (absent: full) and their own `memoryMiB`, `saveChoice` matches build, kind and memory
(a releases.json entry's `liteMemoryMiB`, absent on releases without lite phones), phone.json's setup
keeps `memoryMiB` and `variant`, a running phone holds `wasmdroid.mem:<n>:<mib>` beside its CPU lock
(`holdMachine`; `phonesBudget` counts a lite phone's `LITE_PHONE_GB`, a lock without it as full), and
Download status names `kind:` and `memory:` in `[device]`. The drawer's setup line names the phone's
memory (`memoryText`: "2 GB", "1.5 GB"; none for an older setup without it) and a lite phone as "Android 17 Lite",
with a Lite tag beside its name (`.ph-tag`); a phone with no setup (a loaded file's) shows its manifest's
kind and memory. The AI's accept and hand-over cards say "Android 17 Lite" for a lite phone
(`cardAndroid`).

The sets and the store (`src/android-sets.ts`). From v9 a release's sets are
KWPSET1 files listed in its sets index, the version's `VERSIONS[v].sets`
(17's `/lineage/v12/17/sets.json`, 15's and 16's with three sets, `1440-4`, `720-4` and `480-4`;
`parseSets`): per set (`setIdOf(res, cpus, variant)`: `1080-4`, `1080-8`, `1440-4`,
`1440-8`, `720-4`, `480-4` and the lite phone's `480-4-lite`; 480 and 720 have
4 CPUs only, and 15 and 16 have 1440, 720 and 480 at 4)
its manifest, its full file with its page count and its data disk, and the
switch diffs between sets. Every name is plain and under the index's folder
on the page's origin, every file has a size and a SHA-256, and a diff joins
two different full-memory sets of the index (none to or from lite), one diff a pair; anything else is refused
as a manifest is (`NotRestored("manifest")`). Store keys: `full-<id>`,
`data-<id>`, `diff-<from>-<to>`. `planSet` decides what a visit fetches:
the target's full file when the store holds it (no download); else, in a
persistent store only, the smallest listed diff to the target from a full
file the store holds, when the browser's room (`storageRoom`: quota − usage
of `navigator.storage.estimate()`) is at least that base's pages × 4096 (the
rebuilt base in a temporary file, `switchTemp`: `switch-<sha16>.bin`, of the
target's SHA-256) + the diff's bytes + 128 MiB (`SWITCH_ROOM_MARGIN`); else
the target's full file (a memory store, an unknown room or too little room).
A gzip or none manifest (the dev page, the trace site) plans as before
(`plainPlan`: keys `snapshot` and `data`). `visitItems` is the kernel, the
plan's set or diff, its data disk and the image's front. The store keeps every
full file, data disk and diff the release's index names (`setKeep`), not only
this visit's set: a switch back to a set the browser holds downloads nothing,
and a first switch can start from any full file it holds. Files of another
release, and a `switch-*.bin` that is not this visit's, are pruned. The store
also gives a stored file as a Blob (`file`, null unless whole) and removes one
(`remove`). The old-save hold (`wasmdroid-visit.ts` `oldHoldAfter`): a saved
phone of another build or memory holds the store while the releases list is read
(`pending`) and while its update card stands (`update`, choiceOf's answer); a
releases list that could not be read keeps the hold as it was, and a save of
this build or of no kept release ends it. While it holds, the page does not
prune (`pruneKeep` gives null), so Continue on the old release finds its set
still stored instead of downloading it again. Start a new phone and Delete
save end the hold.

The set worker (`src/set-worker.ts`, a module worker; its work in
`src/set-decode.ts`, free of the DOM and OPFS; the page's side
`src/android-set-restore.ts`, `SetRestorer`, started by `spawnSetWorker`).
`rebuild(base, temp, signal)` decodes the held full set a switch diff
starts from (the store's file, a Blob: no lock) into the switch's
temporary file in the store's folder (`fileNameOf(plan.temp)`), through a
FileSystemSyncAccessHandle: one rebuild per file, so a second call gets the
running or finished one; a failed or stopped one is forgotten.
`restore({ set, plan, memoryBytes, signal })` decodes a full set, or a diff
reading its source's pages from that file, into a new memory
(`newSnapshotMemory(memoryBytes, true)`: shared with the worker at every
size), gives it its used chunks (`setUsedChunks`) and returns the snapshot
(`kwpsetSnapshot`). A diff's restore waits for its file's rebuild however
long it runs, or starts one from the store's file of `plan.base`: nothing
has a timer. A failure is a `SetDecodeError`: `data` (a set file refused:
damaged, a diff of another source, a set of another memory size),
`aborted` (the caller's signal; the worker stops between batches) or
`storage` (anything else: the temporary file failed or filled up, a base
the store no longer holds, the worker or the tab's memory failed). The
worker empties and removes the temporary file after a failed rebuild and
after every restore that read it; `drop(temp)` removes it, stopping its
rebuild first. The worker ends once a restore or a drop leaves no job
running, so its zstd decoder's memory does not stay beside the phone.

The page's restore from a release's set (`src/android.ts` `visitFor`,
`setVisitFor`, `restoreSet`). A manifest of encoding `kwpset` (`planOf`
takes gzip, none and kwpset, a kwpset one with its SHA-256, and refuses
any other encoding) is a release's set: the visit reads the sets index once
(`fetchManifest`'s limit), takes its set of the visit's screen size and CPU
count (`setIdOf`), whose manifest URL, full file and data disk must be the
manifest's (else `NotRestored("manifest")`: a fresh boot), and plans it
(`planSet`). A gzip or none manifest plans as before (`plainPlan`, no
sets index). The visit keeps the kernel, the front, the pieces, every file
of the index (`setKeep`) and a diff plan's `switch-*.bin`, and both its
prunes go through `pruneKeep`; `stored` keeps its roles (`kernel`,
`snapshot`, `data`) for the plan's files. A diff plan's rebuild starts with
the plan, beside the download, and the visit is ready only once it has
ended: one that fails `storage` stops the download and plans the full set
(the circle's total grows; the status line `set`: "switch: no room in this
browser for the rebuild (why): downloading the full set"), one that fails
`data` removes the held set first, and a held set the store lost plans the
full set too. A visit that ends without its restore (another screen size, a
share) drops its switch file. At Start the set worker decodes the stored set
(the diff over its rebuilt held set); a set file the store lost makes the
plan the full set, downloaded into the store first. A `SetDecodeError`
`data` at Start (or a switch's `storage`) makes the second try remove the set
files the first read (a diff and its held set; `data` only), drop the
switch file, download the full set and decode it. `facts.set` is `{ id,
kind: "full" | "diff", base?, bytes (the set file's), rebuildMs?, restoreMs,
fallback? (why the full set came instead) }`; the status line `set` shows
each stage (the plan, the rebuild, the decode, a fallback), and the snapshot
set's entry pick (dark or light) is `facts.setEntry`. The old-save hold: a
saved phone of another build found at the load is `found-other`; the
releases list's answer `choice-update`, `choice-gone`, `choice-continue` or
`list-failed` (while the hold is pending); every new phone (Start, Start a
new phone, the update card's Start here, a load that starts one by itself)
`start-new`; Delete save `deleted`. When the hold ends while a visit stands,
the store prunes to that visit's keep at once (a download at Start, and the
pieces, wait for that prune); `facts.oldHold`.

A build with `KW_WASMDROID_TEST=1` is the test site (`TEST_SITE`): `?iphone=1` lets an iPhone or iPad through (`phoneDoor`; without it the test site refuses one before the download, as the live site does) and the
ready circle has a red Boot fresh (`#boot-fresh`, which opens `freshHref`). The tab
says "wasmdroid", About has the credit, the phone's internet (`internetLines`: `INTERNET_TEXT` with `RELAY_TRUST_NOTE`, or the private relay's note), a line that opens the relay guide in Internet (`#about-relay`; its back link goes back to About there; not on a local build),
the source links (the wasmdroid repo and the owner's fork), where LineageOS's source is (`SITE.lineage`), the licences
page (`licenses.md` in the release's folder, `PAGE_BASE`, which the site keeps because the page links it; it also says where the Android image's source is), the Legal page (`SITE.legal`) and the contact. The set and the image come
through a Worker on a free plan
that stops at a daily limit: a failure that names `/lineage/` or
`/files/` gets `DAILY_LIMIT_HINT` (`limitHintFor`, `limitHintIn`) on the
status line `snapshot` and on the "Android did not start" card.

A local run starts its session without the human check: `sessionTokens(LOCAL_RUN, ...)` hands out `LOCAL_SESSION_TOKEN` for the first session and every renewal, and never makes the Turnstile widget (the circle says `checkingText`, "Getting ready…"; the failure paths keep their words). About's internet paragraph is `internetLines(relayUseOf(s))` (a local build's names the relay's host, `localRelayHost`), and Share is not rendered (`#row-share` and `SHARE_ABOUT` only when `!LOCAL_RUN`; android.ts wires the button only then).

Save my phone (`android-gpu.ts` `savePhone`, the buttons `#row-save` and
`#row-download`; only at the home screen, `saveBlocker`): the look Android
is in (`readScheme`), `quietForSnapshot()`, then `vm.snapshot({ inPlace,
commit, hold, dropCaches })`. The commit exports the data disk. The hold
reads the parked kernel's own memory (no copy) and, while the guest
waits: refuses a head over 512 MiB (`HEAD_RAW_MAX`: the GPU's state) or a
data disk whose image is over 1 GiB (`DATA_RAW_MAX`) in plain words;
checks the browser's room (`roomFor`: the last save's size, else a third
of the memory in use, plus 10 %; too little is `NoRoom`, the room line
with Download a copy, and so is storage that fills up or is missing
during the save); begins the save in the other slot (`beginSave`); puts
the head, gzipped from its parts (the GPU blob is not copied), and the
memory's pieces as the pool makes them; and answers "continue". Then,
while the phone runs: the wake (`wakeAfterSnapshot`), the data disk
gzipped and put, and the manifest, checked as a loaded one is, and
committed. Any failure aborts the new save and the old one stays.
The pool (`save-pool.ts`, `save-pool-worker.ts`) runs `poolSize()`
workers, 80 % of `navigator.hardwareConcurrency` rounded down (14 on an
18-core Mac); a worker takes one piece at a time, writes its chunk
records into one 1 MiB buffer it keeps (`pieceSlices`), passes each
slice to a `CompressionStream`, and hands the page the gzip bytes in one
buffer with their SHA-256. A machine that ends during the pause stops the
pool through the hold's signal.
Measured (2026-12-09; M5 Pro with 18 cores, so 14 workers; headless
Chrome 158; a 2 GiB guest on 4 CPUs; saves of 346-355 MB in 64 pieces):
press to saved 2.8-2.9 s, the guest paused 1.9-2.0 s; Chrome's resident
size (all its processes, host side) rose 455-591 MiB during a save, and
1151 MiB during a page's first save, of which about 0.6-0.8 GiB stays in
the renderer process afterwards (not the pool's: its workers end with it).
With a raw buffer per piece (the same Mac, the same day, saves of 442 MB)
it rose 1.5-2.1 GiB.

While a save runs, a file loads or a share is received into the saved
phone (`writesSaved`), Off, Stop, Restart Android, a screen change and
Delete download wait with `SAVE_HOLDS`, a CPU change is refused
(`cpusBusy`), and the browser asks before the tab is closed or reloaded
(`beforeunload`; also while a share sends, below). The tab's phone lock
(Several phones, below) is released only after the machine has ended and
the saved phone is no longer written or sent (`savedIdle`); a tab reads
and writes its saved phone one task at a time (`withSavedLock`).

A saved phone (`saved-phone.ts`) is an OPFS folder, beside `wasmdroid` (so
Delete download never touches it): the pre-v11 phone's `wasmdroid-saved`
(15's and 16's `wasmdroid-saved-15`, `-16`), a v11 phone's
`wasmdroid-phones-<v>/<id>/` (below). Two slots, `a/`
and `b/`, each with `manifest.json`, `head.kwsnap.gz`, `piece-NNN.gz`
(32 MiB of memory each, 512 chunks of 64 KiB: 64 pieces for 2 GiB) and
`data.kwsparse.gz`, and the file `current` (`a` or `b`), written last. A
new save goes into the other slot, so the old one is whole until the
commit. `readSaved` gives no saved phone (null), one this page reads
(`Saved`), or one it cannot read (`Unreadable`: another format, a newer
release's, a pointer that names no slot, a missing manifest or file, damage). The last gets its card
(`#unreadable-card`, Delete save, and on a release's page the link to the
latest), and a save or a loaded file replaces it only after the replace
question, as for another phone's save.

The manifest (`SAVE_FORMAT`, `checkSaveManifest`, for a stored save and a
loaded file alike): the release and build it ran on, its machine (CPUs,
`memoryMiB`, at most 4096, `SAVE_MEMORY_MAX_MIB`: a save of more memory
than the page's is still a save, another release's; the screen at most 8192
pixels a side, a density from 120 to 960 dpi), the look, the GPU facts it was saved
with (`gpuSaved`), the head, the pieces and the data disk with their sizes
and SHA-256s (the data disk's uid, generation, disk size up to 16 GiB and
block count checked against each other and its file's size), and the sum
of their sizes (at most 4 GiB).

A `.wasmdroid` file (`wasmdroid-file.ts`; Download, and the room line's
Download a copy) is `WASMDROID SAVE 1\n`, the manifest's length (a u32,
little-endian, at most 1 MiB), the manifest as JSON with an `offset` for
the head, each piece and the data disk, then those files in that order.
It is named `wasmdroid-<release>-<YYYY-MM-DD>.wasmdroid`. Load from file
(before Start, until the visit stops at a circle) reads only its header
and manifest into memory, refuses one of another build or memory (a kept
release's page is linked), one whose machine or GPU this device cannot run, and one
whose parts do not match their SHA-256s, asks before it replaces the
browser's saved phone (`askToReplace`, also a share's rule: no question for
no save or the same save, its phoneId and made), and writes it into the
other slot.

Continue (`continuePhone`, Recent's Continue `#continue-saved` in Phones, or
Start when it reads Continue): the manifest checks, the GPU check against the
save's `gpuSaved` (a failed set check does not stop a save whose own facts
fit), the head gunzipped to exactly its `rawSize`, a memory of the page's
own size refused otherwise (`memoryRefusal`) before it is allocated
(shared, `newSnapshotMemory(bytes, true)`), the pieces unpacked into it on
the pool (each SHA-256 checked), and the data disk gunzipped to exactly
the image its blocks make (`dataRawBytes`), which seeds the data disk. A
stored file that is not its manifest's is refused as the manifest's, and
is not tried a second time.

A share's room client (`src/share-signal.ts`; the Worker's
`/share/<room>?side=send|get`, `ws:` or `wss:` as the page): `roomLink`
is up at the room's first message (`open` for send, `joined` for get,
`rejoined` after a drop), not at the socket's open, because the room
accepts and then closes a refused connect (`SignalRefused`: 4404 gone,
4409 taken, any other code unreachable). It takes the side's token out
of `open` (send) or `joined` (get) before anything else sees the message
and keeps it in its closure only. Each message is checked as the room
sends it and rebuilt from its own fields (`parseRoomMsg`; one that does
not parse is `end broken`; a refusal's reason loses its control
characters and is cut to 300 characters). The link sends `{"t":"ping"}`
every 30 s (`PING_MS`: Cloudflare closes an idle socket, and the room's
auto-response answers without waking it); a ping still without its pong
at the next one closes the socket 4001 (a black-holed path keeps a
socket open), and so does a socket with no first message in 60 s. A
close the page did not ask for (not `close()`, not after an `end`) comes
back with `back=1&token=<the side's token>` after 1, 2, 4, 8 and 16 s
(`BACK_WAITS`, 5 tries): control messages sent meanwhile go after
`rejoined` in their order, `sdp` and `cand` are dropped (a fresh offer
follows); a 4404 or 4409 there ends gone or taken, five failed tries
unreachable. The SDP rules, for an SDP sent and one applied alike:
`sdpWithoutAddresses` drops the `a=candidate` and `a=end-of-candidates`
lines and makes every `c=` line `c=IN IP4 0.0.0.0` and every `m=` port 9
(0 stays 0); `sdpFingerprint` is the SDP's one sha-256 fingerprint, or
null for none, for two values or for any other hash on any line.

A share's transfer (`src/share-wire.ts`) runs over one data channel. Its
text messages (`parseWire`: at most `MANIFEST_MAX` + 1024 characters, each
rebuilt from its own fields) are the sender's `manifest {m}` and `part {i,
size}` and the receiver's `ready {from}`, `at {n}` and `done {}`; a part's
bytes follow its `part` as binary messages of `CHUNK_MAX` (64 KiB, or the
channel's smaller max message size). The sender (`sendParts`) reads each
part through `Blob.stream()`, and while more than `HIGH_WATER` (4 MiB) is
queued it waits for `bufferedamountlow` at `LOW_WATER` (1 MiB); it stops
on its signal or the channel's close. The receiver (`PartReceiver`) takes
one message after another: a part must be the one due and of its
manifest's size, and its bytes no more than that; they go into a streaming
SHA-256 (`src/sha256-stream.ts`: WebCrypto hashes only whole buffers, and
a data disk part may be near 1 GiB) and into a list folded into one Blob
every `FOLD` (16 MiB) bytes, so a part is never held whole in the JS heap.
At its size its SHA-256 is checked (loadFile's words) and only then is it
put. Its refusals are the manifest's (a message that is neither a part
nor its bytes is a plain failure), and the receiver stays refused. A
resume sends `ready {from}` with the first part not yet whole, and a part
begun again starts over. Progress comes from the data path (`sendParts`'
`sent`, the receiver's `bytes`), never from a timer.

Share (`src/share.ts`: `shareSend`, `shareReceive`, `browserEnv`) puts
the two together. The sender makes a new secret and its link (the page's
origin and release path, the secret in `#get=`), opens the room as send
and shows the link for `SHARE_JOIN_MS` (10 minutes, the room's join
window); the receiver's page derives the same room from the link and
joins as get. Both made their certificate first (ECDSA P-256, one for the
whole share; its sha-256 fingerprint read from an offer of a peer that
needs no ICE server). What passes the room, in order: get's `commit` (the
MAC of `commit\n<its fingerprint>`); send's `hello` (its fingerprint and
its MAC), which get checks; get's `hello`, whose MAC send checks and whose
fingerprint must be the committed one; both show the two check words of
the two fingerprints. Then the sender's peer (its data channel `phone`,
ordered) and its offer, and the receiver's answer: each without any
network address (`sdpWithoutAddresses`, also when applied) and with the
MAC of its whole text (an answer's also names the offer it answers, by its
SHA-256, so an answer to an earlier offer that crosses a resume's new one
is dropped, not applied); the side that takes one checks the MAC and that
its one fingerprint, sha-256, is the other's hello's. A failed check sends
`cancel {why: "unverified"}`, and both end unverified with nothing
approved. Send (`approve()`) is the only `approve`: until it, and on the
receiver until `approved`, each side holds its ICE candidates and drops
any the room passes, and the sender holds the checked answer (its peer has
no remote description, so no DTLS with anyone) and applies it at Send. A
data channel that opens or a channel message before Send (on the
receiver: a channel before `approved`) ends the share unverified, nothing
sent. After it the candidates go (`cand`, after the offer
or the answer they belong to), the connection opens (browser to browser,
no relay), and the transfer runs: the manifest (its JSON within
the connection's max message size, else broken), the receiver's checks
(checkSaveManifest, whether this page runs it, `roomFor` with 10 % more:
`receiveNoRoom`; a refusal goes to the sender as `refuse {why}` before any
part), its replace question (No: `cancel`, ended `mine`, nothing written),
`ready {from}`, the parts written as they come, `at {n}` (and the card) at
most every 250 ms and after each part, and after the commit `done` on the
channel and to the room. Both sides tell the room `progress {n}` (each its
bytes moved over every connection, so never down) every `PROGRESS_STEP`
(16 MiB) or, once `PROGRESS_MS` (10 s) passed, at the next chunk; the
receiver also at each `ready`, after each part and at once after its room
link is back. The room keeps a top per side and waits 60 s again when
either rises, so a receiver whose room socket went quiet cannot stall a
moving share. Progress comes only from the data path, so a hidden tab
whose timers the browser throttles goes on. The limits: no channel within
`NO_PATH_MS` (30 s) of Send ends no-path; from the first `ready` on, no
byte for `PAGE_STALL_MS` (60 s, checked against the clock when its timer
fires) ends stalled; the room ends a share not approved within 10
minutes, and any share after 3 hours. Once the last byte is in, the
receiver sends `at {n: total}` and `progress {n, all: true}` and the
sender `progress {all}` when it reads that `at`: the last part's write and
the commit then run with no clock on either page or in the room (the room
still ends it 60 s after the receiver's socket goes), and a resume starts
the clocks again. A sender whose channel is lost in that tail ends stalled
unless a channel opens within `PAGE_STALL_MS` of the first loss (a later
loss or a failed new peer does not restart that wait; an open channel
stops it; a receiver still writing opens one, and its write is not
timed). A receiver whose channel is lost in the tail before it took
every byte gets the stall clock back once its running write ends. A side that ends broken sends `cancel {why: "broken"}`,
so the other side's card says the pages did not agree. Reconnects: the
room link comes back by itself (above); the sender counts the receiver
there from its `joined`, `back` or commit (a `joined` sent while the
sender's socket was down is lost), and after its own `rejoined` or the
receiver's `back` it sends its offer and candidates again until a
channel opens; the receiver answers that same offer with the same answer
and candidates. A connection lost after Send (the channel's close, `failed`,
`disconnected` for 5 s, or `drop()`) gets a new peer with the same
certificate: the sender offers at once when the receiver is there, the
receiver drops what the old channel still held, checks the manifest again
(the same made, phoneId and bytes, else broken) and sends `ready` with the
first part not yet whole (the outcome's `resumes`). A room link lost for
good (gone, taken, unreachable) ends the share with that why unless parts
are moving: they finish, and a later resume ends with it. After its end a
session keeps its room link up for the room's own end, 2 minutes at most,
so a `cancel` or `done` sent while it was down still goes after
`rejoined` (the receiver sends `done` again after one), and a received
share's peer closes only once the channel holds nothing more (its `done`;
2 s at most). The room sends a `refuse` or `cancel` queued for a side
whose socket was down to that side's next `back=1` within 60 s of its
end, then the end. A link works once by the receiving page's rule: it
keeps the room ids (never the secrets) of links it opened in localStorage
`wasmdroid.share-used` for 24 hours (`usedRooms`) and refuses a used one
(`used`: "This link was used already. Ask for a new one.") before the room
hears of it. The room itself keeps nothing: an id no longer in memory
opens a new room, and a deploy or a restart loses the live rooms (both
pages then end gone).

Share's page parts (`src/components/android/ShareCards.tsx`; android.ts
wires their buttons by id, the components give ids and no handlers; Esc
on the running-phone question is its Dialog's Cancel). The
button `#row-share` (`SHARE_LABEL`, `SHARE_TIP`, `ShareIcon`, and its
Beta pill, `SHARE_BETA_LABEL`, in the page's greys) stands beside
Download under Save (`.b-row3`). Before the save card, the
sender's card `#share-card` (store `share`: saving; waiting with the link
in `#share-link`, `#share-copy` and the time left, redrawn each second;
joined, with Cancel; the two words in `.cc-words` with `#share-send`,
disabled until `ready`; sending with its progress (`SHARE_VIA_DIRECT`); sent; ended, with
`#share-download` when `copy` is set); the save card shows nothing while
it is there. `ShareQuestion` (`#share-ask`, danger) asks before the save
and the link; `askShare`/`answerShare`. At the top of the Phones
panel, `ReceiveCard` (`#receive-card`, store `receive`: joining, the
words, receiving, ended; `#receive-cancel` until it ends); the circle's
Start waits while it runs, and `writesSaved()` holds Restart and a reload
(SAVE_HOLDS) for it too. `ReceiveRunningQuestion` (`#receive-running`:
`#receive-download`, `#receive-nosave`, `#receive-cancel-ask`; Esc is
cancel) is `askReceiveRunning`/`answerReceiveRunning`. `shareRuns()` is
true while a share saves, waits, shows words or sends; a share never holds
Off. About has `SHARE_ABOUT` after the internet paragraph. What's new: a
release's share lines go on top of its entry (the same day: first in that
entry), and `RELEASE_CHANGES` gets one line for it. The texts, with
`shareEndText(side, why, note, joined)` for every end, are in
`wasmdroid-text.ts`: an expiry after someone opened the link says Send was
not pressed, and on the sender's side a receiver's "this browser" is
"their browser".

While a share is received, the phone's screen shows the shared phone, not
the circle's own state (`src/shared-circle.ts` `sharedCircle`, words
`sharedCircleWords`): joining and the words are written in Start's
place under `Shared phone`, and receiving draws a green fill line of the
share's bytes. Start, Delete, Download again, Boot fresh, Retry and the report links are not
drawn meanwhile. When the share ends, with its phone or without, the
circle's own state is back (with the phone in: the download's fill line while
the page's own download runs, then the phone starts).

The page's wiring of a share (`src/android.ts`). Share asks first
(`askShare`: No saves nothing), then saves the phone as Save my phone does
(`run("share")`: the same refusals and replace question, and `SHARE_RUNS`
while a share sends; the card's saving state once they have passed). A
save that ends saved is followed by the share as the saved phone's next
task (`withSavedLock`), queued after the save's own, never inside it: it
reads the saved phone (another `made` than the save's ends the card with
`SHARE_SAVED_CHANGED`) and sends it (`shareSend`: the link at
`PAGE_BASE`, so it names the sender's release; the parts read from the
stored files) until the share ends. The tab so keeps the saved-phone
queue, and with it the phone's lock, for the whole share, also when the
machine ends first: Off is never held by a share. A save that does not
end saved takes the card away, its refusal shown as Save's. Someone
opening the link gives the toast `SHARE_JOINED` and opens the Phones
panel; the card's buttons are matched by id (Send, Cancel, Copy
link: `LINK_COPIED`, or the link selected in its field; Download a copy
after no-path; Close). While a share sends, Save and Share are refused,
Delete save and Load from file refuse at once (`SHARE_RUNS`), a change of
CPUs is refused (`cpusBusy`: `SHARE_RUNS`), Restart and a reload wait
(`reloadWith`: `SHARE_HOLDS`), and the browser asks before the tab goes.
There is no relay: a share goes browser to browser only. The room's
`joined` and `rejoined` give both sides one ICE list, Cloudflare's STUN
(`stun:stun.cloudflare.com:3478`, no username or credential; serve-local
gives none, so local pages stay offline), and a pair without a direct
path ends no-path (`NO_PATH`), the sender's card offering Download a copy.

A link opened in a new tab is received after the session (a dev server:
at once), with no download of the set beside it, as one saved-phone
task, the way a file loads: its build (`saveBuildMismatch`) and
`fitsHere` (CPUs, screen, memory, this device's GPU) checked, the replace
question (`askToReplace`), the parts into the other slot (`beginSave`).
While it runs Recent (`#welcome`), the update, gone and unreadable cards and Load
from file wait, Start waits, and nothing presses Start by itself.
`startPhone` (`wasmdroid-start.ts`) awaits the receive's end
(`shareEnd`) before any visit: the phone it wrote is continued at once;
a receive that brings no phone, or a Continue that fails, downloads the
set as a plain visit does. A load with a link runs no GPU check of the
set (the shared phone's own check decides), and the 1440p probe waits
for a visit or the running phone; a link opened during the visit's
download stops it (`ShareCame`). A visit that stands at Start is stopped
by nothing (`settleVisit` clears `current` once it stands): its signal is
its restore's, so a Start after a receive that brings no phone restores
from it, and a screen switch there drops its switch file through its own
stop (`left`). A load that would press Start by itself (`?start=1`,
Restart without a save, a CPU or screen change, a dev server) drops that
press once a link stopped its visit: after a receive that brings no
phone, the visit waits for Start. `kept` stays null, so no Delete
download or Download row, unless the fallback visit runs. The secret
goes once the room answered, or with gone or taken. Received, the phone
is offered (`offerLoaded`, which also presses Continue for a link opened
at Start) and continued once; this side's Cancel or No brings the cards
back with nothing changed; any other end shows its
`shareEndText("get", …)`, and a replace question still open closes with
it.
When another tab runs the phone the receive would replace, the
circle says `RECEIVE_OTHER_TAB`, and its Retry keeps the secret across
the reload (`keepForReload`, right before `location.reload()`). A link
opened in a tab that has the page already comes as a `hashchange`: the
hash is cleared at once; while a file loads or a receive runs it is
refused (the toast `RECEIVE_WAITS`, the new secret dropped); on the
landing the receive starts (after the session); after the phone ended
the page reloads with it; where a phone runs, `askReceiveRunning` asks
first: Download a copy first saves and downloads it, then reloads with
the secret kept (a refused save shows its reason and the question comes
again); Don't save reloads; Cancel drops the link. A link opened by navigation
(another path, so no `hashchange`) is a new load: the browser asks only
while a save or a receive writes the saved phone or a share sends it, and
a phone that only runs ends without a question, as on any navigation.
`facts.share` is one object per share (its side, stage, words, path,
bytes, time, resumes, outcome and why; never its link or secret),
rewritten at each state and at the end; `page.share.drop()` drops its
connection for a check.

Releases (`src/releases.ts`): the page is one release (`RELEASE`, its
`RELEASE_CHANGES`, and `RELEASE_MEMORY_MIB`, the guest memory its phones run:
`GUEST_MEMORY_MIB`), built for its own folder with `KW_BASE=/<id>/`
(Vite's `base`, `__KW_BASE__`: `wasmdroid.ts` `PAGE_BASE`; its asset
URLs are absolute, so the site's `/` is a copy of the latest release's
page) and with `KW_ANDROID_KERNEL_URL=/<id>/_android/unkernel.wasm`. A
build of the android page writes `android-release.json` beside it (the
release, its path, `servedBuild`: the kernel build id, the image the
guest sees, the renderer's SHA-256s, `images`: the image the guest sees
of each version served beside 17, and `memoryMiB`), from which the
deploy's assembly writes the site's `/releases.json` (kept releases, latest
last; an entry without `memoryMiB`, v7's, reads 2048; one without `images`
serves 17 alone; a kept release may gain a version's image, never change
or lose one); the sets stay at
`/lineage/` (v12's under `/lineage/v12/`, which v13, the same phone build, reads too, v11's under `/lineage/v11/`, which `/v11/` keeps reading, the earlier release's under `/lineage/v10/`, which
`/v10/` keeps reading: a phone saved on v10 continues there). A release is one phone build per version (`releaseBuilds`,
`pageBuilds`; a save's version is the one whose build it is,
`versionOfImage`) and one memory, and stays runnable: a
saved phone of another build or memory (`saveChoice`: Phones' Recent and
Load from file compare both, `saveBuildMismatch` then `memoryRefusal`) gets
the update card when a kept release of its build and memory runs it (Continue on it opens that release's page with Next
`continue`, which continues it at once) or the gone card when none does,
and a loaded file of another kept release's build links to that release's
page (`OnRelease`). On an older release's page, a save of the newest one is
named as newer (`newerLine`) rather than as news. Going to another
release's page keeps this page's query and names the version it opens
(`releaseHref`: `android=`). The card waits for
`/releases.json` beside the human check, not before it.

A visit that restores a set checks the GPU before the big download
(`wasmdroid-gpu-check.ts`: `readSavedGpu`, read once for the visit and
kept for a first save's GPU facts, `keptRead`; then `checkGpuAgainst`,
started while the human check runs;
`?fresh=1` and a fresh boot of 15 or 16 skip it): the version's gpu.json
(`savedGpuUrl`: 17's `/lineage/v12/17/gpu.json`; untracked, like the
sets; a 404 or bad JSON skips the check) holds the capsets the snapshots were
saved on, and the check compares them with the renderer of this device. A
device that cannot run them gets the `gpu` circle (`GPU_TEXT`; in Brave,
`isBrave`, `BRAVE_TEXT`: its Shields change the WebGL values, and the fix is
to turn them off for the site) and no download; the result is `facts.gpuCheck` and the status line `gpucheck`. A
visit that cannot run (the `gpu`, `failed`, `captcha-failed` and `unsupported`
circles, the "Android did not start" card) gets two links to a ready report to
`SITE.contact` (`wasmdroid-report.ts` `reportLinks`: `mailto:` and Gmail's
compose page; the page sends nothing of the report). The report's four facts after
`page:` are `secure`, `isolated`, `framed` and `headers`; a page cannot read its own
response headers, so `pageHeaders` asks the page's own URL (origin and path) once with
HEAD (at most 3 s, reused) and says `coop <v|none>, coep <v|none>`, the status unless
2xx, or `unknown (<why>)`. A start that never finished (a tab that
crashed) leaves `localStorage` `wasmdroid.starting`, written at Start and
removed when the phone is touchable or the start fails; the next visit, if the
mark is under 24 h old, shows `lastStoppedText(MOBILE)` (the phone or computer ran out of
memory) with the same links. A `pagehide` listener clears the mark in the tab that holds the start lock (another tab's close never touches it), so a reload or a closed tab
during Start is no stop; a kill or crash fires none. While the landing shows no such notice (and none is pending),
the circle offers Start and the browser is not Brave, `lowMemoryText(navigator.deviceMemory, MOBILE)` warns (`#low-memory`) when the device reports
0 < memory <= 2 GB.

The page keeps in the browser: the OPFS folders `wasmdroid` (the downloaded
files), `wasmdroid-saved` (the pre-v11 saved phone) and `wasmdroid-phones-<v>`
(the saved phones, below), the IndexedDB data disk
`kwdisk:android-gpu1` (a v11 phone's `kwdisk:android-gpu1-<id>`), and the `localStorage` keys `wasmdroid.res`,
`kw.android-cpus`, `kw.theme`, `wasmdroid.news-seen` (the newest What's new date read), `wasmdroid.kind` (the Phone row's
Full or Lite), `wasmdroid.panel-w` and `wasmdroid.bottom-h` (the panels' sizes) and `wasmdroid.starting`. Settings' Delete everything,
Advanced's Delete download, the panel's Restart Android (after its question),
a CPU or screen change and the update card reload or open the page with a one-shot
`sessionStorage` flag, `wasmdroid.next` (`wasmdroid-delete.ts` `takeNext`,
`autoStart`), because a running phone holds its locks and the files;
only a fresh load can take them (Several phones: a removal takes only
what no tab runs). `delete` removes everything the page keeps,
the saved phone too; `delete-download` removes the files, the data disk and the
start mark, and keeps the saved phone and the Theme, CPUs, screen, read news, relay, Android version,
kind of phone and the panels' sizes (`CHOICE_KEYS`; with no saved phone left it clears those keys too). Such a
load skips the GPU check, takes the lock, runs `deleteStored`, shows the
deleted circle and stops before the store and the human check. When another
tab holds the lock or the removal fails, the flag is set again so Retry (a
reload) tries again. `start` starts a new phone at once (as `?start=1` does
without a saved phone); `restart` does the same without a saved phone and
shows Phones' Recent with one; `continue` continues the saved phone at once
(Continue on another release's page).

### Several phones, the Debug panel, adb and the LAN

Several phones (`phone-locks.ts`, `saved-phones.ts`, `tab-phone.ts`, `phones-budget.ts`). Each tab runs one phone and
holds Web Locks for it, all freed when the tab closes or crashes: its phone number `wasmdroid.phone:<n>` (the lowest
free, 0 to 7: at most 8 phones per browser profile, else the circle's `PHONES_FULL`; a reload asks its last number
first, `sessionStorage` `wasmdroid.phone-n`), the saved phone's `wasmdroid.saved:<v>:<id>` (the pre-v11 phone's is
`lockOf(v)`, the old `kwdisk:<name>`), the version's stored files `wasmdroid.store:<v>` (shared by every tab that runs
a phone of it; exclusive for a prune or a removal, and only while `lockOf(v)` is free too) and its CPUs
`wasmdroid.cpus:<n>:<cpus>`. A tab writes only its own phone's disk, folder and save, each under that phone's lock.
A saved phone is the folder `wasmdroid-phones-<v>/<id>/` (the slots and `phone.json` with its name and setup; never
inside a `savedDir`, which the older pages remove whole) and its own data disk, the IndexedDB store
`kwdisk:<name>-<version>-<id>` (`Disk.instance`, js.md; log lines show it as `<instance>`); the id is 16 random hex
digits. The pre-v11 phone (`LEGACY`) keeps `savedDir` and the version's disk, and this page never runs it (it is of v10's
kernel build): its update card offers /v10/, where it continues. Which phone a tab runs (`pickPhone`): the one the drawer opened, else the newest
saved phone of the tab's version that this build can read and no tab runs, else a new one. `claimPhone` takes the
pick's lock, so two tabs that start at once never run one phone. New phone in a new tab and the drawer's Open in a
new tab open another tab, which the first script of `android.html` tells (`sessionStorage` `wasmdroid.open`, the
address's fragment). A restore's data disk is moved onto the tab's phone store (`onStore`, js.md), not the image. The
downloads of two tabs name their temporary files by the tab's number (`openStore`'s `tag`, `switchTemp`). Two or more
running phones that outgrow this computer's cores or memory (their added GB: `PHONE_GB` 3 for a 2 GB Full phone,
4 or 5 for a 3 or 4 GB Full phone, `LITE_PHONE_GB` for a lite one) show a warning.

A phone's name (`phone-names.ts`): made up as `<word>-<word>-<nn>` (`madeUpName`), or the person's, 1 to 40 letters
of any script, digits, spaces, dashes and underscores, unique within a version without regard to case. It is asked at
a save, kept in `phone.json`, and carried in the tab's title, the manifest (`name`, dropped when it is not a short
string), a downloaded file's name and a share. The saved-phones drawer (`phones-drawer.ts`, `PhonesDrawer.tsx`; in
the Phones panel, where Recent's Choose another phone takes the focus) lists every saved phone by version, newest
first: when it was
saved, its setup, apps and size, and where it runs; Open (here, after the question while this tab runs a phone, or in
a new tab on the release that saved it), Rename (written only by the tab that runs the phone, asked over the
BroadcastChannel `wasmdroid.phones`), Download and Delete. The rows follow the other tabs' saves, renames and deletes
over that channel. Delete and Delete download take only what no tab runs.

The LAN between the phones of one browser (`js/core/net-lan.ts`, js.md; `lanAddress`): phone n is `10.0.2.(15 + n)`,
the address DHCP hands it (phone 0 keeps 10.0.2.15), and the tab's Device tab shows it only while the phone is on the
LAN. The kernel worker opens the BroadcastChannel `wasmdroid.lan` itself, so the packets never pass the page. IPv4
only, no IPv6; nothing reaches it from outside the browser, from another browser or from another computer.

The Debug panel (`android-debug.ts`, `android-logcat.ts`, `android-device.ts`, `android-net.ts`, `android-status.ts`,
`DebugPanel.tsx`; a side panel, one at a time with the others; off while no phone runs, the session ended or
a share is received): the panel (the app picker, Device, adb) and the bottom panel's Crashes and Logcat tabs. Crashes:
the crash and `am_anr` readers (`logcat -b crash`, `-b events`, a native crash held until its tombstone lines are in)
make the rows; the ANR reader runs with the phone and, waiting, forks nothing. Logcat: the picked app's lines by its uid
(the picker follows the app under test, the last installed, until another is picked; others from a list), up to 5000
lines kept, with Pause, Clear and a filter; Crashes has Download full log; a reader's replay of old lines is skipped.
adb: below. Device: the screen (presets, "This phone" the running phone's own size, 480p, 720p, 1080p or 1440p: `phoneRes`), language, time zone ("auto" is the page's own),
location (a city) and network speed. Network speed: Fast, 4G, 3G and Slow shape the worker's Wisp backend
(`WorkerKernel.netShape`, `net-shape.ts`: a delay of half the round trip each way and a token bucket, one queue per
connection; the LAN and a tunnel are not shaped), Offline takes eth0 down and the others bring it up with
`NETWORK_RENEW`; the pick is the page's and never saved. The screen, language, zone and location picks are written to
`persist.wasmdroid.*` properties, which a saved phone keeps. No reader runs across a snapshot, no log text reaches
`window.android`, the status lines or the report, and a share viewer has no Debug panel. Download status makes one
`.txt`: the phone's setup, this browser, the app under test, the crashes and its recent log. The page adds no ID, key
or internet address (the tab's LAN address and adb port are the same in every browser); the crashes and the log are as
the phone wrote them, and the file's second line says so.

adb (`android-adb.ts`, `adb-wire.ts`; `AdbPane.tsx`): with Allow adb on, the tab's phone is offered on the person's
own relay (its `/adb/` WebSocket, subprotocol `wasmdroid-adb.1`, frames `[op][phone][conn u32][payload]` with a 1 MiB
credit window per connection); the relay listens on `127.0.0.1:15555 + 2n` for phone n, and each adb client it takes is
piped to adbd's vsock port 5555 in the phone (`service.adb.listen_addrs vsock:5555`, so Developer options never open
TCP). adb therefore works only from the computer that runs the relay. adbd runs while the offer stands; the computer's
name is cut from adb's public key packet, and `adb_keys` is stripped and checked before every snapshot, so no key
name is in a save. The relay's end is in the wasmdroid repo's `relay/` (the relay scripts, below).

## Running and deploying

- `pnpm dev`: Vite on port 8080, all interfaces (`server.host: true` in
  `vite.config.ts`; `pnpm -C web dev --host 127.0.0.1 --port 8090` binds
  and moves it), with the local build once
  `kernel/build.sh all` (or `base` and `distro`) has run, else the newest
  release (The page's kernel and distro images). `pnpm build:web` writes
  `web/.output/` the same way (a build beside the main outputs:
  `KW_KERNEL=<dir>/unkernel.wasm KW_DISTROS=<dir> pnpm build:web`), and
  `pnpm start:web` runs it (port 3000 unless `PORT=`). `pnpm
  typecheck:web` type-checks it.
- On Vercel, Nitro detects the platform and writes `web/.vercel/output`.
  Elsewhere, `NITRO_PRESET=vercel pnpm build:web` produces the same for
  `vercel deploy --prebuilt`. Vercel's build sets `VERCEL`, so it takes
  the newest release: deploy only after a release with this layout
  (unkernel.wasm, distros.json, the images) exists. The images are about
  77 MB of static files (alpine 4.0, debian 72.6 MB).
- A LAN `http://` page is not a secure context: no clipboard API, no
  `deviceMemory`, no Web Locks, and no cross-origin isolation. It still
  works.

## Browser tests (`web/test/`)

Agents run these only when asked. The page is tested by hand with
`pnpm dev` on port 8080, so do not start anything on that port.

`headless.mjs` (`pnpm test:web`: desktop with the JIT compiling and
cross-origin isolation asserted, phone over LAN, nojspi, fetch404, modfail,
lowmem booting to the shell at 128 MiB), `data.mjs` (data disk, overlay root per distro,
safe mode, second tab, export/reset/import) and `net.mjs` (needs the internet), both on
`?distro=alpine` (apk, wget, Alpine's upper layer; `headless.mjs` runs the default image). Shared
code is in `lib.mjs`. They drive Chromium over the DevTools protocol with no
npm dependencies and start the built server (`--dev` starts the Vite dev
server). They use the newest Playwright Chromium in `~/.cache/ms-playwright`
unless `--chrome PATH` or `CHROME=` is given. There is no WebKit test
script.

`open.test.ts`, `autosuspend.test.ts`, `android-manifest.test.ts`,
`android-input.test.ts`, `android-apk.test.ts`,
`android-cpus.test.ts`, `android-theme.test.ts`,
`android-look-loop.test.ts`, `android-idle.test.ts`,
`android-view.test.ts`, `android-ui.test.ts`, `zip-read.test.ts`, `android-bundle.test.ts`, `share-key.test.ts`,
`share-signal.test.ts`, `share-wire.test.ts`, `sha256-stream.test.ts` and `share.test.ts` are no browser tests:
plain unit tests of `src/open.ts`, `src/autosuspend.ts` and the android
page's rules (`src/android-manifest.ts`, the parts of
`src/android-gpu.ts` that need no browser, `src/android-input.ts`,
`src/android-apk.ts`, `src/android-files.ts`, `src/android-drop.ts`, `src/files-flow.ts`, `src/zip-write.ts`,
`src/android-cpus.ts`, `src/android-theme.ts`,
the look service's wake, `src/android-look-loop.ts`, run in a
real shell on a folder of its own with stand-ins for getprop, setprop,
mount and sleep (it binds nothing and restarts nothing), and the 20 s
loop's two lines run as a loop of their own, the idle phone's tweaks, `src/android-idle.ts`, with source
checks of `src/android.ts`'s wake wiring,
`src/android-view.ts` and the store, `src/android-ui.ts`, the zip
reader `src/zip-read.ts`, the bundle reader `src/android-bundle.ts`, and a
share's keys and check words, `src/share-key.ts` and `src/share-words.ts`,
with `android.html`'s first script run in a `node:vm` context, and its room
client and SDP rules, `src/share-signal.ts`, on a fake WebSocket with
node:test's mock timers, its transfer, `src/share-wire.ts` and
`src/sha256-stream.ts`, on a fake data channel pair,
`test/fake-channel.ts`, and its two sessions, `src/share.ts`, on a fake
WebRTC and room, `test/fake-rtc.ts`, which can play the attacker, drop or
black-hole a socket, never connect, or connect before Send without any
candidate; the share texts in
`test/wasmdroid-text.test.ts` with source checks of `src/android.ts`'s share wiring, and the share
question, a receive's hold on the saved phone and a share's hold on a reload in
`test/android-ui.test.ts`): `node --test
web/test/open.test.ts web/test/autosuspend.test.ts
web/test/android-manifest.test.ts web/test/android-input.test.ts
web/test/android-apk.test.ts web/test/android-cpus.test.ts
web/test/android-theme.test.ts web/test/android-view.test.ts
web/test/android-look-loop.test.ts web/test/android-idle.test.ts
web/test/android-ui.test.ts web/test/zip-read.test.ts
web/test/android-bundle.test.ts web/test/share-key.test.ts
web/test/share-signal.test.ts web/test/share-wire.test.ts
web/test/sha256-stream.test.ts web/test/share.test.ts`. The v11 pieces have their own:
`adb-wire`, `android-adb`, `android-debug`, `android-device`, `android-logcat`, `android-net`,
`android-renew`, `android-status`, `phone-locks`, `phone-names`, `phones-budget`,
`phones-drawer`, `saved-phones` and `tab-phone` (each `web/test/<name>.test.ts`; the lock tests run on
`web/test/fake-locks.ts`).

## Engines

- Several CPUs need, besides JSPI in every worker: cross-origin
  isolation, nested dedicated workers (Chrome, Firefox, Safari 15.5+),
  `Atomics.waitAsync` (Chrome 87+, Safari 16.4+; check Firefox) and
  posting a `WebAssembly.Module` and a shared `WebAssembly.Memory` to a
  worker. Only Chromium has run it (Several CPUs).
- JSPI (`WebAssembly.Suspending`/`promising`) is required: Chrome/Edge
  137+, Firefox 153+, Safari 27+ (every iOS browser uses the system
  WebKit). memory64 is not needed, because the page runs the lowered
  kernel; as of 2026-11 no stable Safari has it.
- Playwright WebKit builds (2336 and 2388) behave like iOS; on 2026-11-13
  they and a real iPhone gave the same hashes with the JIT on and with
  `?jit=0`.
- **Safari 27 runs plain-http pages without a JIT** (2026-11-13, Mac and
  iPhone). On a page that is not a secure context (`http://` at a LAN,
  VPN or proxy address) Safari interprets JS and wasm: kwbench's int
  loop runs at 248 MIPS against 3670 in Chrome on the same Mac. At
  `http://localhost:<port>` or over https it has its JIT. Playwright
  WebKit has no such policy, so it cannot reproduce this. When Safari or
  an iPhone is slow, check the origin first. The page does not warn about
  it.
- JavaScriptCore collects freed JIT modules only when prompted (kwemu.md,
  Collecting freed modules). On an iPhone the JIT row of System's Environment
  should show `collected` keeping up with `freed`, uncollected modules in
  the hundreds, and `refused` 0. Not yet measured on a phone.

## The relay scripts (the wasmdroid repo's `relay/`)

The scripts the relay guide's commands run (`relay.sh` for macOS and Linux, `relay.ps1` for Windows) and the
program they run, `wasmdroid-relay`, live in the wasmdroid repo's `relay/`, not in this tree; the site's assembly
puts the scripts at its root (`/relay.sh`, `/relay.ps1`, text/plain) and the programs under `/relay/`
(`wasmdroid-relay-<os>-<arch>`, `.exe` on Windows). Each script fetches this computer's program into
`~/.wasmdroid-relay` when that folder does not hold it with the SHA-256 the script pins, checks it and runs it: no
Python. The program (Go, Wisp v1 as `js/core/net-wisp.ts` speaks it, TCP and UDP) listens on 127.0.0.1 only, port
6001 (`WASMDROID_RELAY_PORT`), takes a WebSocket only with the Origin `https://wasmdroid.dev`
(`WASMDROID_RELAY_ORIGIN` for the test site) and refuses this computer, its networks and the special ranges after the
name lookup. Once it listens it prints `RELAY_SCRIPT_SAYS` (the link
`https://wasmdroid.dev/?wisp=ws://127.0.0.1:6001/`), and "The relay stopped." on Ctrl+C. `RELAY_LOCAL` is that
address; `relay/scripts.test.mjs` there checks the scripts against `RELAY_SCRIPT_SAYS` and `relayCommand` (read from
`web/src/wasmdroid-text.ts`), and `web/test/wasmdroid-relay-script.test.ts` here the link and the commands.
