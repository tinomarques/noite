// Builds dist/noite.js (stylesheet inlined). Given a CDP port, also hot-swaps it into a running Vivaldi's UI document
// (the document can't be reloaded: Vivaldi's React lives in main.html), re-injecting on every source change with --watch.
// Usage: node dev.mjs [port] [--watch]      (start Vivaldi with --remote-debugging-port=<port>)
import { readFileSync, writeFileSync, mkdirSync, watch } from 'node:fs'

const files = ['vendor/htm-preact.js', 'src/theme.js', 'src/icons.js', 'src/store.js', 'src/sidebar.js', 'src/palette.js', 'src/extensions.js', 'src/panes.js', 'src/archive.js', 'src/main.js']
const [port, flag] = process.argv.slice(2)
process.chdir(import.meta.dirname)

/** Concatenates the sources into one sloppy-mode IIFE (the UMD vendor file needs a global `this`). */
const build = () => {
  const js = `(function () {\nconst CSS = ${JSON.stringify(readFileSync('src/noite.css', 'utf8'))}\n${files.map(f => readFileSync(f, 'utf8')).join('\n')}\n})()\n`
  mkdirSync('dist', { recursive: true })
  writeFileSync('dist/noite.js', js)
  return js
}

if (!port) process.exit(build() && 0)
const target = (await (await fetch(`http://localhost:${port}/json`)).json()).find(t => t.url.endsWith('/window.html'))
const ws = new WebSocket(target.webSocketDebuggerUrl)
const pending = {}
let seq = 0
ws.onmessage = e => { const m = JSON.parse(e.data); pending[m.id]?.(m.result) }
const send = (method, params = {}) => new Promise(r => { pending[++seq] = r; ws.send(JSON.stringify({ id: seq, method, params })) })
await new Promise(r => ws.onopen = r)

/** Tears down the running instance and evaluates a fresh build in its place. */
const inject = async () => {
  const r = await send('Runtime.evaluate', { expression: `window.noite?.destroy();\n${build()}` })
  console.log(r.exceptionDetails ? r.exceptionDetails.exception?.description : `injected ${new Date().toLocaleTimeString()}`)
}
await inject()
if (flag === '--watch') {
  let timer
  for (const dir of ['src', 'vendor']) watch(dir, () => { clearTimeout(timer); timer = setTimeout(inject, 150) })
} else setTimeout(() => ws.close(), 1500)
