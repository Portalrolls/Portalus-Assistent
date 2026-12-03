// Coding tools: the agent works inside one project folder the user picked. Reading is free,
// writing files and running commands go through an approval card unless auto-approve is on.
import { call, isWindows, inTauri } from '../bridge'
import { settings } from '../settings'

export interface Approval {
  kind: 'write' | 'run'
  title: string
  detail: string
  diff?: { removed: string; added: string }
}

export interface CodeCtx {
  confirm: (a: Approval) => Promise<boolean>
  output: (text: string, diff?: Approval['diff']) => void
  runId: (id: string | null) => void
}

const sep = '\\'

function norm(p: string): string {
  const flat = p.replace(/\//g, sep)
  const unc = flat.startsWith(sep + sep)
  const parts: string[] = []
  for (const seg of (unc ? flat.slice(2) : flat).split(sep)) {
    if (!seg || seg === '.') {
      if (!parts.length) parts.push('')
      continue
    }
    if (seg === '..') parts.length > 1 && parts.pop()
    else parts.push(seg)
  }
  return (unc ? sep + sep : '') + parts.join(sep)
}

const isAbs = (p: string) => /^[a-z]:[\\/]/i.test(p) || p.startsWith('\\\\')

/** Absolute path for a project-relative or absolute path. */
export function resolvePath(p: string | undefined): string {
  const root = settings.workspace
  if (!p || p === '.' || p === '/') return root
  return norm(isAbs(p) ? p : root + sep + p)
}

export function insideProject(abs: string): boolean {
  const root = norm(settings.workspace).toLowerCase()
  const a = abs.toLowerCase()
  return !!root && (a === root || a.startsWith(root + sep))
}

const rel = (abs: string) => (insideProject(abs) ? abs.slice(norm(settings.workspace).length + 1) || '.' : abs)

export async function pickProject(): Promise<string> {
  if (!inTauri) return ''
  const { open } = await import('@tauri-apps/plugin-dialog')
  const dir = await open({ directory: true, multiple: false })
  return typeof dir === 'string' ? dir : ''
}

function needProject(): string | null {
  return settings.workspace ? null : 'error: no project folder yet. Call open_project first.'
}

function numbered(text: string, from: number, to: number) {
  const lines = text.split(/\r?\n/)
  const end = Math.min(lines.length, to)
  const out = lines.slice(from - 1, end).map((l, i) => `${String(from + i).padStart(4)}  ${l}`)
  const more = end < lines.length ? `\n… ${lines.length - end} more lines (read again with from=${end + 1})` : ''
  return `${lines.length} lines\n${out.join('\n')}${more}`
}

/** Short preview of what an edit changes, for the approval card and the step. */
function preview(removed: string, added: string) {
  const cut = (s: string) => (s.split('\n').length > 40 ? s.split('\n').slice(0, 40).join('\n') + '\n…' : s)
  return { removed: cut(removed), added: cut(added) }
}

async function readText(abs: string): Promise<string | null> {
  try {
    return await call<string>('fs_read', { path: abs })
  } catch {
    return null
  }
}

type Def = { name: string; description: string; parameters: Record<string, unknown> }
export interface CodeTool {
  def: Def
  run: (a: any, ctx: CodeCtx) => Promise<string>
}

export const codeTools: CodeTool[] = [
  {
    def: {
      name: 'open_project',
      description: 'Choose the project folder to work in. Without a path the user picks it in a folder dialog. Returns the top of the file tree.',
      parameters: { type: 'object', properties: { path: { type: 'string' } } },
    },
    run: async (a) => {
      const dir = a.path ? norm(a.path) : await pickProject()
      if (!dir) return 'the user did not pick a folder'
      await call('fs_list', { path: dir, depth: 1 })
      settings.workspace = dir
      const list = await call<{ path: string; dir: boolean }[]>('fs_list', { path: dir, depth: 2 })
      return `project: ${dir}\n` + list.slice(0, 150).map((e) => (e.dir ? e.path + '/' : e.path)).join('\n')
    },
  },
  {
    def: {
      name: 'list_files',
      description: 'List files of the project (or a subfolder). Skips node_modules, .git, build output.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, depth: { type: 'integer' } } },
    },
    run: async (a) => {
      const miss = needProject()
      if (miss) return miss
      const list = await call<{ path: string; dir: boolean; size: number }[]>('fs_list', { path: resolvePath(a.path), depth: a.depth || 3 })
      return list.length ? list.map((e) => (e.dir ? e.path + '/' : `${e.path}  ${e.size}b`)).join('\n') : 'empty folder'
    },
  },
  {
    def: {
      name: 'read_file',
      description: 'Read a text file with line numbers. Paths are relative to the project. Use from/to for big files.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' } }, required: ['path'] },
    },
    run: async (a) => {
      const abs = resolvePath(a.path)
      if (!isAbs(abs)) return needProject() || 'error: bad path'
      const text = await call<string>('fs_read', { path: abs })
      const from = Math.max(1, a.from || 1)
      return numbered(text, from, a.to || from + 599)
    },
  },
  {
    def: {
      name: 'search_code',
      description: 'Search the project for a regex or plain text. Optional glob like "*.ts". Returns file:line: text.',
      parameters: { type: 'object', properties: { pattern: { type: 'string' }, glob: { type: 'string' } }, required: ['pattern'] },
    },
    run: async (a) => {
      const miss = needProject()
      if (miss) return miss
      const hits = await call<{ path: string; line: number; text: string }[]>('fs_search', { path: settings.workspace, pattern: a.pattern, glob: a.glob || null })
      return hits.length ? hits.map((h) => `${h.path}:${h.line}: ${h.text}`).join('\n') : 'no matches'
    },
  },
  {
    def: {
      name: 'edit_file',
      description: 'Replace an exact piece of text in a file. old_text must match exactly once (include a few surrounding lines). Prefer this over write_file for changes.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' }, all: { type: 'boolean' } },
        required: ['path', 'old_text', 'new_text'],
      },
    },
    run: async (a, ctx) => {
      const miss = needProject()
      if (miss) return miss
      const abs = resolvePath(a.path)
      if (!insideProject(abs)) return 'error: edits are only allowed inside the project folder'
      const text = await readText(abs)
      if (text == null) return `error: cannot read ${a.path}`
      const crlf = text.includes('\r\n')
      const body = crlf ? text.replace(/\r\n/g, '\n') : text
      const oldT = String(a.old_text).replace(/\r\n/g, '\n')
      const newT = String(a.new_text).replace(/\r\n/g, '\n')
      const count = oldT ? body.split(oldT).length - 1 : 0
      if (!count) return 'error: old_text not found. Read the file again and copy the text exactly.'
      if (count > 1 && !a.all) return `error: old_text found ${count} times. Add more context or set all=true.`
      const diff = preview(oldT, newT)
      if (!(await ctx.confirm({ kind: 'write', title: rel(abs), detail: count > 1 ? `${count}×` : '', diff }))) return 'the user declined this edit'
      let next = a.all ? body.split(oldT).join(newT) : body.replace(oldT, () => newT)
      if (crlf) next = next.replace(/\n/g, '\r\n')
      await call('fs_write', { path: abs, content: next })
      ctx.output('', diff)
      return `edited ${rel(abs)}`
    },
  },
  {
    def: {
      name: 'write_file',
      description: 'Create a file or overwrite it completely. For small changes use edit_file.',
      parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
    },
    run: async (a, ctx) => {
      const miss = needProject()
      if (miss) return miss
      const abs = resolvePath(a.path)
      if (!insideProject(abs)) return 'error: writing is only allowed inside the project folder'
      const before = (await readText(abs)) ?? ''
      const diff = preview(before, String(a.content))
      if (!(await ctx.confirm({ kind: 'write', title: rel(abs), detail: before ? '' : 'new', diff }))) return 'the user declined writing this file'
      const n = await call<number>('fs_write', { path: abs, content: String(a.content) })
      ctx.output('', diff)
      return `${before ? 'overwrote' : 'created'} ${rel(abs)} (${n} bytes)`
    },
  },
  {
    def: {
      name: 'run_command',
      description: 'Run a PowerShell command in the project folder (build, tests, git, package managers). Returns exit code and output. Never run destructive commands without the user asking.',
      parameters: { type: 'object', properties: { command: { type: 'string' }, timeout: { type: 'integer', description: 'seconds, default 120' } }, required: ['command'] },
    },
    run: async (a, ctx) => {
      const miss = needProject()
      if (miss) return miss
      const command = String(a.command).trim()
      if (!command) return 'error: empty command'
      if (!(await ctx.confirm({ kind: 'run', title: command, detail: settings.workspace }))) return 'the user declined this command'
      const id = crypto.randomUUID()
      ctx.runId(id)
      try {
        const r = await call<{ code: number | null; output: string; timed_out: boolean }>('shell_run', {
          id,
          command,
          cwd: settings.workspace,
          timeout: Math.min(900, Math.max(5, a.timeout || 120)) * 1000,
        })
        ctx.output(r.output.slice(-4000))
        return `${r.timed_out ? 'timed out' : `exit code ${r.code}`}\n${r.output.slice(-12000) || '(no output)'}`
      } finally {
        ctx.runId(null)
      }
    },
  },
]

export const codeAvailable = () => isWindows()

/** Everything the coding prompt needs to know. */
export function codePrompt(): string {
  return `
Coding (Windows): you are also a full coding agent. ${settings.workspace ? `Project folder: ${settings.workspace}.` : 'No project folder yet; call open_project when the user asks for anything with code or files.'}
- Explore first: list_files, search_code, read_file. Never guess file contents.
- Change code with edit_file (exact old_text, a few lines of context). Use write_file only for new files.
- After changes, run the project's build, linter or tests with run_command and fix what fails. Use git through run_command when asked.
- The user approves every edit and command unless auto-approve is on; if they decline, ask what they want instead.
- Keep explanations short: what you changed and why, with file paths.`
}
