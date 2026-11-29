'use strict';
// Weather via Open-Meteo: free, no API key, no account. HTTPS only.
const { net } = require('electron');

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
const CACHE_MS = 10 * 60 * 1000;
let cache = null;

function httpsJson(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error, value) => { if (!settled) { settled = true; clearTimeout(timer); error ? reject(error) : resolve(value); } };
    const timer = setTimeout(() => done(new Error('Сервер погоды не отвечает.')), timeoutMs);
    try {
      const request = net.request({ method: 'GET', url });
      request.setHeader('Accept', 'application/json');
      request.on('response', response => {
        const chunks = [];
        response.on('data', chunk => { if (chunks.push(chunk) > 64) request.abort(); });
        response.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8').slice(0, 400000);
          if (response.statusCode !== 200) return done(new Error('Служба погоды ответила ' + response.statusCode + '.'));
          try { done(null, JSON.parse(raw)); } catch { done(new Error('Служба погоды вернула некорректные данные.')); }
        });
      });
      request.on('error', () => done(new Error('Нет соединения со службой погоды.')));
      request.end();
    } catch { done(new Error('Не удалось начать запрос погоды.')); }
  });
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

// city absent: cached or remembered place; city present: geocode, cache and return.
async function weather(city) {
  const key = typeof city === 'string' && city.trim() ? city.trim() : cache?.key || '';
  if (!key) throw new Error('Укажите город в настройках погоды.');
  if (cache && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.value;
  const target = await geocode(key);
  const value = await forecast(target);
  cache = { key, at: Date.now(), place: target, value };
  return value;
}
function cached() { return cache && Date.now() - cache.at < CACHE_MS ? cache.value : null; }

module.exports = { weather, cached, describe, place, WMO };
