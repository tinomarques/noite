/** Arc's shortcuts, keyed by Vivaldi's combination strings; claimed from Vivaldi's own bindings at startup. */
const KEYS = {
  'meta+t': () => openPalette('new'),
  'meta+l': () => openPalette('url'),
  'meta+s': () => toggleSidebar(),
  'meta+d': () => { const t = activeTab(); t && (t.meta.item ? unpin(t.meta.item) : pin(t)) },
  'meta+shift+c': () => activeTab() && copy(activeTab().url),
  'ctrl+shift+=': () => activeTab() && openPalette('split', activeTab()),
  'ctrl+shift+-': () => activeTab()?.ext.tiling && unsplit(activeTab()),
  'meta+alt+left': () => stepSpace(-1),
  'meta+alt+right': () => stepSpace(1),
  'meta+alt+up': () => stepTab(-1),
  'meta+alt+down': () => stepTab(1),
  'meta+alt+n': () => addFolder(),
  ...Object.fromEntries([...'123456789'].map((n, i) => [`ctrl+${n}`, () => S.spaces[i] && setSpace(S.spaces[i].id)])),
}

/** Moves to the previous/next space. */
const stepSpace = d => { const s = S.spaces[S.spaces.indexOf(space()) + d]; s && setSpace(s.id) }

/** Moves to the previous/next tab in sidebar order (favourites, pinned, then today). */
function stepTab(d) {
  const flat = l => l.flatMap(id => S.items[id].children ? flat(S.items[id].children) : [liveTab(id)]).filter(Boolean)
  const order = [...flat(S.favorites), ...flat(S.pinned[S.space]), ...today(S.space)], i = order.findIndex(t => t.active)
  order[i + d] && activate(order[i + d])
}

/** Hides or shows the sidebar (the page card then fills the window). */
const toggleSidebar = () => { S.hidden = !S.hidden; ui.peek = false; save() }

/** Takes over the Vivaldi prefs we depend on: new tabs append (today lists newest = last), and our shortcuts reach us unhandled. */
async function claimPrefs() {
  vivaldi.prefs.set({ path: 'vivaldi.tabs.new_placement', value: 'alwayslast' })
  const { value } = await vivaldi.prefs.get('vivaldi.actions')
  const actions = value.map(group => Object.fromEntries(Object.entries(group).map(([cmd, a]) => [cmd, { ...a, shortcuts: a.shortcuts.filter(k => !KEYS[k]) }])))
  if (JSON.stringify(actions) !== JSON.stringify(value)) await vivaldi.prefs.set({ path: 'vivaldi.actions', value: actions })
  on(vivaldi.tabsPrivate.onKeyboardShortcut, (wid, combo) => wid === WID && KEYS[combo.toLowerCase()]?.())
}

/** Vivaldi's own window-button placement (in its core document, main.html), which we route through placeButtons. */
let placeNative

/** Shows the macOS window buttons at Arc's spot while the sidebar is visible, hiding them otherwise. */
const placeButtons = () => placeNative(WID, S.hidden && !ui.peek ? 'hidden' : 'mediumPadding')

/** Arc-style tooltip: after a short hover on any [data-tip], a dark pill with optional key-caps and a subtitle. */
function Tooltip() {
  const [tip, setTip] = useState(null)
  useEffect(() => {
    let timer, cur
    const hide = () => { clearTimeout(timer); cur = null; setTip(null) }
    Object.assign(document.getElementById('noite'), {
      onmousedown: hide,
      onmouseleave: hide,
      onmouseover: e => {
        const el = e.target.closest('[data-tip]')
        if (el === cur) return
        hide()
        cur = el
        if (el) timer = setTimeout(() => setTip({ el, r: el.getBoundingClientRect() }), 650)
      },
    })
  }, [])
  if (!tip?.el.isConnected || !tip.el.dataset.tip) return null
  const { r, el } = tip, d = el.dataset, side = d.place === 'above' ? 'above' : el.closest('.n-sidebar') ? 'right' : 'below'
  const style = side === 'above' ? { left: r.left + r.width / 2, top: r.top - 8 } : side === 'right' ? { left: r.right + 8, top: r.top + r.height / 2 } : { left: r.left + r.width / 2, top: r.bottom + 8 }
  return html`<div class=${cls('n-tip', side)} style=${style}>
    <span>${d.tip}${d.sub && html`<small>${d.sub}</small>`}</span><${Keys} keys=${d.keys}/>
  </div>`
}

function App() {
  useStore()
  const sp = space(), dark = isDark(sp)
  useLayoutEffect(() => {
    const root = document.documentElement
    Object.entries(themeVars(sp)).forEach(([k, v]) => root.style.setProperty(k, v))
    root.classList.toggle('n-dark', dark)
  }, [sp.colors, sp.intensity, sp.grain, dark])
  useLayoutEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--n-w', `${S.hidden ? 10 : S.width}px`)
    root.setProperty('--n-sw', `${S.width}px`)
  }, [S.hidden, S.width])
  useLayoutEffect(() => { placeButtons() }, [S.hidden, ui.peek])
  const t = activeTab(), ts = t && tabSpace(t), d = ui.dialog, dsp = d && S.spaces.find(s => s.id === d.id)
  return html`
    ${!S.hidden && html`<${Sidebar}/>`}
    ${S.hidden && html`<div class="n-edge" onMouseEnter=${() => setUi({ peek: true })}/>`}
    ${S.hidden && ui.peek && html`<div class="n-peek" onMouseLeave=${() => setUi({ peek: false })}><${Sidebar} floating/></div>`}
    ${ui.archive ? html`<${ArchiveView}/>` : (!t || (ts !== S.space && ts !== null)) && html`<div class="n-empty"/>`}
    ${ui.palette && html`<${Palette} key=${ui.palette.mode} ...${ui.palette}/>`}
    ${dsp && (d.kind === 'theme' ? html`<${ThemeEditor} sp=${dsp}/>` : html`<${Prompt} key=${d.kind} kind=${d.kind} sp=${dsp}/>`)}
    ${ui.toast && html`<div class="n-toast">${ui.toast}</div>`}
    <${Tooltip}/>`
}

/** Waits for Vivaldi's UI, then styles the frame, takes over the window buttons and mounts the sidebar. */
async function main() {
  while (!document.getElementById('browser') || !window.vivaldiWindowId) await new Promise(r => setTimeout(r, 30))
  WID = window.vivaldiWindowId
  const style = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }))
  // Vivaldi re-places the window buttons on its own layout changes; route its calls for this window through us.
  const wp = chrome.extension.getViews().find(v => v.location.pathname === '/main.html').vivaldi.windowPrivate
  placeNative = wp.setControlButtonsPosition
  wp.setControlButtonsPosition = (id, ...rest) => id === WID ? placeButtons() : placeNative(id, ...rest)
  cleanups.push(() => wp.setControlButtonsPosition = placeNative)
  await load()
  watchTabs()
  refresh()
  claimPrefs()
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'noite' }))
  render(html`<${App}/>`, root)
  const archiver = setInterval(autoArchive, 60e3)
  window.noite = { destroy: () => { cleanups.forEach(f => f()); clearInterval(archiver); render(null, root); root.remove(); style.remove() } }
}
main()
