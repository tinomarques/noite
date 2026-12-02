/** Opens the command bar: 'new' (new tab), 'url' (edit the current URL) or 'split' (pick a page to split with `arg`, on its `side`). */
const openPalette = (mode, arg, side) => setUi({ palette: { mode, arg, side } })
/** Opens a space dialog ('theme', 'rename' or 'icon') for space `sp`. */
const dialog = (kind, sp) => setUi({ dialog: { kind, id: sp.id } })

/**
 * Command bar actions, named as in The Browser Company's own list of Arc's command bar actions (its leading order as in
 * Arc's Actions view): { title, run, keys, icon, ext }. Actions for Arc features this browser lacks (Little Arc, Notes,
 * Easels, Captures, Boosts) are left out.
 */
const commands = () => {
  const t = activeTab(), sp = space(), item = t && S.items[t.meta.item], panes = t?.ext.tiling ? tabs.filter(x => x.ext.tiling?.id === t.ext.tiling.id) : []
  const resetSpace = l => l.forEach(k => S.items[k].children ? resetSpace(S.items[k].children) : (x => x && x.url !== S.items[k].url && chrome.tabs.update(x.id, { url: S.items[k].url }))(liveTab(k)))
  const zoom = f => chrome.tabs.getZoom(t.id).then(z => chrome.tabs.setZoom(t.id, f && z * f))
  return [
    // As in Arc, the installed extensions lead: "Extension" with the extension's chip.
    ...exts().filter(a => a.enabled).map(a => [`Extension ${a.name}`, () => runExt(a.id, document.querySelector('[data-tip="Extensions"]')?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, 40, 0, 0)), null, Icon.puzzle, a]),
    ...(t ? [
      item ? ['Close Tab', () => close(t), '⌘ W', Icon.close] : ['Archive Tab', () => close(t), '⌘ W', Icon.library],
      ['Favorite Tab', () => item ? move(t.meta.item, S.favorites, S.favorites.length) : pin(t, S.favorites), null, Icon.star],
      item ? ['Unpin Tab', () => unpin(t.meta.item), '⌘ D', Icon.pin] : [`Pin to ${sp.name}`, () => pin(t), '⌘ D', Icon.pin],
    ] : []),
    [S.hidden ? 'Show Sidebar' : 'Hide Sidebar', toggleSidebar, '⌘ S', Icon.toggle],
    ...(t ? [
      ['Copy URL', () => copy(t.url), '⇧ ⌘ C', Icon.copy],
      ['Copy URL as Markdown', () => copy(`[${t.title}](${t.url})`), '⌥ ⇧ ⌘ C', Icon.copy],
      t.ext.tiling ? ['Remove Split View', () => unsplit(t), '⌃ ⇧ -', Icon.split] : ['Add Split View', () => openPalette('split', t), '⌃ ⇧ =', Icon.split],
      ...(t.ext.tiling ? [['Expand Current Split', () => panes.forEach(x => setExt(x.id, e => e.tiling = null)), null, Icon.split]] : []),
      ['Duplicate Current Tab', () => newTab(t.url), null, Icon.plus],
      ['Rename Current Tab...', rename(t.meta.item ?? t.id), null, Icon.sparkle],
      ...(item && t.url !== item.url ? [['Reset Tab', () => chrome.tabs.update(t.id, { url: item.url }), null, Icon.restore], ['Replace Pin with Current Page', () => { item.url = t.url; save() }, null, Icon.pin]] : []),
      ...(item ? [] : S.pinned[S.space].filter(k => S.items[k].children).map(k => [`Pin to ${sp.name} / ${S.items[k].title}`, () => pin(t, S.items[k].children), null, Icon.pin])),
      ['Reload Page', () => chrome.tabs.reload(t.id), '⌘ R', Icon.reload],
      ['Go Back in History', () => chrome.tabs.goBack(t.id), '⌘ [', Icon.back],
      ['Go Forward in History', () => chrome.tabs.goForward(t.id), '⌘ ]', Icon.forward],
      ['Zoom In', () => zoom(1.1), '⌘ +', Icon.plus],
      ['Zoom Out', () => zoom(1 / 1.1), '⌘ -', Icon.minus],
      ['Zoom to Actual Size', () => zoom(0), '⌘ 0', Icon.search],
    ] : []),
    ['Clear Today', () => clearToday(S.space), '⇧ ⌘ K', Icon.library],
    ['Reopen Last Closed Tab', () => chrome.sessions.restore(), '⇧ ⌘ T', Icon.restore],
    ['New Folder...', () => addFolder(), '⌥ ⌘ N', Icon.plus],
    ['New Space…', addSpace, null, Icon.plus],
    ['Select Next Space', () => stepSpace(1), '⌥ ⌘ →', Icon.forward],
    ['Select Previous Space', () => stepSpace(-1), '⌥ ⌘ ←', Icon.back],
    ...S.spaces.map((s, i) => [`Focus On ${s.name}`, () => setSpace(s.id), i < 9 ? `⌃ ${i + 1}` : null, s.icon || Icon.globe]),
    ['Reset Space', () => resetSpace(S.pinned[S.space]), null, Icon.restore],
    ...[[12, '12 Hours'], [24, '24 Hours'], [168, '7 Days'], [720, '30 Days']].map(([h, l]) => [`Archive Tabs After ${l}`, () => { S.archiveAfter = h * HOUR; save() }, null, Icon.library]),
    isDark(sp) ? ['Switch to Light Mode', () => { sp.mode = 'light'; save() }, null, Icon.sun] : ['Switch to Dark Mode', () => { sp.mode = 'dark'; save() }, null, Icon.moon],
    ['New Window', () => chrome.windows.create({}), '⌘ N', Icon.plus],
    ['New Incognito Window', () => chrome.windows.create({ incognito: true }), '⇧ ⌘ N', Icon.plus],
    ['Minimize Window', () => chrome.windows.update(WID, { state: 'minimized' }), '⌘ M', Icon.minus],
    ['Close Window', () => chrome.windows.remove(WID), '⇧ ⌘ W', Icon.close],
    ['Add Extension…', () => newTab('https://chromewebstore.google.com/'), null, Icon.puzzle],
    ['Manage Extensions…', () => newTab('chrome://extensions'), null, Icon.puzzle],
  ].map(([title, run, keys, icon, ext]) => ({ title, run, keys, icon, ext, cmd: true }))
}

/** Key-cap badges for a shortcut like '⌘ W': one cap per key, or a single combined cap. */
const Keys = ({ keys, one }) => keys && html`<span class="n-keys">${one ? html`<kbd>${keys}</kbd>` : keys.split(' ').map(k => html`<kbd>${k}</kbd>`)}</span>`

/** Arc's command bar: search/URL entry over Chromium's omnibox, open tabs to switch to, and Actions (Tab). */
function Palette({ mode, arg, side }) {
  const t = activeTab()
  const [q, setQ] = useState(mode === 'url' ? t.url : '')
  const [matches, setMatches] = useState([])
  const [top, setTop] = useState([])
  const [actions, setActions] = useState(false)
  const [sel, setSel] = useState(0)
  const input = useSelect()
  useEffect(() => { chrome.topSites.get().then(setTop) }, [])
  useEffect(() => {
    if (!q.trim()) return setMatches([])
    // Chromium's own autocomplete (history, bookmarks, search suggestions), minus Vivaldi's sponsored direct matches.
    const listener = r => r.inputText === q.trimStart() && setMatches(r.combinedResults.filter(m => m.category !== 'direct-match'))
    vivaldi.omniboxPrivate.onOmniboxResultChanged.addListener(listener)
    vivaldi.omniboxPrivate.startOmnibox({ query: q, preventInlineAutocomplete: true, clearStateBeforeSearching: true, fromSearchField: false, searchEngineGUID: '', focusType: 'INTERACTION_DEFAULT', pageClassification: 'OTHER' })
    return () => vivaldi.omniboxPrivate.onOmniboxResultChanged.removeListener(listener)
  }, [q])

  const lq = q.trim().toLowerCase(), cmds = n => commands().filter(c => c.title.toLowerCase().includes(lq)).slice(0, n)
  // Tabs in another space name it in place of "Switch to Tab".
  const switchRow = x => ({ icon: x.favIconUrl, title: x.title, switchTo: tabSpace(x) && tabSpace(x) !== S.space ? S.spaces.find(s => s.id === tabSpace(x)).name : 'Switch to Tab', tab: x })
  // Tabs to offer: not the current one, nor (when picking a split partner) one already in that split.
  const others = tabs.filter(x => !x.active && !(mode === 'split' && x.ext.tiling && x.ext.tiling.id === arg.ext.tiling?.id))
  const recent = others.slice().sort((a, b) => b.lastAccessed - a.lastAccessed).slice(0, 4).map(switchRow)
  // As in Arc, an action named by the query is the top hit; other matching actions follow the first result.
  const hits = mode === 'new' && lq ? cmds(2) : [], lead = hits[0]?.title.toLowerCase().startsWith(lq) ? hits.splice(0, 1) : []
  const omni = matches.slice(0, 6).map(m => /search/.test(m.category)
    ? { search: true, title: m.contents, url: m.destinationUrl }
    : { icon: m.faviconUrl, title: m.description || m.contents, sub: host(m.destinationUrl), url: m.destinationUrl })
  const rows = actions ? cmds(7)
    : !lq ? [
      ...recent,
      ...top.filter(s => !tabs.some(x => x.url === s.url)).slice(0, 5 - recent.length).map(s => ({ icon: favicon(s.url), title: s.title, sub: host(s.url), url: s.url })),
    ] : [
      ...lead,
      ...(mode !== 'url' ? others.filter(x => `${x.title} ${x.url}`.toLowerCase().includes(lq)).slice(0, 2).map(switchRow) : []),
      ...omni.slice(0, 1), ...hits, ...omni.slice(1),
    ]
  const go = r => {
    setUi({ palette: null })
    if (r.run) return r.run()
    if (mode === 'split') return (r.tab ? Promise.resolve(r.tab) : create(r.url, { space: S.space })).then(n => addSplit(arg, n, side))
    if (r.tab) return activate(r.tab)
    mode === 'url' ? chrome.tabs.update(t.id, { url: r.url }) : newTab(r.url)
  }
  const key = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSel((sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(rows.length, 1)) }
    else if (e.key === 'Enter' && rows[sel]) go(rows[sel])
    else if (e.key === 'Escape') actions ? setActions(false) : setUi({ palette: null })
    else if (e.key === 'Tab' || (e.key === 'Backspace' && !q && actions)) { e.preventDefault(); setActions(!actions); setSel(0) }
  }
  return html`<div class="n-palette">
      <div class="n-pal-input">
        <span class="n-pal-glyph">${actions ? Icon.search : lq && rows[0] ? (rows[0].cmd ? rows[0].icon : rows[0].search ? Icon.search : html`<${Favicon} src=${rows[0].icon}/>`) : mode === 'url' ? html`<${Favicon} src=${t.favIconUrl}/>` : Icon.search}</span>
        ${actions && html`<span class="n-chip">Actions</span>`}
        <input ref=${input} value=${q} placeholder=${actions ? 'Search...' : 'Search or Enter URL...'} spellcheck="false"
          onInput=${e => { setQ(e.target.value); setSel(0) }} onKeyDown=${key}/>
      </div>
      ${rows.length > 0 && html`<div class="n-pal-rows">
        ${rows.map((r, i) => html`<div class=${cls('n-pal-row', i === sel && 'sel')} onMouseMove=${() => i !== sel && setSel(i)} onClick=${() => go(r)}>
          <span class=${cls('n-pal-icon', r.cmd && 'tile')}>${r.search ? Icon.search : r.cmd ? r.icon : html`<${Favicon} src=${r.icon}/>`}</span>
          <span class="n-pal-title">${r.ext ? html`Extension<span class="n-pal-ext"><img src=${r.ext.badgeIcon}/>${r.ext.name}</span>` : r.title}${r.sub && html`<span class="n-pal-sub"> — ${r.sub}</span>`}</span>
          ${r.switchTo && html`<span class="n-pal-switch">${r.switchTo} <kbd>${Icon.arrow}</kbd></span>`}
          <${Keys} keys=${r.keys} one/>
        </div>`)}
      </div>`}
  </div>`
}

/** Modal text prompt (rename a space, change its icon), Arc-style with Cancel / confirm buttons. */
function Prompt({ kind, sp }) {
  const [v, setV] = useState(kind === 'icon' ? sp.icon : sp.name)
  const input = useSelect()
  const done = () => { kind === 'icon' ? sp.icon = [...new Intl.Segmenter().segment(v)][0]?.segment ?? '' : sp.name = v.trim() || sp.name; ui.dialog = null; save() }
  const cancel = () => setUi({ dialog: null })
  return html`<div class="n-prompt">
      <div class="n-prompt-title">${kind === 'icon' ? `Change Icon for “${sp.name}”` : `Rename “${sp.name}”`}</div>
      <input ref=${input} value=${v} placeholder=${kind === 'icon' ? 'Type or pick an emoji (⌃⌘Space)' : 'Space name'}
        onInput=${e => setV(e.target.value)} onKeyDown=${e => e.key === 'Enter' ? done() : e.key === 'Escape' && cancel()}/>
      <div class="n-prompt-btns">
        <button class="n-pbtn" onClick=${cancel}>Cancel <kbd>esc</kbd></button>
        <button class="n-pbtn primary" onClick=${done}>${kind === 'icon' ? 'Save' : 'Rename'} <kbd>↩</kbd></button>
      </div>
  </div>`
}

/** Theme swatch pages (the arrows cycle them). */
const SWATCHES = [
  ['#ece6da', '#ea8f8f', '#7c5f7a', '#ec8c4e', '#efb63d', '#a6cf46', '#3ccdb5', '#6d87e8', '#69638a'],
  ['#f6c6d0', '#f3a683', '#f7d794', '#c4e538', '#78e08f', '#82ccdd', '#a29bfe', '#e056fd', '#b8b8b8'],
  ['#5c2a2a', '#8a4b2a', '#7a6a2a', '#3d5c2a', '#1f5c4f', '#1f4a6b', '#3b3b7a', '#5c2a5c', '#202020'],
]

/**
 * Arc's theme editor: appearance toggle, a colour pad (angle = hue, distance = saturation) with up to 3 dots, swatches,
 * grain and intensity. Drags preview live (render only) and persist on release.
 */
function ThemeEditor({ sp }) {
  const [page, setPage] = useState(0)
  const set = patch => { Object.assign(sp, patch); save() }
  const live = patch => { Object.assign(sp, patch); emit() }
  const R = 150, at = c => { const [h, s] = hsl(rgb(c)); return [Math.cos(h * Math.PI / 180) * s / 100 * R, Math.sin(h * Math.PI / 180) * s / 100 * R] }
  const dragDot = i => e => {
    const pad = e.currentTarget.parentElement.getBoundingClientRect()
    track(e, m => {
      const x = m.clientX - pad.left - pad.width / 2, y = m.clientY - pad.top - pad.height / 2, colors = sp.colors.slice()
      colors[i] = hex((Math.atan2(y, x) * 180 / Math.PI + 360) % 360, Math.min(1, Math.hypot(x, y) / R), clamp(hsl(rgb(sp.colors[i]))[2] / 100, .3, .75))
      live({ colors })
    }, save)
  }
  const dial = e => {
    const r = e.currentTarget.getBoundingClientRect()
    track(e, m => live({ intensity: clamp(((Math.atan2(m.clientX - r.left - r.width / 2, r.top + r.height / 2 - m.clientY) * 180 / Math.PI + 510) % 360) / 300, 0, 1) }), save)
  }
  const slide = e => {
    const r = e.currentTarget.getBoundingClientRect()
    track(e, m => live({ grain: clamp((m.clientX - r.left) / r.width, 0, 1) }), save)
  }
  const wave = Array.from({ length: 41 }, (_, i) => `${i * 5.75},${10 + Math.sin(i * .9) * (1.5 + sp.grain * 3.5)}`).join(' ')
  return html`<div class="n-theme">
      <div class="n-pad">
        <div class="n-modes">${[['auto', Icon.sparkle, 'Automatic'], ['light', Icon.sun, 'Light'], ['dark', Icon.moon, 'Dark']].map(([m, ic, tip]) =>
          html`<button class=${cls(sp.mode === m && 'on')} data-tip=${tip} onClick=${() => set({ mode: m })}>${ic}</button>`)}</div>
        ${sp.colors.map((c, i) => { const [x, y] = at(c); return html`<span class=${cls('n-dot2', i === 0 && 'main')} style=${{ background: c, transform: `translate(${x}px, ${y}px)` }} onPointerDown=${dragDot(i)}/>` })}
        <div class="n-pm">
          <button disabled=${sp.colors.length < 2} onClick=${() => set({ colors: sp.colors.slice(0, -1) })}>${Icon.minus}</button>
          <button disabled=${sp.colors.length > 2} onClick=${() => { const [h, s, l] = hsl(rgb(sp.colors.at(-1))); set({ colors: [...sp.colors, hex((h + 40) % 360, s / 100, l / 100)] }) }}>${Icon.plus}</button>
        </div>
      </div>
      <div class="n-swatch-row">
        <button onClick=${() => setPage((page + SWATCHES.length - 1) % SWATCHES.length)}>${Icon.chevron}</button>
        ${SWATCHES[page].map(c => html`<button class="n-swatch" style=${{ '--c': c }} onClick=${() => set({ colors: [c] })}/>`)}
        <button onClick=${() => setPage((page + 1) % SWATCHES.length)}>${Icon.chevron}</button>
      </div>
      <div class="n-theme-bottom">
        <div class="n-grain" onPointerDown=${slide} data-tip="Grain">
          <svg viewBox="0 0 230 20" preserveAspectRatio="none"><polyline points=${wave} class="track"/><polyline points=${wave} class="fill" style=${{ clipPath: `inset(0 ${100 - sp.grain * 100}% 0 0)` }}/></svg>
          <span class="n-grain-thumb" style=${{ left: `${sp.grain * 100}%` }}/>
        </div>
        <div class="n-dial" onPointerDown=${dial} data-tip="Intensity"><span class="n-knob" style=${{ transform: `rotate(${sp.intensity * 300 - 150}deg)` }}/></div>
      </div>
    </div>`
}
