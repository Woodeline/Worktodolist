import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  SIDEBAR_COLLAPSED_DEFAULT,
  SIDEBAR_COLLAPSED_KEY,
  clearSidebarCollapsed,
  hasStoredSidebarCollapsed,
  loadSidebarCollapsed,
  saveSidebarCollapsed,
} from './sidebarCollapse.js';

// 与仓库其它偏好测试同一套做法：给 globalThis 换一个内存 localStorage。
function memStorage() {
  const mem = new Map();
  return {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
    _mem: mem,
  };
}

let storage;
beforeEach(() => {
  storage = memStorage();
  globalThis.localStorage = storage;
});
afterEach(() => {
  delete globalThis.localStorage;
});

describe('侧栏收起 / 展开偏好', () => {
  it('默认收起成图标栏', () => {
    expect(SIDEBAR_COLLAPSED_DEFAULT).toBe(true);
    expect(loadSidebarCollapsed()).toBe(true);
    expect(hasStoredSidebarCollapsed()).toBe(false);
  });

  it('展开 / 收起都记住', () => {
    saveSidebarCollapsed(false);
    expect(loadSidebarCollapsed()).toBe(false);
    expect(hasStoredSidebarCollapsed()).toBe(true);
    saveSidebarCollapsed(true);
    expect(loadSidebarCollapsed()).toBe(true);
  });

  it('落的是独立的一个键，不碰别的偏好', () => {
    saveSidebarCollapsed(false);
    expect(storage._mem.has(SIDEBAR_COLLAPSED_KEY)).toBe(true);
    expect([...storage._mem.keys()]).toEqual([SIDEBAR_COLLAPSED_KEY]);
  });

  it('脏值回默认（手改过 localStorage 也不会崩）', () => {
    storage.setItem(SIDEBAR_COLLAPSED_KEY, JSON.stringify({ collapsed: 'yes' }));
    expect(loadSidebarCollapsed()).toBe(true);
    storage.setItem(SIDEBAR_COLLAPSED_KEY, 'not json');
    expect(loadSidebarCollapsed()).toBe(true);
  });

  it('清掉本机键回到默认', () => {
    saveSidebarCollapsed(false);
    clearSidebarCollapsed();
    expect(hasStoredSidebarCollapsed()).toBe(false);
    expect(loadSidebarCollapsed()).toBe(true);
  });

  it('没有 localStorage（隐私模式）时读默认、写不报错', () => {
    delete globalThis.localStorage;
    expect(loadSidebarCollapsed()).toBe(true);
    expect(saveSidebarCollapsed(false)).toBe(false);
  });
});
