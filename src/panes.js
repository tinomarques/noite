/** Each split pane's page colour (its top edge's background), by tab id; read from the page itself. */
const paneColors = new Map()

/** Reads a pane's page colour, the way Arc tints its header to the page. */
function readPaneColor(t) {
  document.querySelector(`.tiled webview[tab_id="${t.id}"]`)?.executeScript({ code: `(() => {
    for (let e = document.elementFromPoint(innerWidth / 2, 1); e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/^(transparent|rgba\\(.*, 0\\))$/.test(c)) return c }
    return getComputedStyle(document.documentElement).backgroundColor
  })()` }, r => { chrome.runtime.lastError; paneColors.set(t.id, r?.[0] ?? 'rgb(255, 255, 255)'); emit() })
}

/** Moves a pane to its neighbour's place in the split (d = -1 left, 1 right). */
function movePane(panes, t, d) {
  const o = panes[panes.indexOf(t) + d], [a, b] = [t.ext.tiling.index, o.ext.tiling.index]
  setExt(t.id, e => e.tiling.index = b)
  setExt(o.id, e => e.tiling.index = a)
}

/**
 * Arc's split chrome: a pill in each gap between panes (where Vivaldi resizes them), and a slim header on every pane
 * tinted to its page — back/forward, its host in the middle, and close; the focused (or hovered) pane adds reload, its
 * pinned extensions, the extensions button and the split menu, and with the sidebar hidden the leftmost brings back the
 * sidebar toggle. The page moves down to make room. Pages swallow pointer events, so while a header is hovered a
 * transparent layer under the headers catches the pointer leaving it.
 */
function PaneHeads() {
  const [, tick] = useReducer(n => n + 1, 0), [hover, setHover] = useState(null), t = activeTab(), split = t?.ext.tiling
  const panes = split ? tabs.filter(x => x.ext.tiling?.id === split.id).sort((a, b) => a.ext.tiling.index - b.ext.tiling.index) : []
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('n-panes', !!split)
    const ro = new ResizeObserver(tick)
    document.querySelectorAll('.tiled .tile').forEach(el => ro.observe(el))
    return () => ro.disconnect()
  }, [split?.id, panes.length])
  useEffect(() => panes.forEach(readPaneColor), [panes.map(p => `${p.id}${p.url}${p.status}`).join()])
  const rects = panes.map(p => document.querySelector(`.tiled .webpageview[data-id="${p.id}"]`)?.getBoundingClientRect())
  return [
    hover && html`<div key="catch" class="n-pane-catch"/>`,
    ...rects.slice(1).map((r, i) => r && rects[i] && html`<div key=${`gap${i}`} class=${cls('n-pane-gap', split.layout)} style=${split.layout === 'row'
      ? { left: (rects[i].right + r.left) / 2, top: (r.top + r.bottom) / 2 } : { left: (r.left + r.right) / 2, top: (rects[i].bottom + r.top) / 2 }}/>`),
    ...panes.map((p, i) => {
    const r = rects[i], focused = p === t, wv = webviewOf(p)
    if (!r) return null
    const c = (paneColors.get(p.id) ?? 'rgb(255, 255, 255)').match(/\d+(\.\d+)?/g).map(Number), dark = c[0] * .299 + c[1] * .587 + c[2] * .114 < 140
    const layout = p.ext.tiling.layout
    return html`<div key=${p.id} class=${cls('n-pane-head', dark && 'dark', (focused || hover === p.id) && 'full')} style=${{ left: r.left, top: r.top, width: r.width, height: r.height, '--page': `rgb(${c.slice(0, 3)})` }}>
      <div class="n-pane-bar" onClick=${() => activate(p)} onMouseEnter=${() => setHover(p.id)} onMouseLeave=${() => setHover(null)}>
        ${i === 0 && S.hidden && html`<button class="n-btn" data-tip="Lock sidebar" data-keys="⌘ S" onClick=${toggleSidebar}>${Icon.toggle}</button>`}
        <button class="n-btn" data-tip="Go back" data-keys="⌘ [" disabled=${!wv?.canGoBack()} onClick=${e => { e.stopPropagation(); chrome.tabs.goBack(p.id) }}>${Icon.back}</button>
        <button class="n-btn" data-tip="Go forward" data-keys="⌘ ]" disabled=${!wv?.canGoForward()} onClick=${e => { e.stopPropagation(); chrome.tabs.goForward(p.id) }}>${Icon.forward}</button>
        <button class="n-btn n-pane-more" data-tip="Reload this page" data-keys="⌘ R" onClick=${() => chrome.tabs.reload(p.id)}>${Icon.reload}</button>
        <span class="n-pane-host" onClick=${e => { e.stopPropagation(); activate(p); openPalette('url') }}>${Icon.link}${host(p.url)}</span>
        <span class="n-pane-end">
          ${S.extPins.map(actOf).filter(a => a?.enabled).map(a => html`<button key=${a.id} class="n-btn n-pane-more" data-tip=${a.name} onClick=${e => runExt(a.id, e.currentTarget.getBoundingClientRect())}><img src=${a.badgeIcon}/></button>`)}
          <button class="n-btn n-pane-more" data-tip="Extensions" onClick=${e => setUi({ exts: e.currentTarget.getBoundingClientRect() })}>${Icon.puzzle}</button>
          <button class="n-btn n-pane-more" onClick=${e => menu(e, [
            ['Move Left', () => movePane(panes, p, -1), null, i > 0], ['Move Right', () => movePane(panes, p, 1), null, i < panes.length - 1], '-',
            ['Add Right Split', () => openPalette('split', p, 'right')], ['Add Left Split', () => openPalette('split', p, 'left')], '-',
            ['Separate Tab from Split', () => unsplit(p)],
            [layout === 'row' ? 'Convert to Vertical Split View' : 'Convert to Horizontal Split View', () => { const id = uid(); panes.forEach(x => setExt(x.id, e => e.tiling = { ...e.tiling, id, layout: layout === 'row' ? 'column' : 'row' })) }],
          ], e.currentTarget)}>${Icon.split}</button>
          <button class="n-btn n-pane-close" data-tip="Remove Tab from Split View" onClick=${e => { e.stopPropagation(); close(p) }}>${Icon.close}</button>
        </span>
      </div>
    </div>`
  }),
  ]
}
