const NS = 'http://www.w3.org/2000/svg';
// Stroke icon set drawn in the Hugeicons / Morphicons manner:
// 24px grid, 1.6px rounded stroke, open geometry, no fills.
const paths = Object.freeze({
  portal: ['M8 6.5c-2.2 0-4 2.4-4 5.5s1.8 5.5 4 5.5 4-2.4 4-5.5S10.2 6.5 8 6.5Z', 'M16 3.5c-2.2 0-4 3.8-4 8.5s1.8 8.5 4 8.5 4-3.8 4-8.5-1.8-8.5-4-8.5Z', 'M8 9v6M16 7v10'],
  island: ['M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6Z', 'M8 10v4M12 9v6M16 10v4'],
  chat: ['M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-5 3v-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M7 9h10M7 13h6'],
  grid: ['M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z'],
  settings: ['M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 0 0 12 8.5Z', 'M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7'],
  'chevron-down': ['m7 10 5 5 5-5'], 'chevron-up': ['m7 14 5-5 5 5'],
  'chevron-right': ['m10 7 5 5-5 5'], 'chevron-left': ['m14 7-5 5 5 5'],
  close: ['m6 6 12 12M18 6 6 18'], plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'], equal: ['M5 9h14M5 15h14'],
  'arrow-up-right': ['M6 18 18 6M7 6h11v11'], 'arrow-down': ['M12 5v14m-6-6 6 6 6-6'],
  clock: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 7v5l3 2'],
  bell: ['M7 8a5 5 0 0 1 10 0v5l2 3H5l2-3Z', 'M10 20h4M12 2v1'],
  'bell-off': ['M7 8a5 5 0 0 1 10 0v5l2 3H5l2-3Z', 'M10 20h4M12 2v1M4 4l16 16'],
  apps: ['M4 5h16v14H4ZM4 9h16M7 7h.1M10 7h.1', 'M9 13h6M9 16h3'],
  headphones: ['M4 13v-1a8 8 0 0 1 16 0v1', 'M4 12h3v8H5a1 1 0 0 1-1-1ZM20 12h-3v8h2a1 1 0 0 0 1-1Z'],
  mic: ['M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Z', 'M6 10v2a6 6 0 0 0 12 0v-2M12 18v4M8 22h8'],
  volume: ['M3 9h4l5-4v14l-5-4H3Z', 'M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14'],
  'volume-low': ['M3 9h4l5-4v14l-5-4H3Z', 'M16 9a5 5 0 0 1 0 6'],
  pause: ['M9 5v14M15 5v14'],
  prev: ['M18 5v14L8 12Z', 'M6 5v14'],
  next: ['M6 5v14l10-7Z', 'M18 5v14'],
  file: ['M5 3h9l5 5v13H5ZM14 3v5h5', 'M8 12h8M8 16h5'],
  folder: ['M3 6h7l2 3h9v11H3ZM3 6V4h7l2 2h7v3'],
  image: ['M3 4h18v16H3Z', 'M3 16l6-6 5 5 3-3 4 4M17 8h.1'],
  shield: ['m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z', 'm8 12 3 3 5-6'],
  refresh: ['M20 7V3l-3 3a8 8 0 1 0 2.7 8', 'M20 3h-4'],
  trash: ['M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7'],
  send: ['m3 3 18 9-18 9 3-9Z', 'M6 12h15'],
  play: ['m8 4 12 8-12 8Z'],
  info: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 11v6M12 7h.1'],
  check: ['m5 12 4 4L19 6'],
  copy: ['M9 9h12v12H9ZM15 5V3H3v12h2'],
  calculator: ['M5 2h14v20H5ZM8 5h8v4H8ZM8 13h1M15 13h1M8 17h1M15 17h1'],
  process: ['M4 4h16v12H4ZM8 20h8M12 16v4', 'M7 12h2l2-4 3 5 2-3h1'],
  qr: ['M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4Z', 'M14 14h3v3h-3ZM20 14h.1M14 20h.1M20 20h.1M20 17h.1'],
  wifi: ['M2.5 9a14 14 0 0 1 19 0', 'M6 12.5a9 9 0 0 1 12 0', 'M9.5 16a4.5 4.5 0 0 1 5 0', 'M12 19.5h.1'],
  cloud: ['M7 18a4 4 0 0 1-.6-7.95A6 6 0 0 1 18 9.3 3.8 3.8 0 0 1 17.5 17', 'M9 18h8.2'],
  sun: ['M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z', 'M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1 1M17.4 17.4l1 1M18.4 5.6l-1 1M6.6 17.4l-1 1'],
  moon: ['M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z'],
  phone: ['M8 2.5h8a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5Z', 'M10.5 18.5h3'],
  monitor: ['M3 4.5h18v11H3Z', 'M9 19.5h6M12 15.5v4'],
  focus: ['M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Z', 'M12 2v3M12 19v3M2 12h3M19 12h3'],
  keyboard: ['M3 6.5h18v11H3Z', 'M7 10h.1M11 10h.1M15 10h.1M7 14h10'],
  link: ['M9 15l6-6', 'M10.5 6.5 12 5a4.24 4.24 0 0 1 6 6l-1.5 1.5M13.5 17.5 12 19a4.24 4.24 0 0 1-6-6l1.5-1.5'],
  zap: ['M13 3 5 13h6l-1 8 8-10h-6Z'],
  palette: ['M12 21a9 9 0 1 1 9-9c0 2.5-1.8 3.5-3.5 3.5H16a2 2 0 0 0-1.5 3.3c.4.5.2 2.2-2.5 2.2Z', 'M7.5 10h.1M11 7h.1M15.5 8.5h.1'],
  sparkle: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9Z', 'M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z'],
  call: ['M6.6 3.5 9 3l2 4.5-2 1.5a12.5 12.5 0 0 0 6 6L16.5 13l4.5 2-.5 2.4a2.1 2.1 0 0 1-2.3 1.6C11 18.3 5.7 13 4.9 5.8A2.1 2.1 0 0 1 6.6 3.5Z']
});
export function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const d of paths[name] || paths.info) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d); svg.append(path);
  }
  return svg;
}
export function applyIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(element => element.replaceChildren(icon(element.dataset.icon)));
}
