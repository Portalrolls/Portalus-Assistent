import { ref } from 'vue'

export type Mood = 'idle' | 'happy' | 'thinking' | 'listening' | 'speaking' | 'working' | 'sleeping' | 'error' | 'music' | 'surprised'

export const mood = ref<Mood>('idle')
/** -1..1 where the eyes look, used while the agent moves the cursor. */
export const gaze = ref({ x: 0, y: 0 })
export const level = ref(0)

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
