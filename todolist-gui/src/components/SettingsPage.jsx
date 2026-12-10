// 独立设置页：本机偏好 + 数据动作 + 只读快捷键速查。
//
// 设计约定：
//  1. 设置不是"工作流的一部分"，所以它不是一个页签，而是一张独立页面
//     （从活动栏「设置」/ Ctrl+, 进入，Esc 或「返回」退出）。
//  2. 2026-11-19 起入口从应用菜单剥离：活动栏「应用菜单」旁单列一枚设置按钮；
//     页内用左侧分类导航，一档只展示该大类的设置内容。
//  3. 快捷键速查只读：列的是键盘操作，点不了，也不需要"保存"。
//     界面 / 数据与系统两类会写本机配置 —— 它们是偏好，不是数据，所以不进 todo.txt。
//  4. 「数据与系统」分类是页面里唯一带真动作的地方：保存状态读数 +
//     手动重载 / 切换目录 / 清理生成数据。主界面不再常驻这三颗按钮。
//  5. 2026-12-10 重组：分类按「作用对象」收成 界面 / 数据与系统 / 快捷键，
//     十节并成六节 —— 主题（明暗 + 皮肤）、阅读密度、列表与侧栏、数据、启动、快捷键速查。
//     分类名不再与节名重复（原来是 外观 / 外观主题、数据 / 数据），
//     「启动」也不再挂在「数据」名下。显示模式统一走侧栏「日历」入口；
//     窗口置顶统一走活动栏图钉，设置页不再重复。
import { Fragment, useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { PALETTE, colorHex, resolveColorId, useListStyle } from '../lib/listStyle.js';
import {
  CHILD_FONT_VARS,
  DENSITY_FIELDS,
  FONT_TIERS,
  FONT_VARS,
  LIST_ROW_PX,
  NAV_ROW_PX,
  ROW_GLYPH_GAP,
  ROW_TIERS,
  useReadingDensity,
} from '../lib/readingDensity.js';
import Icon from './Icon.jsx';
import { readAutostart, writeAutostart } from '../lib/autostart.js';
import { SKINS, SKIN_LABELS, useSkin } from '../lib/skin.js';
import {
  GROUP_DEFAULT_LABELS,
  GROUP_LABEL_MAX,
  cleanGroupLabel,
  useGroupLabels,
} from '../lib/sidebarGroups.js';
import { THEME_ICONS, THEME_LABELS, THEME_MODES } from '../lib/theme.js';

// 键帽：把 "Ctrl + 1 / 2 / 3" 拆成一枚枚可扫的键，分隔符留在中间。
// 纯函数，便于单测与复用；不改变原有字符串内容（速查表的断言仍成立）。
export function splitKeys(text) {
  return text.split(/(\s*[+/]\s*|\s+)/).filter(Boolean);
}

function Keycaps({ text }) {
  return splitKeys(text).map((part, i) =>
    /^\s*[+/]\s*$|^\s+$/.test(part) ? (
      <span className="keycap-sep" key={i}>{part}</span>
    ) : (
      <kbd className="keycap" key={i}>{part}</kbd>
    )
  );
}

// 快捷键清单：与各处的实现保持同一份口径（useHotkeys / App 全局键）。
const GROUPS = [
  {
    title: '全局',
    note: '在任意页签都可用。',
    rows: [
      ['Ctrl + K', '命令面板：搜任务 / 切视图 / 跑动作'],
      ['Ctrl + Shift + T', '全局：唤起窗口并聚焦快速添加'],
      ['Ctrl + 1 / 2', '切到列表 / 工具（工具不在主导航里）'],
      ['Ctrl + B', '折叠 / 展开侧栏（列表页）'],
      ['Ctrl + ,', '打开 / 关闭本设置页'],
      ['Esc', '关闭本设置页'],
    ],
  },
  {
    title: '列表页',
    note: '在输入框里打字时，字母快捷键自动让路，不会抢走你的输入。',
    rows: [
      ['N', '新建任务'],
      ['/', '聚焦搜索框'],
      ['↑ / ↓', '上下移动选中项'],
      ['Enter', '编辑选中任务'],
      ['E', '编辑当前选中任务'],
      ['双击标题', '行内编辑标题'],
      ['X', '选中 / 取消选中当前行'],
      ['Ctrl + A', '全选本屏任务'],
      ['Ctrl / Shift + 点击', '多选 / 区间多选'],
      ['Ctrl + Z', '撤销上一步操作'],
      ['Esc', '清空搜索 / 取消多选 / 取消选中 / 隐藏到托盘'],
    ],
  },
  {
    title: '日历',
    note: '焦点在日期格子上时生效；日详情里的任务行仍按「列表页」那组键操作。',
    rows: [
      ['← / →', '选中日期前后移一天'],
      ['↑ / ↓', '前后移一周（在日详情里改为上下移行）'],
      ['PageUp / PageDown', '上一月 / 下一月'],
      ['Home', '回到今天'],
      ['N / Enter', '在选中那天新建（预填 due:）'],
      ['空格', '选中当前日期'],
    ],
  },
];

// 设置分类：左侧导航与右侧面板共用的唯一顺序来源。
// 分类只负责收纳，具体字段仍按各节自己的组件渲染；不把设置值写进这里。
export const SETTINGS_CATEGORIES = [
  { id: 'interface', label: '界面', icon: 'palette' },
  { id: 'data', label: '数据与系统', icon: 'database' },
  { id: 'shortcuts', label: '快捷键', icon: 'keyboard' },
];

// 节内分组的小刻度：一节里住了两段性质不同的东西时（读数 / 操作、全局 / 列表页 / 日历），
// 用它把两段分开，而不必为每段各开一节。
function Subhead({ title, note }) {
  return (
    <div className="settings-subhead">
      <span className="settings-subhead-title">{title}</span>
      {note && <span className="settings-subhead-note">{note}</span>}
    </div>
  );
}

// 列表与侧栏：+项目 的颜色 + 侧栏两组分组名。
//
// **为什么列表颜色要显示"自动"**：没配过色的项目按名字稳定取色，那个色可能恰好是你想要的。
// 如果不给"回到自动"的出口，用户一旦点过就再也回不去"跟着名字走"，
// 而"显式配成灰色"和"没配过"必须是两种状态 —— 后者会随改名而变化。
function ListColorRows({ projects }) {
  const { colors, setColor } = useListStyle();

  if (!projects || projects.length === 0) {
    return (
      <div className="settings-row">
        <span className="settings-label">列表</span>
        <div className="settings-control">
          <span className="settings-range">
            还没有列表。给任务加上 <code>+项目名</code>，侧栏就会出现一个带色的列表。
          </span>
        </div>
      </div>
    );
  }

  return projects.map(({ name, count }) => {
    const current = resolveColorId(name, colors);
    const pinned = Boolean(colors[name]);
    return (
      <div className="settings-row settings-row-keys" key={name}>
        <span className="settings-label">
          {name}
          {count != null && <span className="settings-label-count">{count}</span>}
        </span>
        <div className="settings-control">
          <div className="swatches" role="group" aria-label={`${name} 的颜色`}>
            {PALETTE.map((p) => (
              <button
                key={p.id}
                type="button"
                className={'swatch' + (current === p.id ? ' is-on' : '')}
                style={{ background: colorHex(p.id) }}
                title={`${p.label}${pinned ? '' : '（当前为自动取色）'}`}
                aria-label={p.label}
                aria-pressed={current === p.id}
                onClick={() => setColor(name, p.id)}
              />
            ))}
            {pinned && (
              <button
                type="button"
                className="swatch-auto"
                onClick={() => setColor(name, null)}
                title="回到按名字自动取色"
              >
                自动
              </button>
            )}
          </div>
        </div>
      </div>
    );
  });
}

// 阅读密度：侧栏 / 列表的字号与行距。
//
// 交互上不做数值输入 —— 每档按钮自带样张（字号按该档真实字号画「A」，
// 行距按该档真实疏密画三线），点之前看到的就是点之后的；下方迷你登记簿
// 按当前组合实时渲染。档位与映射的单一真相源在 lib/readingDensity.js。
function DensityColumn({ scope, name, cfg, pick }) {
  return (
    <div className="density-col">
      <span className="density-col-name">{name}</span>
      {DENSITY_FIELDS.filter((f) => f.scope === scope).map((f) => {
        const tiers = f.kind === 'font' ? FONT_TIERS : ROW_TIERS;
        return (
          <div className="density-line" key={f.key}>
            <span className="density-line-label">{f.kind === 'font' ? '字号' : '行距'}</span>
            <div className="density-seg" role="group" aria-label={f.label}>
              {tiers.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={'density-opt' + (cfg[f.key] === t.id ? ' is-on' : '')}
                  aria-pressed={cfg[f.key] === t.id}
                  onClick={() => pick(f.key, t.id)}
                >
                  {f.kind === 'font' ? (
                    <span className={`density-a density-a-${t.id}`} aria-hidden="true">A</span>
                  ) : (
                    <span
                      className="density-rows"
                      style={{ gap: `${ROW_GLYPH_GAP[t.id]}px` }}
                      aria-hidden="true"
                    >
                      <i /><i /><i />
                    </span>
                  )}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// 迷你登记簿：左目录右列表，行高 / 字号全按当前档位真实渲染 ——
// 含子任务（小一档）与逾期行（唯一强色），换档时三处一起变。
function DensityPreview({ cfg }) {
  const navH = NAV_ROW_PX[cfg.navRows];
  const rowH = LIST_ROW_PX[cfg.listRows];
  const navFont = FONT_VARS[cfg.navFont];
  const listFont = FONT_VARS[cfg.listFont];
  const childFont = CHILD_FONT_VARS[cfg.listFont];
  return (
    <div className="density-preview" aria-label="阅读密度实时预览">
      <div className="dp-side">
        <span className="dp-nav is-on" style={{ height: `${navH}px`, fontSize: navFont }}>
          今天<span className="dp-count">3</span>
        </span>
        <span className="dp-nav" style={{ height: `${navH}px`, fontSize: navFont }}>
          全部<span className="dp-count">8</span>
        </span>
        <span className="dp-nav" style={{ height: `${navH}px`, fontSize: navFont }}>
          <i className="dp-dot" style={{ background: colorHex('green') }} />
          回测<span className="dp-count">2</span>
        </span>
      </div>
      <div className="dp-list">
        <span className="dp-row" style={{ height: `${rowH}px` }}>
          <i className="dp-check" />
          <span className="dp-title" style={{ fontSize: listFont }}>交周报</span>
          <span className="dp-date">11/09</span>
        </span>
        <span className="dp-row is-child" style={{ height: `${rowH}px` }}>
          <span className="dp-title" style={{ fontSize: childFont }}>整理数据附录</span>
        </span>
        <span className="dp-row is-overdue" style={{ height: `${rowH}px` }}>
          <i className="dp-check" />
          <span className="dp-title" style={{ fontSize: listFont }}>核对军信股份的周线信号</span>
          <span className="dp-date">11/12</span>
        </span>
      </div>
    </div>
  );
}

function DensitySection() {
  const { cfg, pick, reset, isDefault } = useReadingDensity();
  return (
    <section className="settings-group">
      <div className="settings-group-side">
        <h3 className="settings-group-title">阅读密度</h3>
        <p className="settings-group-note">
          侧栏与列表的字号、行距。本机偏好，不写进 todo.txt。
        </p>
      </div>
      <div className="settings-fields">
        <div className="density-grid">
          <DensityColumn scope="nav" name="侧栏" cfg={cfg} pick={pick} />
          <DensityColumn scope="list" name="列表" cfg={cfg} pick={pick} />
        </div>
        <DensityPreview cfg={cfg} />
        {!isDefault && (
          <div className="density-foot">
            <button type="button" className="density-reset" onClick={reset}>
              恢复默认
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

// 主题：明暗三档 + 三档皮肤（原版 / 素纸 / 夜航），两组正交、合成一节。
// 明暗与活动栏那枚轮换按钮读同一份 configStore；皮肤按钮上那三枚小样读 §1 的
// --sw-* 样张令牌：画的是「目标档长什么样」，不是当前生效色 ——
// 否则在夜航里看夜航的样张就只剩一片黑。
function ThemeSection({ themeMode = 'auto', onPickTheme }) {
  const [skin, pick] = useSkin();
  const current = THEME_MODES.includes(themeMode) ? themeMode : 'auto';
  return (
    <section className="settings-group">
      <div className="settings-group-side">
        <h3 className="settings-group-title">主题</h3>
        <p className="settings-group-note">
          明暗跟随系统或固定一档；皮肤换的是纸墨与主色。两组互不干扰，本机偏好，不写进 todo.txt。
        </p>
      </div>
      <div className="settings-fields">
        <div className="settings-row">
          <span className="settings-label">明暗</span>
          <div className="settings-control">
            <div className="mode-switch theme-switch" role="group" aria-label="明暗模式（本机偏好）">
              {THEME_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-theme-mode={m}
                  className={'mode-btn' + (current === m ? ' active' : '')}
                  aria-pressed={current === m}
                  onClick={() => onPickTheme && onPickTheme(m)}
                >
                  <Icon name={THEME_ICONS[m]} size={14} />
                  <span>{THEME_LABELS[m]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="settings-row">
          <span className="settings-label">皮肤</span>
          <div className="settings-control">
            <div className="skin-switch" role="group" aria-label="皮肤（本机偏好）">
              {SKINS.map((s) => (
                <button
                  key={s}
                  type="button"
                  data-skin={s}
                  className={'skin-btn' + (skin === s ? ' active' : '')}
                  aria-pressed={skin === s}
                  onClick={() => pick(s)}
                >
                  <span className="skin-sw" aria-hidden="true">
                    <i className="sw-bg" />
                    <i className="sw-surface" />
                    <i className="sw-accent" />
                  </span>
                  <span>{SKIN_LABELS[s]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// 侧栏分组：分类（@）/ 标签（+）在侧栏里的显示名。
// 只改标题，todo.txt 的 @ / + 写法与数据都不动；留空恢复默认。
function SidebarLabelRow({ kind, label, value, onRename }) {
  const [draft, setDraft] = useState(value);
  const skipBlurRef = useRef(false);

  return (
    <div className="settings-row">
      <span className="settings-label">{label}</span>
      <div className="settings-control">
        <input
          type="text"
          data-group-label={kind}
          value={draft}
          maxLength={GROUP_LABEL_MAX}
          placeholder={GROUP_DEFAULT_LABELS[kind]}
          aria-label={label}
          onChange={(e) => {
            // 边打边落盘：关设置页 / 切分类时 blur 不一定轮得到，不能把改动留成草稿。
            setDraft(e.target.value);
            onRename(kind, e.target.value);
          }}
          onBlur={() => {
            if (skipBlurRef.current) {
              skipBlurRef.current = false;
              return;
            }
            setDraft(cleanGroupLabel(draft, GROUP_DEFAULT_LABELS[kind]));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              skipBlurRef.current = true;
              setDraft(value);
              e.currentTarget.blur();
            }
          }}
        />
      </div>
    </div>
  );
}

function ListAndSidebarSection({ projects }) {
  const { labels, rename } = useGroupLabels();
  return (
    <section className="settings-group">
      <div className="settings-group-side">
        <h3 className="settings-group-title">列表与侧栏</h3>
        <p className="settings-group-note">
          每个 +项目 在侧栏显示为一个带色的列表，没挑过的按名字自动取色、同名永远同色；
          分组名只改侧栏里的显示名，todo.txt 里 @ / + 的写法不变，留空恢复默认。
        </p>
      </div>
      <div className="settings-fields">
        <Subhead title="列表颜色" />
        <ListColorRows projects={projects} />
        <Subhead title="侧栏分组名" />
        <SidebarLabelRow kind="contexts" label="分类组名" value={labels.contexts} onRename={rename} />
        <SidebarLabelRow kind="projects" label="标签组名" value={labels.projects} onRename={rename} />
      </div>
    </section>
  );
}

// 数据：保存状态 + 两个以前挂在底栏上的动作。
//
// 2026-11-14 底栏整行删掉后，主界面不再报「已保存 / 上次保存」，
// 但这件事不能凭空消失 —— 挪到这里，顺手把「手动重载 / 切换目录」也收进来。
// 页面因此不再是纯只读：快捷键三节仍然只读，数据这两颗按钮是真动作。
function formatBytes(n) {
  if (!Number.isFinite(n)) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function DataSection({ store }) {
  const refresh = store && store.refreshDataUsage;
  // 设置页打开时读一次运行态占用（打开前的工具动作可能新增了会话文件）。
  useEffect(() => {
    if (refresh) refresh();
  }, [refresh]);
  if (!store) return null;
  const savedAt = store.lastSavedAt ? dayjs(store.lastSavedAt).format('HH:mm:ss') : '—';
  const stateText = store.conflict
    ? '外部修改待处理'
    : store.saveStatus === 'unsaved'
      ? '未保存'
      : '已保存';
  const lines = (store.todoEntries || []).filter((e) => e.kind === 'task').length;
  const usage = store.dataUsage;
  const usageText = usage
    ? `备份 ${usage.backup_files} 个 · 会话 ${usage.session_files} 个 · 合计 ${formatBytes(usage.total_bytes)}`
    : '—';

  return (
    <section className="settings-group">
      <div className="settings-group-side">
        <h3 className="settings-group-title">数据</h3>
        <p className="settings-group-note">
          todo.txt / done.txt 在本机的读写。备份与会话收在 .worktodolist/：备份留 30 天、
          会话留 12 个月，启动时自动清理。
        </p>
      </div>
      <div className="settings-fields">
        <div className="settings-row">
          <span className="settings-label">保存状态</span>
          <div className="settings-control">
            <span className="settings-range">
              {stateText} · 上次 {savedAt} · {lines} 条任务
            </span>
          </div>
        </div>
        <div className="settings-row">
          <span className="settings-label">生成数据</span>
          <div className="settings-control">
            <span className="settings-range">{usageText}</span>
          </div>
        </div>
        <Subhead title="操作" />
        <div className="settings-actions">
          <button type="button" className="btn" onClick={() => store.manualReload()}>
            手动重载
          </button>
          <button type="button" className="btn" onClick={() => store.pickDirectory()}>
            切换目录
          </button>
          <button type="button" className="btn" onClick={() => store.maintain && store.maintain()}>
            清理生成数据
          </button>
        </div>
      </div>
    </section>
  );
}

// 开机启动：状态登记在操作系统里（Windows 注册表 / macOS LaunchAgent），所以读也走壳，
// 不在 configStore 另存一份 —— 两份状态迟早分叉。登记失败时开关保持原状，不假装切过去了。
function AutostartSection() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    readAutostart()
      .then((v) => { if (alive) setOn(v); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      setOn(await writeAutostart(!on));
    } catch {
      // 保持原状
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-group">
      <div className="settings-group-side">
        <h3 className="settings-group-title">启动</h3>
      </div>
      <div className="settings-fields">
        <div className="settings-row">
          <span className="settings-label">开机启动</span>
          <div className="settings-control">
            <button
              type="button"
              role="switch"
              aria-checked={on}
              aria-label="开机启动"
              className={'settings-toggle' + (on ? ' is-on' : '')}
              onClick={toggle}
              disabled={busy}
            >
              <span className="settings-toggle-knob" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

// 窗口置顶统一走活动栏图钉与托盘菜单：设置页不再重复一份开关，
// 避免同一个状态在三个地方各说各话。
export default function SettingsPage({ onClose, projects, store, themeMode = 'auto', onPickTheme }) {
  const firstCategory = SETTINGS_CATEGORIES[0].id;
  const [active, setActive] = useState(firstCategory);
  const paneRef = useRef(null);
  const tabRefs = useRef([]);

  // 分类切换后回到该分类顶部；否则从长分类切到短分类会停在旧滚动位置，像页面空了。
  useEffect(() => {
    if (paneRef.current) paneRef.current.scrollTop = 0;
  }, [active]);

  // 左侧分类是 tablist：↑↓ / ←→ / Home / End 在分类间移动，focus 跟着按下项走。
  const onNavKeyDown = (e, index) => {
    let next = null;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (index + 1) % SETTINGS_CATEGORIES.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      next = (index - 1 + SETTINGS_CATEGORIES.length) % SETTINGS_CATEGORIES.length;
    } else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SETTINGS_CATEGORIES.length - 1;
    if (next == null) return;
    e.preventDefault();
    const category = SETTINGS_CATEGORIES[next];
    setActive(category.id);
    requestAnimationFrame(() => {
      if (tabRefs.current[next]) tabRefs.current[next].focus();
    });
  };

  const is = (id) => active === id;
  const panel = (id) => ({
    id: `settings-panel-${id}`,
    role: 'tabpanel',
    'aria-labelledby': `settings-tab-${id}`,
    hidden: !is(id),
  });

  return (
    <div className="settings">
      <div className="settings-head">
        <button type="button" className="settings-back" onClick={onClose} title="返回（Esc）">
          <Icon name="chevron-left" size={16} />
          <span>返回</span>
        </button>
        <h2 className="settings-title">设置</h2>
      </div>

      <div className="settings-main">
        <aside className="settings-nav" aria-label="设置分类">
          <div className="settings-nav-list" role="tablist" aria-orientation="vertical">
            {SETTINGS_CATEGORIES.map((category, index) => (
              <button
                key={category.id}
                type="button"
                id={`settings-tab-${category.id}`}
                role="tab"
                aria-selected={is(category.id)}
                aria-controls={`settings-panel-${category.id}`}
                tabIndex={is(category.id) ? 0 : -1}
                className={'settings-nav-item' + (is(category.id) ? ' is-active' : '')}
                onClick={() => setActive(category.id)}
                onKeyDown={(e) => onNavKeyDown(e, index)}
                ref={(el) => { tabRefs.current[index] = el; }}
              >
                <Icon name={category.icon} size={16} className="settings-nav-icon" />
                <span className="settings-nav-label">{category.label}</span>
              </button>
            ))}
          </div>
        </aside>

        <div className="settings-pane" ref={paneRef}>
          <div className="settings-inner">
            <section className="settings-cat" data-category="interface" {...panel('interface')}>
              <ThemeSection themeMode={themeMode} onPickTheme={onPickTheme} />
              <DensitySection />
              <ListAndSidebarSection projects={projects} />
            </section>

            <section className="settings-cat" data-category="data" {...panel('data')}>
              <DataSection store={store} />
              <AutostartSection />
            </section>

            <section className="settings-cat" data-category="shortcuts" {...panel('shortcuts')}>
              <section className="settings-group">
                <div className="settings-group-side">
                  <h3 className="settings-group-title">快捷键速查</h3>
                  <p className="settings-group-note">
                    只读参考：列的是键盘操作，点不了，也不需要保存。
                  </p>
                </div>

                <div className="settings-fields">
                  {GROUPS.map((g) => (
                    <Fragment key={g.title}>
                      <Subhead title={g.title} note={g.note} />
                      {g.rows.map(([keys, desc]) => (
                        <div className="settings-row settings-row-keys" key={keys}>
                          <span className="settings-label"><Keycaps text={keys} /></span>
                          <div className="settings-control">
                            <span className="settings-range">{desc}</span>
                          </div>
                        </div>
                      ))}
                    </Fragment>
                  ))}
                </div>
              </section>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
