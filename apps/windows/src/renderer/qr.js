import qrcode from './qr-lib.js';

// Escapes the four special characters of the WIFI: payload format.
function wifiField(text) { return String(text).replace(/([\\;,:"])/g, '\\$1'); }
export function wifiPayload(ssid, password) {
  const name = String(ssid || '').trim();
  const pass = String(password || '');
  if (!name || !pass) return '';
  if (pass.length < 8) return '';
  return `WIFI:T:WPA;S:${wifiField(name)};P:${wifiField(pass)};;`;
}
// Renders the QR matrix as a crisp SVG data URL (no canvas, CSP-safe).
export function qrDataUrl(text, { dark = '#111114', light = '#ffffff', margin = 2 } = {}) {
  const code = qrcode(0, 'M');
  code.addData(String(text));
  code.make();
  const count = code.getModuleCount();
  const size = count + margin * 2;
  let path = '';
  for (let row = 0; row < count; row++) {
    for (let column = 0; column < count; column++) {
      if (code.isDark(row, column)) path += `M${column + margin} ${row + margin}h1v1h-1z`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">`
    + `<rect width="${size}" height="${size}" fill="${light}"/>`
    + `<path d="${path}" fill="${dark}"/></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
