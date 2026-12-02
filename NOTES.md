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
- Tiling: set `vivExtData.tiling = {id, layout:'row'|'column'|'grid', type:'selection', index}` on tabs via `chrome.tabs.update(id,{vivExtData})` → Vivaldi tiles them.
- Shortcuts: `vivaldi.tabsPrivate.onKeyboardShortcut(windowId, combo, ...)`; bindings live in pref `vivaldi.actions` (`[{COMMAND_X:{shortcuts:[...]}}]`).
- Omnibox: `vivaldi.omniboxPrivate.startOmnibox({query, preventInlineAutocomplete, clearStateBeforeSearching, fromSearchField, searchEngineGUID:'', focusType:'INTERACTION_DEFAULT', pageClassification:'OTHER'})` → `onOmniboxResultChanged` `{combinedResults:[{category, contents, description, destinationUrl, faviconUrl, ...}], done}`.
- Traffic lights: `vivaldi.windowPrivate.setControlButtonsPosition(windowId, 'hidden'|'lightPadding'|'mediumPadding'|'heavyPadding'|'autohideHeavyPadding'|'native')`.
- Edge hover: `windowPrivate.onMouseCloseToEdge`, `setHotSpot`.
