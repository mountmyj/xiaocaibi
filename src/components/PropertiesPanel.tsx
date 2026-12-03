import { useEffect, useRef } from 'react'
import {
  FILL_COLORS,
  FONT_OPTIONS,
  STROKE_COLORS,
  STROKE_WIDTH_MAX,
  STROKE_WIDTH_MIN,
} from '../constants'
import { useCanvasStore } from '../store/useCanvasStore'

export default function PropertiesPanel() {
  const elements = useCanvasStore((state) => state.elements)
  const selectedIds = useCanvasStore((state) => state.selectedIds)
  const defaultStyle = useCanvasStore((state) => state.style)
  const tool = useCanvasStore((state) => state.tool)
  const textFont = useCanvasStore((state) => state.textFont)
  const applyStyle = useCanvasStore((state) => state.applyStyle)
  const setTextFont = useCanvasStore((state) => state.setTextFont)
  const widthHistoryActiveRef = useRef(false)
  const widthHistoryEndRef = useRef<(() => void) | null>(null)

  const beginWidthHistory = () => {
    if (widthHistoryActiveRef.current) return
    widthHistoryActiveRef.current = true
    useCanvasStore.getState().beginHistoryBatch()

    const end = () => {
      if (!widthHistoryActiveRef.current) return
      widthHistoryActiveRef.current = false
      useCanvasStore.getState().endHistoryBatch()
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
      widthHistoryEndRef.current = null
    }

    widthHistoryEndRef.current = end
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
  }

  useEffect(
    () => () => {
      widthHistoryEndRef.current?.()
    },
    [],
  )

  const selected = elements.filter((element) =>
    selectedIds.includes(element.id),
  )
  const selectedText = selected.filter((element) => element.type === 'text')
  const first = selected[0]
  const strokeColor = first?.strokeColor ?? defaultStyle.strokeColor
  const fillColor = first?.fillColor ?? defaultStyle.fillColor
  const strokeWidth = first?.strokeWidth ?? defaultStyle.strokeWidth
  const currentFont = selectedText[0]?.fontFamily ?? textFont
  const showFonts =
    selectedText.length > 0 || (tool === 'text' && selected.length === 0)

  return (
    <aside
      aria-label="属性面板"
      className="fixed right-4 top-24 z-30 hidden w-48 rounded-2xl border border-white/80 bg-white/85 p-4 shadow-float backdrop-blur-md sm:block"
    >
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="font-hand text-lg text-ink">样式</h2>
        <span className="text-[10px] text-stone-400">
          {selected.length > 0 ? `选中 ${selected.length}` : '新图形'}
        </span>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-medium tracking-wider text-stone-500">
          描边
        </p>
        <div className="flex flex-wrap gap-2">
          {STROKE_COLORS.map((color) => {
            const active = strokeColor === color
            return (
              <button
                key={color}
                type="button"
                onClick={() => applyStyle({ strokeColor: color })}
                aria-label={`描边颜色 ${color}`}
                aria-pressed={active}
                title={color}
                className={`h-6 w-6 rounded-full border border-black/10 transition hover:scale-110 ${
                  active
                    ? 'ring-2 ring-stone-400 ring-offset-2 ring-offset-white'
                    : ''
                }`}
                style={{ backgroundColor: color }}
              />
            )
          })}
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 text-[11px] font-medium tracking-wider text-stone-500">
          填充
        </p>
        <div className="flex flex-wrap gap-2">
          {FILL_COLORS.map((color) => {
            const active = fillColor === color
            const isTransparent = color === 'transparent'
            return (
              <button
                key={color}
                type="button"
                onClick={() => applyStyle({ fillColor: color })}
                aria-label={isTransparent ? '无填充' : `填充颜色 ${color}`}
                aria-pressed={active}
                title={isTransparent ? '无填充' : color}
                className={`h-6 w-6 rounded-full border border-black/10 transition hover:scale-110 ${
                  active
                    ? 'ring-2 ring-stone-400 ring-offset-2 ring-offset-white'
                    : ''
                }`}
                style={{
                  background: isTransparent
                    ? 'linear-gradient(135deg, #fff 44%, #e03131 45%, #e03131 55%, #fff 56%)'
                    : color,
                }}
              />
            )
          })}
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-medium tracking-wider text-stone-500">
            线宽
          </p>
          <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-[10px] tabular-nums text-stone-500">
            {strokeWidth}px
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-stone-400">细</span>
          <input
            type="range"
            min={STROKE_WIDTH_MIN}
            max={STROKE_WIDTH_MAX}
            step={0.5}
            value={strokeWidth}
            onPointerDown={beginWidthHistory}
            onChange={(event) =>
              applyStyle({ strokeWidth: Number(event.target.value) })
            }
            aria-label="线宽滑杆"
            title="左右拖动调整线宽"
            className="h-1.5 w-full cursor-ew-resize accent-[#d9a33f]"
          />
          <span className="text-[10px] text-stone-400">粗</span>
        </div>
        <div className="mt-2 flex h-3 items-center">
          <span
            className="block w-full rounded-full bg-ink"
            style={{ height: Math.max(1, strokeWidth) }}
          />
        </div>
      </div>

      {showFonts && (
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-medium tracking-wider text-stone-500">
            字体
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {FONT_OPTIONS.map((option) => {
              const active = currentFont === option.family
              return (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => setTextFont(option.family)}
                  aria-label={`字体 ${option.label}`}
                  aria-pressed={active}
                  title={option.label}
                  className={`h-8 rounded-lg border text-xs transition ${
                    active
                      ? 'border-[#dfa93d]/60 bg-[#f6dfae] text-[#704700]'
                      : 'border-transparent bg-stone-100/70 text-stone-500 hover:bg-stone-100 hover:text-ink'
                  }`}
                  style={{ fontFamily: option.family }}
                >
                  {option.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <p className="mt-4 border-t border-stone-200/70 pt-3 text-[10px] leading-relaxed text-stone-400">
        {selected.length > 0
          ? '修改会立即应用到选中的图形'
          : '未选中图形，样式将用于下一笔'}
      </p>
    </aside>
  )
}
