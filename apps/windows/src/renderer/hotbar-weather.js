import { icon } from './icons.js';
// Shared weather rendering for the hotbar chip.
export function renderWeatherTo(value) {
  const temp = document.getElementById('hb-temp');
  const iconNode = document.querySelector('.hb-weather-icon');
  if (!temp || !iconNode) return;
  temp.textContent = value.temperature != null ? String(value.temperature) + '°' : '--°';
  temp.title = [value.city, value.text].filter(Boolean).join(' · ');
  const name = { clear: 'sun', partly: 'cloud', cloud: 'cloud', rain: 'cloud', snow: 'cloud', storm: 'zap' }[value.kind] || 'cloud';
  iconNode.replaceChildren(icon(name));
  iconNode.title = value.text || '';
}
