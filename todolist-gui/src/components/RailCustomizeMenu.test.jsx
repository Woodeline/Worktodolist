// rail 自定义菜单的渲染契约（无 jsdom：静态标记 + 源码边界）。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import RailCustomizeMenu from './RailCustomizeMenu.jsx';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'RailCustomizeMenu.jsx'), 'utf8');

describe('rail 自定义菜单：挂载', () => {
  it('open=false 时什么都不渲染', () => {
    expect(renderToStaticMarkup(<RailCustomizeMenu open={false} onClose={() => {}} />)).toBe('');
  });

  it('打开时挂 body，是 menu 不是 dialog（不拦着做事）', () => {
    expect(src).toContain('createPortal');
    expect(src).toContain('document.body');
    expect(src).toContain('role="menu"');
    expect(src).not.toContain('aria-modal');
  });
});

describe('rail 自定义菜单：行与图钉', () => {
  it('每行是 menuitemcheckbox，checked = 仍显示在 rail 上', () => {
    expect(src).toContain('role="menuitemcheckbox"');
    expect(src).toContain('aria-checked={!hiddenRow}');
  });

  it('点一行只翻转这一项，菜单不关（要连着调好几项）', () => {
    expect(src).toContain('onToggle(row.id)');
    expect(src).not.toContain('onClose();\n    },');
  });

  it('图钉实心 = 显示、描边 = 已隐藏，并给行挂 is-off', () => {
    expect(src).toContain("fill={hiddenRow ? 'none' : 'currentColor'}");
    expect(src).toContain("hiddenRow ? ' is-off' : ''");
  });

  it('清单按组渲染，组名来自 RAIL_GROUPS', () => {
    expect(src).toContain('RAIL_GROUPS.map');
    expect(src).toContain('rail-menu-group-name');
  });
});

describe('rail 自定义菜单：键盘', () => {
  it('↑↓ 移动 · Enter / 空格 翻转 · Esc 关闭，且不漏给全局键', () => {
    expect(src).toContain("e.key === 'ArrowDown'");
    expect(src).toContain("e.key === 'ArrowUp'");
    expect(src).toContain("e.key === 'Enter' || e.key === ' '");
    expect(src).toContain("e.key === 'Escape'");
    expect(src).toContain('e.stopPropagation()');
  });

  it('关掉后焦点还给「⋯」', () => {
    expect(src).toContain('prevFocusRef');
  });

  it('点遮罩空白处关闭', () => {
    expect(src).toContain('e.target === e.currentTarget');
  });
});
