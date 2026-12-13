import { Extension } from '@tiptap/react'
import { blockRangeOfSelection, inSingleItemList, moveBlocks, moveListItem } from './blockOps'

/** Alt+Shift+↑ / ↓ moves the current block (or the selected blocks); inside a list it moves the item. */
export const BlockKeys = Extension.create({
  name: 'blockKeys',
  addKeyboardShortcuts() {
    const move = (dir: -1 | 1) => () => {
      const { state, view } = this.editor
      const item = inSingleItemList(state) ? null : moveListItem(state, dir)
      if (item) {
        view.dispatch(item)
        return true
      }
      // A list with several items: stay put at its first / last item instead of throwing the whole list around.
      const { $from } = state.selection
      for (let d = $from.depth; d > 0; d--) {
        const name = $from.node(d).type.name
        if ((name === 'listItem' || name === 'taskItem') && !inSingleItemList(state)) return true
      }
      const tr = moveBlocks(state, blockRangeOfSelection(state), dir)
      if (tr) view.dispatch(tr)
      return true
    }
    return { 'Alt-Shift-ArrowUp': move(-1), 'Alt-Shift-ArrowDown': move(1) }
  },
})
