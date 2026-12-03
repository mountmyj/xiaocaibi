import { useEffect, useState } from 'react'
import CanvasBoard from './components/CanvasBoard'
import ExitDialog from './components/ExitDialog'
import ExitScreen, { type ExitResult } from './components/ExitScreen'
import PropertiesPanel from './components/PropertiesPanel'
import StatusHint from './components/StatusHint'
import Toolbar from './components/Toolbar'
import TopBar from './components/TopBar'
import ZoomControls from './components/ZoomControls'
import { useAutoSave } from './hooks/useAutoSave'
import { clearSavedScene, saveScene } from './lib/storage'
import { useCanvasStore } from './store/useCanvasStore'

export default function App() {
  useAutoSave()
  const [exitOpen, setExitOpen] = useState(false)
  const [exitResult, setExitResult] = useState<ExitResult | null>(null)

  useEffect(() => {
    if (exitResult) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== 'q'
      ) {
        return
      }
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.closest(
          'input, textarea, select, [contenteditable="true"]',
        )
      ) {
        return
      }
      event.preventDefault()
      setExitOpen(true)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [exitResult])

  const confirmExit = (shouldSave: boolean) => {
    const state = useCanvasStore.getState()

    if (shouldSave) {
      saveScene(state.elements, state.viewport)
    } else {
      state.clearCanvas()
      clearSavedScene()
    }

    setExitOpen(false)
    setExitResult(shouldSave ? 'saved' : 'discarded')
  }

  if (exitResult) {
    return <ExitScreen result={exitResult} />
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden bg-paper text-ink">
      <CanvasBoard />
      <TopBar onExit={() => setExitOpen(true)} />
      <Toolbar />
      <PropertiesPanel />
      <ZoomControls />
      <StatusHint />
      <ExitDialog
        open={exitOpen}
        onCancel={() => setExitOpen(false)}
        onConfirm={confirmExit}
      />
    </main>
  )
}
