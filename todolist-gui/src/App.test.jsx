// 活动栏 Tabs 的渲染冒烟。
//
// 纯函数单测盯不到「设置按钮有没有真的摆到应用菜单旁边」「主题是不是只剩一枚轮换按钮」
// 「置顶态是不是实心图标」—— 这些写错界面不报错，只会悄悄退回旧样子。
// 项目无 jsdom，用 SSR 静态标记补最后一公里，不为此装 DOM 依赖。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { TABS, Tabs } from './App.jsx';
import { ContextMenuProvider } from './hooks/useContextMenu.jsx';

const noop = () => {};

function rail(props = {}) {
  return renderToStaticMarkup(
    <ContextMenuProvider>
      <Tabs
        tab="list"
        onChange={noop}
        store={{}}
        onOpenSettings={noop}
        alwaysOnTop={false}
        onToggleTop={noop}
        themeMode="auto"
        onCycleTheme={noop}
        {...props}
      />
    </ContextMenuProvider>
  );
}

// 按 <button 切段：每段含该按钮的完整开标签 + 内部 SVG + tip 文字。
const buttonChunk = (html, needle) =>
  html.split('<button').find((s) => s.includes(needle)) || '';
const themeChunk = (html) => buttonChunk(html, 'data-mode=');
const svgOf = (chunk) => (chunk.match(/<svg[\s\S]*?<\/svg>/) || [''])[0];

describe('活动栏：页签与设置入口', () => {
  it('两个页签仍在 .tabs-group，文字就是页签名', () => {
    const html = rail();
    expect(html).toContain('class="tabs-group"');
    expect((html.match(/role="tab"/g) || []).length).toBe(TABS.length);
    TABS.forEach(([, label]) => expect(html).toContain(`>${label}</span>`));
  });

  it('设置按钮紧邻应用菜单按钮，应用菜单仍在', () => {
    const html = rail();
    const menu = buttonChunk(html, 'aria-haspopup="menu"');
    const settings = buttonChunk(html, 'title="设置（Ctrl+,）"');
    expect(menu).toContain('>应用菜单</span>');
    expect(settings).toContain('aria-label="设置"');
    expect(settings).toContain('>设置</span>');
    expect(html.indexOf(settings)).toBeGreaterThan(html.indexOf(menu));
    expect(html.split('<button').filter((s) => s.includes('title="设置（Ctrl+,）"')).length).toBe(1);
  });
});

describe('活动栏：置顶靠实心图标表态', () => {
  it('非置顶是描边针、普通 tab；置顶是实心针，但都不套底色块', () => {
    const off = buttonChunk(rail({ alwaysOnTop: false }), 'title="窗口置顶（总在最前）"');
    expect(off).toContain('class="tab"');
    expect(off).not.toContain('is-solid');
    expect(off).not.toContain('is-pinned');
    expect(off).toContain('aria-pressed="false"');
    expect(svgOf(off)).toContain('fill="none"');

    const on = buttonChunk(rail({ alwaysOnTop: true }), 'title="取消窗口置顶"');
    expect(on).toContain('class="tab is-pinned"');
    expect(on).not.toContain('is-solid'); // 旧的黑/白底块，用户明确否掉了
    expect(on).toContain('aria-pressed="true"');
    expect(svgOf(on)).toContain('fill="currentColor"');
  });
});

describe('活动栏：主题只有一枚轮换按钮', () => {
  it('只有一枚按钮，不是三枚', () => {
    const html = rail();
    expect((html.match(/data-mode=/g) || []).length).toBe(1);
  });

  it('按钮图标随当前档变：自动=显示器 / 深色=太阳 / 浅色=月亮', () => {
    const auto = svgOf(themeChunk(rail({ themeMode: 'auto' })));
    expect(auto).toContain('<rect');     // 显示器
    expect(auto).toContain('<path');     // 支架

    const dark = svgOf(themeChunk(rail({ themeMode: 'dark' })));
    expect(dark).toContain('<circle');   // 太阳（圆 + 光芒）

    const light = svgOf(themeChunk(rail({ themeMode: 'light' })));
    expect(light).not.toContain('<circle'); // 月亮：一个闭合路径
    expect(light).toContain('<path');

    expect(new Set([auto, dark, light]).size).toBe(3);
  });

  it('data-mode 与 tip 都读当前档，且不套实心底（不是开关按钮）', () => {
    const html = rail({ themeMode: 'dark' });
    const c = themeChunk(html);
    expect(c).toContain('data-mode="dark"');
    expect(c).toContain('主题 · 深色');
    expect(c).toContain('>深色</span>');
    expect(c).not.toContain('is-solid');
    expect(c).not.toContain('aria-pressed');
  });

  it('点按接的是轮换动作，不是三档各自的落档', () => {
    const src = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'App.jsx'), 'utf8'
    );
    expect(src).toContain('onCycleTheme={cycleThemeMode}');
    expect(src).toContain('onClick={onCycleTheme}');
  });
});

// 折叠态必须一份状态三处共用：主列表渲染、↑↓ 导航、顶栏「共 N 项」。
// 曾经 MainList 自己 useState、App 用 displayOrder 另算一套，收起父项后
// 键盘会选中一个 DOM 里不存在的行，计数也虚高。
describe('列表折叠的数据流', () => {
  const src = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'App.jsx'), 'utf8'
  );

  it('状态在 App、下发给 MainList，导航与渲染用同一个 filterCollapsed', () => {
    expect(src).toContain('useRowCollapse()');
    expect(src).toContain('collapsed={collapsed}');
    expect(src).toContain('toggleExpand={toggleExpand}');
    // ↑↓ 的走序与主列表同源：nestChildren → filterCollapsed，视图无关。
    expect(src).toContain('filterCollapsed(nestChildren(visible, nestingForNav), nestingForNav, collapsed)');
    expect(src).toContain('filterCollapsed(nested, nesting, collapsed)');
    // 「今天」自 2026-11-16 起也有层级：displayOrder 之后同样要滤掉被收起的子行，
    // 否则 ↑↓ 会走进一条看不见的行。
    expect(src).toContain('filterCollapsed(ordered, nestingForNav, collapsed)');
    expect(src).not.toContain('notCollapsed');
  });
});

// 2026-12-08：工具墙收纳 —— 主导航只留待办主视图，工具是活动栏里的一枚单列入口。
describe('活动栏：工具收纳', () => {
  it('主导航只剩「列表」一个页签', () => {
    expect(TABS).toEqual([['list', '列表']]);
    const html = rail();
    expect((html.match(/role="tab"/g) || []).length).toBe(1);
  });

  it('工具是活动栏单列入口，不在 .tabs-group 里', () => {
    const html = rail({ onOpenTools: noop });
    expect(html).toContain('class="tab rail-tools"');
    expect(html).toContain('title="工具（Ctrl+2）"');
    const group = html.slice(html.indexOf('tabs-group'), html.indexOf('rail-sep'));
    expect(group).not.toContain('工具');
  });

  it('没接工具入口时不渲染那枚按钮（静态舞台不摆死按钮）', () => {
    expect(rail()).not.toContain('rail-tools');
  });
});

// 2026-12-09：侧栏形态接线（图标栏 / 文字侧栏 / 窄窗自动收起）。
// 项目无 jsdom，App 整体渲染不起来，这里守源码边界 —— 形态判断错一行，
// 界面不会报错，只会「记住了但没记住」或「窄窗里展开把主区挤没」。
describe('侧栏形态接线（2026-12-09）', () => {
  const src = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'App.jsx'), 'utf8'
  );

  it('初始形态读本机偏好，切换时落盘', () => {
    expect(src).toContain('useState(loadSidebarCollapsed)');
    expect(src).toContain('saveSidebarCollapsed(next)');
  });

  it('窄窗强制收起：有效形态 = 窄窗 || 偏好', () => {
    expect(src).toContain('const sidebarRail = narrowWindow || sidebarCollapsed;');
    expect(src).toContain('useNarrowWindow()');
  });

  it('窄窗里开关与 Ctrl+B 不改变形态', () => {
    const toggle = src.slice(src.indexOf('const toggleSidebar'), src.indexOf('// 页签切换过渡'));
    expect(toggle).toContain('if (narrowWindow) return;');
    expect(src).toContain('toggleSidebar();');
  });

  it('页眉开关 / Sidebar / 拖拽边界读的是同一份有效形态', () => {
    expect(src).toContain('sidebarCollapsed={sidebarRail}');
    expect(src).toContain('onToggleSidebar={toggleSidebar}');
    expect(src).toContain('collapsed={sidebarRail}');
    expect(src).toContain('onExpand={toggleSidebar}');
    expect(src).toContain('{!sidebarRail && (');
  });
});

// 2026-12-09：rail 自定义 —— 活动栏按偏好隐藏按钮，末尾一枚永不隐藏的「⋯」。
describe('活动栏：rail 自定义', () => {
  const railHtml = (props = {}) => rail({ onOpenTools: noop, onOpenCustomize: noop, ...props });

  it('默认全显示：应用菜单 / 设置 / 工具 / 置顶 / 主题都在', () => {
    const html = railHtml();
    expect(html).toContain('>应用菜单</span>');
    expect(html).toContain('aria-label="设置"');
    expect(html).toContain('aria-label="工具"');
    expect(html).toContain('>窗口置顶</span>');
    expect(html).toContain('aria-label="主题：');
  });

  it('被隐藏的按钮整枚不渲染（不是变淡）', () => {
    const html = railHtml({ hiddenItems: ['tools', 'theme'] });
    expect(html).not.toContain('aria-label="工具"');
    expect(html).not.toContain('aria-label="主题：');
    expect(html).toContain('aria-label="设置"');
  });

  it('「⋯」入口永不可隐藏（它是找回被藏按钮的唯一入口）', () => {
    const html = railHtml({
      hiddenItems: ['appmenu', 'settings', 'tools', 'pintop', 'theme'],
    });
    expect(html).toContain('class="tab rail-more"');
    expect(html).toContain('aria-label="自定义侧栏按钮"');
  });

  it('没接自定义入口时不渲染「⋯」（静态舞台不摆死按钮）', () => {
    expect(rail()).not.toContain('rail-more');
  });
});
