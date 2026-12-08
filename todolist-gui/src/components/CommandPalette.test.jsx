// 命令面板的渲染契约（项目无 jsdom：静态标记 + 源码边界两条腿）。
//
// 纯函数那半在 lib/commandPalette.test.js；这里守「面板真的挂出来、键盘真的归它管」。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import CommandPalette from './CommandPalette.jsx';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'CommandPalette.jsx'), 'utf8');

describe('命令面板：挂载与关闭', () => {
  it('open=false 时什么都不渲染（不占 DOM，也不碰 document）', () => {
    expect(renderToStaticMarkup(<CommandPalette open={false} onClose={() => {}} />)).toBe('');
  });

  it('打开时挂到 body（createPortal），盖在内容之上', () => {
    expect(src).toContain('createPortal');
    expect(src).toContain('document.body');
    expect(src).toContain('className="cmd-overlay"');
    expect(src).toContain('role="dialog"');
  });

  it('点遮罩空白处才关闭，点面板内部不关', () => {
    expect(src).toContain('e.target === e.currentTarget');
  });
});

describe('命令面板：键盘归它管', () => {
  it('↑↓ / Enter / Esc 都在输入框上处理，并 stopPropagation 不漏给全局键', () => {
    expect(src).toContain("e.key === 'ArrowDown'");
    expect(src).toContain("e.key === 'ArrowUp'");
    expect(src).toContain("e.key === 'Enter'");
    expect(src).toContain("e.key === 'Escape'");
    expect(src).toContain('e.stopPropagation()');
  });

  it('先执行命令再关闭（命令里的聚焦要等面板卸载后生效）', () => {
    const run = src.slice(src.indexOf('const run = (item)'));
    expect(run.indexOf('item.run()')).toBeLessThan(run.indexOf('onClose()'));
  });

  it('关掉后焦点还给打开前的控件；执行过命令则不抢', () => {
    expect(src).toContain('prevFocusRef');
    expect(src).toContain('pickedRef.current');
  });

  it('任务命中复用列表搜索口径，不另造一套匹配', () => {
    expect(src).toContain('taskHits');
    expect(src).not.toContain('includes(q)');
  });
});

describe('命令面板：可访问性', () => {
  it('列表是 listbox，条目是 option 且报选中态', () => {
    expect(src).toContain('role="listbox"');
    expect(src).toContain('role="option"');
    expect(src).toContain('aria-selected');
  });

  it('没有匹配项时给空态，不留一块空白', () => {
    expect(src).toContain('cmd-empty');
  });
});
