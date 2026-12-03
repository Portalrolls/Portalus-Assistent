// Global chord: key names <-> Windows virtual-key codes.
import { tryCall, isWindows } from './bridge'
import { settings } from './settings'

const named: Record<string, number> = {
  Ctrl: 0x11, Shift: 0x10, Alt: 0x12, Win: 0x5b, Space: 0x20, Tab: 0x09, Enter: 0x0d, Esc: 0x1b,
  Backspace: 0x08, Insert: 0x2d, Delete: 0x2e, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22,
  Left: 0x25, Up: 0x26, Right: 0x27, Down: 0x28, '`': 0xc0, '-': 0xbd, '=': 0xbb, '[': 0xdb, ']': 0xdd,
  ';': 0xba, "'": 0xde, ',': 0xbc, '.': 0xbe, '/': 0xbf, '\\': 0xdc,
}

export function vk(name: string): number | null {
  if (named[name]) return named[name]
  const f = name.match(/^F(\d{1,2})$/)
  if (f && +f[1] >= 1 && +f[1] <= 24) return 0x70 + +f[1] - 1
  if (/^[A-Z0-9]$/.test(name)) return name.charCodeAt(0)
  return null
}

/** KeyboardEvent to a stable name (layout-independent through e.code). */
export function keyName(e: KeyboardEvent): string | null {
  const c = e.code
  if (/^Control/.test(c)) return 'Ctrl'
  if (/^Shift/.test(c)) return 'Shift'
  if (/^Alt/.test(c)) return 'Alt'
  if (/^Meta|^OS/.test(c)) return 'Win'
  if (/^Key[A-Z]$/.test(c)) return c.slice(3)
  if (/^Digit\d$/.test(c)) return c.slice(5)
  if (/^F\d{1,2}$/.test(c)) return c
  const map: Record<string, string> = {
    Space: 'Space', Tab: 'Tab', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', Insert: 'Insert', Delete: 'Delete',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right',
    ArrowDown: 'Down', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';',
    Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
  }
  return map[c] || null
}

export function applyShortcut() {
  if (!isWindows()) return
  const codes = settings.shortcut.map(vk).filter((x): x is number => x != null)
  if (codes.length) tryCall('set_shortcut', { keys: codes })
}
