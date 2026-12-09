// 「标签」菜单的数据（纯函数：分组、勾选、空态都在这里定）。
//
// 2026-12-09 从 components/BottomNav.jsx 搬出来：窄屏底部导航撤了（它与侧栏图标栏
// 重复），但「按分类 / 标签筛」这件事不能跟着一起没 —— 现在由收起态侧栏上的那枚
// 标签图标打开同一份菜单。两处口径仍必须一致：只有 +标签 带圆点，@分类 没有。
//
// buildLabelMenu(stats, view, dotFor, pickView)：
//   stats    { contexts, projects } —— sidebarStats 的结果
//   view     当前视图（`@:名` / `+:名` 表示已按标签筛）
//   dotFor   标签圆点取色
//   pickView 选中回调
export function isLabelView(view) {
  return typeof view === 'string' && (view.startsWith('@:') || view.startsWith('+:'));
}

export function buildLabelMenu(stats, view, dotFor, pickView) {
  const row = (prefix, { name }) => ({
    type: 'item',
    label: name,
    // 只有 +标签 带圆点：@分类 在侧栏里也没有对应物，两处口径必须一致。
    mark:
      prefix === '+' ? (
        <span className="nav-dot" style={{ background: dotFor(name) }} />
      ) : undefined,
    checked: view === `${prefix}:${name}`,
    onClick: () => pickView(`${prefix}:${name}`),
  });

  const items = [
    {
      type: 'item',
      label: '不按标签筛选',
      checked: !isLabelView(view),
      onClick: () => pickView('all'),
    },
  ];

  if (stats.contexts.length > 0) {
    items.push({ type: 'sep' }, { type: 'header', label: '分类 @' });
    stats.contexts.forEach((c) => items.push(row('@', c)));
  }
  if (stats.projects.length > 0) {
    items.push({ type: 'sep' }, { type: 'header', label: '标签 +' });
    stats.projects.forEach((p) => items.push(row('+', p)));
  }
  // 空态也要有个交代：菜单弹出来一片空白会被当成没点中。
  if (stats.contexts.length === 0 && stats.projects.length === 0) {
    items.push({ type: 'sep' }, { type: 'item', label: '还没有分类或标签', disabled: true });
  }
  return items;
}
