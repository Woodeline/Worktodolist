// 窄窗探测（无 jsdom：isNarrowWindow 用假 window 实测，hook 本体守源码边界）。
import { describe, expect, it, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NARROW_QUERY, isNarrowWindow } from './useNarrowWindow.js';

const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'useNarrowWindow.js'), 'utf8');

afterEach(() => {
  delete globalThis.window;
});

describe('isNarrowWindow', () => {
  it('断点与 CSS 的 @media (max-width: 768px) 同一个数', () => {
    expect(NARROW_QUERY).toBe('(max-width: 768px)');
    const css = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '../index.css'),
      'utf8'
    );
    expect(css).toContain('@media (max-width: 768px)');
  });

  it('读 matchMedia 的结果', () => {
    globalThis.window = { matchMedia: (q) => ({ matches: q === NARROW_QUERY }) };
    expect(isNarrowWindow()).toBe(true);
    globalThis.window = { matchMedia: () => ({ matches: false }) };
    expect(isNarrowWindow()).toBe(false);
  });

  it('没有 window / matchMedia 时恒为 false（SSR 与单测都不炸）', () => {
    expect(isNarrowWindow()).toBe(false);
    globalThis.window = {};
    expect(isNarrowWindow()).toBe(false);
  });
});

describe('useNarrowWindow：跟随窗口变化', () => {
  it('监听只建立一次，且两套 API 都接（老 Safari 只有 addListener）', () => {
    expect(src).toContain('addEventListener');
    expect(src).toContain('addListener');
    expect(src).toContain('}, []);');
  });

  it('卸载时摘掉监听', () => {
    expect(src).toContain('removeEventListener');
    expect(src).toContain('removeListener');
  });

  it('hook 体内没有提前 return 之后调 Hook 的写法', () => {
    // 提前 return 只出现在 useEffect 的回调里（拿不到 matchMedia 时直接收工）。
    const body = src.slice(src.indexOf('export default function'));
    const earlyReturn = body.indexOf('return undefined;');
    const afterReturn = body.slice(earlyReturn);
    expect(afterReturn).not.toMatch(/\buse(State|Effect|Memo|Ref|Callback)\(/);
  });
});
