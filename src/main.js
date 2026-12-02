/** Arc's shortcuts, keyed by Vivaldi's combination strings (modifiers ordered ctrl, alt, shift, meta); claimed from Vivaldi's own bindings at startup. */
const KEYS = {
  'meta+t': () => openPalette('new'),
  'meta+l': () => openPalette('url'),
  'meta+s': () => toggleSidebar(),
  'meta+d': () => { const t = activeTab(); t && (t.meta.item ? unpin(t.meta.item) : pin(t)) },
  'shift+meta+c': () => activeTab() && copy(activeTab().url),
  'alt+shift+meta+c': () => activeTab() && copy(`[${activeTab().title}](${activeTab().url})`),
  'shift+meta+k': () => clearToday(S.space),
  // Vivaldi names the = key '+' (its own ⌘= zoom is stored as 'meta++'); both spellings until a real key press settles it.
  'ctrl+shift+=': () => activeTab() && openPalette('split', activeTab()),
  'ctrl+shift+-': () => activeTab()?.ext.tiling && unsplit(activeTab()),
  'alt+meta+left': () => stepSpace(-1),
  'alt+meta+right': () => stepSpace(1),
  'alt+meta+up': () => stepTab(-1),
  'alt+meta+down': () => stepTab(1),
  'alt+meta+n': () => addFolder(),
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

/**
 * Hides or shows the sidebar (the page card then fills the window). Docking from the peek keeps the floating sidebar in
 * view: the page edge moves under it at once, and the sidebar itself eases from floating to docked geometry.
 */
function toggleSidebar() {
  if (S.hidden && ui.peek) {
    const doc = document.documentElement
    doc.classList.add('n-live')
    doc.style.setProperty('--n-w', `${S.width}px`)
    getComputedStyle(doc).getPropertyValue('--n-w')
    doc.classList.remove('n-live')
  }
  S.hidden = !S.hidden
  ui.peek = null
  save()
}

/**
 * Places the native window buttons: hidden while the sidebar slides (drawn stand-ins show instead) or is away, else the
 * preset whose slot the header is built around (medium docked, heavy in the peek). Native first, stand-ins off a frame later.
 * Slides drive it (see main); a state change that starts none settles it two frames on (once any slide would have begun).
 */
const slides = new Set()
function buttons(moving) {
  const root = document.documentElement, p = moving || (S.hidden && !ui.peek) ? 'hidden' : S.hidden ? 'heavyPadding' : 'mediumPadding'
  if (moving) root.classList.add('n-moving')
  core.noiteButtons.set(WID, p)
  core.vivaldi.windowPrivate.setControlButtonsPosition(WID, p)
  if (!moving) requestAnimationFrame(() => requestAnimationFrame(() => slides.size || root.classList.remove('n-moving')))
}

let peekTimer
/**
 * Arc's hidden-sidebar peek: resting on the window's left edge for a moment (`ms`; leaving cancels) slides the sidebar in
 * over the page; moving off it
 * slides it away after a grace period (`ms`; re-entering cancels) that, as in Arc, depends on where the pointer went: long
 * while it stays near the edge (so the resize handle is easy to reach), short beyond, at once when it is well past. It
 * stays while the pointer is on it, one of its menus is open or a row is being dragged. Pages swallow pointer events, so a
 * transparent layer over the page notices the pointer leaving (clicks close it at once). Leaving onto the native window
 * buttons, which sit outside the page, keeps it open.
 */
function peek(open, ms = TIMING.grace) {
  clearTimeout(peekTimer)
  if (open) return ui.peek || (peekTimer = setTimeout(() => setUi({ peek: true }), ms))
  peekTimer = setTimeout(() => ui.menu || ui.exts || ui.popup || drag.key != null || setUi({ peek: false }), ms)
}

/**
 * Takes over the Vivaldi prefs we depend on: new tabs append (today lists newest = last), and our shortcuts reach us
 * unhandled. Writes go through the core document, where Vivaldi's pref store lives (from window.html they never land).
 */
async function claimPrefs() {
  const { prefs } = core.vivaldi
  prefs.set({ path: 'vivaldi.tabs.new_placement', value: 'alwayslast' })
  const { value } = await prefs.get('vivaldi.actions')
  // Some actions only have mouse gestures (no `shortcuts`).
  const actions = value.map(group => Object.fromEntries(Object.entries(group).map(([cmd, a]) => [cmd, a.shortcuts ? { ...a, shortcuts: a.shortcuts.filter(k => !KEYS[k]) } : a])))
  if (JSON.stringify(actions) !== JSON.stringify(value)) await prefs.set({ path: 'vivaldi.actions', value: actions })
  on(vivaldi.tabsPrivate.onKeyboardShortcut, (wid, combo) => wid === WID && KEYS[combo.toLowerCase()]?.())
}

/** Vivaldi's core document (main.html): it owns the pref store and the window-button placement shared by every window. */
let core

/**
 * Arc-style tooltip: after a short hover on any [data-tip], a dark pill with optional key-caps, placed where the pointer
 * rests (right of and below it, mirrored at the window's edges). Tab rows ([data-sub]) get Arc's two-line box (title,
 * hint) after a longer rest; other page titles and URLs use the native tooltip, as in Arc.
 */
function Tooltip() {
  const [tip, setTip] = useState(null), ref = useRef()
  useEffect(() => {
    let timer, cur, x, y
    const hide = () => { clearTimeout(timer); cur = null; setTip(null) }
    Object.assign(document.getElementById('noite'), {
      onmousedown: hide,
      onmouseleave: hide,
      onmousemove: e => { x = e.clientX; y = e.clientY },
      onmouseover: e => {
        const el = e.target.closest('[data-tip]')
        if (el === cur) return
        hide()
        cur = el
        if (el) timer = setTimeout(() => setTip({ el, x, y }), el.dataset.sub ? TIMING.rowTip : TIMING.tip)
      },
    })
  }, [])
  // Placed before paint: right of and below the pointer, mirrored where it would leave the window.
  useLayoutEffect(() => {
    if (!ref.current) return
    const s = ref.current.style, sub = tip.el.dataset.sub
    s.left = `${tip.x + (sub ? 15 : 9)}px`
    s.top = `${tip.y + (sub ? 10 : 23.5)}px`
    const r = ref.current.getBoundingClientRect()
    if (r.right > innerWidth - 6) s.left = `${tip.x - 9 - r.width}px`
    if (r.bottom > innerHeight - 6) s.top = `${tip.y - (sub ? r.height + 4 : 23.5)}px`
  })
  if (!tip?.el.isConnected || !tip.el.dataset.tip) return null
  const d = tip.el.dataset
  return d.sub
    ? html`<div class="n-tip sub" ref=${ref}><b>${d.tip}</b><span>${d.sub}</span></div>`
    : html`<div class="n-tip" ref=${ref}><span>${d.tip}</span><${Keys} keys=${d.keys}/></div>`
}

/** The mod's root: theme variables, sidebar (docked or peeking), page overlays and dialogs. */
function App() {
  useStore()
  const sp = space(), dark = isDark(sp)
  useLayoutEffect(() => {
    const root = document.documentElement
    Object.entries(themeVars(sp)).forEach(([k, v]) => root.style.setProperty(k, v))
    root.classList.toggle('n-dark', dark)
    root.classList.toggle('n-sys-dark', darkQuery.matches)
  }, [sp.colors, sp.intensity, sp.grain, dark, darkQuery.matches])
  useLayoutEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--n-w', S.hidden ? 'var(--sp-card)' : `${S.width}px`)
    root.setProperty('--n-sw', `${S.width}px`)
  }, [S.hidden, S.width])
  useLayoutEffect(() => { requestAnimationFrame(() => requestAnimationFrame(() => slides.size || buttons(false))) }, [S.hidden, ui.peek])
  const t = activeTab(), ts = t && tabSpace(t), d = ui.dialog, dsp = d && S.spaces.find(s => s.id === d.id), prompt = dsp && d.kind !== 'theme'
  return html`
    ${S.hidden && html`<div class="n-edge" onMouseEnter=${() => peek(true, TIMING.peekIn)} onDragEnter=${() => peek(true, TIMING.peekIn)} onMouseLeave=${() => ui.peek || clearTimeout(peekTimer)}/>`}
    ${ui.peek && html`<div class="n-catch" onMouseEnter=${e => peek(false, e.offsetX > 24 ? TIMING.grace : TIMING.edgeGrace)} onMouseMove=${e => e.offsetX > 64 && peek(false, 0)} onMouseDown=${() => peek(false, 0)} onWheel=${() => peek(false, 0)}/>`}
    <${Sidebar}/>
    ${ui.peek && html`<div class="n-resize n-resize-peek" onMouseEnter=${() => peek(true)} onPointerDown=${resize}/>`}
    <${PaneHeads}/>
    ${drag.split?.rect && html`<div class="n-split-drop" style=${drag.split.rect}/>`}
    ${drag.line && html`<div class="n-drop-line" style=${drag.line}/>`}
    ${(!t || (ts !== S.space && ts !== null)) && html`<div class="n-empty"/>`}
    <div class=${cls('n-scrim', (ui.palette || dsp || ui.exts || ui.popup) && 'catch', prompt && 'wash')} onMouseDown=${e => { setUi({ palette: null, dialog: null, exts: null, popup: null }); S.hidden && e.clientX > document.querySelector('.n-sidebar').getBoundingClientRect().right && peek(false) }}/>
    ${ui.palette && html`<${Palette} key=${ui.palette.mode} ...${ui.palette}/>`}
    ${dsp && (prompt ? html`<${Prompt} key=${d.kind} kind=${d.kind} sp=${dsp}/>` : html`<${ThemeEditor} sp=${dsp}/>`)}
    ${ui.exts && html`<${ExtMenu} rect=${ui.exts}/>`}
    ${ui.popup && html`<${ExtPopup} key=${ui.popup.url} ...${ui.popup}/>`}
    ${ui.toast && html`<div class="n-toast">${ui.toast}</div>`}
    <${Tooltip}/>`
}

/** Waits for Vivaldi's UI, then styles the frame, takes over the window buttons and mounts the sidebar. */
async function main() {
  while (!document.getElementById('browser') || !window.vivaldiWindowId) await new Promise(r => setTimeout(r, 30))
  WID = window.vivaldiWindowId
  const style = document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }))
  // Vivaldi re-places the native window buttons on its own layout changes: one override in the core keeps modded windows'
  // buttons where the mod puts them.
  core = chrome.extension.getViews().find(v => v.location.pathname === '/main.html')
  const wp = core.vivaldi.windowPrivate
  if (!core.noiteButtons) {
    const native = wp.setControlButtonsPosition
    core.noiteButtons = new Map()
    wp.setControlButtonsPosition = (id, position, ...rest) => native(id, core.noiteButtons.get(id) ?? position, ...rest)
  }
  cleanups.push(() => { core.noiteButtons.delete(WID); wp.setControlButtonsPosition(WID, 'mediumPadding') })
  await load()
  if (S.hidden) ui.peek = false
  // The first page-edge write must not animate from the registered initial value.
  const doc = document.documentElement
  doc.classList.add('n-live')
  doc.style.setProperty('--n-sw', `${S.width}px`)
  doc.style.setProperty('--n-w', S.hidden ? 'var(--sp-card)' : `${S.width}px`)
  getComputedStyle(doc).getPropertyValue('--n-w')
  doc.classList.remove('n-live')
  watchTabs()
  watchExts()
  refresh()
  claimPrefs()
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'noite' }))
  render(html`<${App}/>`, root)
  // Once the frame finishes hiding the sidebar, it becomes a floating panel parked off-screen, ready to peek: switched
  // with transitions suspended (style flushed before resuming) so the parking itself never animates into view.
  const parked = e => {
    if (e.propertyName !== '--n-w' || !S.hidden || ui.peek != null) return
    const side = document.querySelector('.n-sidebar').style
    side.transition = 'none'
    setUi({ peek: false })
    setTimeout(() => { getComputedStyle(document.querySelector('.n-sidebar')).transform; side.removeProperty('transition') })
  }
  document.documentElement.addEventListener('transitionend', parked)
  cleanups.push(() => document.documentElement.removeEventListener('transitionend', parked))
  // The native buttons can't move with the sidebar: drawn stand-ins take over while it slides (page edge, peek, docking).
  const sliding = e => (e.target === document.documentElement && e.propertyName === '--n-w') || (e.target.classList?.contains('n-sidebar') && /^(transform|inset)$/.test(e.propertyName))
  const run = e => sliding(e) && (slides.size || buttons(true), slides.add(e.propertyName)), end = e => sliding(e) && slides.delete(e.propertyName) && !slides.size && buttons(false)
  for (const [type, f] of [['transitionrun', run], ['transitionend', end], ['transitioncancel', end]]) { document.addEventListener(type, f); cleanups.push(() => document.removeEventListener(type, f)) }
  buttons(false)
  const archiver = setInterval(autoArchive, 60e3)
  window.noite = { destroy: () => { cleanups.forEach(f => f()); clearInterval(archiver); render(null, root); root.remove(); style.remove() } }
}
main()
