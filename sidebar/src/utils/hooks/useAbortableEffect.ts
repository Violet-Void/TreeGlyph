import { useEffect } from 'react'

// A request outlives its effect when the repository or its credential changes.
// Callers check the signal after an await, including the rejection path, before
// publishing any result to shared sidebar state.
export function useAbortableEffect(
  effect: (signal: AbortSignal) => Promise<void>,
  cleanup?: () => void,
) {
  useEffect(() => {
    const controller = new AbortController()
    void effect(controller.signal)
    return () => {
      controller.abort()
      cleanup?.()
    }
  }, [effect, cleanup])
}
