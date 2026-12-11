import type { ComposeOptions } from './NoteComposer'

/** What a global "+ Not" button should prefill on the current screen (book page → that book, shelf → that shelf). */
export function composeOptionsForPath(pathname: string): ComposeOptions | undefined {
  const source = /^\/sources\/([^/]+)$/.exec(pathname)
  if (source) return { sourceId: decodeURIComponent(source[1]) }
  const shelf = /^\/collections\/([^/]+)$/.exec(pathname)
  if (shelf) return { collectionIds: [decodeURIComponent(shelf[1])] }
  return undefined
}
