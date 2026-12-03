import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import {
  fitViewport,
  getElementsBounds,
  screenToWorld,
} from '../lib/geometry'
import { createImageElement, isImageFile } from '../lib/images'
import { createSceneDocument, parseScene } from '../lib/scene'
import { renderElementsToCanvas } from '../render/scene'
import { useCanvasStore } from '../store/useCanvasStore'
import {
  BrandMark,
  DownloadIcon,
  ExitIcon,
  ImageIcon,
  TrashIcon,
  UploadIcon,
} from './icons'

function timestamp(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function TopBar({ onExit }: { onExit: () => void }) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const replaceScene = useCanvasStore((state) => state.replaceScene)
  const clearCanvas = useCanvasStore((state) => state.clearCanvas)
  const [exporting, setExporting] = useState(false)

  const handleClear = () => {
    if (useCanvasStore.getState().elements.length === 0) return
    if (!window.confirm('确定清空当前画布吗？清空后可以用 Ctrl/Cmd + Z 撤销。')) return
    clearCanvas()
  }

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (isImageFile(file)) {
      try {
        const state = useCanvasStore.getState()
        const center = screenToWorld(
          { x: window.innerWidth / 2, y: window.innerHeight / 2 },
          state.viewport,
        )
        const element = await createImageElement(file, center, state.style)
        state.addElement(element)
        state.setTool('select')
      } catch (error) {
        const message =
          error instanceof Error ? error.message : '无法读取这个图片'
        window.alert(`导入图片失败：${message}`)
      }
      return
    }

    if (file.size > 50 * 1024 * 1024) {
      window.alert('文件太大，请选择 50MB 以内的 JSON 文件。')
      return
    }

    try {
      const scene = parseScene(await file.text())
      if (
        useCanvasStore.getState().elements.length > 0 &&
        !window.confirm('导入会覆盖当前画布，确定继续吗？')
      ) {
        return
      }

      let nextViewport = scene.viewport
      if (!nextViewport) {
        const bounds = getElementsBounds(scene.elements)
        if (bounds) {
          nextViewport = fitViewport(
            bounds,
            window.innerWidth,
            window.innerHeight,
          )
        }
      }
      replaceScene({ elements: scene.elements, viewport: nextViewport })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '无法读取这个文件'
      window.alert(`导入失败：${message}`)
    }
  }

  const exportJson = () => {
    const { elements, viewport } = useCanvasStore.getState()
    const documentData = createSceneDocument(elements, viewport)
    const blob = new Blob([JSON.stringify(documentData, null, 2)], {
      type: 'application/json',
    })
    downloadBlob(blob, `xiaocaibi-${timestamp()}.json`)
  }

  const exportPng = async () => {
    const { elements } = useCanvasStore.getState()
    if (elements.length === 0) {
      window.alert('画布还是空的，先画点什么再导出吧。')
      return
    }

    setExporting(true)
    try {
      const canvas = await renderElementsToCanvas(elements)
      if (!canvas) {
        window.alert('图片生成失败，请刷新页面后重试。')
        return
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      )
      if (!blob) {
        window.alert('图片生成失败，请刷新页面后重试。')
        return
      }
      downloadBlob(blob, `xiaocaibi-${timestamp()}.png`)
    } catch {
      window.alert('图片生成失败，请刷新页面后重试。')
    } finally {
      setExporting(false)
    }
  }

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-3 p-3 sm:p-4">
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-white/70 bg-white/80 py-1.5 pl-1.5 pr-4 shadow-float backdrop-blur-md sm:gap-3">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#f6dfae] text-[#704700] ring-1 ring-[#dfa93d]/50">
          <BrandMark width={23} height={23} />
        </div>
        <div>
          <h1 className="font-hand text-[22px] leading-none tracking-wide text-ink sm:text-2xl">
            小彩笔
          </h1>
          <p className="mt-1 hidden text-[10px] tracking-[0.22em] text-stone-400 sm:block">
            随 手 画
          </p>
        </div>
      </div>

      <div className="pointer-events-auto flex items-center overflow-hidden rounded-xl border border-white/80 bg-white/85 text-stone-600 shadow-float backdrop-blur-md">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json,image/*"
          className="hidden"
          onChange={handleImportFile}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex h-10 items-center gap-1.5 px-3 text-xs transition hover:bg-stone-100 hover:text-ink sm:text-sm"
          title="导入 JSON 画布或图片"
        >
          <UploadIcon width={17} height={17} />
          <span className="hidden sm:inline">导入</span>
        </button>
        <div className="h-5 w-px bg-stone-200" />
        <button
          type="button"
          onClick={exportJson}
          className="flex h-10 items-center gap-1.5 px-3 text-xs transition hover:bg-stone-100 hover:text-ink sm:text-sm"
          title="导出 JSON 画布"
        >
          <DownloadIcon width={17} height={17} />
          <span className="hidden sm:inline">JSON</span>
        </button>
        <div className="h-5 w-px bg-stone-200" />
        <button
          type="button"
          onClick={exportPng}
          disabled={exporting}
          className="flex h-10 items-center gap-1.5 px-3 text-xs transition hover:bg-stone-100 hover:text-ink disabled:cursor-wait disabled:opacity-50 sm:text-sm"
          title="导出 PNG 图片"
        >
          <ImageIcon width={17} height={17} />
          <span className="hidden sm:inline">{exporting ? '生成中' : '图片'}</span>
        </button>
        <div className="h-5 w-px bg-stone-200" />
        <button
          type="button"
          onClick={handleClear}
          className="flex h-10 items-center gap-1.5 px-3 text-xs transition hover:bg-red-50 hover:text-red-700 sm:text-sm"
          title="清空画布"
        >
          <TrashIcon width={17} height={17} />
          <span className="hidden sm:inline">清空</span>
        </button>
        <div className="h-5 w-px bg-stone-200" />
        <button
          type="button"
          onClick={onExit}
          className="flex h-10 items-center gap-1.5 px-3 text-xs transition hover:bg-red-50 hover:text-red-700 sm:text-sm"
          title="退出（Ctrl+Q）"
        >
          <ExitIcon width={17} height={17} />
          <span className="hidden sm:inline">退出</span>
        </button>
      </div>
    </header>
  )
}
