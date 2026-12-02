/**
 * Motion core rules, shared by CSS (emitted as --dur-* / --ease-* on :root) and JS animations/timers: durations in ms.
 * fast: hover/press fades · pop: panels and small state changes · slide: exits · settle: entrances and snaps
 * grace: hover-out delay before the peeking sidebar leaves · tip: tooltip delay · swipeIdle: wheel silence that ends a swipe.
 */
const MOTION = {
  fast: 100, pop: 160, slide: 260, settle: 340, grace: 350, tip: 650, swipeIdle: 90,
  ease: { out: 'cubic-bezier(.2, .9, .3, 1)', in: 'cubic-bezier(.4, 0, 1, 1)', pop: 'cubic-bezier(.2, .9, .3, 1.15)', settle: 'cubic-bezier(.25, 1, .35, 1)', spring: 'cubic-bezier(.25, 1.25, .4, 1)' },
}

/** Parses '#rrggbb' into [r, g, b]. */
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

/** Clamps x into [lo, hi]. */
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

/** Mixes two [r, g, b] colours: t = 1 gives a, t = 0 gives b. */
const mix = (a, b, t) => a.map((v, i) => Math.round(v * t + b[i] * (1 - t)))

/** Returns [hue°, saturation%, lightness%] of an [r, g, b] colour. */
function hsl([r, g, b]) {
  const max = Math.max(r, g, b) / 255, min = Math.min(r, g, b) / 255, d = max - min, l = (max + min) / 2
  if (!d) return [0, 0, l * 100]
  const h = max === r / 255 ? ((g - b) / 255 / d + 6) % 6 : max === g / 255 ? (b - r) / 255 / d + 2 : (r - g) / 255 / d + 4
  return [h * 60, (d / (1 - Math.abs(2 * l - 1))) * 100, l * 100]
}

/** Converts hue°, saturation and lightness (0–1) to '#rrggbb'. */
function hex(h, s, l) {
  const f = n => { const k = (n + h / 30) % 12, c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0') }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** Whether a space renders dark: its own mode, or the system's when 'auto'. */
const isDark = sp => sp.mode === 'dark' || (sp.mode !== 'light' && darkQuery.matches)

/** CSS colour from display-P3 [r, g, b] values: Arc's palette is defined (and was measured) in the display's space. */
const p3 = c => `color(display-p3 ${c.map(v => (v / 255).toFixed(4)).join(' ')})`

/** Returns the frame's CSS variables for a space: colours (1–3, a gradient), intensity, grain and appearance. */
function themeVars(sp) {
  const dark = isDark(sp), base = dark ? [32, 32, 32] : [180, 182, 180]
  const tints = sp.colors.map(c => p3(mix(rgb(c), base, sp.intensity)))
  const [h, s, l] = hsl(rgb(sp.colors[0])), tone = (sat, light) => p3(rgb(hex(h, sat / 100, light)))
  return {
    '--n-bg': tints[0],
    '--n-bg-img': `${sp.grain ? `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 ${sp.grain * .35} 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`)}"), ` : ''}${tints.length > 1 ? `linear-gradient(135deg, ${tints.join(', ')})` : 'none'}`,
    '--n-ink': dark ? '255,255,255' : '0,0,0',
    '--n-title': tone(s, dark ? .93 : .09),
    '--n-active': dark ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.76)',
    '--n-ring': dark ? tone(s * .5, .4) : tone(s * .55, .81),
    '--n-accent': tone(Math.min(s, 85), Math.min(l / 100, dark ? .42 : .56)),
    '--n-tip': tone(s * .45, .09),
  }
}
