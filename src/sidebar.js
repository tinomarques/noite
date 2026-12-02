const cls = (...c) => c.filter(Boolean).join(' ')

/** Re-renders the calling component on every store change. */
function useStore() {
  const [, force] = useReducer(x => x + 1, 0)
  useLayoutEffect(() => (subs.add(force), () => subs.delete(force)), [])
}

/** Returns Arc's short URL label: the host without "www.", or the full URL for non-web pages. */
const host = url => {
  if (!url) return ''
  const u = new URL(url)
  return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : url
}

/** Returns the <webview> rendering a tab (for history state). */
const webview = t => t && document.querySelector(`webview[tab_id="${t.id}"]`)

/** Copies text and confirms with a toast. */
const copy = (text, label = 'Copied URL to clipboard') => { navigator.clipboard.writeText(text); toast(label) }

let toastTimer
/** Shows a short-lived confirmation pill. */
const toast = text => { ui.toast = text; emit(); clearTimeout(toastTimer); toastTimer = setTimeout(() => { ui.toast = null; emit() }, 1800) }

let menuActions = []
/** Shows a native context menu at the pointer (or under `anchor`); entries are [label, handler, checked?] or '-' separators. */
function menu(e, entries, anchor) {
  e.preventDefault()
  e.stopPropagation()
  menuActions = entries.map(x => x[1])
  const onAction = a => menuActions[a.id]?.()
  const onClose = () => { vivaldi.menubarMenu.onAction.removeListener(onAction); vivaldi.menubarMenu.onClose.removeListener(onClose) }
  vivaldi.menubarMenu.onAction.addListener(onAction)
  vivaldi.menubarMenu.onClose.addListener(onClose)
  const r = anchor?.getBoundingClientRect() ?? { x: e.clientX, y: e.clientY, width: 0, height: 0 }
  vivaldi.contextMenu.show({
    windowId: WID, documentId: -1, forceViews: false, origin: anchor ? 'topLeft' : 'pointer', icons: [],
    rect: { x: Math.round(r.x), y: Math.round(r.y + r.height), width: 0, height: 0 },
    children: entries.map((x, id) => x === '-' ? { separator: {} } : { item: { id, name: x[0], type: x.length > 2 ? 'checkbox' : 'command', checked: !!x[2], enabled: true } }),
  })
}

/** Favicon with a globe fallback for missing or broken icons. */
function Favicon({ src }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])
  return src && !broken ? html`<img class="n-favicon" src=${src} onError=${() => setBroken(true)}/>` : html`<span class="n-favicon">${Icon.globe}</span>`
}

/** Current drag: the dragged key plus the previewed drop target `{ list, index }`. */
const drag = { key: null, list: null, index: 0 }

/** Commits the previewed drop. */
const drop = e => { e.preventDefault(); e.stopPropagation(); const { key, list, index } = drag; drag.key = drag.list = null; move(key, list, index) }

/** Drag handlers for a sidebar entry: hovering a slot previews the drop live (rows slide apart), Arc-style. */
const draggable = (key, list, index, intoFolder) => ({
  draggable: true,
  onDragStart: e => { drag.key = key; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', '') },
  onDragEnd: () => { drag.key = drag.list = null; emit() },
  onDragOver: e => {
    if (drag.key == null) return
    e.preventDefault()
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect(), y = (e.clientY - r.top) / r.height, x = (e.clientX - r.left) / r.width
    const [l, i] = intoFolder && y > .25 && y < .75 ? [intoFolder, intoFolder.length] : [list, index + ((list === S.favorites ? x : y) > .5)]
    if (l !== drag.list || i !== drag.index) Object.assign(drag, { list: l, index: i }), emit()
  },
  onDrop: drop,
})

/** Drop target for an empty list (or the space below a list's rows). */
const dropZone = (list, index) => ({
  onDragOver: e => {
    if (drag.key == null) return
    e.preventDefault()
    if (drag.list !== list || drag.index !== index) Object.assign(drag, { list, index }), emit()
  },
  onDrop: drop,
})

/** Animates children of `ref` from their previous positions to their new ones (FLIP, compositor-only), keyed by data-key. */
function useFlip(ref) {
  const rects = useRef(new Map())
  useLayoutEffect(() => {
    const next = new Map()
    for (const el of ref.current?.querySelectorAll('[data-key]') ?? []) {
      const r = el.getBoundingClientRect(), old = rects.current.get(el.dataset.key)
      next.set(el.dataset.key, r)
      if (old && drag.key != null && (old.top !== r.top || old.left !== r.left))
        el.animate([{ transform: `translate(${old.left - r.left}px, ${old.top - r.top}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.25,1.25,.4,1)' })
    }
    rects.current = next
  })
}

/** Returns `keys` reordered to preview the in-flight drag over `list` (dragged key moved to the hovered slot). */
function preview(list, keys) {
  const out = keys.filter(k => k !== drag.key), from = keys.indexOf(drag.key)
  if (drag.list === list && drag.key != null) out.splice(Math.min(drag.index - (from > -1 && from < drag.index), out.length), 0, drag.key)
  return out
}

function Sidebar({ floating }) {
  const t = activeTab(), wv = webview(t)
  return html`<aside class=${cls('n-sidebar', floating && 'floating')} style=${{ width: S.width }}>
    <div class="n-head">
      <button class="n-btn n-toggle" data-tip="Toggle Sidebar" data-keys="⌘ S" onClick=${toggleSidebar}>${Icon.toggle}</button>
      <button class="n-btn" data-tip="Go Back" data-keys="⌘ [" disabled=${!wv?.canGoBack()} onClick=${() => chrome.tabs.goBack(t.id)}>${Icon.back}</button>
      <button class="n-btn" data-tip="Go Forward" data-keys="⌘ ]" disabled=${!wv?.canGoForward()} onClick=${() => chrome.tabs.goForward(t.id)}>${Icon.forward}</button>
      <button class="n-btn" data-tip="Reload Page" data-keys="⌘ R" disabled=${!t} onClick=${() => chrome.tabs.reload(t.id)}>${Icon.reload}</button>
    </div>
    <div class="n-url" onClick=${() => openPalette('url')}>
      <span class="n-url-text">${host(t?.url)}</span>
      ${t && html`<button class="n-url-btn" data-tip="Copy URL" data-keys="⇧ ⌘ C" onClick=${e => { e.stopPropagation(); copy(t.url) }}>${Icon.link}</button>
        <button class="n-url-btn" data-tip="Site Settings" onClick=${e => { e.stopPropagation(); newTab(`chrome://settings/content/siteDetails?site=${encodeURIComponent(new URL(t.url).origin)}`) }}>${Icon.sliders}</button>`}
    </div>
    <${Favorites}/>
    <${Pages}/>
    <${Footer}/>
    ${!floating && html`<div class="n-resize" onPointerDown=${resize}/>`}
  </aside>`
}

/** Drags the sidebar's right edge to resize it. */
function resize(e) {
  e.target.setPointerCapture(e.pointerId)
  e.target.onpointermove = m => { S.width = Math.max(200, Math.min(480, m.clientX)); emit() }
  e.target.onpointerup = () => { e.target.onpointermove = null; save() }
}

function Favorites() {
  const ref = useRef()
  useFlip(ref)
  const keys = preview(S.favorites, S.favorites)
  if (!keys.length && drag.key == null) return null
  return html`<div class="n-favs" ref=${ref} style=${{ gridTemplateColumns: `repeat(${Math.min(Math.max(keys.length, 1), 4)}, 1fr)` }} ...${dropZone(S.favorites, keys.length)}>
    ${keys.map((id, i) => html`<${Fav} key=${id} item=${S.items[id] ?? tabItem(id)} index=${i}/>`)}
  </div>`
}

/** Wraps a dragged unpinned tab as a transient item so it can preview inside saved lists. */
const tabItem = id => { const t = tabs.find(t => t.id === id); return { id, url: t?.url, title: t?.title, favicon: t?.favIconUrl, preview: true } }

function Fav({ item, index }) {
  const t = item.preview ? tabs.find(x => x.id === item.id) : liveTab(item.id)
  return html`<div data-key=${item.id} class=${cls('n-fav', t?.active && 'active', drag.key === item.id && 'dragging')} data-tip=${t?.title ?? item.title}
      onClick=${() => openItem(item)} onAuxClick=${e => e.button === 1 && t && close(t)} onContextMenu=${e => menu(e, itemMenu(item))} ...${draggable(item.id, S.favorites, index)}>
    <${Favicon} src=${t?.favIconUrl || item.favicon}/>
    ${t?.audible && html`<span class="n-fav-audio">${Icon.audio}</span>`}
  </div>`
}

/** Context menu entries for a saved item (favourite or pinned). */
const itemMenu = item => [
  ...(liveTab(item.id) ? [['Close Tab', () => close(liveTab(item.id))]] : []),
  ['Copy Link', () => copy(item.url)],
  ['Rename…', () => { item.editing = true; emit() }],
  ...(liveTab(item.id) && liveTab(item.id).url !== item.url ? [['Reset to Pinned URL', () => chrome.tabs.update(liveTab(item.id).id, { url: item.url })], ['Update Pinned URL', () => { item.url = liveTab(item.id).url; save() }]] : []),
  '-',
  ...(parentOf(item.id) === S.favorites
    ? [['Remove from Favorites', () => unpin(item.id)]]
    : [['Add to Favorites', () => move(item.id, S.favorites, S.favorites.length)], ['Unpin', () => unpin(item.id)]]),
]

/** Context menu entries for an unpinned tab. */
const tabMenu = t => [
  ['Copy Link', () => copy(t.url)],
  ['Rename…', () => { ui.renaming = t.id; emit() }],
  ['Duplicate', () => newTab(t.url)],
  '-',
  ['Pin Tab', () => pin(t)],
  ['Add to Favorites', () => pin(t, S.favorites)],
  t.ext.tiling ? ['Remove from Split View', () => unsplit(t)] : ['Open in Split View', () => openPalette('split', t)],
  ...S.spaces.filter(s => s.id !== t.meta.space).map(s => [`Move to ${s.name}`, () => setMeta(t.id, { space: s.id })]),
  '-',
  ['Archive Tab', () => close(t)],
]

/** The space pages strip: every space side by side (only neighbours rendered), translated to the active one. */
function Pages() {
  const i = S.spaces.findIndex(s => s.id === S.space)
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

let swipeX = null, swipeTimer
/**
 * Two-finger horizontal swipe over the pages. Tracking writes the strip transform and the frame colour blend
 * straight to the DOM (no re-render per wheel event); release snaps to the nearest space.
 */
function swipe(e) {
  if (swipeX == null && Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
  e.preventDefault()
  const strip = e.currentTarget.firstChild, w = e.currentTarget.clientWidth, root = document.documentElement
  const i = S.spaces.findIndex(s => s.id === S.space), edge = !S.spaces[i + (swipeX > 0 ? -1 : 1)]
  swipeX = Math.max(-w, Math.min(w, (swipeX ?? 0) - e.deltaX * (edge ? .3 : 1)))
  const other = S.spaces[i - Math.sign(swipeX)]
  strip.classList.remove('settle')
  strip.style.transform = `translateX(calc(${-100 * i}% + ${swipeX}px))`
  root.classList.add('n-swiping')
  if (other) root.style.setProperty('--n-bg', `color-mix(in srgb, ${themeVars(other, ui.sysDark)['--n-bg']} ${Math.abs(swipeX) / w * 100}%, ${themeVars(space(), ui.sysDark)['--n-bg']})`)
  clearTimeout(swipeTimer)
  swipeTimer = setTimeout(() => {
    const next = Math.abs(swipeX) > w * .25 && other
    swipeX = null
    strip.classList.add('settle')
    root.classList.remove('n-swiping')
    if (next) return setSpace(next.id)
    strip.style.transform = `translateX(${-100 * i}%)`
    root.style.setProperty('--n-bg', themeVars(space(), ui.sysDark)['--n-bg'])
  }, 90)
}

function Page({ sp, near }) {
  const ref = useRef()
  useFlip(ref)
  if (!near) return html`<div class="n-page"/>`
  const rows = today(sp.id), keys = preview('today', rows.map(t => t.id)), pinned = S.pinned[sp.id]
  return html`<div class="n-page" ref=${ref}>
    <${Tree} list=${pinned} depth=${0}/>
    <div class=${cls('n-divider', rows.length > 0 && 'clearable')} ...${dropZone(pinned, pinned.length)}>
      <hr/>${rows.length > 0 && html`<button class="n-clear" data-tip="Archive all unpinned tabs" onClick=${() => rows.forEach(t => close(t))}>${Icon.clear}<span>Clear</span></button>`}
    </div>
    <div class="n-row n-newtab" onClick=${() => openPalette('new')}><span class="n-icon">${Icon.plus}</span><span class="n-title">New Tab</span></div>
    ${groups(keys).map((g, i) => g.length > 1 ? html`<${SplitRow} key=${g[0]} ids=${g}/>` : html`<${TabRow} key=${g[0]} id=${g[0]} index=${i}/>`)}
    <div class="n-fill" ...${dropZone('today', rows.length)}/>
  </div>`
}

/** Groups consecutive keys sharing a Vivaldi tiling id into split rows. */
function groups(keys) {
  const out = []
  for (const k of keys) {
    const tid = tabs.find(t => t.id === k)?.ext.tiling?.id, last = out.at(-1)
    tid && last && tabs.find(t => t.id === last[0])?.ext.tiling?.id === tid ? last.push(k) : out.push([k])
  }
  return out
}

function Tree({ list, depth }) {
  return preview(list, list).map((id, i) => {
    const item = S.items[id] ?? tabItem(id)
    return item.children ? html`<${FolderRow} key=${id} item=${item} list=${list} index=${i} depth=${depth}/>` : html`<${ItemRow} key=${id} item=${item} list=${list} index=${i} depth=${depth}/>`
  })
}

/** Inline title editor for items, folders and tabs; `onDone` receives the new title (or null when cancelled). */
function Rename({ value, onDone }) {
  const ref = useRef()
  useEffect(() => { ref.current.focus(); ref.current.select() }, [])
  return html`<input class="n-rename" ref=${ref} value=${value} onBlur=${e => onDone(e.target.value)} onClick=${e => e.stopPropagation()}
    onKeyDown=${e => e.key === 'Enter' ? e.target.blur() : e.key === 'Escape' && onDone(null)}/>`
}

/** Ends an item's inline rename. */
const renamed = item => v => { if (v) item.title = v; delete item.editing; save() }

/** Trailing hover buttons: "…" (the row's menu) and close. */
const rowButtons = (entries, close, pinned) => html`
  <button class="n-more" data-tip="More" onClick=${e => menu(e, entries, e.currentTarget)}>${Icon.more}</button>
  ${close && html`<button class="n-close" data-tip=${pinned ? 'Close and Keep Pinned' : 'Archive this tab'} data-keys="⌘ W" onClick=${e => { e.stopPropagation(); close() }}>${pinned ? Icon.minus : Icon.close}</button>`}`

function FolderRow({ item, list, index, depth }) {
  const entries = [['Rename…', () => { item.editing = true; emit() }], ['New Folder Inside', () => addFolder(item.children)], '-', ['Delete Folder', () => unpin(item.id)]]
  return html`<div data-key=${item.id} class=${cls('n-folder', item.open && 'open')}>
    <div class=${cls('n-row', drag.list === item.children && 'drop-into')} style=${{ paddingLeft: 10 + depth * 16 }} onClick=${() => { item.open = !item.open; save() }}
        onDblClick=${() => { item.editing = true; emit() }} onContextMenu=${e => menu(e, entries)} ...${draggable(item.id, list, index, item.children)}>
      <span class="n-icon n-chevron">${Icon.chevron}</span>
      ${item.editing ? html`<${Rename} value=${item.title} onDone=${renamed(item)}/>` : html`<span class="n-title">${item.title}</span>`}
      ${rowButtons(entries)}
    </div>
    ${item.open && html`<div class="n-children"><${Tree} list=${item.children} depth=${depth + 1}/></div>`}
  </div>`
}

function ItemRow({ item, list, index, depth }) {
  const t = item.preview ? tabs.find(x => x.id === item.id) : liveTab(item.id)
  const moved = t && !item.preview && t.url !== item.url
  return html`<div data-key=${item.id} class=${cls('n-row', 'n-tab', t?.active && 'active', !t && 'unloaded', drag.key === item.id && 'dragging')}
      style=${{ paddingLeft: 10 + depth * 16 }} data-tip=${item.editing ? null : t?.title ?? item.title} data-sub="Double-click to rename"
      onClick=${() => openItem(item)} onAuxClick=${e => e.button === 1 && t && close(t)} onDblClick=${() => { item.editing = true; emit() }}
      onContextMenu=${e => menu(e, itemMenu(item))} ...${draggable(item.id, list, index)}>
    <span class="n-icon" data-tip=${moved ? 'Back to Pinned URL' : null} onClick=${moved ? e => { e.stopPropagation(); chrome.tabs.update(t.id, { url: item.url }) } : null}>
      <${Favicon} src=${t?.favIconUrl || item.favicon}/>${moved && html`<span class="n-reset">${Icon.back}</span>`}
    </span>
    ${moved && html`<span class="n-slash">/</span>`}
    ${item.editing ? html`<${Rename} value=${item.title} onDone=${renamed(item)}/>` : html`<span class="n-title">${moved ? t.title : item.title}</span>`}
    ${t?.audible && html`<button class="n-audio" onClick=${e => { e.stopPropagation(); chrome.tabs.update(t.id, { muted: !t.mutedInfo.muted }) }}>${t.mutedInfo.muted ? Icon.muted : Icon.audio}</button>`}
    ${rowButtons(itemMenu(item), t && (() => close(t)), true)}
  </div>`
}

function TabRow({ id, index }) {
  const t = tabs.find(x => x.id === id) ?? tabs.find(x => x.meta.item === id)
  if (!t) return null
  const title = t.meta.title ?? t.title
  return html`<div data-key=${id} class=${cls('n-row', 'n-tab', t.active && 'active', drag.key === id && 'dragging')} data-tip=${ui.renaming === t.id ? null : title} data-sub="Double-click to rename"
      onClick=${() => activate(t)} onAuxClick=${e => e.button === 1 && close(t)} onDblClick=${() => { ui.renaming = t.id; emit() }}
      onContextMenu=${e => menu(e, tabMenu(t))} ...${draggable(id, 'today', index)}>
    <span class="n-icon"><${Favicon} src=${t.favIconUrl}/></span>
    ${ui.renaming === t.id
      ? html`<${Rename} value=${title} onDone=${v => { ui.renaming = null; v ? setMeta(t.id, { title: v }) : emit() }}/>`
      : html`<span class="n-title">${title}</span>`}
    ${t.audible && html`<button class="n-audio" onClick=${e => { e.stopPropagation(); chrome.tabs.update(t.id, { muted: !t.mutedInfo.muted }) }}>${t.mutedInfo.muted ? Icon.muted : Icon.audio}</button>`}
    ${rowButtons(tabMenu(t), () => close(t))}
  </div>`
}

/** A split view shown as one sidebar row holding a mini-tab per pane. */
function SplitRow({ ids }) {
  const list = ids.map(id => tabs.find(t => t.id === id)).sort((a, b) => a.ext.tiling.index - b.ext.tiling.index)
  return html`<div data-key=${ids[0]} class=${cls('n-split', list.some(t => t.active) && 'active')}>
    ${list.map(t => html`<div class=${cls('n-pane', t.active && 'focused')} data-tip=${t.title} onClick=${() => activate(t)} onContextMenu=${e => menu(e, tabMenu(t))}>
      <span class="n-icon"><${Favicon} src=${t.favIconUrl}/></span><span class="n-title">${t.meta.title ?? t.title}</span>
      <button class="n-close" data-tip="Close Split Pane" onClick=${e => { e.stopPropagation(); close(t) }}>${Icon.close}</button>
    </div>`)}
  </div>`
}

/** Context menu entries for a space. */
const spaceMenu = s => [
  ['Edit Theme Color…', () => { ui.dialog = { kind: 'theme', sp: s }; emit() }],
  ['Rename Space…', () => { ui.dialog = { kind: 'rename', sp: s }; emit() }],
  ['Change Icon…', () => { ui.dialog = { kind: 'icon', sp: s }; emit() }],
  ...(S.spaces.length > 1 ? ['-', ['Delete Space', () => deleteSpace(s.id)]] : []),
]

function Footer() {
  return html`<div class="n-foot">
    <button class=${cls('n-btn', ui.archive && 'on')} data-tip="Archived Tabs" onClick=${() => { ui.archive = !ui.archive; emit() }}>${Icon.library}</button>
    <div class="n-spaces">
      ${S.spaces.map((s, i) => html`<button key=${s.id} class=${cls('n-space', s.id === S.space && 'active')} data-tip=${s.name} data-keys=${i < 9 ? `⌃ ${i + 1}` : null} data-place="above"
          onClick=${() => setSpace(s.id)} onContextMenu=${e => menu(e, spaceMenu(s))}>
        ${s.icon ? html`<span class="n-emoji">${s.icon}</span>` : html`<i class="n-dot"/>`}
      </button>`)}
    </div>
    <button class="n-btn" data-tip="New Space" onClick=${addSpace}>${Icon.plus}</button>
  </div>`
}
