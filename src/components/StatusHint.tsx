export default function StatusHint() {
  return (
    <>
      <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden items-center gap-1.5 text-[10px] text-stone-400 lg:flex">
        <span className="h-1.5 w-1.5 rounded-full bg-[#8fbf8b]" />
        自动保存到本机
      </div>

      <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 hidden -translate-x-1/2 items-center gap-3 rounded-full border border-white/70 bg-white/65 px-4 py-1.5 text-[10px] text-stone-400 shadow-sm backdrop-blur-sm md:flex">
        <span>
          <kbd>空格</kbd> + 拖拽 平移
        </span>
        <span className="h-2.5 w-px bg-stone-200" />
        <span>滚轮 缩放</span>
        <span className="h-2.5 w-px bg-stone-200" />
        <span>
          <kbd>Shift</kbd> 多选
        </span>
        <span className="h-2.5 w-px bg-stone-200" />
        <span>
          <kbd>Delete</kbd> 删除
        </span>
        <span className="h-2.5 w-px bg-stone-200" />
        <span>
          <kbd>Ctrl Z</kbd> 撤销
        </span>
        <span className="h-2.5 w-px bg-stone-200" />
        <span>
          <kbd>Ctrl C/V</kbd> 复制/粘贴
        </span>
      </div>
    </>
  )
}
