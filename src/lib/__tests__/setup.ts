// Minimal browser globals so pure modules can be imported under Node.
const store = new Map<string, string>()
const g = globalThis as Record<string, unknown>
g.localStorage ??= {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
}
g.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
g.window ??= globalThis
Object.defineProperty(globalThis, 'navigator', { value: { language: 'ru-RU' }, configurable: true })
