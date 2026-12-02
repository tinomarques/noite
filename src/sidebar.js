/** Joins truthy class names. */
const cls = (...c) => c.filter(Boolean).join(' ')

/** Re-renders the calling component on every store change. */
function useStore() {
  const [, force] = useReducer(x => x + 1, 0)
  useLayoutEffect(() => (subs.add(force), () => subs.delete(force)), [])
}

/** Returns the <webview> showing a tab. */
const webviewOf = t => document.getElementById('webview-container').querySelector(`webview[tab_id="${t?.id}"]`)

/** Returns a ref whose input is focused with its text selected on mount; when it goes away, focus returns where it came from (the page when that was nothing in particular). */
function useSelect() {
  const ref = useRef()
  useEffect(() => {
    const prev = document.activeElement
    ref.current.focus()
    ref.current.select()
    return () => (prev === document.body ? webviewOf(activeTab()) : prev)?.focus()
  }, [])
  return ref
}

/** Routes a pointer drag starting at `e` to `f` (also called for the initial point) with the frame in live mode (no easing behind it), then `up` on release. */
function track(e, f, up) {
  const el = e.currentTarget, root = document.documentElement.classList
  el.setPointerCapture(e.pointerId)
  root.add('n-live')
  f(e)
  el.onpointermove = f
  el.onpointerup = () => { el.onpointermove = null; root.remove('n-live'); up() }
}

/** Returns Arc's short URL label: the host without "www.", or the URL as it is for non-web pages (and mid-load, unparsable ones). */
const host = url => {
  const u = URL.parse(url)
  return u && /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : url
}

let toastTimer
/** Copies a URL and confirms with a short-lived toast. */
const copy = url => {
  navigator.clipboard.writeText(url)
  setUi({ toast: 'Copied URL to clipboard' })
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => setUi({ toast: null }), TIMING.toast)
}

/**
 * Shows a native context menu at the pointer (or under `anchor`). Entries are '-' separators or [label, handler, checked?,
 * enabled?, shortcut?], where a checked of true/false makes a checkbox, an array in place of the handler makes a submenu
 * and a shortcut is a key combo ('meta+t').
 */
function menu(e, entries, anchor) {
  e.preventDefault()
  e.stopPropagation()
  const handlers = []
  const build = list => list.map(x => x === '-' ? { separator: {} } : Array.isArray(x[1])
    ? { item: { id: handlers.push(null) - 1, name: x[0], type: 'folder', enabled: true }, children: build(x[1]) }
    : { item: { id: handlers.push(x[1]) - 1, name: x[0], type: x[2] == null ? 'command' : 'checkbox', checked: !!x[2], enabled: x[3] !== false, ...x[4] && { shortcut: x[4], showshortcut: true } } })
  const children = build(entries)
  const onAction = a => handlers[a.id]()
  const onClose = () => { vivaldi.menubarMenu.onAction.removeListener(onAction); vivaldi.menubarMenu.onClose.removeListener(onClose); ui.menu = false; S.hidden && !document.querySelector('.n-sidebar:hover') && peek(false) }
  ui.menu = true
  vivaldi.menubarMenu.onAction.addListener(onAction)
  vivaldi.menubarMenu.onClose.addListener(onClose)
  const r = anchor?.getBoundingClientRect() ?? { x: e.clientX, y: e.clientY, height: 0 }
  vivaldi.contextMenu.show({
    windowId: WID, documentId: -1, forceViews: false, origin: anchor ? 'topLeft' : 'pointer', icons: [],
    rect: { x: Math.round(r.x), y: Math.round(r.y + r.height), width: 0, height: 0 },
    children,
  }, () => chrome.runtime.lastError && onClose())
}

/** Favicon with a globe fallback for missing or broken icons. */
function Favicon({ src }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  return src && !broken ? html`<img class="n-favicon" src=${src} onError=${() => setBroken(true)}/>` : html`<span class="n-favicon">${Icon.globe}</span>`
}

/** The drag in flight: the dragged key and its landing slot, `index` within `list` counted without the dragged entry (`into` names a folder being dropped onto, `space` a space icon, `split` a tab to split with: { key, side, rect } — `rect` set for a page half, unset for a sidebar row; `line` where Arc's insertion line shows). */
const drag = { key: null, list: null, index: 0, into: null, space: null, split: null, line: null }

/** Starts Arc's drag on a sidebar entry (not from its buttons or rename field); see press. */
const draggable = key => ({ onPointerDown: e => e.button === 0 && !e.target.closest('button, input') && press(e, key) })

/**
 * Arc's sidebar drag. Past 4pt of travel a translucent ghost of the entry follows the pointer 1:1 while the sidebar stays
 * put: a reorder shows Arc's insertion line (a hollow circle and a hairline) between rows, the middle of a folder row
 * highlights it to drop inside, and the middle of a tab's row (or a page, which previews the half of the pane it would
 * take) highlights it to split with that tab. Favourites lift as tiles and open a gap in their grid. Slots come from a
 * snapshot of the other entries' resting layout. Holding near the list's top or bottom scrolls it; holding over a space
 * icon switches to that space (dropping there moves the entry to it). Escape or letting go elsewhere puts it back.
 */
function press(e, key) {
  const el = e.currentTarget, side = el.closest('.n-sidebar'), x0 = e.clientX, y0 = e.clientY, r = el.getBoundingClientRect(), folder = S.items[key]?.children
  let ghost, card, snap, origin, last, scroller, dwell
  // 1. Pick the landing slot for the pointer: favourites by tile, a folder row's middle half into it, else between rows by
  //    their centres (pinned above the divider, today below); folders only land in the pinned tree, outside puts it back.
  const aim = m => {
    const x = m.clientX, py = m.clientY, y = r.top + r.height / 2 + py - y0 + (snap ? snap.page.scrollTop - snap.scroll : 0)
    const home = S.space === origin.space0 ? origin : { list: null, index: 0 }
    let t = home
    const sp = snap?.spaces.find(w => x >= w.left && x <= w.right && py >= w.top && py <= w.bottom)
    if (sp?.id !== dwell?.id) clearTimeout(dwell?.timer), dwell = sp && sp.id !== S.space && { id: sp.id, timer: setTimeout(() => { snap = null; setSpace(sp.id); setTimeout(measure, 300) }, 500) }
    const pane = snap && !folder && x > snap.side.right + 24 && [...document.querySelectorAll('.webpageview.visible')].find(v => { const b = v.getBoundingClientRect(); return x >= b.left && x <= b.right && py >= b.top && py <= b.bottom && +v.dataset.id !== (typeof key === 'number' ? key : liveTab(key)?.id) })
    if (sp) t = { list: null, index: 0, space: sp.id }
    else if (pane) {
      const b = pane.getBoundingClientRect(), side = x < b.left + b.width / 2 ? 'left' : 'right'
      t = drag.split?.key === +pane.dataset.id && drag.split.side === side ? drag : { list: null, index: 0, split: { key: +pane.dataset.id, side, rect: { left: side === 'left' ? b.left : b.left + b.width / 2 + 7, top: b.top, width: b.width / 2 - 7, height: b.height } } }
    }
    else if (snap && x > snap.side.left - 24 && x < snap.side.right + 24) {
      const f = snap.rows.find(w => (w.folder || !folder) && y > w.top + (w.bottom - w.top) / 4 && y < w.bottom - (w.bottom - w.top) / 4)
      const pinned = y < snap.divider, rows = snap.rows.filter(w => (w.list === 'today') !== pinned), i = rows.filter(w => (w.top + w.bottom) / 2 < y).length
      t = snap.favs && py < snap.favs.bottom + 4 ? !folder && { list: S.favorites, index: (k => k < 0 ? snap.tiles.length : k)(snap.tiles.findIndex(w => py < w.top || (py <= w.bottom && x < (w.left + w.right) / 2))) }
        : f?.folder ? { list: f.folder.children, index: 0, into: f.folder.id }
        : f ? (drag.split?.key === f.key ? drag : { list: null, index: 0, split: { key: f.key, side: 'right' } })
        : !pinned ? !folder && { list: 'today', index: i }
        : rows[i] ? { list: rows[i].list, index: rows[i].index } : { list: S.pinned[S.space], index: S.pinned[S.space].filter(k => k !== key).length }
      t ||= home
    }
    const line = snap && t !== home && t.list && t.list !== S.favorites && !t.into ? (() => {
      const rs = snap.rows.filter(w => w.list === t.list), w = rs[t.index] ?? rs.at(-1), k = snap.page.scrollTop - snap.scroll
      return w ? { left: w.left, width: w.right - w.left, top: (rs[t.index] ? w.top - .5 : w.bottom + .5) - k } : { left: snap.side.left + 8, width: snap.side.width - 16, top: snap.divider + (t.list === 'today' ? 8 : -8) - k }
    })() : null
    if (drag.list !== t.list || drag.index !== t.index || drag.into !== t.into || drag.space !== t.space || drag.split !== t.split || drag.line?.top !== line?.top) Object.assign(drag, { into: null, space: null, split: null }, t, { line }), emit()
  }
  // 2. Read the other entries' resting layout once the dragged slot has closed.
  const measure = () => {
    const page = side.querySelector(`.n-page[data-space="${S.space}"]`), favs = side.querySelector('.n-favs'), rows = [], d = page.querySelector('.n-divider').getBoundingClientRect()
    const at = el => {
      const b = el.getBoundingClientRect()
      let dx = 0, dy = 0
      for (let a = el; a !== side; a = a.parentElement) if (a.dataset.key) { const m = new DOMMatrix(getComputedStyle(a).transform); dx += m.e; dy += m.f }
      return { left: b.left - dx, right: b.right - dx, top: b.top - dy, bottom: b.bottom - dy }
    }
    const walk = list => list.filter(k => k !== key).forEach((k, index) => {
      const item = S.items[k], row = page.querySelector(`[data-key="${k}"]`)
      if (row) rows.push({ key: k, list, index, folder: item.children && item, ...at(item.children ? row.firstElementChild : row) })
      if (item.children && item.open) walk(item.children)
    })
    space().collapsed || walk(S.pinned[S.space])
    today(S.space).filter(t => t.id !== key).forEach((t, index) => { const row = page.querySelector(`[data-key="${t.id}"]`); row && rows.push({ key: t.id, list: 'today', index, ...at(row) }) })
    snap = { side: side.getBoundingClientRect(), page, scroll: page.scrollTop, rows, divider: (d.top + d.bottom) / 2, favs: favs && at(favs),
      tiles: S.favorites.filter(k => k !== key).map((k, index) => ({ index, ...at(favs.querySelector(`[data-key="${k}"]`)) })),
      spaces: [...side.querySelectorAll('.n-space')].map((b, i) => ({ id: S.spaces[i].id, ...b.getBoundingClientRect().toJSON() })) }
  }
  // 3. While the pointer rests near the list's top or bottom edge, scroll it a step per frame.
  const edge = () => {
    const b = snap?.page.getBoundingClientRect(), v = b && (last.clientY < b.top + 40 ? -8 : last.clientY > b.bottom - 40 ? 8 : 0)
    scroller = v ? requestAnimationFrame(edge) : null
    if (v) snap.page.scrollTop += v, aim(last)
  }
  const follow = m => {
    last = m
    if (!ghost) {
      if (Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return
      side.setPointerCapture(m.pointerId)
      ghost = document.getElementById('noite').appendChild(el.cloneNode(true))
      ghost.classList.add('n-ghost')
      Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
      origin = { space0: S.space, ...typeof key === 'number' ? { list: 'today', index: today(S.space).findIndex(t => t.id === key) } : { list: parentOf(key), index: parentOf(key).indexOf(key) } }
      Object.assign(drag, { key, into: null }, origin)
      emit()
      requestAnimationFrame(() => requestAnimationFrame(measure))
    }
    ghost.style.translate = `${m.clientX - x0}px ${m.clientY - y0}px`
    aim(m)
    // Over a page the ghost becomes Arc's dark card (favicon over the wrapped title), centred on the pointer.
    const over = !!drag.split?.rect
    if (over && !card) {
      card = document.getElementById('noite').appendChild(document.createElement('div'))
      card.className = 'n-drag-card'
      card.append(el.querySelector('.n-favicon')?.cloneNode(true) ?? '', Object.assign(document.createElement('span'), { textContent: el.querySelector('.n-title')?.textContent || el.title }))
    }
    ghost.style.visibility = over ? 'hidden' : ''
    card && Object.assign(card.style, { display: over ? '' : 'none', left: `${m.clientX}px`, top: `${m.clientY}px` })
    scroller ??= requestAnimationFrame(edge)
  }
  const end = commit => () => {
    for (const [type, f] of listeners) window.removeEventListener(type, f, true)
    cancelAnimationFrame(scroller)
    clearTimeout(dwell?.timer)
    card?.remove()
    if (!ghost) return
    const { list, index, space, split } = commit ? drag : {}, g = ghost.getBoundingClientRect(), g0 = ghost
    if (split) Promise.all([split.key, key].map(k => liveTab(k) ? liveTab(k) : create(S.items[k].url, { item: k }))).then(([a, n]) => addSplit(a, n, split.side))
    else if (space) typeof key === 'number' ? setMeta(key, { space }) : (parentOf(key).splice(parentOf(key).indexOf(key), 1), S.pinned[space].push(key), save())
    else if (list && (list !== origin.list || index !== origin.index || S.space !== origin.space0)) move(key, list, index)
    Object.assign(drag, { key: null, list: null, into: null, space: null, split: null, line: null })
    emit()
    requestAnimationFrame(() => {
      const to = [...document.querySelectorAll(`#noite [data-key="${key}"]:not(.n-ghost)`)].find(x => x.offsetParent)
      if (!to || split) return g0.animate([{ opacity: 1 }, { opacity: 0 }], flow()).onfinish = () => g0.remove()
      const t = to.getBoundingClientRect()
      to.animate([{ transform: `translate(${g.left - t.left}px, ${g.top - t.top}px)` }, { transform: 'none' }], flow())
      g0.remove()
    })
  }
  // Escape is the drag's alone (captured first, so Vivaldi doesn't also act on it, e.g. entering its tile mode).
  const listeners = [['pointermove', follow], ['pointerup', end(true)], ['pointercancel', end(false)], ['keydown', k => k.key === 'Escape' && (k.preventDefault(), k.stopImmediatePropagation(), end(false)())]]
  for (const [type, f] of listeners) window.addEventListener(type, f, true)
}

let flowTiming
/** The reflow motion (the --dur-flow / --ease-flow tokens) for Web Animations. */
const flow = () => flowTiming ??= (css => ({ duration: parseFloat(css.getPropertyValue('--dur-flow')), easing: css.getPropertyValue('--ease-flow') }))(getComputedStyle(document.documentElement))

/**
 * Reflows children of `ref` (rows closing, opening, reordering, drag gaps): whenever the set or order of [data-key]
 * children changes, each visible one slides from its previous layout position to its new one (FLIP: compositor-only
 * transforms, timed by the --dur-flow / --ease-flow tokens). Positions are layout offsets, so scrolling doesn't skew
 * them; a falsy ref (an inactive page) forgets them, so it never animates from stale positions.
 */
function useFlip(ref) {
  const prev = useRef(new Map())
  useLayoutEffect(() => {
    if (!ref) return prev.current = new Map()
    // Rows in closed folders aren't rendered (no layout to read); a folder's open state is part of the signature.
    const els = [...ref.current?.querySelectorAll('[data-key]') ?? []].filter(el => !el.closest('.n-folder:not(.open) > .n-children'))
    const keys = els.map(el => el.dataset.key + (el.classList.contains('open') ? '+' : ''))
    if (keys.join() === [...prev.current.keys()].join()) return
    const at = new Map(els.map((el, i) => [keys[i], [el.offsetLeft, el.offsetTop]])), top = ref.current.scrollTop, bottom = top + ref.current.clientHeight
    els.forEach((el, i) => {
      const [x, y] = at.get(keys[i]), old = prev.current.get(keys[i])
      if (old && (old[0] !== x || old[1] !== y) && y < bottom && y + el.offsetHeight > top) el.animate([{ transform: `translate(${old[0] - x}px, ${old[1] - y}px)` }, { transform: 'none' }], flow())
    })
    prev.current = at
  })
}

/** Returns favourite `keys` with the dragged entry moved to its landing slot when that is the grid (where it holds the gap). */
function preview(list, keys) {
  const out = keys.filter(k => k !== drag.key)
  if (drag.list === list && drag.key != null) out.splice(Math.min(drag.index, out.length), 0, drag.key)
  return out
}

/** Wraps a dragged unpinned tab as an item so it can preview inside saved lists. */
const tabItem = id => { const t = liveTab(id); return { id, url: t.url, title: t.title } }

/** The sidebar: window controls, URL field, favourites, swipeable space pages and the space bar. */
function Sidebar() {
  const t = activeTab(), wv = webviewOf(t), web = /^https?:/.test(t?.url)
  return html`<aside class=${cls('n-sidebar', S.hidden && !ui.peek && 'hidden', S.hidden && ui.peek != null && 'float')}
      onMouseEnter=${() => S.hidden && peek(true)} onMouseLeave=${e => S.hidden && (e.relatedTarget || e.clientY > 46 || e.clientX > 84) && peek(false)}>
    <div class="n-head">
      <div class="n-lights">${[
        ['#ff5f57', Icon.lightClose, () => chrome.windows.remove(WID)],
        ['#febc2e', Icon.lightMinus, () => chrome.windows.update(WID, { state: 'minimized' })],
        ['#28c840', Icon.lightZoom, e => chrome.windows.get(WID).then(w => chrome.windows.update(WID, { state: w.state === 'normal' ? (e.altKey ? 'maximized' : 'fullscreen') : 'normal' }))],
      ].map(([c, icon, act]) => html`<button class="n-light" style=${{ '--c': c }} onClick=${act}>${icon}</button>`)}</div>
      <button class="n-btn n-toggle" data-tip=${S.hidden ? 'Lock sidebar' : 'Hide sidebar'} data-keys="⌘ S" onClick=${toggleSidebar}>${Icon.toggle}</button>
      <button class="n-btn" data-tip="Go back" data-keys="⌘ [" disabled=${!wv?.canGoBack()} onClick=${() => chrome.tabs.goBack(t.id)}>${Icon.back}</button>
      <button class="n-btn" data-tip="Go forward" data-keys="⌘ ]" disabled=${!wv?.canGoForward()} onClick=${() => chrome.tabs.goForward(t.id)}>${Icon.forward}</button>
      <button class="n-btn" data-tip="Reload this page" data-keys="⌘ R" disabled=${!t} onClick=${() => chrome.tabs.reload(t.id)}>${Icon.reload}</button>
    </div>
    <div class=${cls('n-url', !web && 'empty')} onClick=${() => openPalette(web ? 'url' : 'new')}>
      ${web ? html`<span class="n-url-text">${host(t.url)}</span>
        <button class="n-url-btn" data-tip="Copy URL" data-keys="⇧ ⌘ C" onClick=${e => { e.stopPropagation(); copy(t.url) }}>${Icon.link}</button>
        ${S.extPins.map(actOf).filter(a => a?.enabled).map(a => html`<button key=${a.id} class="n-url-btn" data-tip=${a.name} onClick=${e => { e.stopPropagation(); runExt(a.id, e.currentTarget.getBoundingClientRect()) }} onContextMenu=${e => menu(e, extMenu(a))}><img src=${a.badgeIcon}/></button>`)}
        <button class=${cls('n-url-btn', ui.exts && 'on')} data-tip="Extensions" onClick=${e => { e.stopPropagation(); setUi({ exts: e.currentTarget.getBoundingClientRect() }) }}>${Icon.puzzle}</button>`
      : html`<span class="n-icon">${Icon.search}</span><span class="n-url-text">Search or Enter URL...</span>`}
    </div>
    <${Favorites}/>
    <${Pages}/>
    <${Footer}/>
    <div class="n-resize" onPointerDown=${resize}/>
  </aside>`
}

/**
 * Drags the sidebar's right edge, docked or peeking: it follows live (with the page edge when docked; the peek floats over
 * the page), then the shared width persists. Pointer capture keeps the peek open while dragging past its edge. The peek's
 * handle straddles its edge above the page (the floating card clips its own overflow), and reaching it keeps the peek open.
 */
const resize = e => {
  const x0 = document.querySelector('.n-sidebar').getBoundingClientRect().left, root = document.documentElement.style
  track(e, m => { S.width = clamp(m.clientX - x0, 200, 480); root.setProperty('--n-sw', `${S.width}px`); S.hidden || root.setProperty('--n-w', `${S.width}px`) }, save)
}

/** The favourites grid (global across spaces), up to four tiles per row. */
function Favorites() {
  const ref = useRef()
  useFlip(ref)
  const keys = preview(S.favorites, S.favorites)
  if (!keys.length && drag.key == null) return null
  return html`<div class="n-favs" ref=${ref} style=${{ gridTemplateColumns: `repeat(${clamp(keys.length, 1, 4)}, 1fr)` }}>
    ${keys.map((id, i) => html`<${Fav} key=${id} item=${S.items[id] ?? tabItem(id)} index=${i}/>`)}
  </div>`
}

/** A favourite tile. */
function Fav({ item, index }) {
  const t = liveTab(item.id)
  return html`<div data-key=${item.id} class=${cls('n-fav', t?.active && 'active', drag.key === item.id && 'dragging')} title=${t?.title ?? item.title}
      onClick=${() => openItem(item)} onAuxClick=${e => e.button === 1 && t && close(t)} onContextMenu=${e => menu(e, itemMenu(item))} ...${draggable(item.id)}>
    <${Favicon} src=${t?.favIconUrl || favicon(item.url)}/>
    ${t?.audible && html`<span class="n-fav-audio">${Icon.audio}</span>`}
  </div>`
}

/** Starts an inline rename of an item, folder or tab. */
const rename = id => () => setUi({ renaming: id })

/**
 * The menu head shared by tabs and saved items, in Arc's order (its Share, Change Icon and Customize Page have no
 * counterpart here): the selected tab's Copy Link shows ⇧⌘C, and Mute is greyed out while silent.
 */
const head = (t, url, id) => [
  ['Copy Link', () => copy(url), null, true, t?.active && 'shift+meta+c'],
  '-',
  ['Rename…', rename(id)],
  [t?.mutedInfo.muted ? 'Unmute' : 'Mute', () => chrome.tabs.update(t.id, { muted: !t.mutedInfo.muted }), null, !!(t?.audible || t?.mutedInfo.muted)],
]
/** Arc's split entry: the selected tab picks a page to split with; another tab (loaded first when it's an unloaded item) splits with the selected one. */
const splitEntry = (t, item) => t?.active ? ['Add Split View', () => openPalette('split', t)]
  : ['Open in Split View', async () => addSplit(activeTab(), t ?? await create(item.url, { item: item.id }, false)), null, !!activeTab()]
/** Move to ▸: the spaces (current one checked) and a new one. */
const moveTo = (inSpace, to) => ['Move to', [...S.spaces.map(s => [`${s.icon ? `${s.icon} ` : ''}${s.name}`, () => to(s.id), inSpace === s.id]), '-', ['New Space…', () => { addSpace(); to(S.space) }]]]

/** Context menu entries for a saved item (favourite or pinned), in Arc's order. */
function itemMenu(item) {
  const t = liveTab(item.id), moved = !!t && t.url !== item.url, fav = parentOf(item.id) === S.favorites
  return [
    ...head(t, t?.url ?? item.url, item.id),
    ['Edit Pinned Page', [['Reset Tab', () => chrome.tabs.update(t.id, { url: item.url }), null, moved], ['Replace Pin with Current Page', () => { item.url = t.url; save() }, null, moved]]],
    '-',
    splitEntry(t, item),
    ['Duplicate', () => newTab(item.url)],
    moveTo(itemSpace(item.id), id => move(item.id, S.pinned[id], S.pinned[id].length)),
    '-',
    ...(fav ? [['Remove Favorite', () => unpin(item.id)]] : [['Add to Favorites', () => move(item.id, S.favorites, S.favorites.length)], ['Unpin Tab', () => unpin(item.id)]]),
  ]
}

/** Context menu entries for an unpinned tab, in Arc's order. */
const tabMenu = t => {
  const list = today(t.meta.space), below = list.slice(list.indexOf(t) + 1)
  return [
    ...head(t, t.url, t.id),
    '-',
    t.ext.tiling ? ['Separate Tab from Split', () => unsplit(t)] : splitEntry(t),
    ['Duplicate', () => newTab(t.url)],
    moveTo(t.meta.space, id => setMeta(t.id, { space: id })),
    '-',
    ['Archive Tab', () => close(t)],
    ['Archive Tabs Below', () => below.forEach(x => close(x)), null, below.length > 0],
  ]
}

/** Context menu entries for space `s`, in Arc's order (its profile, live folder, sharing and export entries have no counterpart here). */
const spaceMenu = s => [
  ['Change Space Icon…', () => dialog('icon', s)], ['Rename Space…', () => dialog('rename', s)], ['Edit Theme Color…', () => dialog('theme', s)],
  '-', ['New Folder', () => addFolder(S.pinned[s.id])],
  '-', ['Delete Space', () => deleteSpace(s.id), null, S.spaces.length > 1],
]

/** The space pages strip: every space side by side (only neighbours rendered), translated to the active one. */
function Pages() {
  const i = S.spaces.indexOf(space())
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.addEventListener('wheel', swipe, { passive: false })
    return () => el.removeEventListener('wheel', swipe)
  }, [])
  return html`<div class="n-pages" ref=${ref}>
    <div class="n-strip settle" style=${{ transform: `translateX(${-100 * i}%)` }}>
      ${S.spaces.map((s, j) => html`<${Page} key=${s.id} sp=${s} near=${Math.abs(j - i) <= 1}/>`)}
    </div>
  </div>`
}

let swipe0 = null, swipeTimer
/**
 * Two-finger horizontal swipe over the pages. Tracking writes the strip transform and the frame colour blend
 * straight to the DOM (no re-render per wheel event; geometry and colours cached per gesture); release snaps to the nearest space.
 */
function swipe(e) {
  if (!swipe0 && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
  e.preventDefault()
  const g = swipe0 ??= (document.documentElement.classList.add('n-live'), { x: 0, strip: e.currentTarget.firstChild, w: e.currentTarget.clientWidth, i: S.spaces.indexOf(space()), bg: themeVars(space())['--n-bg'],
    // Only the consumers of the frame colour (window and sidebar backgrounds, page-corner masks) are painted: no inherited-variable recalc.
    paint: (c, app = document.getElementById('app').style, side = e.currentTarget.closest('.n-sidebar').style, stack = document.getElementById('webpage-stack').style) => {
      app.backgroundColor = side.backgroundColor = c
      stack.setProperty('--browserBackgroundColor', c)
    } })
  g.x = clamp(g.x - e.deltaX * (S.spaces[g.i + (g.x > 0 ? -1 : 1)] ? 1 : .3), -g.w, g.w)
  const other = S.spaces[g.i - Math.sign(g.x)]
  g.strip.classList.remove('settle')
  g.strip.style.transform = `translateX(calc(${-100 * g.i}% + ${g.x}px))`
  g.paint(other ? `color-mix(in srgb, ${(g[other.id] ??= themeVars(other)['--n-bg'])} ${Math.abs(g.x) / g.w * 100}%, ${g.bg})` : g.bg)
  clearTimeout(swipeTimer)
  swipeTimer = setTimeout(() => {
    swipe0 = null
    g.strip.classList.add('settle')
    document.documentElement.classList.remove('n-live')
    // Snapping on: glide to the target colour, kept inline until the new space's variables have rendered (no flash back).
    if (Math.abs(g.x) > g.w * .25 && other) g.paint(g[other.id]), setSpace(other.id)
    else g.strip.style.transform = `translateX(${-100 * g.i}%)`
    setTimeout(() => g.paint(''))
  }, TIMING.swipeIdle)
}

/** A space's page: its name heading the (collapsible) pinned tree, divider with Clear, New Tab and today's tabs (blank unless adjacent to the active space). */
function Page({ sp, near }) {
  const ref = useRef()
  useFlip(sp.id === S.space && ref)
  if (!near) return html`<div class="n-page"/>`
  const rows = today(sp.id), stale = rows.some(t => !t.active), keys = rows.map(t => t.id), pinned = S.pinned[sp.id]
  return html`<div class="n-page" data-space=${sp.id} ref=${ref} onContextMenu=${e => menu(e, spaceMenu(sp))}>
    <div class=${cls('n-folder n-space-head', !sp.collapsed && 'open')}>
      <div class="n-row" onClick=${() => { sp.collapsed = !sp.collapsed; save() }}><span class="n-icon n-chevron">${Icon.chevron}</span><span class="n-title">${sp.name}</span></div>
      <div class="n-children"><${Tree} list=${pinned}/></div>
    </div>
    <div class=${cls('n-divider', stale && 'clearable')}>
      <hr/>${stale && html`<button class="n-clear" data-tip="Clear unselected Today tabs" data-keys="⇧ ⌘ K" onClick=${() => clearToday(sp.id)}>Clear</button>`}
    </div>
    <div class="n-row n-newtab" onClick=${() => openPalette('new')}><span class="n-icon">${Icon.plus}</span><span class="n-title">New Tab</span></div>
    ${groups(keys).map((g, i) => g.length > 1 ? html`<${SplitRow} key=${g[0]} ids=${g}/>` : html`<${TabRow} key=${g[0]} id=${g[0]} index=${i}/>`)}
  </div>`
}

/** Groups keys sharing a Vivaldi tiling id into split rows, each where its newest tab sits (a split is one entry wherever its tabs are). */
function groups(keys) {
  const out = [], rows = new Map()
  for (const k of keys) {
    const tid = liveTab(k)?.ext.tiling?.id
    rows.has(tid) ? rows.get(tid).push(k) : (out.push([k]), tid && rows.set(tid, out.at(-1)))
  }
  return out
}

/** A saved list (pinned or a folder's children) as rows. */
const Tree = ({ list }) => list.map((id, i) => {
  const item = S.items[id] ?? tabItem(id)
  return html`<${item.children ? FolderRow : ItemRow} key=${id} item=${item} list=${list} index=${i}/>`
})

/** Inline title editor; `onDone` receives the new title (empty when cancelled with Escape). */
function Rename({ value, onDone }) {
  const ref = useSelect()
  return html`<input class="n-rename" ref=${ref} value=${value} onBlur=${e => onDone(e.target.value)} onClick=${e => e.stopPropagation()}
    onKeyDown=${e => { if (e.key === 'Escape') e.target.value = ''; if (e.key === 'Enter' || e.key === 'Escape') e.target.blur() }}/>`
}

/** A row's title, or its inline editor while renaming; `commit` stores a non-empty new title. */
const title = (id, text, commit) => ui.renaming === id
  ? html`<${Rename} value=${text} onDone=${v => { ui.renaming = null; v ? commit(v) : emit() }}/>`
  : html`<span class="n-title">${text}</span>`

/** A tab row's trailing buttons, as in Arc: the audio toggle (when playing) and close (unload when pinned) for live tab `t`. */
const rowButtons = (t, pinned) => html`
  ${t?.audible && html`<button class="n-audio" onClick=${e => { e.stopPropagation(); chrome.tabs.update(t.id, { muted: !t.mutedInfo.muted }) }}>${t.mutedInfo.muted ? Icon.muted : Icon.audio}</button>`}
  ${t && html`<button class="n-close" data-tip=${pinned ? 'Close and Keep Pinned' : 'Archive this tab'} data-keys=${pinned ? '⌘ W' : null} onClick=${e => { e.stopPropagation(); close(t) }}>${pinned ? Icon.minus : Icon.close}</button>`}`

/** A pinned folder row and its children (revealed while open). */
function FolderRow({ item, list, index }) {
  const entries = [['Rename…', rename(item.id)], ['New Folder Inside', () => addFolder(item.children)], '-', ['Delete Folder', () => unpin(item.id)]]
  return html`<div data-key=${item.id} class=${cls('n-folder', item.open && 'open', drag.into === item.id && 'drop-into')}>
    <div class="n-row" onClick=${() => { item.open = !item.open; save() }}
        onDblClick=${rename(item.id)} onContextMenu=${e => menu(e, entries)} ...${draggable(item.id)}>
      <span class="n-icon n-chevron">${Icon.chevron}</span>
      ${title(item.id, item.title, v => { item.title = v; save() })}
      <button class="n-more" onClick=${e => menu(e, entries, e.currentTarget)}>${Icon.more}</button>
    </div>
    <div class="n-children"><${Tree} list=${item.children}/></div>
  </div>`
}

/** A pinned tab row; a tab navigated away from its pinned URL shows "/" and offers going back. */
function ItemRow({ item, list, index }) {
  const t = liveTab(item.id), moved = t && t.url !== item.url
  return html`<div data-key=${item.id} class=${cls('n-row', t?.active && 'active', !t && 'unloaded', drag.split?.key === item.id && !drag.split.rect && 'split-into')}
      data-tip=${ui.renaming === item.id ? null : t?.title ?? item.title} data-sub="Double-click to rename"
      onClick=${() => openItem(item)} onAuxClick=${e => e.button === 1 && t && close(t)} onDblClick=${rename(item.id)}
      onContextMenu=${e => menu(e, itemMenu(item))} ...${draggable(item.id)}>
    <span class="n-icon" data-tip=${moved ? 'Back to Pinned URL' : null} onClick=${moved ? e => { e.stopPropagation(); chrome.tabs.update(t.id, { url: item.url }) } : null}>
      ${moved && html`<span class="n-reset">${Icon.back}</span>`}<${Favicon} src=${t?.favIconUrl || favicon(item.url)}/>
    </span>
    ${moved && html`<span class="n-slash">/</span>`}
    ${title(item.id, moved ? t.title : item.title, v => { item.title = v; save() })}
    ${rowButtons(t, true)}
  </div>`
}

/** An unpinned tab row. */
function TabRow({ id, index }) {
  const t = liveTab(id)
  return html`<div data-key=${id} class=${cls('n-row', t.active && 'active', drag.split?.key === id && !drag.split.rect && 'split-into')} data-tip=${ui.renaming === id ? null : t.title} data-sub="Double-click to rename"
      onClick=${() => activate(t)} onAuxClick=${e => e.button === 1 && close(t)} onDblClick=${rename(id)}
      onContextMenu=${e => menu(e, tabMenu(t))} ...${draggable(id)}>
    <span class="n-icon"><${Favicon} src=${t.favIconUrl}/></span>
    ${title(id, t.title, v => setMeta(id, { title: v }))}
    ${rowButtons(t)}
  </div>`
}

/** A split view shown as one sidebar row holding a mini-tab per pane. */
function SplitRow({ ids }) {
  const list = ids.map(liveTab).sort((a, b) => a.ext.tiling.index - b.ext.tiling.index)
  return html`<div data-key=${ids[0]} class=${cls('n-split', list.some(t => t.active) && 'active', ids.includes(drag.split?.key) && !drag.split.rect && 'split-into')}>
    ${list.map(t => html`<div class=${cls('n-pane', t.active && 'focused')} title=${t.title} onClick=${() => activate(t)} onContextMenu=${e => menu(e, tabMenu(t))}>
      <span class="n-icon"><${Favicon} src=${t.favIconUrl}/></span><span class="n-title">${t.title}</span>
      <button class="n-close" data-tip="Remove Tab from Split View" onClick=${e => { e.stopPropagation(); close(t) }}>${Icon.close}</button>
    </div>`)}
  </div>`
}

const ago = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
/** Arc's library button: hovering it shows your recent downloads above the bottom bar (one click opens a file; the button opens all downloads). */
function Library() {
  const [list, setList] = useState(null), timer = useRef()
  const show = () => { clearTimeout(timer.current); chrome.downloads.search({ orderBy: ['-startTime'], limit: 6, state: 'complete' }).then(ds => Promise.all(ds.map(d => chrome.downloads.getFileIcon(d.id, { size: 32 }).then(icon => ({ ...d, icon }), () => d)))).then(setList) }
  const when = t => { const m = (Date.now() - new Date(t)) / 6e4; return m < 60 ? ago.format(-Math.round(m), 'minute') : m < 1440 ? ago.format(-Math.round(m / 60), 'hour') : ago.format(-Math.round(m / 1440), 'day') }
  return html`<div onMouseEnter=${show} onMouseLeave=${() => timer.current = setTimeout(() => setList(null), 150)}>
    ${list?.length > 0 && html`<div class="n-recent">${list.map(d => html`<button key=${d.id} class="n-recent-row" onClick=${() => chrome.downloads.open(d.id)}>
      <img src=${d.icon}/><span><b>${d.filename.split('/').pop()}</b><small>${when(d.endTime)}</small></span></button>`)}</div>`}
    <button class=${cls('n-btn', list && 'on')} onClick=${() => newTab('chrome://downloads')}>${Icon.libraryFill}</button>
  </div>`
}

/** The bottom bar: library, space icons and the new-item menu. */
function Footer() {
  return html`<div class="n-foot">
    <${Library}/>
    <div class="n-spaces">
      ${S.spaces.map((s, i) => html`<button key=${s.id} class=${cls('n-space', s.id === S.space && 'active', drag.space === s.id && 'on')} data-tip=${s.name} data-keys=${i < 9 ? `⌃ ${i + 1}` : null}
          onClick=${() => setSpace(s.id)} onContextMenu=${e => menu(e, spaceMenu(s))}>
        ${s.icon ? html`<span class="n-emoji">${s.icon}</span>` : html`<i class="n-dot"/>`}
      </button>`)}
    </div>
    <button class="n-btn" onClick=${e => menu(e, [['New Space', addSpace], ['New Folder', addFolder], '-', ['New Split', () => openPalette('split', activeTab()), null, !!activeTab(), 'ctrl+shift+='], ['New Tab', () => openPalette('new'), null, true, 'meta+t']], e.currentTarget)}>${Icon.plusLarge}</button>
  </div>`
}
