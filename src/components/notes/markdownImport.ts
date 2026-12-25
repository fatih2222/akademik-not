/** Markdown -> TipTap editor document (pure, no dependencies). Inverse of `noteToMarkdown`. */

type Json = Record<string, unknown>

interface Mark {
  type: string
  attrs?: Record<string, unknown>
}

interface Node {
  type: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: Mark[]
  content?: Node[]
}

/* ---------------------------------- helpers ---------------------------------- */

const isWs = (c: string | undefined): boolean => c === undefined || /\s/.test(c)
const isAlnum = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c)
const isPunct = (c: string | undefined): boolean => c !== undefined && /[\p{P}\p{S}]/u.test(c)
const ESCAPABLE = /[!-/:-@[-`{-~]/

function runLength(s: string, pos: number, c: string): number {
  let j = pos
  while (s[j] === c) j++
  return j - pos
}

/** Index just past the code span starting at `pos`, or -1 if it is not closed. */
function codeSpanEnd(s: string, pos: number): { end: number; close: number } | null {
  const r = runLength(s, pos, '`')
  let j = pos + r
  while (j < s.length) {
    if (s[j] === '`') {
      const rr = runLength(s, j, '`')
      if (rr === r) return { close: j, end: j + r }
      j += rr
    } else j++
  }
  return null
}

/* ---------------------------------- inline ---------------------------------- */

function addMark(marks: Mark[], mark: Mark): Mark[] {
  return marks.some((m) => m.type === mark.type) ? marks : [...marks, mark]
}

function pushText(out: Node[], text: string, marks: Mark[]): void {
  if (!text) return
  const last = out[out.length - 1]
  const key = JSON.stringify(marks)
  if (last && last.type === 'text' && JSON.stringify(last.marks ?? []) === key) {
    last.text = (last.text ?? '') + text
    return
  }
  const node: Node = { type: 'text', text }
  if (marks.length) node.marks = marks
  out.push(node)
}

/** Finds the closing `*`/`_` run for an opener of length `n`, skipping nested spans. */
function findEmphCloser(s: string, from: number, c: string, n: number, depth: number): number {
  let j = from
  while (j < s.length) {
    const ch = s[j]
    if (ch === '\\') {
      j += 2
      continue
    }
    if (ch === '`') {
      const span = codeSpanEnd(s, j)
      j = span ? span.end : j + runLength(s, j, '`')
      continue
    }
    if (ch !== c) {
      j++
      continue
    }
    const r = runLength(s, j, c)
    const prev = s[j - 1]
    const next = s[j + r]
    const canClose = !isWs(prev) && (c === '*' || !isAlnum(next))
    if (canClose && r >= n && j > from) return j
    const strictOpen = !isWs(next) && (j === 0 || isWs(prev) || isPunct(prev))
    if (strictOpen && depth < 5) {
      const m = Math.min(r, 3)
      const k = findEmphCloser(s, j + m, c, m, depth + 1)
      if (k >= 0) {
        j = k + m
        continue
      }
    }
    j += r
  }
  return -1
}

function findPairCloser(s: string, from: number, tok: string): number {
  let j = from
  while (j < s.length) {
    if (s[j] === '\\') {
      j += 2
      continue
    }
    if (s[j] === '`') {
      const span = codeSpanEnd(s, j)
      j = span ? span.end : j + runLength(s, j, '`')
      continue
    }
    if (j > from && s.startsWith(tok, j) && !isWs(s[j - 1])) return j
    j++
  }
  return -1
}

function findBracketEnd(s: string, pos: number): number {
  let depth = 0
  let j = pos
  while (j < s.length) {
    const ch = s[j]
    if (ch === '\\') {
      j += 2
      continue
    }
    if (ch === '`') {
      const span = codeSpanEnd(s, j)
      j = span ? span.end : j + runLength(s, j, '`')
      continue
    }
    if (ch === '[') depth++
    else if (ch === ']') {
      depth--
      if (depth === 0) return j
    }
    j++
  }
  return -1
}

function findParenEnd(s: string, pos: number): number {
  let depth = 0
  for (let j = pos; j < s.length; j++) {
    const ch = s[j]
    if (ch === '\\') j++
    else if (ch === '(') depth++
    else if (ch === ')') {
      depth--
      if (depth === 0) return j
    }
  }
  return -1
}

function parseInlineInto(s: string, marks: Mark[], out: Node[]): void {
  let buf = ''
  const flush = (): void => {
    pushText(out, buf, marks)
    buf = ''
  }
  let pos = 0
  while (pos < s.length) {
    const ch = s[pos]

    if (ch === '\\' && pos + 1 < s.length && ESCAPABLE.test(s[pos + 1])) {
      buf += s[pos + 1]
      pos += 2
      continue
    }

    if (ch === '`') {
      const span = codeSpanEnd(s, pos)
      const r = runLength(s, pos, '`')
      if (span && span.close > pos + r) {
        flush()
        pushText(out, s.slice(pos + r, span.close), addMark(marks, { type: 'code' }))
        pos = span.end
      } else {
        buf += s.slice(pos, pos + r)
        pos += r
      }
      continue
    }

    if (s.startsWith('<u>', pos)) {
      const close = s.indexOf('</u>', pos + 3)
      if (close > pos + 3) {
        flush()
        parseInlineInto(s.slice(pos + 3, close), addMark(marks, { type: 'underline' }), out)
        pos = close + 4
        continue
      }
    }

    if (ch === '[') {
      const end = findBracketEnd(s, pos)
      if (end > 0 && s[end + 1] === '(') {
        const pEnd = findParenEnd(s, end + 1)
        if (pEnd > 0) {
          let href = s.slice(end + 2, pEnd).trim()
          if (href.startsWith('<')) {
            const gt = href.indexOf('>')
            href = gt > 0 ? href.slice(1, gt) : href.slice(1)
          } else href = href.split(/\s+/)[0] ?? ''
          const label = s.slice(pos + 1, end)
          flush()
          const linkMarks = addMark(marks, { type: 'link', attrs: { href } })
          if (label) parseInlineInto(label, linkMarks, out)
          else pushText(out, href, linkMarks)
          pos = pEnd + 1
          continue
        }
      }
    }

    if ((ch === '~' || ch === '=') && s[pos + 1] === ch && s[pos + 2] !== ch && !isWs(s[pos + 2])) {
      const tok = ch + ch
      const close = findPairCloser(s, pos + 2, tok)
      if (close > 0) {
        flush()
        const mark = ch === '~' ? 'strike' : 'highlight'
        parseInlineInto(s.slice(pos + 2, close), addMark(marks, { type: mark }), out)
        pos = close + 2
        continue
      }
    }

    if (ch === '*' || ch === '_') {
      const r = runLength(s, pos, ch)
      const prev = s[pos - 1]
      const next = s[pos + r]
      const canOpen = !isWs(next) && (ch === '*' || !isAlnum(prev))
      let done = false
      if (canOpen) {
        for (let n = Math.min(r, 3); n >= 1 && !done; n--) {
          const close = findEmphCloser(s, pos + r, ch, n, 0)
          if (close < 0) continue
          buf += s.slice(pos, pos + r - n)
          flush()
          let inner = marks
          if (n >= 2) inner = addMark(inner, { type: 'bold' })
          if (n !== 2) inner = addMark(inner, { type: 'italic' })
          parseInlineInto(s.slice(pos + r, close), inner, out)
          pos = close + n
          done = true
        }
      }
      if (!done) {
        buf += s.slice(pos, pos + r)
        pos += r
      }
      continue
    }

    buf += ch
    pos++
  }
  flush()
}

function parseInline(s: string): Node[] {
  const out: Node[] = []
  parseInlineInto(s, [], out)
  return out
}

/* ---------------------------------- blocks ---------------------------------- */

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})[ \t]*([^\s`]*)/
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/
const QUOTE = /^ {0,3}>/
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])(?:[ \t]+(.*))?$/
const TASK = /^\[([ xX])\](?:[ \t]+(.*))?$/

const isBlank = (line: string): boolean => line.trim() === ''

function indentOf(line: string): number {
  let n = 0
  for (const ch of line) {
    if (ch === ' ') n++
    else if (ch === '\t') n += 4 - (n % 4)
    else break
  }
  return n
}

function stripIndent(line: string, max: number): string {
  let col = 0
  let idx = 0
  while (idx < line.length && col < max) {
    if (line[idx] === ' ') {
      col++
      idx++
    } else if (line[idx] === '\t') {
      col += 4 - (col % 4)
      idx++
    } else break
  }
  return line.slice(idx)
}

function interruptsList(line: string): boolean {
  const m = matchItem(line)
  return !!m && (m.kind !== 'ordered' || m.start === 1)
}

function startsBlock(line: string): boolean {
  return FENCE_OPEN.test(line) || HR.test(line) || HEADING.test(line) || QUOTE.test(line)
}

function splitRow(line: string): string[] {
  let t = line.trim()
  if (t.startsWith('|')) t = t.slice(1)
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') {
      cur += '|'
      i++
    } else if (t[i] === '|') {
      cells.push(cur.trim())
      cur = ''
    } else cur += t[i]
  }
  cells.push(cur.trim())
  return cells
}

function isTableStart(lines: string[], i: number): boolean {
  const head = lines[i]
  const sep = lines[i + 1]
  if (sep === undefined || !head.includes('|') || !sep.includes('-')) return false
  const sepCells = splitRow(sep)
  if (!sepCells.every((c) => /^:?-+:?$/.test(c))) return false
  if (sepCells.length === 1 && !sep.includes('|')) return false
  return sepCells.length === splitRow(head).length
}

function paragraph(lines: string[]): Node {
  const content: Node[] = []
  let segment: string[] = []
  const emit = (): void => {
    for (const n of parseInline(segment.join(' '))) {
      if (n.type === 'text') pushText(content, n.text ?? '', n.marks ?? [])
      else content.push(n)
    }
    segment = []
  }
  lines.forEach((raw, idx) => {
    const line = raw.trimStart()
    const isLast = idx === lines.length - 1
    if (!isLast && / {2,}$/.test(line)) {
      segment.push(line.trimEnd())
      emit()
      content.push({ type: 'hardBreak' })
    } else if (!isLast && line.endsWith('\\') && !line.endsWith('\\\\')) {
      segment.push(line.slice(0, -1).trimEnd())
      emit()
      content.push({ type: 'hardBreak' })
    } else segment.push(line.trimEnd())
  })
  emit()
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
}

type ListKind = 'bullet' | 'ordered' | 'task'

interface ItemMatch {
  kind: ListKind
  indent: number
  text: string
  start: number
  checked: boolean
}

function matchItem(line: string): ItemMatch | null {
  const m = ITEM.exec(line)
  if (!m) return null
  const marker = m[2]
  const text = m[3] ?? ''
  const ordered = /\d/.test(marker)
  if (!ordered) {
    const t = TASK.exec(text)
    if (t) return { kind: 'task', indent: indentOf(line), text: t[2] ?? '', start: 1, checked: t[1] !== ' ' }
  }
  return {
    kind: ordered ? 'ordered' : 'bullet',
    indent: indentOf(line),
    text,
    start: ordered ? parseInt(marker, 10) : 1,
    checked: false,
  }
}

interface ItemDraft {
  blocks: (string[] | Node)[]
  checked: boolean
  newPara: boolean
}

function parseList(lines: string[], startIdx: number, base: number): { node: Node; next: number } {
  const first = matchItem(lines[startIdx]) as ItemMatch
  const kind = first.kind
  const items: ItemDraft[] = []
  let i = startIdx
  while (i < lines.length) {
    const line = lines[i]
    if (isBlank(line)) {
      let k = i + 1
      while (k < lines.length && isBlank(lines[k])) k++
      if (k >= lines.length) break
      const m = matchItem(lines[k])
      const ind = indentOf(lines[k])
      if (m && ind >= base && ind < base + 2 && m.kind === kind) {
        i = k
        continue
      }
      if (ind >= base + 2 && items.length) {
        if (!m) items[items.length - 1].newPara = true
        i = k
        continue
      }
      break
    }
    const m = matchItem(line)
    const ind = indentOf(line)
    if (m && !HR.test(line)) {
      if (ind < base) break
      if (ind < base + 2 || !items.length) {
        if (m.kind !== kind) break
        items.push({ blocks: [[m.text]], checked: m.checked, newPara: false })
        i++
        continue
      }
      const r = parseList(lines, i, ind)
      items[items.length - 1].blocks.push(r.node)
      i = r.next
      continue
    }
    if (ind < base + 2 && (startsBlock(line) || isTableStart(lines, i))) break
    const cur = items[items.length - 1]
    if (ind >= base + 2 && cur) {
      const stripped = stripIndent(line, ind)
      const fence = FENCE_OPEN.exec(stripped)
      if (fence) {
        const marker = fence[1]
        const closeRe = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}[ \\t]*$`)
        const chunk: string[] = [stripped]
        i++
        while (i < lines.length) {
          const s = stripIndent(lines[i], ind)
          chunk.push(s)
          i++
          if (closeRe.test(s)) break
        }
        cur.blocks.push(...parseBlocks(chunk))
        cur.newPara = false
        continue
      }
      if (QUOTE.test(stripped)) {
        const chunk: string[] = []
        while (i < lines.length && indentOf(lines[i]) >= base + 2 && QUOTE.test(stripIndent(lines[i], ind))) {
          chunk.push(stripIndent(lines[i], ind))
          i++
        }
        cur.blocks.push(...parseBlocks(chunk))
        cur.newPara = false
        continue
      }
      if (HR.test(stripped) || HEADING.test(stripped)) {
        cur.blocks.push(...parseBlocks([stripped]))
        cur.newPara = false
        i++
        continue
      }
    }
    const last = cur.blocks[cur.blocks.length - 1]
    if (Array.isArray(last) && !cur.newPara) last.push(line)
    else cur.blocks.push([line])
    cur.newPara = false
    i++
  }

  const itemType = kind === 'task' ? 'taskItem' : 'listItem'
  const content: Node[] = items.map((it) => {
    const node: Node = {
      type: itemType,
      content: it.blocks.map((b) => (Array.isArray(b) ? paragraph(b) : b)),
    }
    if (kind === 'task') node.attrs = { checked: it.checked }
    return node
  })
  const listType = kind === 'task' ? 'taskList' : kind === 'ordered' ? 'orderedList' : 'bulletList'
  const node: Node = { type: listType, content }
  if (kind === 'ordered' && first.start !== 1) node.attrs = { start: first.start }
  return { node, next: i }
}

function parseBlocks(lines: string[]): Node[] {
  const out: Node[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (isBlank(line)) {
      i++
      continue
    }

    const fence = FENCE_OPEN.exec(line)
    if (fence) {
      const marker = fence[1]
      const closeRe = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}[ \\t]*$`)
      const body: string[] = []
      i++
      while (i < lines.length && !closeRe.test(lines[i])) body.push(lines[i++])
      i++
      const text = body.join('\n')
      const node: Node = { type: 'codeBlock', attrs: { language: fence[2] || null } }
      if (text) node.content = [{ type: 'text', text }]
      out.push(node)
      continue
    }

    if (HR.test(line)) {
      out.push({ type: 'horizontalRule' })
      i++
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      const raw = (heading[2] ?? '').replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim()
      const node: Node = { type: 'heading', attrs: { level: heading[1].length } }
      const content = parseInline(raw)
      if (content.length) node.content = content
      out.push(node)
      i++
      continue
    }

    if (QUOTE.test(line)) {
      const inner: string[] = []
      while (i < lines.length && QUOTE.test(lines[i])) {
        inner.push(lines[i].replace(/^ {0,3}> ?/, ''))
        i++
      }
      const content = parseBlocks(inner)
      out.push({ type: 'blockquote', content: content.length ? content : [{ type: 'paragraph' }] })
      continue
    }

    if (isTableStart(lines, i)) {
      const header = splitRow(line)
      const cols = header.length
      const cell = (type: string, text: string): Node => ({ type, content: [paragraph([text])] })
      const rows: Node[] = [{ type: 'tableRow', content: header.map((c) => cell('tableHeader', c)) }]
      i += 2
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) {
        const cells = splitRow(lines[i]).slice(0, cols)
        while (cells.length < cols) cells.push('')
        rows.push({ type: 'tableRow', content: cells.map((c) => cell('tableCell', c)) })
        i++
      }
      out.push({ type: 'table', content: rows })
      continue
    }

    const item = matchItem(line)
    if (item) {
      const r = parseList(lines, i, item.indent)
      out.push(r.node)
      i = r.next
      continue
    }

    const para: string[] = [line]
    i++
    while (
      i < lines.length &&
      !isBlank(lines[i]) &&
      !startsBlock(lines[i]) &&
      !interruptsList(lines[i]) &&
      !isTableStart(lines, i)
    ) {
      para.push(lines[i++])
    }
    out.push(paragraph(para))
  }
  return out
}

/** Markdown -> editor document. Never throws; always returns at least one block. */
export function markdownToDoc(md: string): Json {
  const text = typeof md === 'string' ? md.replace(/\r\n?/g, '\n') : ''
  let content: Node[]
  try {
    content = text.trim() === '' ? [] : parseBlocks(text.split('\n'))
  } catch {
    content = text
      .split('\n')
      .map((l) => (l ? { type: 'paragraph', content: [{ type: 'text', text: l }] } : { type: 'paragraph' }))
  }
  if (!content.length) content = [{ type: 'paragraph' }]
  return { type: 'doc', content }
}
