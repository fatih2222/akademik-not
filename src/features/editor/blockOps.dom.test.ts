// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TextSelection } from '@tiptap/pm/state'
import type { Transaction } from '@tiptap/pm/state'
import {
  blockRangeOfSelection,
  canConvert,
  convertBlock,
  deleteBlocks,
  duplicateBlocks,
  moveBlocks,
  moveBlocksTo,
  moveListItem,
} from './blockOps'
import { Drawing } from './drawingNode'

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })

function make(content: unknown[]): Editor {
  return new Editor({ extensions: [StarterKit, TaskList, TaskItem], content: { type: 'doc', content } as never })
}

function texts(e: Editor): string[] {
  const out: string[] = []
  e.state.doc.forEach((n) => out.push(n.textContent))
  return out
}

function apply(e: Editor, tr: Transaction | null): void {
  expect(tr).not.toBeNull()
  e.view.dispatch(tr as Transaction)
}

function caretIn(e: Editor, index: number): void {
  let pos = 0
  e.state.doc.forEach((_n, offset, i) => {
    if (i === index) pos = offset + 1
  })
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
}

describe('block operations', () => {
  it('moves a block down and up, the caret follows it', () => {
    const e = make([p('a'), p('b'), p('c')])
    caretIn(e, 0)
    apply(e, moveBlocks(e.state, blockRangeOfSelection(e.state), 1))
    expect(texts(e)).toEqual(['b', 'a', 'c'])
    expect(e.state.selection.$from.parent.textContent).toBe('a')
    apply(e, moveBlocks(e.state, blockRangeOfSelection(e.state), 1))
    expect(texts(e)).toEqual(['b', 'c', 'a'])
    expect(moveBlocks(e.state, blockRangeOfSelection(e.state), 1)).toBeNull()
    apply(e, moveBlocks(e.state, blockRangeOfSelection(e.state), -1))
    expect(texts(e)).toEqual(['b', 'a', 'c'])
    e.destroy()
  })

  it('moves a block to a drop slot and ignores no-op slots', () => {
    const e = make([p('a'), p('b'), p('c'), p('d')])
    expect(moveBlocksTo(e.state, { from: 1, to: 1 }, 1)).toBeNull()
    expect(moveBlocksTo(e.state, { from: 1, to: 1 }, 2)).toBeNull()
    apply(e, moveBlocksTo(e.state, { from: 0, to: 0 }, 4))
    expect(texts(e)).toEqual(['b', 'c', 'd', 'a'])
    apply(e, moveBlocksTo(e.state, { from: 3, to: 3 }, 0))
    expect(texts(e)).toEqual(['a', 'b', 'c', 'd'])
    e.destroy()
  })

  it('moves several selected blocks together', () => {
    const e = make([p('a'), p('b'), p('c')])
    apply(e, moveBlocks(e.state, { from: 0, to: 1 }, 1))
    expect(texts(e)).toEqual(['c', 'a', 'b'])
    e.destroy()
  })

  it('moves a whole list as one block', () => {
    const e = make([
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('x')] }, { type: 'listItem', content: [p('y')] }] },
      p('after'),
    ])
    apply(e, moveBlocks(e.state, { from: 0, to: 0 }, 1))
    expect(e.state.doc.child(0).type.name).toBe('paragraph')
    expect(e.state.doc.child(1).type.name).toBe('bulletList')
    expect(e.state.doc.child(1).childCount).toBe(2)
    e.destroy()
  })

  it('duplicates and deletes blocks, never leaving the document empty', () => {
    const e = make([p('a'), p('b')])
    apply(e, duplicateBlocks(e.state, { from: 0, to: 0 }))
    expect(texts(e)).toEqual(['a', 'a', 'b'])
    apply(e, deleteBlocks(e.state, { from: 0, to: 1 }))
    expect(texts(e)).toEqual(['b'])
    apply(e, deleteBlocks(e.state, { from: 0, to: 0 }))
    expect(texts(e)).toEqual([''])
    e.destroy()
  })

  it('converts between paragraph, heading, list and quote keeping the text', () => {
    const e = make([p('one'), p('two')])
    apply(e, convertBlock(e.state, 0, 'h2'))
    expect(e.state.doc.child(0).type.name).toBe('heading')
    expect(e.state.doc.child(0).attrs.level).toBe(2)
    apply(e, convertBlock(e.state, 0, 'bulletList'))
    expect(e.state.doc.child(0).type.name).toBe('bulletList')
    apply(e, convertBlock(e.state, 0, 'blockquote'))
    expect(e.state.doc.child(0).type.name).toBe('blockquote')
    apply(e, convertBlock(e.state, 0, 'paragraph'))
    expect(e.state.doc.child(0).type.name).toBe('paragraph')
    expect(texts(e)).toEqual(['one', 'two'])
    e.destroy()
  })

  it('refuses to convert a list or quote containing a drawing block', () => {
    const e = new Editor({
      extensions: [StarterKit, Drawing],
      content: {
        type: 'doc',
        content: [
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  p('a'),
                  { type: 'drawing', attrs: { strokes: [{ t: 'pen', c: 'ink', w: 5, p: [1, 1, 1, 5, 5, 1] }], height: 200 } },
                ],
              },
            ],
          },
        ],
      } as never,
    })
    expect(canConvert(e.state.doc.child(0))).toBe(false)
    expect(convertBlock(e.state, 0, 'paragraph')).toBeNull()
    e.destroy()
  })

  it('moves a list item within its list', () => {
    const e = make([
      { type: 'bulletList', content: [{ type: 'listItem', content: [p('x')] }, { type: 'listItem', content: [p('y')] }] },
    ])
    e.commands.setTextSelection(3) // inside "x"
    apply(e, moveListItem(e.state, 1))
    const list = e.state.doc.child(0)
    expect(list.child(0).textContent).toBe('y')
    expect(list.child(1).textContent).toBe('x')
    expect(e.state.selection.$from.parent.textContent).toBe('x')
    expect(moveListItem(e.state, 1)).toBeNull()
    apply(e, moveListItem(e.state, -1))
    expect(e.state.doc.child(0).child(0).textContent).toBe('x')
    e.destroy()
  })
})
