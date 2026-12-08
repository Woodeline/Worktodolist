// 外部修改冲突的提示条（2026-12-08：由阻塞弹窗改为非模态）。
//
// 为什么不再是弹窗：它原来是一块带遮罩的 .modal，把用户正在做的编辑整个挡住，
// 而这件事本身并不需要「先答完才能继续」—— 提示挂在右下角，用户可以继续看、继续改，
// 想好了再点其中一个按钮；全局快捷键（含 Ctrl+Z 撤销）照常可用。
//
// 两条数据安全口径一条没动：
//   · 「采用文件内容」= 丢掉本机未保存的改动，重新读盘；
//   · 「保留本地并覆盖」= 拿内存里的内容覆盖文件（失败时提示条留着，可再试）。
// Esc 在它上面仍然什么都不做（resolveEscape 的 'stay'）：藏窗会让「文件被外部改了」
// 这件事从眼前消失，而此时磁盘与内存是两份不同的真相。
export default function ConflictNotice({ store }) {
  if (!store || !store.conflict) return null;
  return (
    <div className="conflict-note" role="alert">
      <span className="conflict-note-text">
        todo.txt / done.txt 在外部被修改，本机还有未保存的改动。
      </span>
      <span className="conflict-note-actions">
        <button type="button" className="toast-action" onClick={store.resolveConflictUseDisk}>
          采用文件内容
        </button>
        <button
          type="button"
          className="toast-action is-primary"
          onClick={store.resolveConflictKeepLocal}
        >
          保留本地并覆盖
        </button>
      </span>
    </div>
  );
}
