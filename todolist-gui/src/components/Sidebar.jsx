import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import { sidebarStats, tasksForView } from '../lib/sortFilter';
import { colorHex, resolveColorId, useListStyle } from '../lib/listStyle.js';
import { useGroupLabels } from '../lib/sidebarGroups.js';
import { buildLabelMenu, isLabelView } from '../lib/labelMenu.jsx';
import { useContextMenu } from '../hooks/useContextMenu.jsx';
import Icon from './Icon.jsx';

// 可展开的分组（分类 / 标签）。
//
// 只做两层：分组行（「分类」/「标签」）→ 组内的具体名称（投资 / 硬件…）。
// 点具体名称 = 把右侧主列表过滤到该项；**不在侧栏里往下摊任务行** ——
// 任务列表归右侧主区，侧栏保持"一眼可扫的目录"。
// 分类与标签共用这一个组件，因此两处的字体、箭头、缩进完全一致。
// 只有标签带圆点（dotFor）：任务靠颜色一眼分流，
// 分类（@）没有对应物，保持纯文字才不会让人以为它是另一种标签。
// 2026-11-16：组的标题由「列表」改为「标签」—— 与编辑浮窗的「+标签」字段、
// 底部导航的「标签」菜单同一口径（"列表"在本应用里专指主区的任务清单）。
// 2026-11-23：两枚组名可在设置页「侧栏分组」里改（默认 分类 / 标签）；
// 只是显示名，@ / + 的写法与数据都不动。
function SidebarGroup({ prefix, label, items, view, onSelect, dotFor }) {
  // 默认展开：首屏直接看到具体分类 / 项目，不必先点一下。
  const [open, setOpen] = useState(true);
  const subId = `sidebar-members-${prefix === '@' ? 'contexts' : 'projects'}`;
  return (
    <div className={`sidebar-tree${open ? ' is-open' : ''}`}>
      {/* 整行可点：箭头只是"可展开 / 已展开"的视觉提示 */}
      <button
        type="button"
        className="sidebar-group-toggle"
        aria-expanded={open}
        aria-controls={subId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sidebar-caret" aria-hidden="true">
          <Icon name="chevron-right" size={16} />
        </span>
        <span className="sidebar-group-name">{label}</span>
      </button>
      {open && (
        <div className="sidebar-members" id={subId}>
          {items.map(({ name, count }) => {
            const key = `${prefix}:${name}`;
            const dot = dotFor ? dotFor(name) : null;
            return (
              <button
                key={key}
                type="button"
                className={`nav-item${view === key ? ' active' : ''}`}
                onClick={() => onSelect(key)}
              >
                {dot && (
                  // 圆点是纯装饰：它的语义只是"这是哪个列表"，而列表名就写在旁边，
                  // 再让读屏念一次颜色只会重复一遍同样的信息。
                  <span className="nav-dot" style={{ background: dot }} aria-hidden="true" />
                )}
                <span className="nav-label">{name}</span>
                {count != null && <span className="count">{count}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// 收起态侧栏上的「标签」入口：点开按分类 / 标签筛的菜单。
// 单独拆成组件是因为它要用右键菜单通道（useContextMenu 要求在 Provider 内）——
// 展开态的侧栏不渲染它，于是展开态的渲染不必套 Provider（静态舞台与单测都省一层）。
function LabelsEntry({ stats, view, dotFor, pickView, active }) {
  const { openAt } = useContextMenu();
  const openLabels = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    // 菜单贴在图标栏右侧（与 .tip 同一侧），不是往上弹。
    openAt(r.right + 4, r.top, buildLabelMenu(stats, view, dotFor, pickView));
  };
  return (
    <button
      type="button"
      className={'nav-item' + (active ? ' active' : '')}
      onClick={openLabels}
      aria-haspopup="menu"
      aria-current={active ? 'true' : undefined}
      aria-label="标签"
    >
      <Icon name="tag" size={16} className="nav-icon" />
      <span className="tip">标签</span>
    </button>
  );
}

export default function Sidebar({
  store,
  collapsed = false,
  listMode = 'list',
  onPickListMode,
  onExpand = null,
  // rail 自定义里被取消图钉的视图入口（today / upcoming / all / calendar / done / labels）
  hiddenViews = [],
}) {
  const today = dayjs().format('YYYY-MM-DD');

  const stats = useMemo(() => sidebarStats(store.todoEntries), [store.todoEntries]);
  const allCount = useMemo(
    () => store.todoEntries.filter((e) => e.kind === 'task').length,
    [store.todoEntries]
  );
  const doneCount = useMemo(
    () => store.doneEntries.filter((e) => e.kind === 'task').length,
    [store.doneEntries]
  );
  const todayCount = useMemo(
    () => tasksForView(store.todoEntries, 'today', today).length,
    [store.todoEntries, today]
  );
  const upcomingCount = useMemo(
    () => tasksForView(store.todoEntries, 'upcoming', today).length,
    [store.todoEntries, today]
  );

  // 项目色：配过的用配置，没配过的按名字稳定取一个（见 listStyle.js 的说明）。
  const { colors } = useListStyle();
  // 组名是显示偏好：设置页改完，侧栏订阅到变化后立刻换字。
  const { labels } = useGroupLabels();
  const dotFor = useMemo(
    () => (name) => colorHex(resolveColorId(name, colors)),
    [colors]
  );

  // 日历不再是页眉上的切换控件，而是侧栏五个入口之一（2026-11-15）：
  // 点「日历」= 把显示模式切到 calendar（偏好照旧落 configStore，窄边覆盖
  // 语义由 App.pickMode 统一处理）；点其余四个视图则回到列表布局，
  // 否则"点了「全部」画面没变"会被当成按钮坏了。
  // 日历条目本身不占 view（日历模式下四个视图条目全部熄灭，选中态互斥）。
  // 日历的取数也早已不看 view（lib/calendar.js#calendarSource 只取「全部」里的未完成，
  // 见 2026-11-16 二十改）；只是从「日志」切进日历时 App 会把 view 落回「全部」，
  // 免得面包屑写着日志、格子里却是别的任务。
  const isCalMode = listMode === 'calendar';
  const pickView = (view) => {
    store.selectView(view);
    if (isCalMode && onPickListMode) onPickListMode('list');
  };
  const pickCalendar = () => {
    if (onPickListMode) onPickListMode('calendar');
  };

  // 五个固定入口各有一个图标（2026-11-15 换参考稿图形）：图标不是装饰，
  // 它是这五条目在"一眼扫过"时的唯一可用线索 —— 中文标签宽窄相近，
  // 光靠文字很难快速分流。图标略小于文字（文字 13px）：锚点要显眼，
  // 但不能压过标签本身。
  //
  // 收起成图标栏时（2026-12-09）：只留图标，标签改成悬停浮出的 .tip（与活动栏同一枚
  // 小黑签），计数与文字一起退场 —— 40px 里塞不下它们。读屏靠 aria-label，
  // 选中态靠 .active 的底色 + 强调色图标，不另造第二套记号。
  const isHiddenView = (id) => hiddenViews.includes(id);
  // 标签入口只在收起态出现（展开态侧栏里它就是「分类 / 标签」两组本身）。
  // 窄屏底部导航已撤（与图标栏重复），这里是按分类 / 标签筛的唯一入口。
  const onLabelView = isLabelView(store.view);

  const item = (view, label, icon, count) =>
    isHiddenView(view) ? null : (
    <button
      className={'nav-item' + (!isCalMode && store.view === view ? ' active' : '')}
      onClick={() => pickView(view)}
      aria-current={!isCalMode && store.view === view ? 'true' : undefined}
      aria-label={collapsed ? label : undefined}
    >
      <Icon name={icon} size={16} className="nav-icon" />
      {collapsed ? (
        <span className="tip">{label}</span>
      ) : (
        <span className="nav-label">{label}</span>
      )}
      {!collapsed && count != null && <span className="count">{count}</span>}
    </button>
  );

  return (
    <nav className={'sidebar' + (collapsed ? ' is-collapsed' : '')} aria-label="视图">
      <div className="sidebar-group">
        {item('today', '今日', 'check-circle', todayCount)}
        {item('upcoming', '即将到期', 'calendar-clock', upcomingCount)}
        {item('all', '全部', 'grid', allCount)}
        {!isHiddenView('calendar') && (
        <button
          type="button"
          className={'nav-item' + (isCalMode ? ' active' : '')}
          onClick={pickCalendar}
          aria-current={isCalMode ? 'true' : undefined}
          aria-label={collapsed ? '日历' : undefined}
        >
          <Icon name="calendar" size={16} className="nav-icon" />
          {collapsed ? <span className="tip">日历</span> : <span className="nav-label">日历</span>}
        </button>
        )}
        {item('done', '日志', 'history', doneCount)}
        {collapsed && !isHiddenView('labels') && (
          <LabelsEntry
            stats={stats}
            view={store.view}
            dotFor={dotFor}
            pickView={pickView}
            active={onLabelView}
          />
        )}
      </div>
      {/* 分类 / 标签是文字列表：收起成图标栏时整段退场（40px 里没有它们的位置），
          展开后原样回来。窄窗另有底部导航的「标签」菜单兜底。 */}
      {!collapsed && stats.contexts.length > 0 && (
        <div className="sidebar-group">
          <SidebarGroup
            prefix="@"
            label={labels.contexts}
            items={stats.contexts}
            view={store.view}
            onSelect={store.selectView}
          />
        </div>
      )}
      {!collapsed && stats.projects.length > 0 && (
        <div className="sidebar-group">
          <SidebarGroup
            prefix="+"
            label={labels.projects}
            items={stats.projects}
            view={store.view}
            onSelect={store.selectView}
            dotFor={dotFor}
          />
        </div>
      )}
      {/* 一键展开：图标栏自己也得能变回文字侧栏，不靠页眉那枚开关（窄屏它已退场）。 */}
      {collapsed && onExpand && (
        <button
          type="button"
          className="sidebar-rail-toggle"
          onClick={onExpand}
          aria-label="展开侧栏"
        >
          <Icon name="panel-left" size={16} className="nav-icon" />
          <span className="tip">展开侧栏（Ctrl+B）</span>
        </button>
      )}
    </nav>
  );
}
