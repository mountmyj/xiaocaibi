import { useEffect, useRef } from 'react'

interface ExitDialogProps {
  open: boolean
  onCancel: () => void
  onConfirm: (shouldSave: boolean) => void
}

export default function ExitDialog({
  open,
  onCancel,
  onConfirm,
}: ExitDialogProps) {
  const saveButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    const frame = requestAnimationFrame(() => {
      saveButtonRef.current?.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      data-modal-open="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/25 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="exit-dialog-title"
        aria-describedby="exit-dialog-description"
        className="w-full max-w-sm rounded-3xl border border-white/80 bg-[#fffdf8] p-6 shadow-2xl"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <p className="text-[10px] font-medium tracking-[0.28em] text-stone-400">
          小彩笔
        </p>
        <h2
          id="exit-dialog-title"
          className="mt-2 font-hand text-2xl text-ink"
        >
          要退出白板吗？
        </h2>
        <p
          id="exit-dialog-description"
          className="mt-2 text-xs leading-relaxed text-stone-500"
        >
          保存会把当前画布写入本机；“不保存”会清空本机画布，下次打开是空白页。浏览器不允许网页自行关闭标签页，退出后直接关闭页面即可。
        </p>

        <div className="mt-6 space-y-2">
          <button
            ref={saveButtonRef}
            type="button"
            onClick={() => onConfirm(true)}
            className="w-full rounded-xl bg-[#f0c96c] px-4 py-2.5 text-sm font-medium text-[#5c3b00] shadow-sm transition hover:bg-[#ebbe54] active:scale-[0.99]"
          >
            保存并退出
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onConfirm(false)}
              className="rounded-xl border border-red-200 bg-red-50/60 px-4 py-2.5 text-xs text-red-700 transition hover:bg-red-50"
            >
              不保存退出
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs text-stone-600 transition hover:bg-stone-50 hover:text-ink"
            >
              取消
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
