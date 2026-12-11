import { useSyncExternalStore } from 'react'
import { INK_COLORS, type InkColor } from './drawing'

/** Tool shown in the floating capsule (the eraser removes whole strokes). */
export type DrawingTool = 'pen' | 'highlighter' | 'eraser'

export interface DrawingState {
  /** Id of the drawing block currently in drawing mode (only one at a time), or null. */
  activeId: string | null
  tool: DrawingTool
  color: InkColor
}

const KEY = 'akademik-not:drawing-tool'

function load(): Pick<DrawingState, 'tool' | 'color'> {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { tool?: unknown; color?: unknown }
    return {
      tool: raw.tool === 'highlighter' || raw.tool === 'eraser' ? raw.tool : 'pen',
      color: (INK_COLORS as readonly unknown[]).includes(raw.color) ? (raw.color as InkColor) : 'ink',
    }
  } catch {
    return { tool: 'pen', color: 'ink' }
  }
}

let state: DrawingState = { activeId: null, ...load() }
let autoEditArmedAt = 0
const listeners = new Set<() => void>()

function set(patch: Partial<DrawingState>) {
  state = { ...state, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify({ tool: state.tool, color: state.color }))
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l())
}

export const drawingStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  },
  activate: (id: string) => set({ activeId: id }),
  /** Leave drawing mode, but only if `id` is the active block. */
  deactivate(id?: string) {
    if (id === undefined || state.activeId === id) set({ activeId: null })
  },
  setTool: (tool: DrawingTool) => set({ tool }),
  setColor: (color: InkColor) => set({ color }),
  /** The next drawing block that mounts empty goes straight into drawing mode (freshly inserted). */
  armAutoEdit() {
    autoEditArmedAt = Date.now()
  },
  /** True shortly after armAutoEdit (a time window, so a StrictMode double mount still works). */
  consumeAutoEdit() {
    const armed = Date.now() - autoEditArmedAt < 1500
    if (armed) setTimeout(() => (autoEditArmedAt = 0), 0)
    return armed
  },
}

export function useDrawingState(): DrawingState {
  return useSyncExternalStore(drawingStore.subscribe, drawingStore.get)
}
