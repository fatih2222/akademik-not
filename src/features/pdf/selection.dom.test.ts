// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { placeEndOfContent } from './selection'

function setup() {
  document.body.innerHTML =
    '<div id="root"><div data-text-layer><div class="tl"><span id="a">Bir</span><span id="b">iki</span><span id="c">üç</span><div class="end"></div></div></div></div>'
  return document.getElementById('root')!
}

describe('placeEndOfContent', () => {
  it('moves the sentinel right after the node being extended, and back when collapsed', () => {
    const root = setup()
    const range = document.createRange()
    range.setStart(document.getElementById('a')!.firstChild!, 0)
    range.setEnd(document.getElementById('b')!.firstChild!, 2)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
    const prev = placeEndOfContent(root, 'end', null)
    expect(document.getElementById('b')!.nextElementSibling!.className).toBe('end')
    expect(prev).not.toBeNull()

    sel.removeAllRanges()
    expect(placeEndOfContent(root, 'end', prev)).toBeNull()
    expect(root.querySelector('.tl')!.lastElementChild!.className).toBe('end')
  })
})
