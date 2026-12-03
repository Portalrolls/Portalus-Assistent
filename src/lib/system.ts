import { reactive } from 'vue'
import { tryCall, isWindows } from './bridge'

export interface Stats {
  cpu: number
  gpu: number | null
  ram_used: number
  ram_total: number
  net_down: number
  net_up: number
  cores: number
}

const N = 60
export const sys = reactive({
  now: null as Stats | null,
  cpu: [] as number[],
  gpu: [] as number[],
  ram: [] as number[],
  net: [] as number[],
})

let users = 0
let timer = 0

async function tick() {
  const s = await tryCall<Stats>('sys_stats')
  if (s) {
    sys.now = s
    const push = (arr: number[], v: number) => {
      arr.push(v)
      if (arr.length > N) arr.shift()
    }
    push(sys.cpu, s.cpu)
    push(sys.gpu, s.gpu ?? 0)
    push(sys.ram, (s.ram_used / Math.max(1, s.ram_total)) * 100)
    push(sys.net, s.net_down + s.net_up)
  }
  if (users > 0) timer = window.setTimeout(tick, 1000)
  else timer = 0
}

/** Ref-counted polling: the monitor runs only while something on screen shows it. */
export function useStats(): () => void {
  if (!isWindows()) return () => {}
  users++
  if (!timer) tick()
  return () => {
    users = Math.max(0, users - 1)
  }
}
