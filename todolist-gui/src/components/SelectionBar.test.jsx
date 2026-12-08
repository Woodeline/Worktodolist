// 多选动作条的渲染契约（无 jsdom：静态标记 + 源码边界）。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import SelectionBar from './SelectionBar.jsx';
import { ContextMenuProvider } from '../hooks/useContextMenu.jsx';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'SelectionBar.jsx'), 'utf8');

const store = {
  updateTask: () => {},
  toggleComplete: () => {},
  deleteTask: () => {},
  undo: () => {},
  showToast: () => {},
};

const render = (tasks) =>
  renderToStaticMarkup(
    <ContextMenuProvider>
      <SelectionBar tasks={tasks} store={store} onClear={() => {}} />
    </ContextMenuProvider>
  );

const task = (id, extra = {}) => ({
  id,
  kind: 'task',
  completed: false,
  title: `任务${id}`,
  dueDate: null,
  ...extra,
});

describe('多选动作条：出现与内容', () => {
  it('没有选中任何条目时不渲染（不占列表的高度）', () => {
    expect(render([])).toBe('');
  });

  it('选中后报出条数，并给齐 优先级 / 日期 / 完成 / 删除 / 取消', () => {
    const html = render([task('a'), task('b')]);
    expect(html).toContain('2 项');
    expect(html).toContain('优先级');
    expect(html).toContain('日期');
    expect(html).toContain('完成');
    expect(html).toContain('删除');
    expect(html).toContain('aria-label="取消选择"');
  });

  it('是 toolbar，不是又一块说明文字', () => {
    expect(render([task('a')])).toContain('role="toolbar"');
  });
});

describe('多选动作条：写入走现有路径', () => {
  it('优先级 / 日期走 store.updateTask，不自己拼文本', () => {
    expect(src).toContain('store.updateTask(t.id, { priority: letter })');
    expect(src).toContain('store.updateTask(t.id, { dueDate: due })');
  });

  it('完成走 toggleComplete 且静音（否则一批弹 N 条 toast）', () => {
    expect(src).toContain('store.toggleComplete(t, { silent: true })');
  });

  it('删除走 deleteTask，并给出可撤销的 toast', () => {
    expect(src).toContain('store.deleteTask(t)');
    expect(src).toContain("actionLabel: '撤销'");
    expect(src).toContain('store.undo()');
  });

  it('顺延用 lib/date.js 的 postponeDue，逐条算、算不出就跳过', () => {
    expect(src).toContain('postponeDue(t.dueDate, today, 1)');
    expect(src).toContain('if (next) store.updateTask');
  });

  it('不写 todo.txt、不碰 configStore（红线③）', () => {
    expect(src).not.toContain('configStore');
    expect(src).not.toContain('serialize');
  });
});
