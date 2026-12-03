import { useEffect } from 'react'
import { saveScene } from '../lib/storage'
import { useCanvasStore } from '../store/useCanvasStore'

export function useAutoSave(): void {
  useEffect(() => {
    let timer: number | undefined

    const flush = () => {
      const state = useCanvasStore.getState()
      saveScene(state.elements, state.viewport)
    }

    const unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (
        state.elements === previous.elements &&
        state.viewport === previous.viewport
      ) {
        return
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(flush, 400)
    })

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }

    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearTimeout(timer)
      unsubscribe()
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])
}
