const NS = 'http://www.w3.org/2000/svg';
const paths = Object.freeze({
  portal: ['M8 6.5c-2.2 0-4 2.4-4 5.5s1.8 5.5 4 5.5 4-2.4 4-5.5S10.2 6.5 8 6.5Z', 'M16 3.5c-2.2 0-4 3.8-4 8.5s1.8 8.5 4 8.5 4-3.8 4-8.5-1.8-8.5-4-8.5Z', 'M8 9v6M16 7v10'],
  island: ['M8 6h8a6 6 0 0 1 0 12H8A6 6 0 0 1 8 6Z', 'M8 10v4M12 9v6M16 10v4'],
  chat: ['M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-5 3v-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'M7 9h10M7 13h6'],
  grid: ['M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z'],
  settings: ['m10 3-.6 2.2-2 .9-2-.6-1.5 2.6 1.5 1.6-.2 2.2L3.5 14l1.5 2.6 2.1-.5 1.7 1.3L9 20h3l.8-2.1 2.1-.7 1.9 1 2.1-2.1-1-1.9.7-2.1L21 11V8l-2.2-.2-1.3-1.7.5-2.1L15.4 2.5l-1.8 1.2L11.4 3Z', 'M15 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  'chevron-down': ['m7 10 5 5 5-5'], 'chevron-up': ['m7 14 5-5 5 5'],
  close: ['m6 6 12 12M18 6 6 18'], plus: ['M12 5v14M5 12h14'],
  'arrow-up-right': ['M6 18 18 6M7 6h11v11'],
  clock: ['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', 'M12 7v5l3 2'],
  bell: ['M7 8a5 5 0 0 1 10 0v5l2 3H5l2-3Z', 'M10 20h4M12 2v1'],
  apps: ['M4 5h16v14H4ZM4 9h16M7 7h.1M10 7h.1', 'M9 13h6M9 16h3'],
  headphones: ['M4 13v-1a8 8 0 0 1 16 0v1', 'M4 12h3v8H5a1 1 0 0 1-1-1ZM20 12h-3v8h2a1 1 0 0 0 1-1Z'],
  mic: ['M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0Z', 'M6 10v2a6 6 0 0 0 12 0v-2M12 18v4M8 22h8'],
  volume: ['M3 9h4l5-4v14l-5-4H3Z', 'M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14'],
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
  process: ['M4 4h16v12H4ZM8 20h8M12 16v4', 'M7 12h2l2-4 3 5 2-3h1']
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
