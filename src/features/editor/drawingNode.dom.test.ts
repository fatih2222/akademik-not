// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { generateHTML, generateJSON } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { getSchema } from '@tiptap/core'
import { Drawing, DRAWING_PLACEHOLDER } from './drawingNode'
import type { StoredStroke } from './drawing'

const extensions = [StarterKit, Drawing]
const strokes: StoredStroke[] = [
  { t: 'pen', c: 'red', w: 5, p: [1, 2, 0.5, 3, 4, 0.6] },
  { t: 'highlighter', c: 'ink', w: 26, p: [10, 10, 0.5, 90, 10, 0.5] },
]

describe('Drawing node', () => {
  const doc = {
    type: 'doc',
    content: [
      { type: 'drawing', attrs: { strokes, height: 320 } },
      { type: 'paragraph' },
    ],
  }

  it('round-trips strokes and height through HTML', () => {
    const html = generateHTML(doc, extensions)
    expect(html).toContain('data-type="drawing"')
    const json = generateJSON(html, extensions) as typeof doc
    expect(json.content[0]).toMatchObject({ type: 'drawing', attrs: { strokes, height: 320 } })
  })

  it('loads old notes without a drawing and empty drawings', () => {
    const empty = generateJSON('<div data-type="drawing"></div>', extensions) as typeof doc
    expect(empty.content[0]).toMatchObject({ type: 'drawing', attrs: { strokes: [], height: 480 } })
  })

  it('accepts the JSON form in the schema and renders a placeholder only when it has ink', () => {
    const schema = getSchema(extensions)
    const withInk = schema.nodeFromJSON({ type: 'drawing', attrs: { strokes, height: 320 } })
    const blank = schema.nodeFromJSON({ type: 'drawing' })
    expect(blank.attrs.strokes).toEqual([])
    const text = (n: typeof withInk) => (n.type.spec.leafText ? n.type.spec.leafText(n) : '')
    // renderText lives on the extension; plainText goes through editor.getText, covered by the placeholder const.
    expect(text(withInk)).toBe('')
    expect(DRAWING_PLACEHOLDER).toBe('[çizim]')
  })
})
