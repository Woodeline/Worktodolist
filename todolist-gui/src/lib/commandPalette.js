// 命令面板的条目构造与过滤（纯函数：无 DOM / React / store）。
//
// 面板只做三件事：把「能去哪 / 能做什么」摊成一份扁平清单、按输入过滤、管住键盘光标。
// 真正的动作由调用方通过 on 传进来 —— 于是这份清单可以单测，面板组件也不认识任何
// 一个具体功能（与 tools/registry.js「只描述是什么，不描述怎么渲染」同一口径）。
//
// 分组顺序即渲染顺序：视图 → 动作 → 工具 → 任务。任务那一组由组件按当前输入动态
// 追加（复用 sortFilter 的 searchMatch，与列表搜索同一套匹配），这里只出前三组。
import { searchMatch } from './sortFilter.js';

export const COMMAND_GROUP_LABELS = {
  view: '视图',
  action: '动作',
  tool: '工具',
  task: '任务',
};

/** 任务命中最多露几条：面板是「跳转」不是「结果页」，多了反而看不见命令。 */
export const MAX_TASK_HITS = 8;

// 与侧栏五个入口同口径（2026-11-15）：收集箱条目已取消，「已完成」更名「日志」。
const VIEW_ITEMS = [
  ['today', '今日'],
  ['upcoming', '即将到期'],
  ['all', '全部'],
  ['done', '日志'],
];

/**
 * 构造静态命令清单。
 * @param {object} p
 * @param {object} [p.on]     动作回调：selectView / pickListMode / newTask / openSearch /
 *                            openSettings / openTools / openTool / undo
 * @param {Array}  [p.tools]  tools/registry.js 的可见工具（name / desc / keywords / id）
 * 没有对应回调的条目直接不产出 —— 静态舞台（styleguide）只传部分回调也不会渲染出死条目。
 */
export function buildCommands({ on = {}, tools = [] } = {}) {
  const out = [];
  // 没有对应回调的条目直接不产出：静态舞台（styleguide）只传部分回调时，
  // 面板里不会留下一条点了没反应的死条目。
  const push = (fn, item) => {
    if (typeof fn === 'function') out.push({ ...item, run: fn });
  };

  VIEW_ITEMS.forEach(([id, label]) =>
    push(
      on.selectView ? () => on.selectView(id) : null,
      {
        id: `view:${id}`,
        group: 'view',
        label,
        keywords: ['视图', 'view', id],
      }
    )
  );
  // 日历是列表的第二种显示模式，不是第五个视图（2026-11-15）：它换的是 layout，不是 view。
  push(on.pickListMode ? () => on.pickListMode('calendar') : null, {
    id: 'view:calendar',
    group: 'view',
    label: '日历',
    keywords: ['视图', '日历', 'calendar'],
  });

  push(on.newTask, {
    id: 'action:new',
    group: 'action',
    label: '新建任务',
    hint: 'N',
    keywords: ['动作', '新建', '添加', 'new', 'add'],
  });
  push(on.openSearch, {
    id: 'action:search',
    group: 'action',
    label: '搜索任务',
    hint: '/',
    keywords: ['动作', '搜索', 'search'],
  });
  push(on.openSettings, {
    id: 'action:settings',
    group: 'action',
    label: '打开设置',
    hint: 'Ctrl + ,',
    keywords: ['动作', '设置', '偏好', 'settings'],
  });
  push(on.openTools, {
    id: 'action:tools',
    group: 'action',
    label: '打开工具集',
    keywords: ['动作', '工具', 'tools'],
  });
  push(on.undo, {
    id: 'action:undo',
    group: 'action',
    label: '撤销上一步',
    hint: 'Ctrl + Z',
    keywords: ['动作', '撤销', 'undo'],
  });

  tools.forEach((tool) =>
    push(on.openTool ? () => on.openTool(tool.id) : null, {
      id: `tool:${tool.id}`,
      group: 'tool',
      label: tool.name,
      hint: tool.desc,
      keywords: ['工具', tool.id, ...(tool.keywords || [])],
    })
  );

  return out;
}

/** 一条命令是否命中输入（label / hint / keywords 任一命中即可，大小写不敏感）。 */
export function matchesQuery(item, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const hay = [item.label, item.hint, ...(item.keywords || [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

/** 按输入过滤，顺序保持不变（分组顺序由 buildCommands 决定）。 */
export function filterCommands(items, query) {
  return (items || []).filter((item) => matchesQuery(item, query));
}

/**
 * 键盘光标移动：首尾环绕；当前没有选中项时，↓ 落第一条、↑ 落最后一条。
 * 空清单返回 -1 —— 调用方据此不执行任何东西。
 */
export function stepIndex(current, delta, length) {
  if (!length || length < 1) return -1;
  if (!Number.isInteger(current) || current < 0 || current >= length) {
    return delta > 0 ? 0 : length - 1;
  }
  return (current + delta + length) % length;
}

/**
 * 任务命中（纯数据，不带 run —— 组件拿到后再挂上「跳到这条」的动作）。
 * 匹配口径与列表搜索完全一致（sortFilter.searchMatch：标题或整行原文命中即可），
 * 所以「面板里搜得到、列表里搜不到」这种分叉不会出现。
 * 只收未完成任务：已完成的那条在「日志」视图里，面板跳过去没有意义。
 */
export function taskHits(tasks, query, limit = MAX_TASK_HITS) {
  const q = String(query || '').trim();
  if (!q) return [];
  return (tasks || [])
    .filter((t) => t && t.kind === 'task' && !t.completed && searchMatch(t, q))
    .slice(0, limit)
    .map((t) => ({
      id: `task:${t.id}`,
      group: 'task',
      label: t.title,
      hint: t.dueDate || '',
      task: t,
    }));
}
