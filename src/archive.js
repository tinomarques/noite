const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

/** Arc's archive: a space's recently closed tabs as a thumbnail grid, filtered by how they closed; a click restores one. */
function ArchiveView() {
  const [filter, setFilter] = useState('all')
  const [scope, setScope] = useState(S.space)
  const [thumbs, setThumbs] = useState({})
  const list = archived.filter(a => (scope === 'all' || a.space === scope) && (filter === 'all' || (filter === 'auto') === a.auto)).slice(0, 120)
  // Day headers: "Closed Today", "Closed Yesterday" or "Closed on <date>".
  const days = list.map(({ at }) => {
    const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5)
    return d === 0 ? 'Closed Today' : d === 1 ? 'Closed Yesterday' : `Closed on ${dateFormat.format(at)}`
  })
  useEffect(() => {
    const missing = list.map(a => `thumb.${a.id}`).filter(k => !(k in thumbs))
    if (missing.length) chrome.storage.local.get(missing).then(got => setThumbs(t => ({ ...t, ...Object.fromEntries(missing.map(k => [k, got[k] ?? null])) })))
  }, [archived, filter, scope])
  const sp = S.spaces.find(s => s.id === scope)
  const after = [[12, '12 Hours'], [24, '24 Hours'], [168, '7 Days'], [720, '30 Days']]
  return html`<div class="n-archive">
    <div class="n-arch-head">
      <span class="n-arch-title">Recently Closed in</span>
      <button class="n-arch-space" onClick=${e => menu(e, [...S.spaces.map(s => [s.name, () => setScope(s.id), scope === s.id]), '-', ['All Spaces', () => setScope('all'), scope === 'all']], e.currentTarget)}>
        ${sp?.icon ? html`<span>${sp.icon}</span>` : html`<i class="n-dot"/>`}${sp?.name ?? 'All Spaces'}<span class="n-caret">▲</span>
      </button>
      <div class="n-seg">${[['all', 'All Closed'], ['auto', 'Auto-Closed'], ['manual', 'Manually Closed']].map(([k, l]) =>
        html`<button class=${cls(filter === k && 'on')} onClick=${() => setFilter(k)}>${l}</button>`)}</div>
      <button class="n-arch-gear" data-tip="Archive Settings" onClick=${e => menu(e, after.map(([h, l]) => [`Archive Tabs After ${l}`, () => { S.archiveAfter = h * HOUR; save() }, S.archiveAfter === h * HOUR]), e.currentTarget)}>${Icon.gear}</button>
    </div>
    <div class="n-arch-body">
      ${list.map((a, i) => html`
        ${days[i] !== days[i - 1] && html`<div class="n-arch-day">${days[i]}<button class="n-arch-restore" onClick=${() => list.filter((_, j) => days[j] === days[i]).forEach(restore)}>${Icon.restore}</button></div>`}
        <div class="n-card" title=${a.url} onClick=${() => restore(a)}>
          <div class="n-thumb">${thumbs[`thumb.${a.id}`] ? html`<img src=${thumbs[`thumb.${a.id}`]}/>` : html`<${Favicon} src=${favicon(a.url)}/>`}</div>
          <div class="n-cap"><${Favicon} src=${favicon(a.url)}/><span>${a.title}</span></div>
        </div>`)}
      ${!list.length && html`<div class="n-arch-empty">Tabs you close, or leave unused for ${after.find(([h]) => h * HOUR === S.archiveAfter)?.[1].toLowerCase()}, show up here.</div>`}
    </div>
  </div>`
}
