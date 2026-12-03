// Outline of the island. Attached to the top edge it is a notch: flat top, round bottom and two
// concave "ears" that blend the sides into the edge of the screen. Floating, it is a plain capsule.
// Both builders always emit the same commands, so CSS can interpolate between sizes.
const K = 0.5523

const n = (v: number) => Math.round(v * 100) / 100

/** Open outline without the top edge (for the stroke). Closing it with Z gives the fill. */
export function notch(w: number, h: number, r: number, e: number): string {
  const W = w + e * 2
  r = Math.min(r, (h - e) / 1.02, w / 2)
  const p = [
    `M0 0`,
    `C${n(K * e)} 0 ${n(e)} ${n(e - K * e)} ${n(e)} ${n(e)}`,
    `L${n(e)} ${n(h - r)}`,
    `C${n(e)} ${n(h - r + K * r)} ${n(e + r - K * r)} ${n(h)} ${n(e + r)} ${n(h)}`,
    `L${n(W - e - r)} ${n(h)}`,
    `C${n(W - e - r + K * r)} ${n(h)} ${n(W - e)} ${n(h - r + K * r)} ${n(W - e)} ${n(h - r)}`,
    `L${n(W - e)} ${n(e)}`,
    `C${n(W - e)} ${n(e - K * e)} ${n(W - K * e)} 0 ${n(W)} 0`,
  ]
  return p.join(' ')
}

export function capsule(w: number, h: number, r: number): string {
  r = Math.min(r, h / 2, w / 2)
  const p = [
    `M0 ${n(r)}`,
    `C0 ${n(r - K * r)} ${n(r - K * r)} 0 ${n(r)} 0`,
    `L${n(w - r)} 0`,
    `C${n(w - r + K * r)} 0 ${n(w)} ${n(r - K * r)} ${n(w)} ${n(r)}`,
    `L${n(w)} ${n(h - r)}`,
    `C${n(w)} ${n(h - r + K * r)} ${n(w - r + K * r)} ${n(h)} ${n(w - r)} ${n(h)}`,
    `L${n(r)} ${n(h)}`,
    `C${n(r - K * r)} ${n(h)} 0 ${n(h - r + K * r)} 0 ${n(h - r)}`,
    `Z`,
  ]
  return p.join(' ')
}

/**
 * Displacement map for the glass lens: a band along the edges pushes samples outward, which bends
 * the background the way thick glass does. R and G carry x and y, 128 means no shift.
 * Half resolution is plenty; the result is cached per size.
 */
const cache = new Map<string, string>()
export function lensMap(W: number, H: number, box: { x: number; y: number; w: number; h: number; r: number; flatTop: boolean }, band = 18): string {
  const key = [W, H, box.x, box.y, box.w, box.h, box.r, +box.flatTop, band].map(Math.round).join(',')
  const hit = cache.get(key)
  if (hit) return hit
  const s = 0.5
  const cw = Math.max(2, Math.round(W * s))
  const ch = Math.max(2, Math.round(H * s))
  const c = document.createElement('canvas')
  c.width = cw
  c.height = ch
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(cw, ch)
  const d = img.data
  const hw = box.w / 2
  const hh = box.h / 2
  const cx = box.x + hw
  const cy = box.y + hh
  const r = Math.min(box.r, hw, hh)
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const px = i / s - cx
      let py = j / s - cy
      // attached to the top: no edge up there, treat the shape as extending upward
      if (box.flatTop && py < 0) py = Math.max(py, 0)
      const qx = Math.abs(px) - (hw - r)
      const qy = Math.abs(py) - (hh - r)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const dist = Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r // < 0 inside
      let R = 128
      let G = 128
      if (dist < 0 && dist > -band) {
        // outward normal
        let nx = 0
        let ny = 0
        if (ox > 0 || oy > 0) {
          const l = Math.hypot(ox, oy) || 1
          nx = (ox / l) * Math.sign(px)
          ny = (oy / l) * Math.sign(py)
        } else if (qx > qy) nx = Math.sign(px)
        else ny = Math.sign(py)
        const f = Math.pow(1 + dist / band, 2.2)
        R = 128 + nx * f * 127
        G = 128 + ny * f * 127
      }
      const k = (j * cw + i) * 4
      d[k] = R
      d[k + 1] = G
      d[k + 2] = 128
      d[k + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  const url = c.toDataURL('image/png')
  if (cache.size > 24) cache.clear()
  cache.set(key, url)
  return url
}
