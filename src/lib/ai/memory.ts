import { reactive, watch } from 'vue'

export const memory = reactive<string[]>(JSON.parse(localStorage.getItem('portalus.memory') || '[]'))
watch(memory, () => localStorage.setItem('portalus.memory', JSON.stringify(memory)))

export function remember(fact: string) {
  const f = fact.trim().slice(0, 200)
  if (!f || memory.includes(f)) return
  memory.push(f)
  if (memory.length > 40) memory.shift()
}

export function forget(i: number) {
  memory.splice(i, 1)
}
