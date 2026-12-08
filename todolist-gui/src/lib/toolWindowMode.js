// 独立工具窗口的尺寸模式（standard / compact）。
//
// 只存一个偏好，不参与任务数据；主窗口打开独立窗口时读它决定初始尺寸，
// 独立窗口里的紧凑 / 展开按钮切换后写回。
const KEY = 'worktodolist.tool-window-mode.v1';

function readAll() {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function loadToolWindowMode(tool) {
  return readAll()[tool] === 'compact' ? 'compact' : 'standard';
}

export function saveToolWindowMode(tool, mode) {
  if (!tool) return;
  const next = { ...readAll() };
  if (mode === 'compact') next[tool] = 'compact';
  else delete next[tool];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(KEY, JSON.stringify(next));
    }
  } catch {
    // 隐私模式 / 配额满：下次仍按标准尺寸打开，不影响当前窗口
  }
}