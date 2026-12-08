// 命令面板（Ctrl/Cmd + K）：一处输入，同时搜任务、切视图、跑动作、开工具。
//
// 三条契约：
//   ① 键盘自己够得着：↑↓ 移动 · Enter 执行 · Esc 关闭（并 stopPropagation，
//      不让 Esc 漏到全局去清搜索 / 藏窗口）。
//   ② 不打断当前工作：它盖在内容之上但**不是**编辑浮窗那种「保存 / 放弃」阻塞层，
//      关掉之后焦点回到打开前的那个控件（执行过命令则不抢 —— 命令自己会聚焦）。
//   ③ 匹配口径与列表搜索一致（sortFilter.searchMatch），不另造一套。
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from './Icon.jsx';
import {
  COMMAND_GROUP_LABELS,
  filterCommands,
  stepIndex,
  taskHits,
} from '../lib/commandPalette.js';

export default function CommandPalette({
  open = false,
  onClose,
  commands = [],
  tasks = [],
  onPickTask,
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const prevFocusRef = useRef(null);
  const pickedRef = useRef(false);

  // 每次打开都从空查询、第一条开始；输入框立刻接管焦点。
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    pickedRef.current = false;
    if (typeof document !== 'undefined') prevFocusRef.current = document.activeElement;
    const el = inputRef.current;
    if (el) el.focus();
  }, [open]);

  // 关掉时把焦点还给打开前的控件；执行过命令就不抢（命令自己已经聚焦到别处）。
  useEffect(() => {
    if (open) return;
    const el = prevFocusRef.current;
    prevFocusRef.current = null;
    if (pickedRef.current) return;
    if (el && el.isConnected && typeof el.focus === 'function') el.focus({ preventScroll: true });
  }, [open]);

  const items = useMemo(() => {
    const base = filterCommands(commands, query);
    const hits = taskHits(tasks, query).map((hit) => ({
      ...hit,
      run: () => onPickTask && onPickTask(hit.task),
    }));
    return [...base, ...hits];
  }, [commands, tasks, query, onPickTask]);

  // 输入变了就回到第一条：否则光标会停在一个已经被过滤掉的项上。
  useEffect(() => {
    setActive(0);
  }, [query]);

  // 光标跟着选中项滚进可视区（长清单里按 ↓ 不能看不见当前项）。
  useEffect(() => {
    if (!open) return;
    const el = listRef.current && listRef.current.querySelector('.cmd-item.is-active');
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [active, open, items.length]);

  const run = (item) => {
    if (!item) return;
    pickedRef.current = true;
    // 先执行再关闭：命令里的「聚焦快录 / 打开设置」要等面板卸载后再生效。
    item.run();
    onClose();
  };

  const onKeyDown = (e) => {
    // 全局快捷键挂在 window 上：不截断的话，Enter / Esc 会顺手去开浮窗、清搜索。
    e.stopPropagation();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => stepIndex(i, 1, items.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => stepIndex(i, -1, items.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(items[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="cmd-overlay"
      onMouseDown={(e) => {
        // 点在遮罩上才关；点面板内部（哪怕是空白）不关。
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmd-panel" role="dialog" aria-modal="true" aria-label="命令面板">
        <div className="cmd-head">
          <Icon name="search" size={16} />
          <input
            ref={inputRef}
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="搜索任务、视图、动作"
            aria-label="命令面板输入"
          />
        </div>
        <div className="cmd-list" ref={listRef} role="listbox" aria-label="命令">
          {items.map((item, i) => (
            <Fragment key={item.id}>
              {(i === 0 || items[i - 1].group !== item.group) && (
                <div className="cmd-group-name">{COMMAND_GROUP_LABELS[item.group]}</div>
              )}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                className={'cmd-item' + (i === active ? ' is-active' : '')}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(item)}
              >
                <span className="cmd-item-label">{item.label}</span>
                {item.hint ? <span className="cmd-item-hint">{item.hint}</span> : null}
              </button>
            </Fragment>
          ))}
          {items.length === 0 ? <div className="cmd-empty">没有匹配的项</div> : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
