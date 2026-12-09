// 任务侧栏的收起 / 展开：本机偏好（外观，不写进 todo.txt —— 红线③）。
//
// 默认收起成图标栏（2026-12-09）：窄条只显示图标，悬停出名称，点一下就展开成完整
// 文字侧栏；展开 / 收起都记住，下次进来还是上一次的样子。
// 窄窗（≤768）由 useNarrowWindow 强制收起 —— 那时展开会把主区挤到读不了。
import { createConfigStore } from './configStore.js';

export const SIDEBAR_COLLAPSED_KEY = 'worktodolist.sidebar-collapsed';
export const SIDEBAR_COLLAPSED_DEFAULT = true;

const prefs = createConfigStore({
  key: SIDEBAR_COLLAPSED_KEY,
  defaults: { collapsed: SIDEBAR_COLLAPSED_DEFAULT },
  // 脏值（手改过 localStorage、非布尔）一律回默认：偏好读错只会让侧栏形态不对，
  // 不该让界面崩掉。
  normalize: (c) => ({
    collapsed: c && typeof c.collapsed === 'boolean' ? c.collapsed : SIDEBAR_COLLAPSED_DEFAULT,
  }),
});

/** 读偏好（没配过 = 默认收起）。 */
export function loadSidebarCollapsed() {
  return prefs.loadOr().collapsed;
}

/** 落盘当前形态。 */
export function saveSidebarCollapsed(collapsed) {
  return prefs.save({ collapsed: Boolean(collapsed) });
}

/** 用户是否真的点过（用于「记住状态」的断言与调试）。 */
export function hasStoredSidebarCollapsed() {
  return prefs.hasStored();
}

/** 清掉本机键，回到默认形态。 */
export function clearSidebarCollapsed() {
  return prefs.clear();
}
