/**
 * Page and percent shown on the home "resume" card.
 * The saved reading progress (source.currentPage) is authoritative; the page remembered from the
 * URL is only a fallback because the reader never updates the URL while scrolling.
 */
export function resumeProgress(
  currentPage: number | undefined,
  urlPage: number | undefined,
  totalPages: number | undefined,
): { page: number | undefined; percent: number | null } {
  const raw = currentPage && currentPage > 0 ? currentPage : urlPage && urlPage > 0 ? urlPage : undefined
  const page = raw && totalPages ? Math.min(raw, totalPages) : raw
  const percent = page && totalPages ? Math.round((page / totalPages) * 100) : null
  return { page, percent }
}
