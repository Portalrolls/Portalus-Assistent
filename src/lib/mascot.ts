import { ref } from 'vue'

export type Mood =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'listening'
  | 'speaking'
  | 'working'
  | 'sleeping'
  | 'error'
  | 'music'
  | 'surprised'
  | 'angry'
  | 'sad'
  | 'love'
  | 'wink'
  | 'confused'
  | 'excited'
  | 'sleepy'

/** Moods the model may pick for itself with a [[mood:x]] tag. */
export const MODEL_MOODS: Mood[] = ['happy', 'sad', 'angry', 'surprised', 'love', 'wink', 'confused', 'sleepy', 'thinking', 'excited']

export const mood = ref<Mood>('idle')
/** -1..1 where the eyes look: the cursor while hovering, the target while the agent clicks. */
export const gaze = ref({ x: 0, y: 0 })
export const level = ref(0)
/** Mood the last answer ended with; the face keeps it for a while after replying. */
let reset = 0
export function react(m: Mood, ms = 1600) {
  mood.value = m
  clearTimeout(reset)
  if (ms > 0) reset = window.setTimeout(() => (mood.value = 'idle'), ms)
}
export function setMood(m: Mood) {
  clearTimeout(reset)
  mood.value = m
}

const TAG = /\[\[\s*mood\s*:\s*([a-z]+)\s*\]\]/gi

/** Removes mood tags (and a half-typed one at the end of a stream) and reports the last mood found. */
export function stripMood(text: string): { text: string; mood: Mood | null } {
  let found: Mood | null = null
  const clean = text
    .replace(TAG, (_, m: string) => {
      const v = m.toLowerCase() as Mood
      if (MODEL_MOODS.includes(v)) found = v
      return ''
    })
    .replace(/\[\[?[a-z: ]{0,12}$/i, '')
    .replace(/^\s+/, '')
  return { text: clean, mood: found }
}
