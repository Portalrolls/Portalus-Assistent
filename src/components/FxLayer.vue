<script setup lang="ts">
// Desktop weather. A transparent click-through window over the screen; Rust tells us where the
// windows are, so flakes land on their top edges and slide off when a window moves.
// One canvas, 30 fps, a few hundred particles, nothing when paused.
import { onMounted, onUnmounted, ref } from 'vue'
import { call, on } from '../lib/bridge'

type Kind = 'snow' | 'rain' | 'hail'
interface Cfg {
  kind: Kind | null
  amount: number
  wind: number
  pile: boolean
  paused: boolean
}
interface Rect {
  x: number
  y: number
  w: number
  h: number
}
interface Scene {
  cursor: [number, number]
  windows: Rect[]
  floor: number
}
interface P {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  ph: number
  bounces: number
}
interface Pile {
  rect: Rect
  cols: Float32Array
  seen: number
}

const canvas = ref<HTMLCanvasElement>()
const cfg: Cfg = { kind: null, amount: 0.5, wind: 0.2, pile: true, paused: false }
let ctx: CanvasRenderingContext2D
let W = 0
let H = 0
let dpr = 1
let parts: P[] = []
let rects: Rect[] = []
let floor = Infinity
let cursor = { x: -999, y: -999, vx: 0, vy: 0 }
const piles = new Map<string, Pile>()
let floorPile: Float32Array | null = null
const COL = 4
let frame = 0
let sceneT = 0
let running = false

const maxPile = () => (cfg.kind === 'hail' ? 7 : 16)
const target = () => Math.round((cfg.kind === 'rain' ? 520 : cfg.kind === 'hail' ? 170 : 380) * cfg.amount)

function spawn(top = false): P {
  const k = cfg.kind
  const r = k === 'snow' ? 1.2 + Math.random() * 2.3 : k === 'hail' ? 1.6 + Math.random() * 1.6 : 1
  return {
    x: Math.random() * (W + 200) - 100,
    y: top ? -10 - Math.random() * 40 : Math.random() * H,
    vx: 0,
    vy: k === 'rain' ? 13 + Math.random() * 6 : k === 'hail' ? 7 + Math.random() * 4 : 0.6 + r * 0.35,
    r,
    ph: Math.random() * 6.28,
    bounces: 0,
  }
}

function resize() {
  dpr = window.devicePixelRatio || 1
  W = window.innerWidth
  H = window.innerHeight
  const c = canvas.value!
  c.width = Math.round(W * dpr)
  c.height = Math.round(H * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  floorPile = new Float32Array(Math.ceil(W / COL))
}

const keyOf = (r: Rect) => `${r.w}x${r.h}@${r.x},${r.y}`
const sizeOf = (r: Rect) => `${r.w}x${r.h}`

async function pollScene() {
  try {
    const s = await call<Scene>('fx_scene')
    const nx = s.cursor[0] / dpr
    const ny = s.cursor[1] / dpr
    cursor = { x: nx, y: ny, vx: nx - cursor.x, vy: ny - cursor.y }
    const next = s.windows.map((r) => ({ x: r.x / dpr, y: r.y / dpr, w: r.w / dpr, h: r.h / dpr }))
    floor = s.floor > 0 && s.floor < 1e8 ? s.floor / dpr : H
    // A pile whose window moved (same size, new place) or vanished falls off as loose flakes.
    const alive = new Set(next.map(keyOf))
    for (const [k, p] of piles) {
      if (alive.has(k)) continue
      const moved = next.find((r) => sizeOf(r) === sizeOf(p.rect))
      shed(p, moved ? Math.sign(moved.x - p.rect.x) * 2 : 0)
      piles.delete(k)
    }
    rects = next
  } catch {
    // browser preview: one fake window and a taskbar
    rects = [{ x: W * 0.25, y: H * 0.45, w: W * 0.4, h: H * 0.35 }]
    floor = H - 48
  }
}

function shed(p: Pile, push: number) {
  for (let i = 0; i < p.cols.length; i++) {
    const n = Math.min(3, Math.round(p.cols[i] / 4))
    for (let j = 0; j < n && parts.length < 1400; j++) {
      parts.push({ x: p.rect.x + i * COL + Math.random() * COL, y: p.rect.y - Math.random() * p.cols[i], vx: push + (Math.random() - 0.5), vy: 0.5 + Math.random(), r: 1.4 + Math.random() * 1.6, ph: Math.random() * 6, bounces: 3 })
    }
  }
}

/** Front-most window whose visible top edge is crossed by the segment y0→y1 at x. */
function hitTop(x: number, y0: number, y1: number): { rect: Rect | null; y: number } | null {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]
    if (x < r.x || x > r.x + r.w) continue
    if (y0 <= r.y && y1 >= r.y) {
      // hidden behind a window in front?
      let covered = false
      for (let j = 0; j < i; j++) {
        const f = rects[j]
        if (x >= f.x && x <= f.x + f.w && r.y >= f.y && r.y <= f.y + f.h) {
          covered = true
          break
        }
      }
      if (!covered) return { rect: r, y: r.y }
    }
    // inside this window's body: whatever is behind is hidden, keep falling in front of it
    if (y0 > r.y && y0 < r.y + r.h) return null
  }
  if (y0 <= floor && y1 >= floor) return { rect: null, y: floor }
  return null
}

function pileFor(r: Rect): Pile {
  const k = keyOf(r)
  let p = piles.get(k)
  if (!p) {
    p = { rect: r, cols: new Float32Array(Math.ceil(r.w / COL)), seen: frame }
    piles.set(k, p)
  }
  return p
}

function deposit(cols: Float32Array, i: number, amt: number) {
  if (i < 0 || i >= cols.length) return
  const max = maxPile()
  // settle: roll down to the lower neighbour
  for (let k = 0; k < 4; k++) {
    const l = i > 0 ? cols[i - 1] : Infinity
    const r = i < cols.length - 1 ? cols[i + 1] : Infinity
    if (l < cols[i] - 1.5 && l <= r) i--
    else if (r < cols[i] - 1.5) i++
    else break
  }
  cols[i] = Math.min(max, cols[i] + amt)
}

function step() {
  const k = cfg.kind!
  const wind = cfg.wind * (k === 'rain' ? 3 : k === 'hail' ? 1.5 : 1.2)
  const want = target()
  while (parts.length < want) parts.push(spawn(true))
  const t = frame / 30
  for (let n = parts.length - 1; n >= 0; n--) {
    const p = parts[n]
    const y0 = p.y
    if (k === 'snow') {
      p.vx += (wind + Math.sin(t * 1.3 + p.ph) * 0.35 - p.vx) * 0.05
    } else p.vx += (wind - p.vx) * 0.1
    if (p.bounces > 0 && k === 'hail') p.vy += 0.6
    if (p.bounces > 2) p.vy = Math.min(p.vy + 0.25, 4)
    // cursor pushes particles away
    const dx = p.x - cursor.x
    const dy = p.y - cursor.y
    const d2 = dx * dx + dy * dy
    if (d2 < 4900 && d2 > 1) {
      const f = (1 - Math.sqrt(d2) / 70) * (1.2 + Math.min(6, Math.hypot(cursor.vx, cursor.vy) * 0.15))
      p.x += (dx / Math.sqrt(d2)) * f * 2
      p.y += (dy / Math.sqrt(d2)) * f
    }
    p.x += p.vx
    p.y += p.vy
    const hit = hitTop(p.x, y0, p.y)
    if (hit) {
      if (k === 'hail' && p.bounces < 2) {
        p.y = hit.y - 1
        p.vy = -p.vy * (0.32 + Math.random() * 0.15)
        p.vx += (Math.random() - 0.5) * 3
        p.bounces++
        continue
      }
      if (k !== 'rain' && cfg.pile) {
        const cols = hit.rect ? pileFor(hit.rect).cols : floorPile
        if (cols) deposit(cols, Math.floor((p.x - (hit.rect?.x || 0)) / COL), k === 'hail' ? 0.9 : p.r * 0.5)
      }
      if (k === 'rain') splash(p.x, hit.y)
      parts[n] = spawn(true)
      continue
    }
    if (p.y > H + 20 || p.x < -150 || p.x > W + 150) {
      if (parts.length > want) parts.splice(n, 1)
      else parts[n] = spawn(true)
    }
  }
  // the cursor digs through piles it touches
  for (const p of piles.values()) dig(p.cols, p.rect.x, p.rect.y)
  if (floorPile) dig(floorPile, 0, floor)
  // slow melt keeps piles from growing forever
  if (frame % 15 === 0) {
    const melt = k === 'snow' ? 0.04 : 0.08
    for (const p of piles.values()) for (let i = 0; i < p.cols.length; i++) p.cols[i] = Math.max(0, p.cols[i] - melt)
    if (floorPile) for (let i = 0; i < floorPile.length; i++) floorPile[i] = Math.max(0, floorPile[i] - melt)
  }
}

function dig(cols: Float32Array, x0: number, top: number) {
  if (Math.abs(cursor.y - top) > 26) return
  const c = Math.floor((cursor.x - x0) / COL)
  for (let i = c - 3; i <= c + 3; i++) {
    if (i < 0 || i >= cols.length || cols[i] < 1) continue
    const take = cols[i] * 0.5
    cols[i] -= take
    if (take > 2 && parts.length < 1400) parts.push({ x: x0 + i * COL, y: top - cols[i] - 2, vx: cursor.vx * 0.3 + (Math.random() - 0.5) * 2, vy: -1.5 - Math.random() * 2, r: 1.5 + Math.random(), ph: 0, bounces: 3 })
  }
}

const splashes: { x: number; y: number; t: number }[] = []
function splash(x: number, y: number) {
  if (splashes.length < 80) splashes.push({ x, y, t: 0 })
}

function draw() {
  const k = cfg.kind!
  ctx.clearRect(0, 0, W, H)
  if (k === 'rain') {
    ctx.strokeStyle = 'rgba(190, 210, 235, 0.42)'
    ctx.lineWidth = 1.1
    ctx.beginPath()
    for (const p of parts) {
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(p.x - p.vx * 1.4, p.y - p.vy * 1.4)
    }
    ctx.stroke()
    ctx.strokeStyle = 'rgba(200, 220, 240, 0.5)'
    ctx.beginPath()
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i]
      s.t++
      const r = s.t * 1.6
      ctx.moveTo(s.x - r, s.y)
      ctx.quadraticCurveTo(s.x, s.y - r * 0.8, s.x + r, s.y)
      if (s.t > 5) splashes.splice(i, 1)
    }
    ctx.stroke()
    return
  }
  ctx.fillStyle = k === 'hail' ? 'rgba(236, 242, 248, 0.92)' : 'rgba(255, 255, 255, 0.9)'
  ctx.beginPath()
  for (const p of parts) {
    ctx.moveTo(p.x + p.r, p.y)
    ctx.arc(p.x, p.y, p.r, 0, 6.283)
  }
  ctx.fill()
  // piles: a soft silhouette along each top edge
  ctx.fillStyle = k === 'hail' ? 'rgba(232, 238, 245, 0.95)' : 'rgba(250, 252, 255, 0.96)'
  for (const p of piles.values()) drawPile(p.cols, p.rect.x, p.rect.y, p.rect.w)
  if (floorPile) drawPile(floorPile, 0, floor, W)
}

function drawPile(cols: Float32Array, x0: number, top: number, w: number) {
  let any = false
  for (let i = 0; i < cols.length; i++) if (cols[i] > 0.3) any = true
  if (!any) return
  ctx.beginPath()
  ctx.moveTo(x0, top)
  for (let i = 0; i < cols.length; i++) {
    const x = x0 + i * COL + COL / 2
    const prev = i > 0 ? cols[i - 1] : 0
    const xm = x - COL / 2
    ctx.quadraticCurveTo(xm, top - prev, x, top - (cols[i] + prev) / 2)
  }
  ctx.lineTo(x0 + w, top)
  ctx.closePath()
  ctx.fill()
}

let last = 0
function loop(now: number) {
  if (!running) return
  requestAnimationFrame(loop)
  if (now - last < 32) return
  last = now
  if (cfg.paused || !cfg.kind || document.hidden) {
    if (parts.length) {
      parts = []
      ctx.clearRect(0, 0, W, H)
    }
    return
  }
  frame++
  if (now - sceneT > 100) {
    sceneT = now
    pollScene()
  }
  step()
  draw()
}

function apply(c: Partial<Cfg>) {
  const kindChanged = c.kind !== undefined && c.kind !== cfg.kind
  Object.assign(cfg, c)
  if (kindChanged) {
    parts = []
    piles.clear()
    floorPile?.fill(0)
    for (let i = 0; i < target(); i++) parts.push(spawn())
  }
  if (!cfg.pile) {
    piles.clear()
    floorPile?.fill(0)
  }
}

let off: (() => void) | null = null
onMounted(async () => {
  document.documentElement.classList.add('fx')
  ctx = canvas.value!.getContext('2d', { alpha: true })!
  resize()
  window.addEventListener('resize', resize)
  try {
    const raw = JSON.parse(localStorage.getItem('portalus.fx') || '{}')
    apply(raw)
  } catch {
    /* defaults */
  }
  off = await on<Partial<Cfg>>('fx-config', apply)
  running = true
  requestAnimationFrame(loop)
})
onUnmounted(() => {
  running = false
  off?.()
  window.removeEventListener('resize', resize)
})
</script>

<template>
  <canvas ref="canvas" class="fx-canvas" />
</template>

<style>
html.fx,
html.fx body {
  background: transparent !important;
  overflow: hidden;
}
.fx-canvas {
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100vh;
  pointer-events: none;
}
</style>
