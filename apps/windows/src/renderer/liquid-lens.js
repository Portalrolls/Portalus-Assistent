import { renderLens } from './lens-optics.js';
import { sceneSource } from './lens-scene.js';

const image = new Image();
image.onload = () => {
  const source = document.createElement('canvas');
  source.width = image.naturalWidth; source.height = image.naturalHeight;
  const sourceContext = source.getContext('2d', { willReadFrequently: true });
  sourceContext.drawImage(image, 0, 0);
  const scene = sourceContext.getImageData(0, 0, source.width, source.height);
  for (const [selector, variant] of [['.island', 'pill'], ['.home-hero', 'hero'], ['.main-nav', 'nav'], ['.hotbar', 'nav']]) {
    const surface = document.querySelector(selector);
    if (surface) attach(surface, variant, scene);
  }
};
image.src = sceneSource;

function attach(surface, variant, scene) {
  const canvas = document.createElement('canvas');
  canvas.className = `liquid-lens liquid-${variant}`;
  canvas.setAttribute('aria-hidden', 'true');
  surface.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0, focus, dockButton, pixels, previous = '';
  function schedule() { if (!frame) frame = requestAnimationFrame(draw); }
  function draw() {
    frame = 0;
    if (!document.body.classList.contains('glass')) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const button = surface.querySelector('.nav-button.selected') || dockButton || surface.querySelector('button:focus-visible');
    // Hotbar items scale around their center, so their horizontal anchor is stable.
    const center = button?.getBoundingClientRect();
    const target = center ? (center.left + center.width / 2 - box.left) / box.width : .5;
    const instant = !document.hasFocus() || reduced.matches || document.body.classList.contains('reduced-motion');
    focus = focus === undefined || instant || Math.abs(focus - target) < .006 ? target : focus + (target - focus) * .32;
    const light = document.body.dataset.theme === 'white';
    const scale = Math.min(1, 600 / box.width, 280 / box.height);
    const w = Math.max(2, Math.round(box.width * scale));
    const h = Math.max(2, Math.round(box.height * scale));
    const mode = variant === 'pill' && surface.classList.contains('mini-chat') ? 'panel' : variant;
    const key = `${w}:${h}:${mode}:${focus.toFixed(3)}:${light}`;
    if (key !== previous) {
      if (!pixels || canvas.width !== w || canvas.height !== h) {
        canvas.width = w; canvas.height = h;
        pixels = ctx.createImageData(w, h);
      }
      renderLens(pixels, scene, { variant: mode, focus, light });
      ctx.putImageData(pixels, 0, 0);
      canvas.classList.add('ready');
      previous = key;
    }
    if (focus !== target) schedule();
  }
  if (surface.classList.contains('hotbar')) {
    surface.addEventListener('pointerover', event => {
      dockButton = event.target.closest('.hb-item, .hb-weather');
      schedule();
    });
    surface.addEventListener('pointerleave', () => { dockButton = null; schedule(); });
    for (const event of ['focusin', 'focusout']) surface.addEventListener(event, schedule);
  }
  new ResizeObserver(schedule).observe(canvas);
  const changes = new MutationObserver(schedule);
  changes.observe(document.body, { attributeFilter: ['class', 'data-theme'] });
  // Watch tab flags, not clock text updates or per-frame hotbar magnification styles.
  if (surface.classList.contains('main-nav')) changes.observe(surface, { subtree: true, attributeFilter: ['aria-selected', 'class'] });
  else if (variant === 'pill') changes.observe(surface, { attributeFilter: ['class'] });
  reduced.addEventListener('change', schedule);
  schedule();
}
