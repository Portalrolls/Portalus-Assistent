// Minimal, safe Markdown: escapes everything, then allows bold, italic, code, links and lists.
function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function inline(s: string) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" data-ext>$1</a>')
    .replace(/(^|\s)(https?:\/\/[^\s<]+[^\s<.,!?)])/g, '$1<a href="$2" data-ext>$2</a>')
}

const copyLabel = () => (document.documentElement.lang === 'en' ? 'Copy' : 'Копировать')

export function md(src: string): string {
  const out: string[] = []
  const blocks = src.split(/```/)
  blocks.forEach((block, i) => {
    if (i % 2 === 1) {
      out.push(`<pre><code>${esc(block.replace(/^[a-z0-9+#-]*\n/i, ''))}</code><button type="button" class="code-copy">${copyLabel()}</button></pre>`)
      return
    }
    let list: 'ul' | 'ol' | null = null
    for (const raw of esc(block).split('\n')) {
      const line = raw.trimEnd()
      const ul = line.match(/^\s*[-*•]\s+(.*)/)
      const ol = line.match(/^\s*\d+[.)]\s+(.*)/)
      const kind = ul ? 'ul' : ol ? 'ol' : null
      if (list && kind !== list) {
        out.push(`</${list}>`)
        list = null
      }
      if (kind) {
        if (!list) out.push(`<${kind}>`)
        list = kind
        out.push(`<li>${inline((ul || ol)![1])}</li>`)
      } else if (/^#{1,4}\s/.test(line)) out.push(`<p class="h">${inline(line.replace(/^#+\s/, ''))}</p>`)
      else if (line.trim()) out.push(`<p>${inline(line)}</p>`)
    }
    if (list) out.push(`</${list}>`)
  })
  return out.join('')
}
