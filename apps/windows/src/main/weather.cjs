'use strict';
// Weather via Open-Meteo: free, no API key, no account. HTTPS only.
// Resilience: bounded retries on transient failures, a disk cache that survives
// restarts, and a wttr.in fallback when Open-Meteo is unreachable or rate-limited.
const { net } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const WMO = Object.freeze({
  0: ['Ясно', 'clear'], 1: ['Преимущественно ясно', 'partly'], 2: ['Переменная облачность', 'partly'],
  3: ['Облачно', 'cloud'], 45: ['Туман', 'cloud'], 48: ['Изморозь', 'cloud'],
  51: ['Слабая морось', 'rain'], 53: ['Морось', 'rain'], 55: ['Сильная морось', 'rain'],
  56: ['Ледяная морось', 'rain'], 57: ['Сильная ледяная морось', 'rain'],
  61: ['Слабый дождь', 'rain'], 63: ['Дождь', 'rain'], 65: ['Сильный дождь', 'rain'],
  66: ['Ледяной дождь', 'rain'], 67: ['Сильный ледяной дождь', 'rain'],
  71: ['Слабый снег', 'snow'], 73: ['Снег', 'snow'], 75: ['Сильный снег', 'snow'], 77: ['Снежные зёрна', 'snow'],
  80: ['Слабый ливень', 'rain'], 81: ['Ливень', 'rain'], 82: ['Сильный ливень', 'rain'],
  85: ['Слабый снегопад', 'snow'], 86: ['Снегопад', 'snow'],
  95: ['Гроза', 'storm'], 96: ['Гроза с градом', 'storm'], 99: ['Сильная гроза с градом', 'storm']
});
const CACHE_MS = 15 * 60 * 1000;
let cache = null;
let disk = null;
let diskPath = null;

class HttpError extends Error {
  constructor(message, statusCode) { super(message); this.statusCode = statusCode; }
}

function requestOnce(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error, value) => { if (!settled) { settled = true; clearTimeout(timer); error ? reject(error) : resolve(value); } };
    const timer = setTimeout(() => done(new HttpError('Сервер погоды не отвечает.', 0)), timeoutMs);
    try {
      const request = net.request({ method: 'GET', url });
      request.setHeader('Accept', 'application/json');
      request.setHeader('User-Agent', 'portalus-island/1.0');
      request.on('response', response => {
        const chunks = [];
        response.on('data', chunk => { if (chunks.push(chunk) > 64) request.abort(); });
        response.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8').slice(0, 400000);
          if (response.statusCode !== 200) return done(new HttpError('Служба погоды ответила ' + response.statusCode + '.', response.statusCode));
          try { done(null, JSON.parse(raw)); } catch { done(new HttpError('Служба погоды вернула некорректные данные.', response.statusCode)); }
        });
      });
      request.on('error', () => done(new HttpError('Нет соединения со службой погоды.', 0)));
      request.end();
    } catch { done(new HttpError('Не удалось начать запрос погоды.', 0)); }
  });
}

// Retry transient problems (network, timeouts, 429, 5xx); client errors are final.
async function httpsJson(url, timeoutMs = 8000, attempts = 3) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 800 * attempt));
    try { return await requestOnce(url, timeoutMs); }
    catch (error) {
      lastError = error;
      const code = Number(error.statusCode);
      if (code >= 400 && code < 500 && code !== 429) throw error;
    }
  }
  throw lastError;
}

async function loadDisk(directory) {
  if (!directory) return;
  diskPath = path.join(directory, 'weather-cache.json');
  try {
    const parsed = JSON.parse(await fs.readFile(diskPath, 'utf8'));
    if (parsed && typeof parsed.key === 'string' && parsed.value && parsed.value.city) disk = parsed;
  } catch { disk = null; }
}

async function saveDisk() {
  if (!diskPath || !cache) return;
  try { await fs.writeFile(diskPath, JSON.stringify({ key: cache.key, at: cache.at, value: cache.value }), 'utf8'); } catch { /* cache is optional */ }
}

function place(value) {
  const name = typeof value?.name === 'string' ? value.name.slice(0, 64) : '';
  const country = typeof value?.country === 'string' ? value.country.slice(0, 64) : '';
  if (!name || !Number.isFinite(value?.latitude) || !Number.isFinite(value?.longitude)) throw new Error('Город не найден. Проверьте название.');
  return { name, country, latitude: value.latitude, longitude: value.longitude };
}

function describe(current, daily) {
  const code = Number.isFinite(current?.weather_code) ? current.weather_code : -1;
  const [text, kind] = WMO[code] || ['Нет данных', 'cloud'];
  const round = value => Number.isFinite(value) ? Math.round(value) : null;
  return {
    text, kind,
    temperature: round(current?.temperature_2m), apparent: round(current?.apparent_temperature),
    humidity: round(current?.relative_humidity_2m), wind: round(current?.wind_speed_10m),
    max: round(daily?.temperature_2m_max?.[0]), min: round(daily?.temperature_2m_min?.[0]),
    precipitation: Number.isFinite(daily?.precipitation_probability_max?.[0]) ? Math.round(daily.precipitation_probability_max[0]) : null
  };
}

async function geocode(city) {
  const query = encodeURIComponent(city.slice(0, 64));
  const data = await httpsJson(`https://geocoding-api.open-meteo.com/v1/search?name=${query}&count=1&language=ru&format=json`);
  return place((data.results || [])[0]);
}

async function forecast(target) {
  const params = new URLSearchParams({
    latitude: String(target.latitude), longitude: String(target.longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto', forecast_days: '1'
  });
  const data = await httpsJson('https://api.open-meteo.com/v1/forecast?' + params.toString());
  return { city: target.name, country: target.country, ...describe(data.current, data.daily), fetchedAt: Date.now() };
}

// wttr.in fallback: free JSON, no key. Shape matches the Open-Meteo result.
async function wttrFallback(city) {
  const data = await httpsJson('https://wttr.in/' + encodeURIComponent(city.slice(0, 64)) + '?format=j1', 10000, 1);
  const current = data?.current_condition?.[0];
  if (!current) throw new Error('Резервная служба погоды не вернула данные.');
  const code = Number(current.weatherCode);
  const [text, kind] = WMO[code] || ['Погода', 'cloud'];
  const round = value => Number.isFinite(Number(value)) ? Math.round(Number(value)) : null;
  const today = data?.weather?.[0];
  return {
    city: city.slice(0, 64), country: '',
    text, kind,
    temperature: round(current.temp_C), apparent: round(current.FeelsLikeC),
    humidity: round(current.humidity), wind: round(Number(current.windspeedKmph) * 1.852),
    max: round(today?.maxtempC), min: round(today?.mintempC),
    precipitation: null, fetchedAt: Date.now()
  };
}

// city absent: cached or remembered place; city present: geocode, cache and return.
async function weather(city) {
  const key = typeof city === 'string' && city.trim() ? city.trim() : cache?.key || disk?.key || '';
  if (!key) throw new Error('Укажите город в настройках погоды.');
  if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const target = await geocode(key);
    const value = await forecast(target);
    cache = { key, at: Date.now(), place: target, value };
    await saveDisk();
    return value;
  } catch (error) {
    // Stale-but-real beats an error card: prefer last good value for this city.
    if (disk && disk.key === key && disk.value) return { ...disk.value, fetchedAt: disk.at, stale: true };
    const fallback = await wttrFallback(key);
    cache = { key, at: Date.now(), value: fallback };
    await saveDisk();
    return fallback;
  }
}
function cached() { return cache && Date.now() - cache.at < CACHE_MS ? cache.value : disk?.value || null; }

module.exports = { weather, cached, describe, place, WMO, loadDisk, wttrFallback };
