const { html, render, useState, useEffect, useLayoutEffect, useRef, useReducer } = htmPreact
const stroke = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }

/** Original line icons, sized in points to match Arc's glyph boxes. */
const Icon = {
  toggle: html`<svg width="18" height="14.5" viewBox="0 0 18 14.5" ...${stroke}><rect x=".75" y=".75" width="16.5" height="13" rx="3.25"/><path d="M6.5 .75v13M3 4.25h1.25M3 6.75h1.25"/></svg>`,
  back: html`<svg width="14.5" height="11.5" viewBox="0 0 14.5 11.5" ...${stroke}><path d="M13.75 5.75H.75M5.5 1 .75 5.75 5.5 10.5"/></svg>`,
  forward: html`<svg width="14.5" height="11.5" viewBox="0 0 14.5 11.5" ...${stroke}><path d="M.75 5.75h13M9 1l4.75 4.75L9 10.5"/></svg>`,
  reload: html`<svg width="13.5" height="16.5" viewBox="0 0 13.5 16.5" ...${stroke}><path d="M9.6 4.1A6 6 0 1 0 12.75 9.5M6.5 .75l3.4 3.2-3.4 3.2"/></svg>`,
  plus: html`<svg width="11.5" height="11.5" viewBox="0 0 11.5 11.5" ...${stroke}><path d="M5.75 .75v10M.75 5.75h10"/></svg>`,
  chevron: html`<svg width="6" height="10.5" viewBox="0 0 6 10.5" ...${stroke}><path d="M.9.9l4.35 4.35L.9 9.6"/></svg>`,
  close: html`<svg width="9" height="9" viewBox="0 0 9 9" ...${stroke}><path d="M1 1l7 7M8 1 1 8"/></svg>`,
  minus: html`<svg width="10" height="2" viewBox="0 0 10 2" ...${stroke}><path d="M1 1h8"/></svg>`,
  clear: html`<svg width="10" height="11" viewBox="0 0 10 11" ...${stroke}><path d="M5 .75v8M1.5 5.5 5 9l3.5-3.5"/></svg>`,
  library: html`<svg width="17" height="16" viewBox="0 0 17 16" ...${stroke}><rect x=".75" y=".75" width="15.5" height="4.5" rx="1.5"/><path d="M2 5.25v8a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-8M6.5 8.5h4"/></svg>`,
  search: html`<svg width="15" height="15" viewBox="0 0 15 15" ...${stroke}><circle cx="6.25" cy="6.25" r="5.5"/><path d="m10.25 10.25 4 4"/></svg>`,
  globe: html`<svg width="16" height="16" viewBox="0 0 16 16" ...${stroke} stroke-width="1.25"><circle cx="8" cy="8" r="6.75"/><path d="M1.25 8h13.5M8 1.25c-3.5 3.9-3.5 9.6 0 13.5M8 1.25c3.5 3.9 3.5 9.6 0 13.5"/></svg>`,
  audio: html`<svg width="14" height="12" viewBox="0 0 14 12" ...${stroke} stroke-width="1.25"><path d="M1 4.25h2.5L7 1v10L3.5 7.75H1zM9.5 3.5a3.5 3.5 0 0 1 0 5M11.25 1.75a6 6 0 0 1 0 8.5"/></svg>`,
  muted: html`<svg width="14" height="12" viewBox="0 0 14 12" ...${stroke} stroke-width="1.25"><path d="M1 4.25h2.5L7 1v10L3.5 7.75H1zM9.5 4l3.5 4M13 4l-3.5 4"/></svg>`,
  zoom: html`<svg width="7" height="7" viewBox="0 0 7 7" fill="currentColor"><path d="M1 1h3.6L1 4.6zM6 6H2.4L6 2.4z"/></svg>`,
  link: html`<svg width="15" height="15" viewBox="0 0 15 15" ...${stroke} stroke-width="1.4"><path d="M6.2 8.8a3 3 0 0 0 4.3 0l2.4-2.4a3 3 0 0 0-4.3-4.3l-.9.9M8.8 6.2a3 3 0 0 0-4.3 0L2.1 8.6a3 3 0 0 0 4.3 4.3l.9-.9"/></svg>`,
  puzzle: html`<svg width="15" height="15" viewBox="0 0 15 15" ...${stroke} stroke-width="1.3"><path d="M2.25 4.25h2.4a1.65 1.65 0 1 1 3.2 0h2.4a1 1 0 0 1 1 1v2.4a1.65 1.65 0 1 1 0 3.2v2.4a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z"/></svg>`,
  sliders: html`<svg width="15" height="14" viewBox="0 0 15 14" ...${stroke} stroke-width="1.3"><rect x=".65" y=".65" width="13.7" height="12.7" rx="3"/><path d="M4 4.75h7M4 9.25h7"/><circle cx="9" cy="4.75" r="1.4" fill="currentColor"/><circle cx="6" cy="9.25" r="1.4" fill="currentColor"/></svg>`,
  more: html`<svg width="13" height="3" viewBox="0 0 13 3" fill="currentColor"><circle cx="1.5" cy="1.5" r="1.3"/><circle cx="6.5" cy="1.5" r="1.3"/><circle cx="11.5" cy="1.5" r="1.3"/></svg>`,
  info: html`<svg width="17" height="17" viewBox="0 0 17 17" ...${stroke} stroke-width="1.3"><circle cx="8.5" cy="8.5" r="7.6"/><path d="M8.5 7.6v4.4"/><circle cx="8.5" cy="5.1" r=".5" fill="currentColor"/></svg>`,
  arrow: html`<svg width="11" height="10" viewBox="0 0 11 10" ...${stroke} stroke-width="1.6"><path d="M1 5h9M6 1l4 4-4 4"/></svg>`,
  gear: html`<svg width="16" height="16" viewBox="0 0 16 16" ...${stroke} stroke-width="1.3"><circle cx="8" cy="8" r="2.2"/><path d="M6.9 1.5h2.2l.4 1.8 1.2.7 1.8-.6 1.1 1.9-1.4 1.2v1.4l1.4 1.2-1.1 1.9-1.8-.6-1.2.7-.4 1.8H6.9l-.4-1.8-1.2-.7-1.8.6-1.1-1.9L3.8 8.7V7.3L2.4 6.1l1.1-1.9 1.8.6 1.2-.7z"/></svg>`,
  star: html`<svg width="15" height="15" viewBox="0 0 15 15" fill="currentColor"><path d="m7.5 1 1.9 4.1 4.5.5-3.3 3 .9 4.4-4-2.3-4 2.3.9-4.4-3.3-3 4.5-.5z"/></svg>`,
  pin: html`<svg width="13" height="15" viewBox="0 0 13 15" ...${stroke} stroke-width="1.3"><path d="M3.5 1h6M4.5 1v4.5L2 8.5h9L8.5 5.5V1M6.5 8.5V14"/></svg>`,
  sparkle: html`<svg width="18" height="18" viewBox="0 0 18 18" ...${stroke} stroke-width="1.3"><path d="M7.5 2.5 9 7l4.5 1.5L9 10l-1.5 4.5L6 10 1.5 8.5 6 7zM14 1.5v3M12.5 3h3"/></svg>`,
  sun: html`<svg width="18" height="18" viewBox="0 0 18 18" ...${stroke} stroke-width="1.3"><circle cx="9" cy="9" r="3.4"/><path d="M9 1.5v1.6M9 14.9v1.6M1.5 9h1.6M14.9 9h1.6M3.7 3.7l1.1 1.1M13.2 13.2l1.1 1.1M3.7 14.3l1.1-1.1M13.2 4.8l1.1-1.1"/></svg>`,
  moon: html`<svg width="18" height="18" viewBox="0 0 18 18" ...${stroke} stroke-width="1.3"><path d="M14.5 11.2A6.5 6.5 0 0 1 6.8 3.5a6.5 6.5 0 1 0 7.7 7.7z"/></svg>`,
  split: html`<svg width="16" height="13" viewBox="0 0 16 13" ...${stroke} stroke-width="1.25"><rect x=".75" y=".75" width="14.5" height="11.5" rx="2.5"/><path d="M8 .75v11.5"/></svg>`,
}
