import { describe, expect, it, vi } from 'vitest';
import { buildLabelMenu, isLabelView } from './labelMenu.jsx';

const dotFor = (name) => `#${name.length}`;

const stats = {
  contexts: [{ name: '办公室', count: 2 }],
  projects: [{ name: '投资', count: 3 }, { name: '硬件', count: 1 }],
};

describe('isLabelView', () => {
  it('只认 @: / +: 前缀', () => {
    expect(isLabelView('@:办公室')).toBe(true);
    expect(isLabelView('+:投资')).toBe(true);
    expect(isLabelView('today')).toBe(false);
    expect(isLabelView(undefined)).toBe(false);
  });
});

describe('buildLabelMenu', () => {
  it('第一项是「不按标签筛选」，未筛选时打勾', () => {
    const items = buildLabelMenu(stats, 'all', dotFor, () => {});
    expect(items[0].label).toBe('不按标签筛选');
    expect(items[0].checked).toBe(true);
  });

  it('分类与标签分两组，组名带写法前缀', () => {
    const items = buildLabelMenu(stats, 'all', dotFor, () => {});
    const headers = items.filter((i) => i.type === 'header').map((i) => i.label);
    expect(headers).toEqual(['分类 @', '标签 +']);
  });

  it('只有 +标签 带圆点，@分类 不带（与侧栏同一口径）', () => {
    const items = buildLabelMenu(stats, 'all', dotFor, () => {});
    const ctx = items.find((i) => i.label === '办公室');
    const prj = items.find((i) => i.label === '投资');
    expect(ctx.mark).toBeUndefined();
    expect(prj.mark).toBeTruthy();
  });

  it('当前按某个标签筛时，那一项打勾', () => {
    const items = buildLabelMenu(stats, '+:投资', dotFor, () => {});
    expect(items.find((i) => i.label === '投资').checked).toBe(true);
    expect(items.find((i) => i.label === '办公室').checked).toBe(false);
    expect(items[0].checked).toBe(false);
  });

  it('点一项回调带出完整视图键', () => {
    const pick = vi.fn();
    const items = buildLabelMenu(stats, 'all', dotFor, pick);
    items.find((i) => i.label === '投资').onClick();
    expect(pick).toHaveBeenCalledWith('+:投资');
    items[0].onClick();
    expect(pick).toHaveBeenLastCalledWith('all');
  });

  it('没有分类也没有标签时给一条 disabled 的空态', () => {
    const items = buildLabelMenu({ contexts: [], projects: [] }, 'all', dotFor, () => {});
    const empty = items.find((i) => i.label === '还没有分类或标签');
    expect(empty).toBeTruthy();
    expect(empty.disabled).toBe(true);
  });
});
