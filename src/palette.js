/** Opens the command bar: 'new' (new tab), 'url' (edit the current URL) or 'split' (pick a page to split with `arg`). */
const openPalette = (mode, arg) => { ui.palette = { mode, arg }; emit() }
const closePalette = () => { ui.palette = null; emit() }
const dialog = (kind, sp) => { ui.dialog = { kind, sp }; emit() }

/** Command bar actions: [name, run, shortcut]. */
const commands = () => {
  const t = activeTab()
  return [
    ...(t ? [
      ['Close Tab', () => close(t), '⌘ W'],
      t.meta.item ? ['Unpin Tab', () => unpin(t.meta.item), '⌘ D'] : ['Pin Tab', () => pin(t), '⌘ D'],
      ['Favorite Tab', () => t.meta.item ? move(t.meta.item, S.favorites, S.favorites.length) : pin(t, S.favorites)],
      ['Copy URL', () => copy(t.url), '⇧ ⌘ C'],
      t.ext.tiling ? ['Remove Split View', () => unsplit(t), '⌃ ⇧ -'] : ['Add Split View', () => openPalette('split', t), '⌃ ⇧ ='],
      ['Archive Tab', () => close(t)],
      ['Duplicate Tab', () => newTab(t.url)],
    ] : []),
    [S.hidden ? 'Show Sidebar' : 'Hide Sidebar', toggleSidebar, '⌘ S'],
    ['New Space', addSpace],
    ['Edit Theme Color', () => dialog('theme', space())],
    ['Rename Space', () => dialog('rename', space())],
    ['Open Archived Tabs', () => { ui.archive = true; emit() }],
    ...S.spaces.map((s, i) => [`Switch to ${s.name}`, () => setSpace(s.id), i < 9 ? `⌃ ${i + 1}` : null]),
  ]
}

/** Runs an omnibox query, calling back with the latest non-sponsored matches; returns an unsubscribe. */
function omnibox(query, cb) {
  const listener = r => r.inputText === query.trimStart() && cb(r.combinedResults.filter(m => m.category !== 'direct-match'))
  vivaldi.omniboxPrivate.onOmniboxResultChanged.addListener(listener)
  vivaldi.omniboxPrivate.startOmnibox({ query, preventInlineAutocomplete: true, clearStateBeforeSearching: true, fromSearchField: false, searchEngineGUID: '', focusType: 'INTERACTION_DEFAULT', pageClassification: 'OTHER' })
  return () => vivaldi.omniboxPrivate.onOmniboxResultChanged.removeListener(listener)
}

/** Key-cap badges for a shortcut string like '⌘ W'. */
const Keys = ({ keys }) => keys && html`<span class="n-keys">${keys.split(' ').map(k => html`<kbd>${k}</kbd>`)}</span>`

function Palette({ mode, arg }) {
  const t = activeTab()
  const [q, setQ] = useState(mode === 'url' ? t?.url ?? '' : '')
  const [matches, setMatches] = useState([])
  const [top, setTop] = useState([])
  const [actions, setActions] = useState(false)
  const [sel, setSel] = useState(0)
  const input = useRef()
  useEffect(() => { input.current.focus(); input.current.select(); chrome.topSites.get().then(setTop) }, [])
  useEffect(() => q.trim() ? omnibox(q, setMatches) : setMatches([]), [q])

  const lq = q.trim().toLowerCase()
  const switchRow = x => ({ icon: x.favIconUrl, title: x.meta.title ?? x.title, switchTo: true, run: () => activate(x) })
  const rows = actions ? commands().filter(([n]) => n.toLowerCase().includes(lq)).slice(0, 7).map(([title, run, keys]) => ({ title, run, keys, cmd: true }))
    : !lq ? [
      ...tabs.filter(x => !x.active).sort((a, b) => b.lastAccessed - a.lastAccessed).slice(0, 2).map(switchRow),
      ...top.filter(s => !tabs.some(x => x.url === s.url)).slice(0, 3).map(s => ({ icon: `chrome://favicon/size/16@2x/${s.url}`, title: s.title, sub: host(s.url), url: s.url })),
    ] : [
      ...(mode !== 'url' ? tabs.filter(x => !x.active && `${x.title} ${x.url}`.toLowerCase().includes(lq)).slice(0, 2).map(switchRow) : []),
      ...matches.slice(0, 6).map(m => /search/.test(m.category)
        ? { search: true, title: m.contents, url: m.destinationUrl }
        : { icon: m.faviconUrl, title: m.description || m.contents, sub: host(m.destinationUrl), url: m.destinationUrl }),
      ...(mode === 'new' ? commands().filter(([n]) => n.toLowerCase().includes(lq)).slice(0, 2).map(([title, run, keys]) => ({ title, run, keys, cmd: true })) : []),
    ]
  const go = r => {
    closePalette()
    if (r.run) return r.run()
    if (mode === 'url') return chrome.tabs.update(t.id, { url: r.url })
    if (mode === 'split') return create(r.url, { space: S.space }).then(n => split([arg, n]))
    newTab(r.url)
  }
  const key = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSel((sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(rows.length, 1)) }
    else if (e.key === 'Enter' && rows[sel]) go(rows[sel])
    else if (e.key === 'Escape') actions ? setActions(false) : closePalette()
    else if (e.key === 'Tab') { e.preventDefault(); setActions(!actions); setSel(0) }
    else if (e.key === 'Backspace' && !q && actions) setActions(false)
  }
  return html`<div class="n-modal-bg" onMouseDown=${e => e.target === e.currentTarget && closePalette()}>
    <div class="n-palette">
      <div class="n-pal-input">
        ${actions ? html`<span class="n-chip">Actions</span>` : html`<span class="n-pal-glyph">${mode === 'url' ? html`<${Favicon} src=${t?.favIconUrl}/>` : Icon.search}</span>`}
        <input ref=${input} value=${q} placeholder=${actions ? 'Search Actions…' : 'Search or Enter URL...'} spellcheck="false"
          onInput=${e => { setQ(e.target.value); setSel(0) }} onKeyDown=${key}/>
        ${actions ? null : q ? html`<span class="n-pal-hint">Search Actions <kbd>Tab</kbd></span>` : html`<span class="n-pal-info" data-tip="Press Tab to search Actions">${Icon.info}</span>`}
      </div>
      ${rows.length > 0 && html`<div class="n-pal-rows">
        ${rows.map((r, i) => html`<div class=${cls('n-pal-row', i === sel && 'sel')} onMouseMove=${() => i !== sel && setSel(i)} onClick=${() => go(r)}>
          <span class="n-pal-icon">${r.search ? Icon.search : r.cmd ? Icon.sparkle : html`<${Favicon} src=${r.icon}/>`}</span>
          <span class="n-pal-title">${r.title}${r.sub && html`<span class="n-pal-sub"> — ${r.sub}</span>`}</span>
          ${r.switchTo && html`<span class="n-pal-switch">Switch to Tab <kbd>${Icon.arrow}</kbd></span>`}
          <${Keys} keys=${r.keys}/>
        </div>`)}
      </div>`}
    </div>
  </div>`
}

/** Modal text prompt (rename a space, change its icon), Arc-style with Cancel / confirm buttons. */
function Prompt({ kind, sp }) {
  const [v, setV] = useState(kind === 'icon' ? sp.icon : sp.name)
  const done = () => { kind === 'icon' ? sp.icon = [...new Intl.Segmenter().segment(v)][0]?.segment ?? '' : sp.name = v.trim() || sp.name; ui.dialog = null; save() }
  const cancel = () => { ui.dialog = null; emit() }
  return html`<div class="n-modal-bg" onMouseDown=${e => e.target === e.currentTarget && cancel()}>
    <div class="n-prompt">
      <div class="n-prompt-title">${kind === 'icon' ? `Change Icon for “${sp.name}”` : `Rename “${sp.name}”`}</div>
      <input value=${v} placeholder=${kind === 'icon' ? 'Type or pick an emoji (⌃⌘Space)' : 'Space name'} ref=${el => el && !el.dataset.f && (el.dataset.f = 1, el.focus(), el.select())}
        onInput=${e => setV(e.target.value)} onKeyDown=${e => e.key === 'Enter' ? done() : e.key === 'Escape' && cancel()}/>
      <div class="n-prompt-btns">
        <button class="n-pbtn" onClick=${cancel}>Cancel <kbd>esc</kbd></button>
        <button class="n-pbtn primary" onClick=${done}>${kind === 'icon' ? 'Save' : 'Rename'} <kbd>↩</kbd></button>
      </div>
    </div>
  </div>`
}

/** Theme swatch pages (the arrows cycle them). */
const SWATCHES = [
  ['#ece6da', '#ea8f8f', '#7c5f7a', '#ec8c4e', '#efb63d', '#a6cf46', '#3ccdb5', '#6d87e8', '#69638a'],
  ['#f6c6d0', '#f3a683', '#f7d794', '#c4e538', '#78e08f', '#82ccdd', '#a29bfe', '#e056fd', '#b8b8b8'],
  ['#5c2a2a', '#8a4b2a', '#7a6a2a', '#3d5c2a', '#1f5c4f', '#1f4a6b', '#3b3b7a', '#5c2a5c', '#202020'],
]

/** Arc's theme editor: appearance toggle, a colour pad (angle = hue, distance = saturation) with up to 3 dots, swatches, grain and intensity. */
function ThemeEditor({ sp }) {
  const [page, setPage] = useState(0)
  const set = patch => { Object.assign(sp, patch); save() }
  const R = 150, at = c => { const [h, s] = hsl(rgb(c)); return [Math.cos(h * Math.PI / 180) * s / 100 * R, Math.sin(h * Math.PI / 180) * s / 100 * R] }
  const dragDot = i => e => {
    const pad = e.currentTarget.parentElement.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.onpointermove = m => {
      const x = m.clientX - pad.left - pad.width / 2, y = m.clientY - pad.top - pad.height / 2, l = hsl(rgb(sp.colors[i]))[2] / 100
      const colors = sp.colors.slice()
      colors[i] = hex((Math.atan2(y, x) * 180 / Math.PI + 360) % 360, Math.min(1, Math.hypot(x, y) / R), Math.min(.75, Math.max(.3, l)))
      set({ colors })
    }
    e.currentTarget.onpointerup = m => m.currentTarget.onpointermove = null
  }
  const dial = e => {
    const r = e.currentTarget.getBoundingClientRect(), f = m => set({ intensity: Math.max(0, Math.min(1, ((Math.atan2(m.clientX - r.left - r.width / 2, r.top + r.height / 2 - m.clientY) * 180 / Math.PI + 360 + 150) % 360) / 300)) })
    e.currentTarget.setPointerCapture(e.pointerId)
    f(e)
    e.currentTarget.onpointermove = f
    e.currentTarget.onpointerup = m => m.currentTarget.onpointermove = null
  }
  const slide = e => {
    const r = e.currentTarget.getBoundingClientRect(), f = m => set({ grain: Math.max(0, Math.min(1, (m.clientX - r.left) / r.width)) })
    e.currentTarget.setPointerCapture(e.pointerId)
    f(e)
    e.currentTarget.onpointermove = f
    e.currentTarget.onpointerup = m => m.currentTarget.onpointermove = null
  }
  const angle = sp.intensity * 300 - 150
  const wave = Array.from({ length: 41 }, (_, i) => `${i * 5.75},${10 + Math.sin(i * .9) * (1.5 + sp.grain * 3.5)}`).join(' ')
  return html`<div class="n-modal-bg clear" onMouseDown=${e => e.target === e.currentTarget && (ui.dialog = null, emit())}>
    <div class="n-theme" style=${{ left: (S.hidden ? 10 : S.width) + 4 }}>
      <div class="n-pad" style=${{ '--a': sp.colors[0] }}>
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
        <div class="n-dial" onPointerDown=${dial} data-tip="Intensity"><span class="n-knob" style=${{ transform: `rotate(${angle}deg)` }}/></div>
      </div>
    </div>
  </div>`
}
