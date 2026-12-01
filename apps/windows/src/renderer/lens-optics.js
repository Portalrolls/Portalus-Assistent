// Pixel coordinates are surface-local. Inward refraction follows the normal of a
// rounded-rectangle signed distance field, rather than a fixed rainbow texture.
function contour(x, y, w, h, radius, focus, swell) {
  const qx = Math.abs(x - w / 2) - (w / 2 - radius);
  const qy = Math.abs(y - h / 2) - (h / 2 - radius);
  const ax = Math.max(qx, 0), ay = Math.max(qy, 0);
  const outer = Math.hypot(ax, ay);
  let d = outer + Math.min(Math.max(qx, qy), 0) - radius;
  let nx = (outer ? ax / outer : (qx > qy ? 1 : 0)) * (x < w / 2 ? -1 : 1);
  let ny = (outer ? ay / outer : (qy >= qx ? 1 : 0)) * (y < h / 2 ? -1 : 1);
  if (swell && ny > 0) {
    const width = Math.min(w * .19, h * 1.7);
    const k = (x - focus) / width;
    const bump = Math.max(0, 1 - k * k);
    d -= swell * bump ** 3 * ny;
    nx += 6 * swell * k * bump ** 2 / width;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len; ny /= len;
  }
  return [d, nx, ny];
}

export function opticalProfile(depth, width) {
  const t = clamp(depth / width);
  // Smoothly release into the clear center; peak is beneath the outer highlight.
  const power = Math.sin(t * Math.PI) ** 1.15 * (1 - t) ** 1.4;
  return [1.95 * width * power, 1.05 * width * power];
}

const clamp = x => Math.min(1, Math.max(0, x));

export function renderLens(target, scene, options = {}) {
  const { width: w, height: h, data } = target;
  const { width: sw, height: sh, data: source } = scene;
  const { variant = 'pill', focus = .5, light = false } = options;
  const hero = variant === 'hero';
  const nav = variant === 'nav';
  const edge = hero ? Math.min(w, h) * .09 : Math.min(w, h) * .29;
  const swell = nav ? h * .135 : 0;
  const bw = hero ? w * .65 : w - 2;
  const bh = hero ? h * .42 : h - swell - 2;
  const lx = hero ? w * .30 : 1;
  const ly = hero ? h * .39 : 1;
  const r = variant === 'panel' ? Math.min(bh * .25, w * .09) : bh / 2;
  const ratio = Math.max(w / sw, h / sh);
  // Preserve the scene's aspect ratio and use the same projection inside/outside the lens.
  const scale = 1 / (ratio * (hero ? 1.025 : 1.36));
  const cx = sw * (hero ? .51 : .52), cy = sh * (hero ? .51 : .46);
  const sample = (x, y, channel) => {
    x = Math.min(sw - 1.001, Math.max(0, (x - w / 2) * scale + cx));
    y = Math.min(sh - 1.001, Math.max(0, (y - h / 2) * scale + cy));
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy;
    const i = (iy * sw + ix) * 4 + channel;
    return (source[i] * (1 - fx) + source[i + 4] * fx) * (1 - fy)
      + (source[i + sw * 4] * (1 - fx) + source[i + sw * 4 + 4] * fx) * fy;
  };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const [d, nx, ny] = contour(x + .5 - lx, y + .5 - ly, bw, bh, r, w * focus, swell);
    const a = clamp(.55 - d);
    if (!hero && !a) { data[i + 3] = 0; continue; }
    const depth = Math.max(0, -d);
    const [bend, split] = d < 0 && depth < edge ? opticalProfile(depth, edge) : [0, 0];
    const shine = .30 + .70 * Math.abs(nx * .62 + ny * .78);
    const line = d <= 0 ? (Math.exp(-depth / Math.max(.8, h * .010)) * .78 + Math.exp(-depth / Math.max(1.5, h * .035)) * .12) * shine : 0;
    const shade = hero ? clamp(.14 + x / w * .86) : variant === 'panel' ? .25 : .52;
    for (let c = 0; c < 3; c++) {
      const offset = bend + split * (1 - c);
      const raw = sample(x - nx * offset, y - ny * offset, c);
      const base = light ? (hero ? 231 : 236) : (hero ? 19 : 13);
      const amount = hero ? shade * (a ? 1.16 : .79) : shade;
      const body = raw * Math.min(amount, 1) + base * (1 - Math.min(amount, 1));
      const surface = body + (255 - body) * line;
      if (!hero || a === 1) data[i + c] = surface;
      else {
        const bg = sample(x, y, c) * shade * .79 + base * (1 - shade * .79);
        data[i + c] = bg + (surface - bg) * a;
      }
    }
    data[i + 3] = hero ? 255 : a * 255;
  }
}
