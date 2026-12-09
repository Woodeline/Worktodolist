import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import {
  RAIL_GROUPS,
  RAIL_ITEMS,
  RAIL_ITEM_IDS,
  clearHiddenRailItems,
  isRailItemHidden,
  loadHiddenRailItems,
  normalizeHidden,
  saveHiddenRailItems,
  toggleHiddenRailItem,
} from './railItems.js';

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

describe('rail 清单', () => {
  it('两组：外壳（活动栏动作）与视图（侧栏入口）', () => {
    expect(RAIL_GROUPS.map((g) => g.label)).toEqual(['外壳', '视图']);
    const shell = RAIL_ITEMS.filter((i) => i.group === 'shell').map((i) => i.id);
    const view = RAIL_ITEMS.filter((i) => i.group === 'view').map((i) => i.id);
    expect(shell).toEqual(['appmenu', 'settings', 'tools', 'pintop', 'theme']);
    expect(view).toEqual(['today', 'upcoming', 'all', 'calendar', 'done', 'labels']);
  });

  it('每一项都带图标与标签（菜单要画得出来）', () => {
    for (const it of RAIL_ITEMS) {
      expect(typeof it.icon).toBe('string');
      expect(typeof it.label).toBe('string');
      expect(it.label.length).toBeGreaterThan(0);
    }
  });
});

describe('隐藏集合的纯函数', () => {
  it('默认全显示（没配过 = 空集合）', () => {
    expect(loadHiddenRailItems()).toEqual([]);
    expect(isRailItemHidden([], 'tools')).toBe(false);
  });

  it('切换一项：隐藏 / 恢复', () => {
    expect(toggleHiddenRailItem([], 'tools')).toEqual(['tools']);
    expect(toggleHiddenRailItem(['tools'], 'tools')).toEqual([]);
    expect(isRailItemHidden(['tools'], 'tools')).toBe(true);
  });

  it('未知 id 一律不认（手改 localStorage 不会把界面带进未知状态）', () => {
    expect(normalizeHidden(['tools', '不存在', 'tools'])).toEqual(['tools']);
    expect(toggleHiddenRailItem([], '不存在')).toEqual([]);
  });

  it('脏值回空集合', () => {
    expect(normalizeHidden('tools')).toEqual([]);
    expect(normalizeHidden(null)).toEqual([]);
    storage.setItem('worktodolist.rail-hidden', 'not json');
    expect(loadHiddenRailItems()).toEqual([]);
  });

  it('落盘与读回一致，清掉回到全显示', () => {
    saveHiddenRailItems(['tools', 'theme']);
    expect(loadHiddenRailItems()).toEqual(['tools', 'theme']);
    clearHiddenRailItems();
    expect(loadHiddenRailItems()).toEqual([]);
  });

  it('清单里的 id 与集合里的 id 是同一套', () => {
    saveHiddenRailItems(RAIL_ITEM_IDS);
    expect(loadHiddenRailItems()).toEqual(RAIL_ITEM_IDS);
  });
});
