import { usePersistentState } from '../library/usePersistentState'

export const YEARLY_GOAL_KEY = 'akademik-not:yearlyBookGoal'

const isGoal = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0

/** Yearly book goal (0 = not set), persisted in localStorage. */
export function useYearlyGoal(): [number, (n: number) => void] {
  return usePersistentState<number>(YEARLY_GOAL_KEY, 0, 'local', isGoal)
}
