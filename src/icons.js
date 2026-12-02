const { html, render, useState, useEffect, useLayoutEffect, useRef, useReducer } = htmPreact
/** A Lucide icon (ISC licence) drawn `size` points square with the same on-screen stroke as every other (Arc's SF Symbols measure ≈1.55pt). */
const lucide = (size, body, fill = 'none') => html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill=${fill} stroke="currentColor" stroke-width=${1.55 * 24 / size} stroke-linecap="round" stroke-linejoin="round" dangerouslySetInnerHTML=${{ __html: body }}/>`

/** The window-control glyphs (drawn inside the traffic lights, as macOS does). */
const light = body => html`<svg width="9" height="9" viewBox="0 0 9 9" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" dangerouslySetInnerHTML=${{ __html: body }}/>`

/** The icon set, each sized to the optical size of Arc's glyph in that place (geometric mean of its width and height; the long side for lines and dots). */
const Icon = {
  lightClose: light('<path d="M1 1l7 7M8 1 1 8"/>'),
  lightMinus: light('<path d="M1 4.5h7"/>'),
  lightZoom: light('<path stroke="none" d="M2 2h3.6L2 5.6zM7 7H3.4L7 3.4z"/>'),
  toggle: lucide(20, '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>'),
  back: lucide(20.5, '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'),
  forward: lucide(20.5, '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'),
  reload: lucide(18.5, '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'),
  restore: lucide(14.5, '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"/>'),
  plusLarge: lucide(21, '<path d="M5 12h14"/><path d="M12 5v14"/>'),
  plus: lucide(17, '<path d="M5 12h14"/><path d="M12 5v14"/>'),
  chevron: lucide(18, '<path d="m9 18 6-6-6-6"/>'),
  close: lucide(15, '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
  minus: lucide(14.5, '<path d="M5 12h14"/>'),
  // Arc's library glyph (a lidded box with sparkles), filled, at its measured 13.5×16.5pt; drawn here as Lucide has none.
  libraryFill: html`<svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="8.5" width="16" height="4" rx="1.2"/><rect x="5" y="13.3" width="14" height="8.2" rx="2"/><circle cx="9" cy="5.1" r="1.1"/><circle cx="13.4" cy="3.8" r="1.3"/><circle cx="16.3" cy="6.2" r=".9"/></svg>`,
  library: lucide(19, '<rect width="20" height="5" x="2" y="3" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>'),
  search: lucide(18, '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>'),
  globe: lucide(17.5, '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'),
  audio: lucide(15.5, '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>'),
  muted: lucide(15.5, '<path d="M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z"/><path d="m16.5 14.5 5-5"/><path d="m16.5 9.5 5 5"/>'),
  link: lucide(18, '<path d="m11 6 1.5-1.5a5 5 0 018.415 3.51A5 5 0 0119.5 11.5L18 13"/><path d="m13 18-1.5 1.5a5 5 0 01-8.415-3.51A5 5 0 014.5 12.5L6 11"/><path d="m9 15 6-6"/>'),
  copy: lucide(16, '<path d="M20 7h-3a2 2 0 0 1-2-2V2"/><path d="M9 18a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7l4 4v10a2 2 0 0 1-2 2Z"/><path d="M3 7.6v12.8A1.6 1.6 0 0 0 4.6 22h9.8"/>'),
  puzzle: lucide(16, '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>'),
  more: lucide(17, '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>'),
  arrow: lucide(15.5, '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>'),
  gear: lucide(18.5, '<path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"/><circle cx="12" cy="12" r="3"/>'),
  star: lucide(16.5, '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>', 'currentColor'),
  pin: lucide(18, '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>'),
  sparkle: lucide(19.5, '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/><path d="M20 2v4"/><path d="M22 4h-4"/><circle cx="4" cy="20" r="2"/>'),
  sun: lucide(19.5, '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'),
  moon: lucide(22, '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>'),
  split: lucide(17, '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/>'),
}
