// 多选 hook 的源码边界（项目无 jsdom，hook 本身跑不起来；行为由 lib/selection.js 的纯函数单测守住）。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'useSelection.js'), 'utf8');

describe('useSelection', () => {
  it('三种手势走同一个入口，语义写在注释里', () => {
    expect(src).toContain("mode === 'toggle'");
    expect(src).toContain("mode === 'range'");
    expect(src).toContain('setIds([])');
  });

  it('区间选择记锚点，且不清掉已有选择（Shift 是加选，不是替换）', () => {
    expect(src).toContain('anchorRef');
    expect(src).toContain('mergeIds(cur, rangeIds(orderedIds, from, id))');
  });

  it('普通点击清空多选（普通点击是「只看这一条」）', () => {
    const gesture = src.slice(src.indexOf('const gesture'), src.indexOf('const selectAll'));
    expect(gesture).toContain('setIds([])');
  });

  it('集合可被 prune（运行时 id 每次解析现算，集合会过期）', () => {
    expect(src).toContain('pruneIds');
  });

  it('不落盘、不进 store：只碰 useState / useRef', () => {
    expect(src).not.toContain('configStore');
    expect(src).not.toContain('localStorage');
    expect(src).not.toContain('store.');
  });
});
