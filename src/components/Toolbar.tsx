import { Fragment } from 'react'
import { useCanvasStore } from '../store/useCanvasStore'
import type { Tool } from '../types'
import { ToolIcon } from './icons'

const TOOLS: { tool: Tool; label: string; shortcut: string }[] = [
  { tool: 'select', label: '选择', shortcut: 'V' },
  { tool: 'rectangle', label: '矩形', shortcut: 'R' },
  { tool: 'ellipse', label: '椭圆', shortcut: 'O' },
  { tool: 'arrow', label: '箭头', shortcut: 'A' },
  { tool: 'line', label: '直线', shortcut: 'L' },
  { tool: 'freedraw', label: '画笔', shortcut: 'P' },
  { tool: 'text', label: '文字', shortcut: 'T' },
]

export default function Toolbar() {
  const activeTool = useCanvasStore((state) => state.tool)
  const setTool = useCanvasStore((state) => state.setTool)

  return (
    <aside
      aria-label="绘图工具"
      className="fixed left-3 top-1/2 z-30 -translate-y-1/2 sm:left-4"
    >
      <div className="flex flex-col gap-1 rounded-2xl border border-white/70 bg-white/85 p-1.5 shadow-float backdrop-blur-md">
        {TOOLS.map((item, index) => (
          <Fragment key={item.tool}>
            {index === 1 && (
              <div className="mx-2 my-0.5 h-px bg-stone-200/80" />
            )}
            <button
              type="button"
              onClick={() => setTool(item.tool)}
              aria-label={`${item.label}（${item.shortcut}）`}
              aria-pressed={activeTool === item.tool}
              title={`${item.label} · ${item.shortcut}`}
              className={`group relative grid h-10 w-10 place-items-center rounded-xl transition sm:h-11 sm:w-11 ${
                activeTool === item.tool
                  ? 'bg-[#f6dfae] text-[#704700] shadow-inner ring-1 ring-[#dfa93d]/60'
                  : 'text-stone-500 hover:bg-stone-100 hover:text-ink'
              }`}
            >
              <ToolIcon tool={item.tool} width={20} height={20} />
              <span
                className={`absolute bottom-1 right-1.5 text-[8px] font-semibold tracking-tight ${
                  activeTool === item.tool ? 'text-[#9a6b12]' : 'text-stone-300'
                }`}
              >
                {item.shortcut}
              </span>
            </button>
          </Fragment>
        ))}
      </div>
    </aside>
  )
}
