const HOUR = 36e5
const uid = () => crypto.randomUUID()
const SPACE_COLORS = ['#fc832f', '#7b8cde', '#3fb27f', '#e45f86', '#b48ae0', '#e0b13a', '#4aa8d8', '#8a8f98']

/** Persisted state: spaces, the global favourites, each space's pinned tree, the item records and settings. */
let S
/** Archived tabs, newest first (persisted separately so ordinary saves stay small; thumbnails live under `thumb.<id>`). */
let archived = []
/** This window's live tabs, each annotated with its parsed vivExtData (`ext`) and our slice of it (`meta`). */
let tabs = []
/** Transient UI state: open palette/dialog, archive view, tooltip, toast, hover peek. */
const ui = { palette: null, dialog: null, archive: false, tip: null, toast: null, peek: false, sysDark: matchMedia('(prefers-color-scheme: dark)').matches }
const subs = new Set(), cleanups = []
/** Tabs being closed by us: id → { t, auto, thumb }, so rows vanish at once and the archive entry keeps its details. */
const closing = new Map()
let WID, ownCreates = 0, ready = false, refreshTimer

/** Subscribes to a chrome/vivaldi event, remembering how to unsubscribe on teardown. */
const on = (event, fn) => { event.addListener(fn); cleanups.push(() => event.removeListener(fn)) }

/** Re-renders subscribed views. */
const emit = () => subs.forEach(f => f())

/** Persists the state and re-renders. */
const save = () => { chrome.storage.local.set({ noite: S }); emit() }

/** Re-reads this window's tabs, coalescing bursts of tab events, then re-renders. */
const refresh = () => refreshTimer ??= setTimeout(async () => {
  refreshTimer = null
  tabs = (await chrome.tabs.query({ windowId: WID })).filter(t => !closing.has(t.id)).map(t => {
    const ext = JSON.parse(t.vivExtData || '{}')
    return { ...t, ext, meta: ext.noite ?? {} }
  })
  emit()
}, 10)

/** Loads the persisted state, creating a first space on first run. */
async function load() {
  const got = await chrome.storage.local.get(['noite', 'noite-archive'])
  archived = got['noite-archive'] ?? []
  S = got.noite
  if (S) return
  const id = uid()
  S = { spaces: [newSpace(id, 'Personal', 0)], space: id, favorites: [], pinned: { [id]: [] }, items: {}, archiveAfter: 24 * HOUR, width: 274, hidden: false }
  chrome.storage.local.set({ noite: S })
}

/** A space record: name, emoji icon, 1–3 theme colours, intensity, grain and appearance mode. */
const newSpace = (id, name, n) => ({ id, name, icon: '', colors: [SPACE_COLORS[n % SPACE_COLORS.length]], intensity: .33, grain: 0, mode: 'auto' })

/** Edits a tab's vivExtData (persisted with Vivaldi's session) through a mutating callback. */
async function setExt(id, edit) {
  const ext = JSON.parse((await chrome.tabs.get(id)).vivExtData || '{}')
  edit(ext)
  await chrome.tabs.update(id, { vivExtData: JSON.stringify(ext) })
}
const setMeta = (id, patch) => setExt(id, e => e.noite = { ...e.noite, ...patch })

const space = () => S.spaces.find(s => s.id === S.space)
const liveTab = id => tabs.find(t => t.meta.item === id)
const activeTab = () => tabs.find(t => t.active)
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

/** Lists a space's unpinned tabs, newest first (new tabs are moved to the front of the strip). */
const today = id => tabs.filter(t => !t.meta.item && t.meta.space === id).sort((a, b) => a.index - b.index)

/** Opens a URL in a new tab; `meta` is written before our onCreated handling would claim it. */
async function create(url, meta, index) {
  ownCreates++
  const t = await chrome.tabs.create({ url, active: true, index })
  await setMeta(t.id, meta)
  return t
}

const newTab = url => create(url, { space: S.space }, 0)
const activate = t => chrome.tabs.update(t.id, { active: true })

/** Focuses an item's tab, loading its saved URL when it has none. */
const openItem = item => liveTab(item.id) ? activate(liveTab(item.id)) : create(item.url, { item: item.id })

/**
 * Closes a tab after selecting the row below it (or above, for the last row), as Arc does.
 * Unpinned tabs land in the archive (see watchTabs); pinned ones just unload and stay in the sidebar.
 */
async function close(t, auto = false) {
  if (!t.meta.item) {
    const list = today(t.meta.space), i = list.findIndex(x => x.id === t.id), next = list[i + 1] ?? list[i - 1]
    if (t.active && next) activate(next)
    // The row disappears at once; the archive thumbnail is captured before the tab really goes.
    const c = { t, auto }
    closing.set(t.id, c)
    tabs = tabs.filter(x => x.id !== t.id)
    emit()
    c.thumb = await vivaldi.thumbnails.captureTab(t.id, { width: 480, height: 300, encodeFormat: 'jpg', encodeQuality: 60, saveToDisk: false })
  }
  await chrome.tabs.remove(t.id)
}

/** Turns a tab into a saved item inside `list` (pinned list, folder or favourites) at `index`. */
function pin(t, list = S.pinned[S.space], index = list.length) {
  const id = uid()
  S.items[id] = { id, url: t.url, title: t.title, favicon: t.favIconUrl }
  list.splice(index, 0, id)
  setMeta(t.id, { item: id })
  save()
}

/** Deletes an item (and a folder's descendants); their live tabs become unpinned tabs at the top of today. */
function unpin(id) {
  const item = S.items[id], p = parentOf(id)
  item.children?.slice().forEach(unpin)
  p.splice(p.indexOf(id), 1)
  delete S.items[id]
  const t = liveTab(id)
  if (t) setMeta(t.id, { item: null, space: S.space }).then(() => chrome.tabs.move(t.id, { index: 0 }))
  save()
}

/** Creates a folder inside `list`, starting in rename mode, and returns its id. */
function addFolder(list = S.pinned[S.space], index = 0) {
  const id = uid()
  S.items[id] = { id, title: 'Untitled', children: [], open: true, editing: true }
  list.splice(index, 0, id)
  save()
  return id
}

/**
 * Moves a sidebar entry (item id string or tab id number) to `index` of `list`,
 * where `list` is a saved list (favourites, pinned or folder) or the string 'today'.
 */
async function move(key, list, index) {
  const tab = typeof key === 'number' ? tabs.find(t => t.id === key) : null
  if (list === 'today') {
    const id = tab?.id ?? liveTab(key)?.id
    if (!tab) unpin(key)
    const rows = today(S.space).filter(t => t.id !== id)
    return id && chrome.tabs.move(id, { index: rows[index]?.index ?? (rows.at(-1)?.index ?? -1) + 1 })
  }
  if (tab) return pin(tab, list, index)
  const from = parentOf(key), i = from.indexOf(key)
  from.splice(i, 1)
  list.splice(from === list && i < index ? index - 1 : index, 0, key)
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
  S.pinned[id].slice().forEach(unpin)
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
  chrome.storage.local.set({ 'noite-archive': archived })
  chrome.storage.local.remove(`thumb.${a.id}`)
  ui.archive = false
  newTab(a.url)
}

/** Tiles tabs side by side with Vivaldi's tiling (`layout` row = panes side by side). */
async function split(list, layout = 'row') {
  const id = uid()
  await Promise.all(list.map((t, index) => setExt(t.id, e => e.tiling = { id, layout, type: 'selection', index })))
}

/** Removes a tab from its split; a split left with one tab is dissolved. */
async function unsplit(t) {
  const rest = tabs.filter(x => x.ext.tiling?.id === t.ext.tiling.id && x.id !== t.id)
  await Promise.all([t, ...(rest.length === 1 ? rest : [])].map(x => setExt(x.id, e => delete e.tiling)))
}

/** Wires Vivaldi's tab events: new tabs join the active space at the top of today; activating a tab follows its space; closed unpinned tabs are archived. */
function watchTabs() {
  on(chrome.tabs.onCreated, t => {
    if (ownCreates) return ownCreates--, refresh()
    if (!JSON.parse(t.vivExtData || '{}').noite) setMeta(t.id, { space: S.space }).then(() => ready && chrome.tabs.move(t.id, { index: 0 }))
    refresh()
  })
  on(chrome.tabs.onActivated, async ({ tabId }) => {
    refresh()
    const t = await chrome.tabs.get(tabId), s = tabSpace({ meta: JSON.parse(t.vivExtData || '{}').noite ?? {} })
    if (s && s !== S.space) S.space = s, save()
  })
  on(chrome.tabs.onRemoved, (id, { isWindowClosing }) => {
    const c = closing.get(id), t = c?.t ?? tabs.find(x => x.id === id), thumb = c?.thumb ?? t?.ext.thumbnail
    closing.delete(id)
    if (isWindowClosing || !t || t.meta.item || /^(chrome|vivaldi|about):/.test(t.url)) return
    const a = { id: uid(), url: t.url, title: t.title, favicon: t.favIconUrl, space: t.meta.space, at: Date.now(), auto: !!c?.auto }
    archived = [a, ...archived].slice(0, 1000)
    chrome.storage.local.set({ 'noite-archive': archived, ...thumb && { [`thumb.${a.id}`]: thumb } })
  })
  for (const e of ['onUpdated', 'onRemoved', 'onMoved', 'onAttached', 'onDetached']) on(chrome.tabs[e], refresh)
  on(chrome.tabs.onUpdated, (id, info, t) => {
    const item = S.items[JSON.parse(t.vivExtData || '{}').noite?.item]
    if (item && info.favIconUrl) item.favicon = info.favIconUrl, save()
  })
  // Other windows run their own copy; adopt their writes.
  on(chrome.storage.onChanged, (c, area) => {
    if (area !== 'local') return
    if (c['noite-archive']) archived = c['noite-archive'].newValue ?? []
    if (c.noite && JSON.stringify(c.noite.newValue) !== JSON.stringify(S)) S = c.noite.newValue
    emit()
  })
  // Orphans (tabs from before the mod, or bound to a deleted space or item) join the active space.
  const orphan = ({ space, item } = {}) => !S.items[item] && !S.spaces.some(s => s.id === space)
  chrome.tabs.query({ windowId: WID }).then(list => list.filter(t => orphan(JSON.parse(t.vivExtData || '{}').noite)).forEach(t => setMeta(t.id, { space: S.space, item: null })))
  setTimeout(() => ready = true, 3000)
}
