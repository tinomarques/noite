# noite — working notes

Arc-style frame mod for Vivaldi (custom sidebar + command bar injected into `window.html`). Scope: frameless look, sidebar (pinned, favourites grid), URL in sidebar, Spaces, folders, command bar, split view, auto-archive.

## Arc reference measurements (points, from a 2x capture of Arc 1.175 on macOS 27)

Window 2048×1122. Space colour orange `#fc832f` @ intensity 0.33 → window bg `rgb(197,165,134)`.

- Traffic lights: first centre (19.75, 23.25); spacing 23. Vivaldi preset `mediumPadding` = (20.75, 20.75) (closest; presets only).
- Sidebar: card starts at x=274. Items inset 8 left/right (content 8…266).
- Header row icons (centre y≈23.25): sidebar toggle x 84–102; back 176.5–191; forward ≈ 210–225; reload 245–258.5.
- URL field: x 8–266, y 46–82 (36 tall), fill black 4%, text black 62%, x starts 21.5, ~13pt.
- Favourites: tiles y 90–137 (47 tall), inactive x 8–133, active 141–266 (gap 8), fill black 4.5%, active = near-white `rgb(239,233,228)` + drop shadow (extends ~3.5pt below, 1pt above).
- Folder row: centre y 162.75, chevron x 23–29 (6×10.5), name at x 45, black 45%, semibold ~13pt.
- Divider: y 191.5, 0.5pt hairline, x 18–256, black 15%.
- New Tab row: centre y 220.75, plus 20–31.5 (11.5), text x 45, black 30%.
- Tab row: centre y 262.5, favicon 18–33.5 (16pt), title x 45, colour = palette `title` (`#2e1200`), cap height ≈ 9pt (~13pt font).
- Icons black 57%, disabled black 22%.
- Bottom bar: icon centre 26 from bottom; library/archive icon x 24; space emoji at 69,103,137,171,205 (34 apart, centred); "+" at x 250.
- Card: inset 10 top/right/bottom; corner radius ≈ 6pt.

Arc stores per-space palettes in `~/Library/Application Support/Arc/StorableSidebar.json` (`customInfo.windowTheme.semanticColorPalette`).

## Vivaldi internals (8.3.4191.52)

- `window.html` is just `<body>` + css-mods link; patching it needs macOS App Management permission.
- Tiling: set `vivExtData.tiling = {id, layout:'row'|'column'|'grid', type:'selection', index}` on tabs via `chrome.tabs.update(id,{vivExtData})` → Vivaldi tiles them
  ('row' side by side, 'column' stacked). A layout change only applies under a new tiling id; tiles are `.tiled .tile` with
  `.webpageview[data-id=<tabId>]` and a `webview[tab_id]` (which takes `executeScript`).
- Shortcuts: `vivaldi.tabsPrivate.onKeyboardShortcut(windowId, combo, ...)`; bindings live in pref `vivaldi.actions` (`[{COMMAND_X:{shortcuts:[...]}}]`).
- Omnibox: `vivaldi.omniboxPrivate.startOmnibox({query, preventInlineAutocomplete, clearStateBeforeSearching, fromSearchField, searchEngineGUID:'', focusType:'INTERACTION_DEFAULT', pageClassification:'OTHER'})` → `onOmniboxResultChanged` `{combinedResults:[{category, contents, description, destinationUrl, faviconUrl, ...}], done}`.
- Traffic lights: `vivaldi.windowPrivate.setControlButtonsPosition(windowId, 'hidden'|'lightPadding'|'mediumPadding'|'heavyPadding'|'autohideHeavyPadding'|'native')`.
- Edge hover: `windowPrivate.onMouseCloseToEdge`, `setHotSpot`.
- Vivaldi's React UI lives in main.html (the "core" document) and renders into each window.html; never reload window.html
  (it orphans the window). Reach the core via `chrome.extension.getViews()`. Pref writes (`vivaldi.prefs.set`) only land
  from the core; some `vivaldi.actions` entries have gestures but no `shortcuts`.
- Shortcut combo names order modifiers ctrl, alt, shift, meta (`alt+meta+down`). Synthetic CDP/posted key events never
  reach `onKeyboardShortcut`; only real key presses in the focused window do.
- Pages are compositor surfaces CSS can't clip: Vivaldi fakes rounded page corners with `#webpage-stack::after` (mask
  painted with `--browserBackgroundColor`/`--browserBlurredImage`) plus a `::before` border (`--colorBorder`, `--radius`).
- Pointer events over a page go to the page: the UI document gets no mousemove/mouseleave there and `:hover` goes stale.
- `#browser.isblurred` marks an unfocused window. Tile headers are `.mosaic-tile`; tiles sit in a `.tiled` grid.
- `vivExtData` merges top-level keys on `tabs.update` (clear a key by setting it to `null`; omitting it keeps the old value), is accepted by `tabs.create`, and its changes fire `onUpdated` with
  `changeInfo.vivExtData`. `vivaldi.thumbnails.captureTab(id, {...})` resolves to a JPEG data URL.
- Extensions: `vivaldi.extensionActionUtils.getToolbarExtensions(cb)` lists every extension's action state (`id`, `tabId`
  -1 for defaults or a tab's override, `name`, `enabled`, `badgeIcon` data URL — blank while disabled, so use
  `chrome://extension-icon/<id>/32/1` — `badgeText`, `optionspage`); `onUpdated` streams per-tab changes.
  `executeExtensionAction(id, windowId, cb)` runs it on the active tab and returns `{popupUrl}`; the caller hosts the
  popup in a `<webview>` with `windowId`, `autosize=on`, min/max sizes, `partition=persist:<id>` and
  `vivaldi_view_type=extension_popup`. Pages that fill any size never fire `sizechanged` (Vivaldi falls back to 400×400 on `loadstop`).

## Arc 2025–26 footage findings (macOS, mostly a 2026 1080p30 tour; see the session's arcref3 index)

- Tab-row tooltip: dark, theme-tinted rounded box below-right of the cursor; line 1 the page title (bold), line 2
  "Double-click to rename".
- Unpinned Today tab menu: Copy Link · Share ▸ — Change Icon… · Rename… · Mute · Customize Page… — Open in Split View ·
  Duplicate · Move to ▸ (spaces, ✓ current — New Space…) — Archive Tab · Archive Tabs Below.
- "+" menu: New Space · New Folder — New Easel ⌃⇧E · New Boost — New Split ⌃⇧= · New Tab ⌘T.
- Split pane menu (2024): Move Left · Move Right — Add Right Split · Add Left Split — Separate Tab from Split ·
  Convert to Vertical Split View — Share Split View….
- Library rail: Media · Downloads · Easels · Spaces · Boosts · Archived Tabs.
- Timings: peek in ≈100–133 ms, out ≈67–100 ms (strong ease-out); the 2026 clip waits ≈300 ms at the edge before the
  peek opens; dismissal ≈340 ms when the pointer lingers near the edge, ≈50–85 ms when it shoots far past; ⌘S toggle
  ≈67–83 ms; space switch by click ≈200–267 ms (strip slides ≈130–170 ms, theme cross-fades throughout).

- Command bar actions: The Browser Company's own list is at browserinc.notion.site ("Command Bar (⌘ T) Actions");
  the help centre's shortcut pages are gone (404) since Arc's sunset.

## Arc 2026, from the user's own screenshots (authoritative over older footage)

- Row drag: rows stay put; a ~50% translucent copy of the row follows the pointer; reorder target = a 1.5pt hairline in the
  text colour starting at a hollow ~9pt circle 12pt into the row; dropping on the middle of a tab (or a page half) splits.
- Favourite drag: the tile lifts opaque with its ring and shadow.
- Split view: panes 14pt apart with a small light pill in the gap; no focus ring; with the sidebar hidden each pane has a
  32pt header tinted to its page (focused pane: reload, pinned extensions, site controls, split menu, close).
- Bottom bar: space emoji always greyscale; library glyph is a filled lidded box with sparkles.

## Arc 2026, observed live (user's Arc, look-and-revert only)

- Selected tab menu: Copy Link ⇧⌘C · Share ▸ — Change Icon… · Rename… · Mute · Customize Page… — Add Split View ·
  Duplicate · Move to ▸ — Archive Tab · Archive Tabs Below. Unselected tabs say "Open in Split View" (no shortcut).
- Favourite menu: Copy Link · Share ▸ — ✓ Show Unread Badge — Change Icon… · Rename… · Mute · Customize Page… · Edit
  Pinned Page ▸ — Open in Split View · Duplicate · Move to ▸ — Remove Favorite.
- Space menu (space name row, space icons, empty sidebar area): Change Space Icon… · Rename Space… · Edit Theme Color… ·
  Set Profile ▸ — New Folder · Live Folders ▸ — Share Space… · Export "<name>" into Folder ▸ — Manage Spaces… — Delete Space.
- The space's name row ("› Personal", grey, semibold) heads the pinned tabs, below the favourites.
- Library button hover: a list of recent downloads above the bottom bar.
- Split panes (2024–26 footage): every pane has a header whether the sidebar is shown or hidden; the focused or hovered
  pane adds reload, site controls and the split menu.
- Peek: Arc waits ≈120 ms (±40) with the pointer on the left edge before the sidebar slides in (≈80–100 ms), measured
  from a 60 fps recording of the user's Arc.
- The docked sidebar toggle has no tooltip (none after 4 s of hover); hidden, it reads "Lock sidebar ⌘S".
- Command bar: typing an action's name makes it the top hit ("Copy URL ⇧⌘C" above the "copy url" search row, then
  "Copy URL as Markdown ⌥⇧⌘C"); the input glyph becomes the top hit's icon; no "Search Actions" hint while typing.
  Selected-row tile and key caps are white with dark glyphs, others neutral grey. The Actions view opens with one
  "Extension ‹chip›" row per installed extension.
- Vivaldi names ⌃⇧= / ⌃⇧- `Ctrl+Shift+=` / `Ctrl+Shift+-` in `onKeyboardShortcut`. Its native context menus draw no
  shortcuts on macOS whatever `shortcut`/`showshortcut` say, so Arc's menu key hints can't be shown.

## Not possible in Vivaldi (known parity limits)

- Window buttons: Vivaldi only offers presets on the diagonal (light 17, medium 21, heavy 26; 23pt pitch) and
  Accessibility reports the buttons as not movable, so they can't sit at Arc's (19.75, 23.25). Noite keeps them native
  (medium docked, heavy in the peek) and aligns the rest of the header around them.
- Menu key hints: Vivaldi's native context menus on macOS draw no shortcuts, whatever `shortcut`/`showshortcut` say
  (eleven formats and flag combinations tried), so Arc's ⇧⌘C beside Copy Link can't show. Native menus are kept by
  choice: custom HTML menus would get the hint but lose the native look, overflow past the window and system behaviour.
- Menu entries for Arc features Vivaldi lacks are left out: Share, Change Icon, Customize Page, Show Unread Badge,
  Set Profile, Live Folders, Share Space, Export into Folder, Manage Spaces.
- Command bar suggestions come from Chromium's omnibox (history, bookmarks, search suggest), so Arc's own result ranking
  is only approximated; the action top-hit rule is copied exactly.
- Space swipe is built from wheel events, so its momentum can feel slightly different from Arc's native gesture.
- Pages swallow pointer events, so leaving the UI onto a page is only noticed through catch layers (peek, pane headers).
