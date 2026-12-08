import { describe, expect, it, vi } from 'vitest';
import {
  buildCommands,
  filterCommands,
  matchesQuery,
  stepIndex,
  taskHits,
  MAX_TASK_HITS,
} from './commandPalette.js';

const noopOn = () => ({
  selectView: vi.fn(),
  pickListMode: vi.fn(),
  newTask: vi.fn(),
  openSearch: vi.fn(),
  openSettings: vi.fn(),
  openTools: vi.fn(),
  openTool: vi.fn(),
  undo: vi.fn(),
});

describe('buildCommands：清单结构', () => {
  it('视图组是今日 / 即将到期 / 全部 / 日志 / 日历，顺序固定', () => {
    const items = buildCommands({ on: noopOn() });
    const views = items.filter((i) => i.group === 'view').map((i) => i.label);
    expect(views).toEqual(['今日', '即将到期', '全部', '日志', '日历']);
  });

  it('动作组含新建任务 / 搜索 / 打开设置 / 打开工具集 / 撤销', () => {
    const items = buildCommands({ on: noopOn() });
    const actions = items.filter((i) => i.group === 'action').map((i) => i.label);
    expect(actions).toEqual(['新建任务', '搜索任务', '打开设置', '打开工具集', '撤销上一步']);
  });

  it('工具组按 registry 顺序展开，每个工具一条', () => {
    const tools = [
      { id: 'rti', name: 'RTI 耐热指数', desc: '推算 t50', keywords: ['rti'] },
      { id: 'pomodoro', name: '番茄钟', desc: '25 分钟专注', keywords: ['专注'] },
    ];
    const items = buildCommands({ on: noopOn(), tools });
    expect(items.filter((i) => i.group === 'tool').map((i) => i.label)).toEqual([
      'RTI 耐热指数',
      '番茄钟',
    ]);
  });

  it('分组顺序：视图 → 动作 → 工具', () => {
    const items = buildCommands({ on: noopOn(), tools: [{ id: 'a', name: 'A' }] });
    const order = [...new Set(items.map((i) => i.group))];
    expect(order).toEqual(['view', 'action', 'tool']);
  });

  it('没传回调的条目不产出（静态舞台不会渲染死条目）', () => {
    const items = buildCommands({ on: { newTask: () => {} } });
    expect(items.map((i) => i.id)).toEqual(['action:new']);
  });

  it('run 真正调到对应回调，且带上参数', () => {
    const on = noopOn();
    const items = buildCommands({ on, tools: [{ id: 'rti', name: 'RTI' }] });
    items.find((i) => i.id === 'view:today').run();
    items.find((i) => i.id === 'view:calendar').run();
    items.find((i) => i.id === 'tool:rti').run();
    expect(on.selectView).toHaveBeenCalledWith('today');
    expect(on.pickListMode).toHaveBeenCalledWith('calendar');
    expect(on.openTool).toHaveBeenCalledWith('rti');
  });
});

describe('过滤', () => {
  const items = buildCommands({
    on: noopOn(),
    tools: [{ id: 'pomodoro', name: '番茄钟', desc: '25 分钟专注', keywords: ['专注', 'focus'] }],
  });

  it('空查询返回全部', () => {
    expect(filterCommands(items, '')).toHaveLength(items.length);
    expect(filterCommands(items, '   ')).toHaveLength(items.length);
  });

  it('命中 label / hint / keywords 任一即可，且大小写不敏感', () => {
    expect(matchesQuery({ label: '打开设置', keywords: ['settings'] }, 'SETTINGS')).toBe(true);
    expect(matchesQuery({ label: '番茄钟', hint: '25 分钟专注' }, '专注')).toBe(true);
    expect(matchesQuery({ label: '今日' }, '日历')).toBe(false);
  });

  it('过滤保持原有顺序', () => {
    const hit = filterCommands(items, '视图');
    expect(hit.map((i) => i.id)).toEqual(['view:today', 'view:upcoming', 'view:all', 'view:done', 'view:calendar']);
  });

  it('没有命中返回空数组（面板据此显示空态）', () => {
    expect(filterCommands(items, '不存在的词')).toEqual([]);
  });
});

describe('stepIndex：键盘光标', () => {
  it('首尾环绕', () => {
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(1, 1, 3)).toBe(2);
  });

  it('没有选中项时 ↓ 落第一条、↑ 落最后一条', () => {
    expect(stepIndex(-1, 1, 3)).toBe(0);
    expect(stepIndex(-1, -1, 3)).toBe(2);
  });

  it('空清单返回 -1', () => {
    expect(stepIndex(0, 1, 0)).toBe(-1);
  });

  it('越界 / 脏输入按「没有选中项」处理', () => {
    expect(stepIndex(9, 1, 3)).toBe(0);
    expect(stepIndex(NaN, -1, 3)).toBe(2);
  });
});

describe('taskHits：任务命中', () => {
  const tasks = [
    { id: 'a', kind: 'task', completed: false, title: '写周报', raw: '写周报 @工作', dueDate: '2026-12-09' },
    { id: 'b', kind: 'task', completed: false, title: '交周报', raw: '交周报 +汇报' },
    { id: 'c', kind: 'task', completed: true, title: '写周报（已完成）', raw: 'x 写周报' },
    { id: 'd', kind: 'raw', title: '', raw: '写周报' },
  ];

  it('空查询不返回任务（面板默认只列命令）', () => {
    expect(taskHits(tasks, '')).toEqual([]);
    expect(taskHits(tasks, '   ')).toEqual([]);
  });

  it('命中口径与列表搜索一致：标题或整行原文', () => {
    const hits = taskHits(tasks, '汇报');
    expect(hits.map((h) => h.id)).toEqual(['task:b']);
  });

  it('只收未完成的 task：已完成与不可解析行都不出现', () => {
    const hits = taskHits(tasks, '周报');
    expect(hits.map((h) => h.id)).toEqual(['task:a', 'task:b']);
  });

  it('带出 due 作为右侧读数，并保留原任务供跳转', () => {
    const [first] = taskHits(tasks, '写周报');
    expect(first.hint).toBe('2026-12-09');
    expect(first.task.id).toBe('a');
    expect(first.group).toBe('task');
  });

  it('条数封顶（面板是跳转，不是结果页）', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      id: `t${i}`,
      kind: 'task',
      completed: false,
      title: `周报 ${i}`,
      raw: `周报 ${i}`,
    }));
    expect(taskHits(many, '周报')).toHaveLength(MAX_TASK_HITS);
    expect(taskHits(many, '周报', 3)).toHaveLength(3);
  });
});
