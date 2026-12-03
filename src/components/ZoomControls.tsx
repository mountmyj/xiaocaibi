import { ZOOM_MAX, ZOOM_MIN } from '../constants'
import { clamp } from '../lib/geometry'
import { useCanvasStore } from '../store/useCanvasStore'
import { MinusIcon, PlusIcon } from './icons'

export default function ZoomControls() {
  const zoom = useCanvasStore((state) => state.viewport.zoom)
  const zoomAtPoint = useCanvasStore((state) => state.zoomAtPoint)

  const center = () => ({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  })

  const changeZoom = (next: number) => {
    zoomAtPoint(center(), clamp(next, ZOOM_MIN, ZOOM_MAX))
  }

  return (
    <div className="fixed bottom-3 right-3 z-30 flex items-center overflow-hidden rounded-xl border border-white/80 bg-white/85 text-stone-600 shadow-float backdrop-blur-md sm:bottom-4 sm:right-4">
      <button
        type="button"
        onClick={() => changeZoom(zoom / 1.2)}
        className="grid h-9 w-9 place-items-center transition hover:bg-stone-100 hover:text-ink"
        aria-label="缩小"
        title="缩小"
      >
        <MinusIcon width={16} height={16} />
      </button>
      <button
        type="button"
        onClick={() => changeZoom(1)}
        className="h-9 min-w-[52px] border-x border-stone-200/80 px-1 text-[11px] font-medium tabular-nums text-stone-500 transition hover:bg-stone-100 hover:text-ink"
        aria-label="重置缩放为 100%"
        title="重置为 100%"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => changeZoom(zoom * 1.2)}
        className="grid h-9 w-9 place-items-center transition hover:bg-stone-100 hover:text-ink"
        aria-label="放大"
        title="放大"
      >
        <PlusIcon width={16} height={16} />
      </button>
    </div>
  )
}
