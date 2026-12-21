// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { replaceKeepingSelection } from './keepSelection'

function layer(words: string[]): HTMLDivElement {
  const d = document.createElement('div')
  for (const w of words) {
    const s = document.createElement('span')
    s.textContent = `${w} `
    d.append(s)
  }
  return d
}

describe('replaceKeepingSelection', () => {
  it('moves a selection onto the rebuilt layer with the same text', () => {
    const host = document.createElement('div')
    document.body.append(host)
    host.append(layer(['Kitap', 'felsefe', 'tarihi']))
    const r = document.createRange()
    r.selectNodeContents(host.querySelectorAll('span')[1])
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(r)

    replaceKeepingSelection(host, layer(['Kitap', 'felsefe', 'tarihi']))
    expect(window.getSelection()!.getRangeAt(0).toString()).toBe('felsefe ')
    expect(host.contains(window.getSelection()!.anchorNode)).toBe(true)
  })

  it('drops the selection when the new layer holds different text', () => {
    const host = document.createElement('div')
    document.body.append(host)
    host.append(layer(['bir', 'iki']))
    const r = document.createRange()
    r.selectNodeContents(host.querySelector('span')!)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(r)

    replaceKeepingSelection(host, layer(['üç']))
    expect(window.getSelection()!.getRangeAt(0).toString()).toBe('')
  })
})
