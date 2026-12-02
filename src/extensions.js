/** Extension actions as Vivaldi's toolbar reports them, keyed `id:tabId` (tab -1 holds defaults; others override per tab). */
const acts = new Map()

/** Re-reads every extension's action state. */
const loadExts = () => vivaldi.extensionActionUtils.getToolbarExtensions(list => { acts.clear(); list.forEach(a => acts.set(`${a.id}:${a.tabId}`, a)); emit() })

/** An extension's action state on the active tab. */
const actOf = id => acts.get(`${id}:${activeId}`) ?? acts.get(`${id}:-1`)

/** Installed extensions, enabled ones first. */
const exts = () => [...acts.values()].filter(a => a.tabId === -1).map(a => actOf(a.id)).sort((a, b) => b.enabled - a.enabled)

/** Keeps extension state live: per-tab icon and badge changes, installs, removals, enabling and disabling. */
function watchExts() {
  const u = vivaldi.extensionActionUtils
  on(u.onUpdated, a => { acts.set(`${a.id}:${a.tabId}`, a); emit() })
  on(u.onClearAllValuesForTab, (id, tab) => { acts.delete(`${id}:${tab}`); emit() })
  for (const e of [u.onAdded, u.onRemoved, chrome.management.onEnabled, chrome.management.onDisabled, chrome.management.onInstalled, chrome.management.onUninstalled]) on(e, loadExts)
  loadExts()
}

/** Runs an extension's action on the active tab, showing its popup (if it has one) under `rect`. */
const runExt = (id, rect) => vivaldi.extensionActionUtils.executeExtensionAction(id, WID, r => setUi({ exts: null, popup: r?.popupUrl ? { url: r.popupUrl, id, rect } : null }))

/** Pins an extension beside the URL, or unpins it. */
const togglePin = id => { S.extPins = S.extPins.includes(id) ? S.extPins.filter(x => x !== id) : [...S.extPins, id]; save() }

/** An extension's context menu entries. */
const extMenu = a => [
  [S.extPins.includes(a.id) ? 'Unpin from Address Bar' : 'Pin to Address Bar', () => togglePin(a.id)],
  ['Enabled', () => chrome.management.setEnabled(a.id, !a.enabled), a.enabled],
  '-',
  ...(a.optionspage ? [['Options', () => vivaldi.extensionActionUtils.showExtensionOptions(a.id, WID)]] : []),
  ['Manage Extension', () => newTab(`chrome://extensions/?id=${a.id}`)],
  ['Remove…', () => chrome.management.uninstall(a.id, { showConfirmDialog: true })],
]

/** A pinned extension's button in the URL field. */
const ExtButton = ({ a }) => html`<button class="n-url-btn n-url-ext" data-tip=${a.name}
  onClick=${e => { e.stopPropagation(); runExt(a.id, e.currentTarget.getBoundingClientRect()) }} onContextMenu=${e => menu(e, extMenu(a))}><img src=${a.badgeIcon}/></button>`

/** The extensions popover under the URL field's button: a tile per extension (click runs it, or turns a disabled one on), a badge that pins it beside the URL, and a context menu for the rest. */
function ExtMenu({ rect }) {
  return html`<div class="n-exts" style=${{ left: rect.left + rect.width / 2, top: rect.bottom + 10 }}>
    <h3>Extensions</h3>
    <div class="n-ext-grid">
      ${exts().map(a => { const pinned = S.extPins.includes(a.id); return html`<div key=${a.id} class=${cls('n-ext', !a.enabled && 'off')} data-tip=${a.name} data-sub=${!a.enabled && 'Off · Click to turn on'}
          onClick=${() => a.enabled ? runExt(a.id, rect) : chrome.management.setEnabled(a.id, true)} onContextMenu=${e => menu(e, extMenu(a))}>
        <img src=${a.enabled ? a.badgeIcon : `chrome://extension-icon/${a.id}/32/1`}/>
        <button class=${cls('n-ext-pin', pinned && 'on')} data-tip=${pinned ? 'Unpin from Address Bar' : 'Pin to Address Bar'} onClick=${e => { e.stopPropagation(); togglePin(a.id) }}>${Icon.pin}</button>
      </div>` })}
      <button class="n-ext" data-tip="Add Extensions" onClick=${() => { setUi({ exts: null }); newTab('https://chromewebstore.google.com/') }}>${Icon.plus}</button>
    </div>
  </div>`
}

/** Hosts an extension's popup page in a webview under its button, sized to its content, or 400pt square for pages that fill any size (as Vivaldi's toolbar does). */
function ExtPopup({ id, url, rect }) {
  const ref = useRef(), [size, setSize] = useState(null)
  useLayoutEffect(() => {
    const wv = document.createElement('webview'), maxH = innerHeight - rect.bottom - 20
    Object.entries({ windowId: WID, autosize: 'on', minwidth: 28, minheight: 28, maxwidth: 800, maxheight: maxH, partition: `persist:${id}`, vivaldi_view_type: 'extension_popup', src: url }).forEach(([k, v]) => wv.setAttribute(k, v))
    wv.addEventListener('sizechanged', e => setSize([e.newWidth, e.newHeight]))
    wv.addEventListener('loadstop', () => { setSize(s => s ?? [400, Math.min(400, maxH)]); wv.focus() })
    wv.addEventListener('newwindow', e => e.window.accept(`${WID};1`))
    wv.addEventListener('close', () => setUi({ popup: null }))
    ref.current.append(wv)
  }, [])
  const [w, h] = size ?? [28, 28]
  return html`<div class="n-ext-popup" ref=${ref} style=${{ width: w, height: h, left: clamp(rect.left + rect.width / 2 - w / 2, 6, innerWidth - w - 6), top: rect.bottom + 8, visibility: size ? 'visible' : 'hidden' }}/>`
}
