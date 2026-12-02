const HOUR = 36e5
const uid = () => crypto.randomUUID()
const SPACE_COLORS = ['#fc832f', '#7b8cde', '#3fb27f', '#e45f86', '#b48ae0', '#e0b13a', '#4aa8d8', '#8a8f98']

/** Persisted state: spaces, the global favourites, each space's pinned tree, the item records, pinned extensions and settings. */
let S
/** Archived tabs, newest first (persisted separately so ordinary saves stay small; thumbnails live under `thumb.<id>`). */
let archived = []
/** This window's live tabs, each annotated with its parsed vivExtData (`ext`), our slice of it (`meta`) and its display title. */
let tabs = []
/** Live tabs keyed by tab id and by the saved item they show (item ids are strings, tab ids numbers). */
let byKey = new Map()
/** Transient UI state: open palette/dialog (spaces by id), extensions popover (its anchor rect) and extension popup, archive view, toast, inline rename target, and the hidden sidebar's peek (null: riding the page edge, false: floating, parked off-screen, true: floating in view). */
const ui = { palette: null, dialog: null, exts: null, popup: null, archive: false, toast: null, peek: null, renaming: null }
const subs = new Set(), cleanups = [], darkQuery = matchMedia('(prefers-color-scheme: dark)')
/** Tabs being closed by us: id → { t, auto, thumb }, so rows vanish at once and the archive entry keeps its details. */
const closing = new Map()
let WID, refreshTimer, saveTimer, archiveTimer, activeId

/** Subscribes to a chrome/vivaldi event, remembering how to unsubscribe on teardown. */
const on = (event, fn) => { event.addListener(fn); cleanups.push(() => event.removeListener(fn)) }

/** Re-renders subscribed views. */
const emit = () => subs.forEach(f => f())

/** Patches the transient UI state and re-renders. */
const setUi = patch => { Object.assign(ui, patch); emit() }

/** Persists the state once per burst of changes, stamped with this window so its own echo is told apart from other windows' edits. */
const persist = () => saveTimer ??= setTimeout(() => { saveTimer = null; S.by = WID; chrome.storage.local.set({ noite: S }) })

/** Re-renders now and persists the state. */
const save = () => { emit(); persist() }

/** Persists the archive once per burst of closes (e.g. "Clear"), stamped like the state (as `{ by, list }`). */
const saveArchive = () => archiveTimer ??= setTimeout(() => { archiveTimer = null; chrome.storage.local.set({ 'noite-archive': { by: WID, list: archived } }) })

/** Parses a tab's vivExtData (Vivaldi's per-tab JSON, persisted with the session). */
const extOf = t => JSON.parse(t.vivExtData || '{}')

/** A page's favicon from the browser's favicon cache (works for unloaded and archived pages too). */
const favicon = url => `chrome://favicon/size/16@2x/${url}`

/** Replaces the tab list and its lookup index. */
function setTabs(list) {
  tabs = list
  byKey = new Map(list.flatMap(t => t.meta.item ? [[t.id, t], [t.meta.item, t]] : [[t.id, t]]))
}

/**
 * Re-reads this window's tabs once per frame-sized burst of tab events (reusing unchanged vivExtData parses), then
 * re-renders. Orphans (tabs from before the mod, new tabs Vivaldi opened, or tabs bound to a deleted space or item)
 * join the active space here, in one place, the moment their vivExtData is first seen.
 */
const refresh = () => refreshTimer ??= setTimeout(async () => {
  refreshTimer = null
  setTabs((await chrome.tabs.query({ windowId: WID })).filter(t => !closing.has(t.id)).map(t => {
    const old = byKey.get(t.id), fresh = old?.vivExtData !== t.vivExtData, ext = fresh ? extOf(t) : old.ext
    let meta = ext.noite ?? {}
    if (fresh && !S.items[meta.item] && !S.spaces.some(s => s.id === meta.space)) setMeta(t.id, meta = { space: S.space, item: null })
    return { ...t, title: meta.title ?? t.title, ext, meta }
  }))
  emit()
}, 16)

/** Loads the persisted state, creating a first space on first run. */
async function load() {
  const got = await chrome.storage.local.get(['noite', 'noite-archive'])
  archived = got['noite-archive']?.list ?? []
  S = got.noite
  if (S) return void (S.extPins ??= [])
  const id = uid()
  S = { spaces: [newSpace(id, 'Personal', 0)], space: id, favorites: [], pinned: { [id]: [] }, items: {}, extPins: [], archiveAfter: 24 * HOUR, width: 274, hidden: false }
  persist()
}

/** A space record: name, emoji icon, 1–3 theme colours, intensity, grain and appearance mode. */
const newSpace = (id, name, n) => ({ id, name, icon: '', colors: [SPACE_COLORS[n % SPACE_COLORS.length]], intensity: .33, grain: 0, mode: 'auto' })

/** Edits a tab's vivExtData through a mutating callback. */
async function setExt(id, edit) {
  // Applied to the local copy at once (refresh keeps it until the browser's echo replaces it), so nothing renders stale.
  const local = byKey.get(id)
  if (local) { edit(local.ext); local.meta = local.ext.noite ?? {}; setTabs(tabs); emit() }
  const ext = extOf(await chrome.tabs.get(id))
  edit(ext)
  await chrome.tabs.update(id, { vivExtData: JSON.stringify(ext) })
}
/** Merges `patch` into our slice of a tab's vivExtData. */
const setMeta = (id, patch) => setExt(id, e => e.noite = { ...e.noite, ...patch })

/** The active space. */
const space = () => S.spaces.find(s => s.id === S.space)
/** Finds a live tab by tab id, or the tab showing a saved item. */
const liveTab = id => byKey.get(id)
/** This window's focused tab. */
const activeTab = () => tabs.find(t => t.active)
/** All folder items. */
const folders = () => Object.values(S.items).filter(i => i.children)

/** Returns the array holding an item id: the favourites, a space's pinned list or a folder. */
const parentOf = id => [S.favorites, ...Object.values(S.pinned), ...folders().map(f => f.children)].find(l => l.includes(id))

/** Returns the space an item lives in (null for favourites). */
function itemSpace(id) {
  for (let p = parentOf(id), f; p; p = parentOf(f.id)) {
    if (p === S.favorites) return null
    const s = Object.keys(S.pinned).find(k => S.pinned[k] === p)
    if (s) return s
    f = folders().find(f => f.children === p)
  }
}

/** Returns the space a tab belongs to (null for favourites). */
const tabSpace = t => t.meta.item ? itemSpace(t.meta.item) : t.meta.space

/** Lists a space's unpinned tabs, newest first (Vivaldi appends new tabs, so the highest index is the newest). */
const today = id => tabs.filter(t => !t.meta.item && t.meta.space === id).sort((a, b) => b.index - a.index)

/** Opens a URL in a new, focused tab carrying our metadata from the start. */
const create = (url, meta) => chrome.tabs.create({ url, active: true, vivExtData: JSON.stringify({ noite: meta }) })

/** Opens a URL as the newest unpinned tab of the active space. */
const newTab = url => create(url, { space: S.space })
/** Focuses a tab. */
const activate = t => chrome.tabs.update(t.id, { active: true })

/** Focuses an item's tab, loading its saved URL when it has none. */
const openItem = item => liveTab(item.id) ? activate(liveTab(item.id)) : create(item.url, { item: item.id })

/** Archives a space's Today tabs except the selected one (Arc's "Clear"). */
const clearToday = id => today(id).filter(t => !t.active).forEach(t => close(t))

/**
 * Closes a tab after selecting the row below it (or above, for the last row), as Arc does.
 * Unpinned tabs land in the archive (see watchTabs); pinned ones just unload and stay in the sidebar.
 */
async function close(t, auto = false) {
  if (!t.meta.item) {
    const list = today(t.meta.space), i = list.indexOf(t), next = list[i + 1] ?? list[i - 1]
    // The row below takes the selection in the same frame the row disappears (no frame without an active tab).
    if (t.active && next) next.active = true, activate(next)
    // The row disappears at once; the archive thumbnail is captured before the tab really goes.
    const c = { t, auto }
    closing.set(t.id, c)
    setTabs(tabs.filter(x => x !== t))
    emit()
    // Captured at the page's own shape, tall enough for the archive's portrait tiles. Discarded or crashed tabs can't be captured; the archive then falls back to Vivaldi's own thumbnail.
    c.thumb = await vivaldi.thumbnails.captureTab(t.id, { width: Math.round(800 * t.width / t.height), height: 800, encodeFormat: 'jpg', encodeQuality: 60, saveToDisk: false }).catch(() => null)
  }
  await chrome.tabs.remove(t.id)
}

/** Turns a tab into a saved item inside `list` (pinned list, folder or favourites) at `index`. */
function pin(t, list = S.pinned[S.space], index = list.length) {
  const id = uid()
  S.items[id] = { id, url: t.url, title: t.title }
  list.splice(index, 0, id)
  setMeta(t.id, { item: id })
  save()
}

/** Deletes an item (and a folder's descendants); their live tabs become unpinned tabs at tab `index` (default: the top of today). */
function unpin(id, index = -1) {
  const item = S.items[id], p = parentOf(id)
  item.children?.slice().forEach(c => unpin(c))
  p.splice(p.indexOf(id), 1)
  delete S.items[id]
  const t = liveTab(id)
  if (t) setMeta(t.id, { item: null, space: S.space }), moveTab(t, index)
  save()
}

/** Creates a folder at the top of `list`, starting in rename mode. */
function addFolder(list = S.pinned[S.space]) {
  const id = uid()
  S.items[id] = { id, title: 'Untitled', children: [], open: true }
  list.unshift(id)
  ui.renaming = id
  save()
}

/** Mirrors chrome.tabs.move (index -1: last) on the local list at once, so the sidebar never shows the old order while the browser catches up. */
function moveTab(t, index) {
  const to = index < 0 ? Math.max(...tabs.map(x => x.index)) : index, from = t.index
  tabs.forEach(x => x.index += from < to ? -(x.index > from && x.index <= to) : +(x.index >= to && x.index < from))
  t.index = to
  chrome.tabs.move(t.id, { index })
}

/**
 * Moves a sidebar entry (item id string or tab id number) to `index` of `list`, counted without the entry itself,
 * where `list` is a saved list (favourites, pinned or folder) or the string 'today'.
 */
async function move(key, list, index) {
  const t = liveTab(key)
  // An unloaded pinned item dropped on Today opens as a new Today tab (it would otherwise vanish with its item).
  if (list === 'today' && typeof key === 'string' && !t) { const url = S.items[key].url; unpin(key); return create(url, { space: S.space }) }
  if (list === 'today') {
    // Today is shown highest index first; land just above the row below the slot (tabs.move indexes count after removal).
    // A tab placed in another space's list (the drag switched spaces) joins it.
    if (typeof key === 'number' && t.meta.space !== S.space) setMeta(key, { space: S.space })
    const rows = today(S.space).filter(x => x !== t), below = rows[index]
    const target = t && (below ? below.index + (t.index > below.index) : Math.min(t.index, rows[index - 1]?.index ?? t.index))
    return typeof key === 'string' ? unpin(key, target) : (moveTab(t, target), emit())
  }
  if (typeof key === 'number') return pin(t, list, index)
  parentOf(key).splice(parentOf(key).indexOf(key), 1)
  list.splice(index, 0, key)
  save()
}

/** Switches to a space, focusing its most recently used tab. */
function setSpace(id) {
  S.space = id
  const last = tabs.filter(t => tabSpace(t) === id).sort((a, b) => b.lastAccessed - a.lastAccessed)[0]
  if (last) activate(last)
  save()
}

/** Adds a space with the next palette colour and switches to it. */
function addSpace() {
  const id = uid()
  S.spaces.push(newSpace(id, `Space ${S.spaces.length + 1}`, S.spaces.length))
  S.pinned[id] = []
  setSpace(id)
}

/** Deletes a space, closing its unpinned tabs and saved items. */
function deleteSpace(id) {
  S.pinned[id].slice().forEach(c => unpin(c))
  today(id).forEach(t => chrome.tabs.remove(t.id))
  delete S.pinned[id]
  S.spaces = S.spaces.filter(s => s.id !== id)
  if (S.space === id) setSpace(S.spaces[0].id)
  save()
}

/** Archives unpinned tabs not viewed within the archive threshold (recorded as auto-closed). */
const autoArchive = () => tabs.filter(t => !t.meta.item && !t.active && !t.audible && Date.now() - t.lastAccessed > S.archiveAfter).forEach(t => close(t, true))

/** Re-opens an archived tab in the current space and drops it from the archive. */
function restore(a) {
  archived = archived.filter(x => x !== a)
  saveArchive()
  chrome.storage.local.remove(`thumb.${a.id}`)
  setUi({ archive: false })
  newTab(a.url)
}

/** Tiles tabs side by side with Vivaldi's tiling. */
async function split(list) {
  const id = uid()
  await Promise.all(list.map((t, index) => setExt(t.id, e => e.tiling = { id, layout: 'row', type: 'selection', index })))
}

/** Adds tab `n` beside `t` ('left' or right) in `t`'s split, or splits the two. */
async function addSplit(t, n, side) {
  if (!t.ext.tiling) return split(side === 'left' ? [n, t] : [t, n])
  const panes = tabs.filter(x => x.ext.tiling?.id === t.ext.tiling.id).sort((a, b) => a.ext.tiling.index - b.ext.tiling.index), { id, layout } = t.ext.tiling
  panes.splice(panes.indexOf(t) + (side !== 'left'), 0, n)
  await Promise.all(panes.map((x, index) => setExt(x.id, e => e.tiling = { id, layout, type: 'selection', index })))
}

/** Removes a tab from its split; a split left with one tab is dissolved. */
async function unsplit(t) {
  const rest = tabs.filter(x => x.ext.tiling?.id === t.ext.tiling.id && x !== t)
  // vivExtData merges top-level keys, so a key is cleared by setting it to null (deleting it would keep the stored one).
  await Promise.all([t, ...(rest.length === 1 ? rest : [])].map(x => setExt(x.id, e => e.tiling = null)))
}

/** Wires Vivaldi's tab events: activating a tab follows its space; closed unpinned tabs are archived; other windows' writes are adopted. */
function watchTabs() {
  for (const e of ['onCreated', 'onRemoved', 'onMoved', 'onAttached', 'onDetached', 'onActivated']) on(chrome.tabs[e], refresh)
  // Only changes the sidebar shows re-render it (page loads fire many status-only updates).
  on(chrome.tabs.onUpdated, (id, info) => ['title', 'favIconUrl', 'url', 'audible', 'mutedInfo', 'vivExtData', 'discarded'].some(k => k in info) && refresh())
  // Activating a tab elsewhere follows it to its space, except Chromium's fallback pick when the active tab was closed
  // (Arc stays, showing an empty space). The space is set without a render; the refresh this event triggers draws one consistent frame.
  on(chrome.tabs.onActivated, async ({ tabId, windowId }) => {
    if (windowId !== WID) return
    const prev = activeId, t = liveTab(tabId), s = t && tabSpace(t)
    activeId = tabId
    if (s && s !== S.space && (prev == null || await chrome.tabs.get(prev).then(() => true, () => false))) S.space = s, persist()
  })
  on(chrome.tabs.onRemoved, (id, { isWindowClosing }) => {
    const c = closing.get(id), t = c?.t ?? liveTab(id), thumb = c?.thumb ?? t?.ext.thumbnail
    closing.delete(id)
    if (isWindowClosing || !t || t.meta.item || /^(chrome|vivaldi|about):/.test(t.url)) return
    const a = { id: uid(), url: t.url, title: t.title, space: t.meta.space, at: Date.now(), auto: !!c?.auto }
    archived = [a, ...archived]
    chrome.storage.local.remove(archived.splice(1000).map(x => `thumb.${x.id}`))
    saveArchive()
    if (thumb) chrome.storage.local.set({ [`thumb.${a.id}`]: thumb })
  })
  on(chrome.storage.onChanged, ({ noite, 'noite-archive': arch }) => {
    if (arch?.newValue && arch.newValue.by !== WID) archived = arch.newValue.list, emit()
    // While our own write is queued, ours wins (last writer), so adopting would only drop this window's pending edit.
    if (noite?.newValue && noite.newValue.by !== WID && !saveTimer) S = noite.newValue, emit()
  })
  on(darkQuery, emit)
}
