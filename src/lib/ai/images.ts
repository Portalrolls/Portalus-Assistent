// Image generation through Pollinations (free, no key needed). Results stay in memory only.
import { reactive } from 'vue'
import { httpBytes, secretGet } from '../bridge'
import { settings } from '../settings'

export interface GenImage {
  seed: number
  state: 'loading' | 'done' | 'fail'
  url?: string
}

export interface ImageSet {
  id: string
  prompt: string
  width: number
  height: number
  images: GenImage[]
  chosen?: number
}

export const picker = reactive<{ set: ImageSet | null }>({ set: null })

export function imageUrl(prompt: string, seed: number, width: number, height: number) {
  const q = new URLSearchParams({ width: String(width), height: String(height), seed: String(seed), nologo: 'true', model: settings.imageModel || 'flux', private: 'true' })
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q}`
}

export function createSet(prompt: string, count: number, aspect: 'square' | 'wide' | 'tall' = 'square'): ImageSet {
  const [width, height] = aspect === 'wide' ? [1920, 1080] : aspect === 'tall' ? [1024, 1536] : [1024, 1024]
  const base = Math.floor(Math.random() * 1e6)
  return reactive({
    id: Math.random().toString(36).slice(2),
    prompt,
    width,
    height,
    images: Array.from({ length: Math.max(1, Math.min(4, count)) }, (_, i) => ({ seed: base + i * 7919, state: 'loading' as const })),
  })
}

/** Two at a time: the free tier throttles bursts per IP. */
export async function render(set: ImageSet) {
  const key = await secretGet('key-pollinations')
  const headers: Record<string, string> = key ? { Authorization: `Bearer ${key}` } : {}
  const queue = [...set.images]
  const worker = async () => {
    for (let img = queue.shift(); img; img = queue.shift()) {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await httpBytes({ url: imageUrl(set.prompt, img.seed, set.width, set.height), headers, timeout: 120_000 })
          if (r.status < 400 && r.mime.startsWith('image/')) {
            img.url = r.dataUrl
            img.state = 'done'
            break
          }
          await new Promise((res) => setTimeout(res, 2500 * (attempt + 1)))
        } catch {
          await new Promise((res) => setTimeout(res, 2500 * (attempt + 1)))
        }
      }
      if (img.state !== 'done') img.state = 'fail'
    }
  }
  await Promise.all([worker(), worker()])
}
