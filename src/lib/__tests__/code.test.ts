import { describe, expect, it, vi } from 'vitest'

vi.mock('../bridge', () => ({ call: vi.fn(), isWindows: () => true, inTauri: false }))
vi.mock('../settings', () => ({ settings: { workspace: 'C:\\Users\\me\\proj', autoApprove: false } }))

const { resolvePath, insideProject } = await import('../ai/code')

describe('code agent paths', () => {
  it('resolves relative paths inside the project', () => {
    expect(resolvePath('src/main.ts')).toBe('C:\\Users\\me\\proj\\src\\main.ts')
    expect(resolvePath('.')).toBe('C:\\Users\\me\\proj')
    expect(resolvePath('./a/../b.txt')).toBe('C:\\Users\\me\\proj\\b.txt')
  })
  it('keeps the agent inside the folder', () => {
    expect(insideProject(resolvePath('src/x.ts'))).toBe(true)
    expect(insideProject(resolvePath('../other/x.ts'))).toBe(false)
    expect(insideProject(resolvePath('C:\\Windows\\system32\\x.dll'))).toBe(false)
    expect(insideProject('C:\\Users\\me\\proj2\\x')).toBe(false)
    expect(insideProject('c:\\users\\ME\\proj\\x')).toBe(true)
  })
  it('handles network paths', () => {
    expect(resolvePath('\\\\srv\\share\\a\\..\\b')).toBe('\\\\srv\\share\\b')
  })
})
