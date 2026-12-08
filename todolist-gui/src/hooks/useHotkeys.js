import { useEffect } from 'react';

// 全局快捷键：n 新增 / 搜索 / ↑↓ 移动选中 / e·回车 编辑 / Esc 关闭 / Ctrl+Z 撤销
// 多选：X 切换当前行的选中、Ctrl+A 全选本屏（两条都是可选回调，没传就不响应）。
// enabled=false 时整体禁用（输入框聚焦等场景由调用方传入，避免冲突）。
export default function useHotkeys({
  onNew,
  onSearch,
  onEscape,
  onEdit,
  onEnter,
  onMove,
  onUndo,
  onSelect,
  onSelectAll,
  enabled = true,
}) {
  useEffect(() => {
    if (!enabled) return undefined;
    const isTypingTarget = (el) =>
      el &&
      (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    // 焦点在按钮上时，回车属于按钮自身（如复选框的"完成"），不该被列表拿去开编辑。
    const isButton = (el) => el && el.tagName === 'BUTTON';

    const handler = (e) => {
      if (e.key === 'Escape') {
        onEscape();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        onUndo();
        return;
      }
      // Ctrl+A 全选本屏：输入框里的全选归输入框自己（打字时不能被列表抢走）。
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        if (onSelectAll) onSelectAll();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        onMove(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter') {
        if (isButton(e.target)) return;
        e.preventDefault();
        onEnter();
      } else if (e.key === 'n') {
        e.preventDefault();
        onNew();
      } else if (e.key === '/') {
        e.preventDefault();
        onSearch();
      } else if (e.key === 'e') {
        e.preventDefault();
        onEdit();
      } else if (e.key === 'x') {
        e.preventDefault();
        if (onSelect) onSelect();
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onNew, onSearch, onEscape, onEdit, onEnter, onMove, onUndo, onSelect, onSelectAll, enabled]);
}
