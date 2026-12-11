import { mergeAttributes, Node, ReactNodeViewRenderer } from '@tiptap/react'
import {
  clampHeight,
  DEFAULT_HEIGHT,
  parseStrokesAttr,
  sanitizeStrokes,
  serializeStrokesAttr,
  type StoredStroke,
} from './drawing'
import { drawingStore } from './drawingStore'
import { DrawingView } from './DrawingView'

/** Placeholder written into plainText so a note holding only a drawing is not treated as blank. */
export const DRAWING_PLACEHOLDER = '[çizim]'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    drawing: {
      /** Insert an empty drawing block (followed by a paragraph) and enter drawing mode. */
      insertDrawing: () => ReturnType
    }
  }
}

/**
 * "Çizim": an atom block holding handwriting. Stored as
 * `{ type:'drawing', attrs:{ strokes: StoredStroke[], height:number } }`; the node view renders SVG.
 */
export const Drawing = Node.create({
  name: 'drawing',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      strokes: {
        default: [] as StoredStroke[],
        parseHTML: (el) => parseStrokesAttr(el.getAttribute('data-strokes')),
        renderHTML: (attrs) => ({ 'data-strokes': serializeStrokesAttr(sanitizeStrokes(attrs.strokes)) }),
      },
      height: {
        default: DEFAULT_HEIGHT,
        parseHTML: (el) => clampHeight(el.hasAttribute('data-height') ? Number(el.getAttribute('data-height')) : undefined),
        renderHTML: (attrs) => ({ 'data-height': String(clampHeight(attrs.height)) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="drawing"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'drawing' }, HTMLAttributes)]
  },

  renderText({ node }) {
    return sanitizeStrokes(node.attrs.strokes).length > 0 ? DRAWING_PLACEHOLDER : ''
  },

  addCommands() {
    return {
      insertDrawing:
        () =>
        ({ commands }) => {
          drawingStore.armAutoEdit()
          return commands.insertContent([{ type: this.name }, { type: 'paragraph' }])
        },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(DrawingView, {
      // The drawing surface and handle own their pointer events; ProseMirror must not select/drag on them.
      stopEvent: ({ event }) => {
        const target = event.target
        return target instanceof Element && target.closest('[data-drawing-ui]') !== null
      },
    })
  },
})
