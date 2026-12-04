import { reactive, markRaw, type Component } from 'vue'
import { Sun, CloudSun, Cloud, CloudFog, CloudDrizzle, CloudRain, CloudSnow, CloudLightning } from './icons'
import { httpJson } from './bridge'
import { settings } from './settings'

export const weather = reactive({
  ready: false,
  failed: false,
  temp: 0,
  code: 0,
  wind: 0,
  high: 0,
  low: 0,
  place: '',
  hourly: [] as { hour: number; temp: number; code: number }[],
})

let last = 0

async function locate(): Promise<{ lat: number; lon: number; place: string }> {
  if (settings.city.trim()) {
    // The city was picked from the suggestions list: use its exact coordinates.
    if (settings.cityLat != null && settings.cityLon != null)
      return { lat: settings.cityLat, lon: settings.cityLon, place: regionPlace(settings.city, settings.cityRegion) }
    const r = await httpJson<any>({
      url: `https://geocoding-api.open-meteo.com/v1/search?count=1&language=${settings.lang}&name=${encodeURIComponent(settings.city.trim())}`,
    })
    const g = r.results?.[0]
    if (g) return { lat: g.latitude, lon: g.longitude, place: regionPlace(g.name, g.admin1) }
  }
  const ip = await httpJson<any>({ url: 'https://ipwho.is/?fields=latitude,longitude,city,region,success' })
  return { lat: ip.latitude, lon: ip.longitude, place: regionPlace(ip.city || '', ip.region || '') }
}

/** "Смоленск, Смоленская обл." — the region makes same-named cities unambiguous. */
function regionPlace(city: string, region?: string | null): string {
  if (!city) return ''
  const r = (region || '').trim()
  return r && !r.startsWith(city) ? `${city}, ${r}` : city
}

export interface CityOption {
  name: string
  admin?: string
  country?: string
  lat: number
  lon: number
}

/** Region suggestions for the settings field, like every weather app shows. */
export async function searchCities(q: string): Promise<CityOption[]> {
  const r = await httpJson<any>({
    url: `https://geocoding-api.open-meteo.com/v1/search?count=8&language=${settings.lang}&name=${encodeURIComponent(q)}`,
  })
  return (r.results || []).map((g: any) => ({ name: g.name, admin: g.admin1, country: g.country, lat: g.latitude, lon: g.longitude }))
}

export async function refreshWeather(force = false) {
  if (!force && Date.now() - last < 20 * 60_000) return
  last = Date.now()
  weather.failed = false
  try {
    const loc = await locate()
    const q = new URLSearchParams({
      latitude: String(loc.lat),
      longitude: String(loc.lon),
      current: 'temperature_2m,weather_code,wind_speed_10m',
      hourly: 'temperature_2m,weather_code',
      daily: 'temperature_2m_max,temperature_2m_min',
      forecast_days: '2',
      timezone: 'auto',
    })
    const w = await httpJson<any>({ url: `https://api.open-meteo.com/v1/forecast?${q}` })
    weather.temp = Math.round(w.current.temperature_2m)
    weather.code = w.current.weather_code
    weather.wind = Math.round(w.current.wind_speed_10m)
    weather.high = Math.round(w.daily.temperature_2m_max[0])
    weather.low = Math.round(w.daily.temperature_2m_min[0])
    weather.place = loc.place
    const nowH = new Date().getHours()
    weather.hourly = (w.hourly.time as string[])
      .map((tm, i) => ({ hour: new Date(tm).getHours(), at: new Date(tm).getTime(), temp: Math.round(w.hourly.temperature_2m[i]), code: w.hourly.weather_code[i] }))
      .filter((h) => h.at >= Date.now() - 3600_000)
      .slice(0, 6)
      .map(({ hour, temp, code }) => ({ hour: hour === nowH ? -1 : hour, temp, code }))
    weather.ready = true
  } catch {
    weather.failed = !weather.ready
    last = Date.now() - 18 * 60_000
  }
}

const icons = [Sun, CloudSun, Cloud, CloudFog, CloudDrizzle, CloudRain, CloudSnow, CloudLightning].map((c) => markRaw(c))

/** WMO weather code to a Lucide icon. */
export function weatherIcon(code: number): Component {
  if (code === 0) return icons[0]
  if (code <= 2) return icons[1]
  if (code === 3) return icons[2]
  if (code <= 48) return icons[3]
  if (code <= 57) return icons[4]
  if (code <= 67 || (code >= 80 && code <= 82)) return icons[5]
  if (code <= 77 || code === 85 || code === 86) return icons[6]
  return icons[7]
}

export function weatherText(code: number, lang: string): string {
  const ru = ['Ясно', 'Облачно с прояснениями', 'Пасмурно', 'Туман', 'Морось', 'Дождь', 'Снег', 'Гроза']
  const en = ['Clear', 'Partly cloudy', 'Overcast', 'Fog', 'Drizzle', 'Rain', 'Snow', 'Thunderstorm']
  const i = code === 0 ? 0 : code <= 2 ? 1 : code === 3 ? 2 : code <= 48 ? 3 : code <= 57 ? 4 : code <= 67 || (code >= 80 && code <= 82) ? 5 : code <= 77 || code === 85 || code === 86 ? 6 : 7
  return (lang === 'en' ? en : ru)[i]
}
