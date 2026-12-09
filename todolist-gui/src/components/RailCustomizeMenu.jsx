// rail 自定义菜单：点活动栏底部的「⋯」弹出，每行右侧一枚图钉 ——
// 钉住 = 留在 rail 上，取消 = 暂时藏起来。
//
// 为什么不用 ContextMenu：那份渲染器是「动作菜单」（点了就执行并关闭），
// 这里是「开关清单」（点了只翻转这一行、菜单不关，要连着调好几项）。
// 语义不同，挤进同一个渲染器只会让两边的契约互相牵制。
//
// 键盘：↑↓ 移动 · Enter / 空格 翻转 · Esc 关闭（stopPropagation，不漏给全局键）。
// 菜单自己拿焦点，但不抢「打开前」的焦点：关掉后还给那枚「⋯」。
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import { RAIL_GROUPS, RAIL_ITEMS, isRailItemHidden } from '../lib/railItems.js';

export default function RailCustomizeMenu({ open = false, onClose, hidden = [], onToggle }) {
  const [active, setActive] = useState(0);
  const panelRef = useRef(null);
  const prevFocusRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setActive(0);
    if (typeof document !== 'undefined') prevFocusRef.current = document.activeElement;
    const el = panelRef.current;
    if (el) el.focus();
  }, [open]);

  useEffect(() => {
    if (open) return;
    const el = prevFocusRef.current;
    prevFocusRef.current = null;
    if (el && el.isConnected && typeof el.focus === 'function') el.focus({ preventScroll: true });
  }, [open]);

  const rows = RAIL_ITEMS;
  const step = (delta) => setActive((i) => (i + delta + rows.length) % rows.length);

  const onKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const row = rows[active];
      if (row && onToggle) onToggle(row.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="rail-menu-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="rail-menu"
        role="menu"
        aria-label="自定义侧栏按钮"
        ref={panelRef}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {RAIL_GROUPS.map((group) => (
          <div className="rail-menu-group" key={group.id}>
            <div className="rail-menu-group-name">{group.label}</div>
            {rows
              .map((row, i) => ({ row, i }))
              .filter(({ row }) => row.group === group.id)
              .map(({ row, i }) => {
                const hiddenRow = isRailItemHidden(hidden, row.id);
                return (
                  <button
                    key={row.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={!hiddenRow}
                    className={
                      'rail-menu-item' + (i === active ? ' is-active' : '') + (hiddenRow ? ' is-off' : '')
                    }
                    onMouseEnter={() => setActive(i)}
                    onClick={() => onToggle && onToggle(row.id)}
                  >
                    <Icon name={row.icon} size={16} className="rail-menu-icon" />
                    <span className="rail-menu-label">{row.label}</span>
                    {/* 图钉：实心 = 钉在 rail 上（显示），描边 = 已隐藏 */}
                    <span className="rail-menu-pin" aria-hidden="true">
                      <Icon name="pin" size={14} fill={hiddenRow ? 'none' : 'currentColor'} />
                    </span>
                  </button>
                );
              })}
          </div>
        ))}
      </div>
    </div>,
    document.body
  );
}
