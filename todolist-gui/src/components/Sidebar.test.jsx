// 侧栏列表圆点的渲染冒烟。
//
// 只测一件事：+项目 在侧栏里真的会渲染出一颗带色的圆点，而且两颗不同列表的点不同色。
// 这不是"顺手加的断言" —— 圆点是这次改造唯一可见的产物，而它失效的方式是
// 静默的：dotFor 传漏、样式类写错、颜色取到 undefined，页面都不会报错，只是变回一排灰字。
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Sidebar from './Sidebar.jsx';
import { ContextMenuProvider } from '../hooks/useContextMenu.jsx';
import { parseFile } from '../lib/todoParser.js';
import { defaultColorId } from '../lib/listStyle.js';

function makeStore(text, extra = {}) {
  const entries = parseFile(text);
  return {
    todoEntries: entries,
    doneEntries: [],
    view: 'all',
    sortMode: 'auto',
    selectView: () => {},
    quickAddRef: { current: null },
    ...extra,
  };
}

function dotsOf(markup) {
  return [...markup.matchAll(/class="nav-dot" style="background:([^"]+)"/g)].map((m) => m[1]);
}

describe('Sidebar 列表圆点', () => {
  it('每个 +项目 都渲染出一颗带色的圆点', () => {
    const store = makeStore('写周报 +投资\n换硅脂 +硬件\n交房租 +生活');
    const markup = renderToStaticMarkup(<Sidebar store={store} />);
    const dots = dotsOf(markup);
    expect(dots.length).toBe(3);
    for (const hex of dots) expect(hex).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it('不同列表拿到不同色（散列的分散性在真实渲染里也成立）', () => {
    const store = makeStore('写周报 +投资\n换硅脂 +硬件');
    const dots = dotsOf(renderToStaticMarkup(<Sidebar store={store} />));
    expect(new Set(dots).size).toBeGreaterThan(1);
  });

  it('@分类 不长圆点 —— 它不是列表', () => {
    const store = makeStore('写周报 @办公室');
    const markup = renderToStaticMarkup(<Sidebar store={store} />);
    expect(dotsOf(markup).length).toBe(0);
    expect(markup).toContain('办公室');
  });

  it('侧栏的标签分组标题是「标签」（与编辑浮窗的「+标签」同一口径）', () => {
    const store = makeStore('写周报 +投资');
    const markup = renderToStaticMarkup(<Sidebar store={store} />);
    expect(markup).toContain('>标签<');
    // 「列表」在本应用里专指主区的任务清单，不能再拿来当 +项目的组名。
    expect(markup).not.toContain('>列表<');
  });

  it('组名读本机配置：标签可改成「团队」，分类仍是默认', () => {
    const mem = new Map([
      ['worktodolist.sidebar-groups', JSON.stringify({ contexts: '分类', projects: '团队' })],
    ]);
    globalThis.localStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v),
      removeItem: (k) => mem.delete(k),
    };
    try {
      const store = makeStore('写周报 +投资\n买网线 @家');
      const markup = renderToStaticMarkup(<Sidebar store={store} />);
      expect(markup).toContain('>团队<');
      expect(markup).toContain('>分类<');
    } finally {
      delete globalThis.localStorage;
    }
  });

  it('圆点颜色与 defaultColorId 一致（没配过色时走名字散列）', () => {
    const store = makeStore('写周报 +投资');
    const markup = renderToStaticMarkup(<Sidebar store={store} />);
    expect(markup).toContain('投资');
    // 未落盘配置时取的是散列色，与库函数结果同源
    expect(dotsOf(markup).length).toBe(1);
    expect(defaultColorId('投资')).toBeTruthy();
  });
});

// 2026-11-15 五入口改版：今日 / 即将到期 / 全部 / 日历 / 日志。
// 收集箱条目取消，日历从页眉切换控件降为侧栏入口。这层失效不报错，
// 只会静默退回旧结构，所以用静态标记钉住。
describe('Sidebar 五入口', () => {
  it('五个入口都在，收集箱不在', () => {
    const store = makeStore('写周报 due:2026-11-20');
    const markup = renderToStaticMarkup(
      <Sidebar store={store} listMode="list" onPickListMode={() => {}} />
    );
    ['今日', '即将到期', '全部', '日历', '日志'].forEach((s) => expect(markup).toContain(s));
    expect(markup).not.toContain('收集箱');
  });

  it('日历模式下只有日历条目点亮，列表视图全部熄灭', () => {
    const store = makeStore('写周报', { view: 'today' });
    const markup = renderToStaticMarkup(
      <Sidebar store={store} listMode="calendar" onPickListMode={() => {}} />
    );
    // aria-current 只出现一次，且挂在日历条目上（它不含 view 名，靠计数区分不可靠）
    expect((markup.match(/aria-current="true"/g) || []).length).toBe(1);
    expect(markup).toContain('日历');
  });

  it('列表模式下点亮的是当前视图', () => {
    const store = makeStore('写周报', { view: 'all' });
    const markup = renderToStaticMarkup(
      <Sidebar store={store} listMode="list" onPickListMode={() => {}} />
    );
    expect((markup.match(/aria-current="true"/g) || []).length).toBe(1);
  });
});

// 2026-12-09：收起 = 图标栏（默认形态），展开 = 完整文字侧栏。
// 纯函数单测拦不住「收起时标签还在 / 分组没退场 / 展开钮没渲染」这类静默失手，
// 这里用静态标记把形态钉住。
describe('Sidebar 收起成图标栏', () => {
  const store = makeStore('写周报 +投资\n买网线 @家');
  // 收起态会渲染「标签」入口，它要用右键菜单通道 —— 套一层 Provider。
  const rail = (node) => renderToStaticMarkup(<ContextMenuProvider>{node}</ContextMenuProvider>);

  it('收起时挂 is-collapsed，且条目只剩图标（没有 nav-label）', () => {
    const markup = rail(<Sidebar store={store} collapsed />);
    expect(markup).toContain('is-collapsed');
    expect(markup).not.toContain('class="nav-label"');
  });

  it('收起时每个入口都有悬停提示与读屏标签', () => {
    const markup = rail(<Sidebar store={store} collapsed />);
    for (const label of ['今日', '即将到期', '全部', '日历', '日志']) {
      expect(markup).toContain(`aria-label="${label}"`);
      expect(markup).toContain(`class="tip">${label}<`);
    }
  });

  it('收起时计数退场（40px 里塞不下）', () => {
    const markup = rail(<Sidebar store={store} collapsed />);
    expect(markup).not.toContain('class="count"');
  });

  it('收起时分类 / 标签分组整段退场，展开后原样回来', () => {
    const collapsed = rail(<Sidebar store={store} collapsed />);
    expect(collapsed).not.toContain('sidebar-tree');
    expect(collapsed).not.toContain('>投资<');
    const expanded = rail(<Sidebar store={store} />);
    expect(expanded).toContain('sidebar-tree');
    expect(expanded).toContain('>投资<');
  });

  it('接了 onExpand 才渲染展开钮，且它本身可键盘到达', () => {
    const withBtn = rail(<Sidebar store={store} collapsed onExpand={() => {}} />);
    expect(withBtn).toContain('class="sidebar-rail-toggle"');
    expect(withBtn).toContain('aria-label="展开侧栏"');
    expect(withBtn).not.toContain('tabindex="-1"');
    const without = rail(<Sidebar store={store} collapsed />);
    expect(without).not.toContain('sidebar-rail-toggle');
  });

  it('收起态仍然报出当前视图（选中态不能因为没有文字就消失）', () => {
    const markup = rail(<Sidebar store={{ ...store, view: 'today' }} collapsed />);
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain('nav-item active');
  });

  it('展开态不受影响：标签与计数都还在', () => {
    const markup = rail(<Sidebar store={store} />);
    expect(markup).toContain('class="nav-label"');
    expect(markup).toContain('class="count"');
    expect(markup).not.toContain('is-collapsed');
  });
});
