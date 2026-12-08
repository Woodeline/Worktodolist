import { describe, expect, it } from 'vitest';
import { allIds, mergeIds, pruneIds, rangeIds, toggleId } from './selection.js';

describe('toggleId', () => {
  it('不在集合里就加上，在就拿掉', () => {
    expect(toggleId([], 'a')).toEqual(['a']);
    expect(toggleId(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('不改原数组（React state 要靠引用变化）', () => {
    const cur = ['a'];
    toggleId(cur, 'b');
    expect(cur).toEqual(['a']);
  });

  it('脏输入不炸', () => {
    expect(toggleId(null, 'a')).toEqual(['a']);
  });
});

describe('rangeIds', () => {
  const order = ['a', 'b', 'c', 'd'];

  it('正向与反向取同一段（含两端）', () => {
    expect(rangeIds(order, 'a', 'c')).toEqual(['a', 'b', 'c']);
    expect(rangeIds(order, 'c', 'a')).toEqual(['a', 'b', 'c']);
  });

  it('同一个 id 只选它自己', () => {
    expect(rangeIds(order, 'b', 'b')).toEqual(['b']);
  });

  it('有一端不在顺序里 → 空（不选出错位区间）', () => {
    expect(rangeIds(order, 'a', 'zz')).toEqual([]);
    expect(rangeIds(order, null, 'a')).toEqual([]);
    expect(rangeIds(null, 'a', 'b')).toEqual([]);
  });
});

describe('mergeIds / pruneIds / allIds', () => {
  it('mergeIds 去重且保持「先原有后新增」', () => {
    expect(mergeIds(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('pruneIds 剔掉已不存在的 id', () => {
    expect(pruneIds(['a', 'b', 'c'], ['a', 'c'])).toEqual(['a', 'c']);
    expect(pruneIds(['a'], [])).toEqual([]);
  });

  it('pruneIds 没剔掉任何一条时返回原引用（不白渲染一次）', () => {
    const cur = ['a', 'b'];
    expect(pruneIds(cur, ['a', 'b', 'c'])).toBe(cur);
  });

  it('allIds 去重', () => {
    expect(allIds(['a', 'a', 'b'])).toEqual(['a', 'b']);
  });
});
