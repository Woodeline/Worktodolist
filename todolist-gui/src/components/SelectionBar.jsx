// 多选动作条：选中 ≥1 条时出现在快录条下方，一次改一批。
//
// 只做「把选中的这批交给现有写入路径」—— 优先级 / 日期走 store.updateTask，
// 完成 / 删除走 store.toggleComplete / deleteTask，与单行操作同一条链路
// （落盘、防抖、撤销栈都不另造一套）。批量完成后给一条带「撤销」的 toast：
// 撤销栈里每条各有一条记录，连按 N 次正好把这批全部撤回。
import dayjs from 'dayjs';
import { useContextMenu } from '../hooks/useContextMenu.jsx';
import { postponeDue } from '../lib/date.js';
import { PRIORITY_STEPS } from '../lib/priority.js';
import PriorityMark from './PriorityMark.jsx';
import Icon from './Icon.jsx';

export default function SelectionBar({ tasks = [], store, onClear }) {
  const { openAt } = useContextMenu();
  const today = dayjs().format('YYYY-MM-DD');
  const count = tasks.length;
  if (count === 0 || !store) return null;

  const openMenuAt = (e, items) => {
    const r = e.currentTarget.getBoundingClientRect();
    openAt(r.left, r.bottom + 4, items);
  };

  const done = (message, opts) => {
    if (store.showToast) store.showToast(message, opts);
    if (onClear) onClear();
  };

  const setPriority = (letter, label) => {
    tasks.forEach((t) => store.updateTask(t.id, { priority: letter }));
    done(`已把 ${count} 条设为「${label}」`);
  };

  const setDue = (due, label) => {
    tasks.forEach((t) => store.updateTask(t.id, { dueDate: due }));
    done(`已把 ${count} 条的截止日设为${label}`);
  };

  const postpone = () => {
    // 逐条算：有截止日的从它往后推，没有的从今天起算（= 明天）。
    // 算不出日期的那条（两个锚点都非法）直接跳过，不写假日期。
    tasks.forEach((t) => {
      const next = postponeDue(t.dueDate, today, 1);
      if (next) store.updateTask(t.id, { dueDate: next });
    });
    done(`已把 ${count} 条顺延 1 天`);
  };

  const complete = () => {
    const list = tasks.filter((t) => !t.completed);
    if (list.length === 0) return;
    // silent：逐条完成各自会弹一条 toast，一批弹 N 条只剩最后一条可见。
    list.forEach((t) => store.toggleComplete(t, { silent: true }));
    done(`已完成 ${list.length} 条`, {
      actionLabel: '撤销',
      onAction: () => list.forEach(() => store.undo()),
    });
  };

  const remove = () => {
    const list = [...tasks];
    list.forEach((t) => store.deleteTask(t));
    done(`已删除 ${list.length} 条`, {
      actionLabel: '撤销',
      onAction: () => list.forEach(() => store.undo()),
    });
  };

  return (
    <div className="sel-bar" role="toolbar" aria-label={`已选中 ${count} 条任务`}>
      <span className="sel-bar-count">{count} 项</span>
      <span className="sel-bar-actions">
        <button
          type="button"
          className="sel-btn"
          aria-haspopup="menu"
          onClick={(e) =>
            openMenuAt(
              e,
              [...PRIORITY_STEPS].reverse().map((step) => ({
                type: 'item',
                label: step.label,
                mark: <PriorityMark priority={step.letter} variant="flag" />,
                onClick: () => setPriority(step.letter, step.label),
              }))
            )
          }
        >
          优先级
        </button>
        <button
          type="button"
          className="sel-btn"
          aria-haspopup="menu"
          onClick={(e) =>
            openMenuAt(e, [
              { type: 'item', label: '今天', onClick: () => setDue(today, '今天') },
              {
                type: 'item',
                label: '明天',
                onClick: () => setDue(dayjs().add(1, 'day').format('YYYY-MM-DD'), '明天'),
              },
              { type: 'item', label: '顺延 1 天', onClick: postpone },
              { type: 'sep' },
              { type: 'item', label: '清除日期', onClick: () => setDue(null, '无') },
            ])
          }
        >
          日期
        </button>
        <button type="button" className="sel-btn" onClick={complete}>
          完成
        </button>
        <button type="button" className="sel-btn is-danger" onClick={remove}>
          删除
        </button>
        <button
          type="button"
          className="sel-btn sel-btn-clear"
          onClick={onClear}
          title="取消选择（Esc）"
          aria-label="取消选择"
        >
          <Icon name="x" size={16} />
        </button>
      </span>
    </div>
  );
}
