import { BrandMark } from './icons'

export type ExitResult = 'saved' | 'discarded'

interface ExitScreenProps {
  result: ExitResult
}

export default function ExitScreen({ result }: ExitScreenProps) {
  const saved = result === 'saved'

  return (
    <main className="flex h-dvh w-full items-center justify-center overflow-hidden bg-paper p-6 text-ink">
      <div className="w-full max-w-md rounded-[2rem] border border-white/80 bg-white/75 p-8 text-center shadow-float backdrop-blur-sm">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f6dfae] text-[#704700] ring-1 ring-[#dfa93d]/50">
          <BrandMark width={30} height={30} />
        </div>
        <p className="mt-5 text-[10px] font-medium tracking-[0.3em] text-stone-400">
          小彩笔
        </p>
        <h1 className="mt-2 font-hand text-3xl text-ink">
          {saved ? '画布已保存' : '本机画布已清空'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-stone-500">
          {saved
            ? '当前画布已经写入本机，下次打开会自动恢复。'
            : '“不保存”已清空本机画布，下次打开会得到一张空白画布。'}
        </p>
        <p className="mt-5 text-[11px] leading-relaxed text-stone-400">
          浏览器不允许网页自行关闭标签页，可以直接关闭此页面。
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 rounded-xl border border-stone-200 bg-white px-5 py-2 text-xs text-stone-600 transition hover:bg-stone-50 hover:text-ink"
        >
          返回画布
        </button>
      </div>
    </main>
  )
}
