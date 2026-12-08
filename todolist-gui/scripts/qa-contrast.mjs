#!/usr/bin/env node
/**
 * 对比度实测 —— 直接解析 index.css 里的令牌，按 WCAG 2.1 计算真实对比度。
 *
 * 为什么要有这个脚本：对比度必须"实测而非目测"。改了令牌值以后，
 * 靠肉眼看截图很容易放过 4.2:1 这种"感觉还行"但其实不合格的搭配。
 *
 * 阈值（WCAG 2.1）：
 *   正文 / 小字   ≥ 4.5:1   (AA)
 *   大字(≥18.66px粗体 或 ≥24px) ≥ 3:1
 *   界面控件与图形边界 ≥ 3:1
 *
 * 用法：node scripts/qa-contrast.mjs
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTokenSets } from './qa-token-sets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cssPath = path.resolve(here, '..', 'src', 'index.css');
const css = readFileSync(cssPath, 'utf8');

// 每一档皮肤 × 明暗都是一个独立投影：原版 / 素纸 / 夜航 × 浅色 / 深色。
// 过去只测基线两套，皮肤把 --text / --control-line 改淡了也全绿（R-16）。
const { sets, issues } = buildTokenSets(css);
if (issues.length) {
  console.error('[contrast] 令牌层结构不完整，先修下面这些再谈对比度：');
  for (const issue of issues) console.error('  · ' + issue);
  process.exit(1);
}
if (sets.length < 2) {
  console.error('[contrast] 没有解析出任何「皮肤 × 明暗」投影，令牌层可能整体换了写法。');
  process.exit(1);
}

// ---------- 颜色解析与 WCAG 计算 ----------
function toRgb(value) {
  const hex = value.trim();
  const m = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function channel(c) {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function luminance(rgb) {
  const [r, g, b] = rgb.map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(fg, bg) {
  const a = luminance(fg);
  const b = luminance(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

// ---------- 需要校验的真实搭配（fg 令牌, bg 令牌, 阈值, 说明） ----------
const PAIRS = [
  ['text', 'surface', 4.5, '正文 / 卡片'],
  ['text', 'bg', 4.5, '正文 / 页面底'],
  ['text-2', 'surface', 4.5, '次级正文 / 卡片'],
  ['text-2', 'bg', 4.5, '次级正文 / 页面底'],
  ['text-2', 'surface-2', 4.5, '次级正文 / 次级填充'],
  ['text', 'surface-2', 4.5, 'chip 文字 / 次级填充'],
  ['muted', 'surface', 4.5, '弱化文字 / 卡片'],
  ['muted', 'bg', 4.5, '弱化文字 / 页面底'],
  ['muted', 'surface-2', 4.5, '弱化文字 / 次级填充'],
  ['accent', 'surface', 4.5, '强调文字 / 卡片'],
  ['accent', 'bg', 4.5, '强调文字 / 页面底'],
  ['accent', 'accent-soft', 4.5, '强调文字 / 强调浅底'],
  ['accent-fg', 'accent', 4.5, '主按钮文字 / 主按钮底'],
  ['danger', 'surface', 4.5, '危险文字 / 卡片'],
  ['danger', 'danger-soft', 4.5, '危险文字 / 危险浅底'],
  // 实心危险按钮（编辑浮窗「确认删除」）：字压在实色 --danger 上。
  ['danger-fg', 'danger', 4.5, '确认删除字 / 实心危险底'],
  ['warn', 'warn-soft', 4.5, '警告文字 / 警告浅底'],
  ['warn', 'surface', 4.5, '警告文字 / 卡片'],
  // 优先级感叹号是承载信息的图形对象（不是正文），按 WCAG 1.4.11 ≥3:1
  ['prio-flag', 'surface', 3, '优先级感叹号 / 卡片'],
  ['prio-flag', 'bg', 3, '优先级感叹号 / 页面底'],
  // 旗标三色（2026-11-15，取代感叹号枚数）：旗的颜色就是档位，
  // 它承载「高 / 中 / 低」这条信息，所以按图形对象 3:1 校验（不是装饰）。
  ['flag-high', 'surface', 3, '旗标·高（红）/ 卡片'],
  ['flag-mid', 'surface', 3, '旗标·中（橙）/ 卡片'],
  ['flag-low', 'surface', 3, '旗标·低（蓝）/ 卡片'],
  // 编辑浮窗优先级选中态（2026-11-17）：字 / 淡底按正文 4.5，边框 / 淡底按图形 3。
  // 中档实色在白底上只有 3.8，所以文字另取 --flag-mid-ink（同色相压深一档）。
  ['flag-high', 'flag-high-soft', 4.5, '优先级选中·高字 / 淡底'],
  ['flag-mid-ink', 'flag-mid-soft', 4.5, '优先级选中·中字 / 淡底'],
  ['flag-low', 'flag-low-soft', 4.5, '优先级选中·低字 / 淡底'],
  ['flag-high', 'flag-high-soft', 3, '优先级选中·高边框 / 淡底'],
  ['flag-mid', 'flag-mid-soft', 3, '优先级选中·中边框 / 淡底'],
  ['flag-low', 'flag-low-soft', 3, '优先级选中·低边框 / 淡底'],
  ['ok', 'ok-soft', 4.5, '成功文字 / 成功浅底'],
  ['ok', 'surface', 4.5, '成功文字 / 卡片'],
  ['mark-fg', 'mark-bg', 4.5, '搜索高亮文字 / 高亮底'],
  // 界面控件边界：WCAG 1.4.11 要求 ≥3:1（复选框/输入框/按钮的"存在"靠它表达）
  ['control-line', 'surface', 3, '控件描边 / 卡片'],
  ['control-line', 'bg', 3, '控件描边 / 页面底'],
  // 凹槽底（2026-11-17 二改）：编辑浮窗的输入框 / 下拉 / 日期按钮 / 分段控件
  // 不再是纸面本身，而是纸面上挖下去的一格。控件边界仍靠 --control-line 表达，
  // 所以「描边 vs 凹槽底」必须自己过 3:1；值 / 弱化读数压在凹槽底上要过 4.5。
  ['control-line', 'field-bg', 3, '控件描边 / 凹槽底'],
  ['text', 'field-bg', 4.5, '输入值 / 凹槽底'],
  ['text-2', 'field-bg', 4.5, '次级值 / 凹槽底'],
  ['muted', 'field-bg', 4.5, '占位与空态读数 / 凹槽底'],
  ['accent', 'surface', 3, '焦点环 / 卡片'],
  // Windows 自绘窗控：关闭图标是承载"关闭"语义的图形，按界面控件 ≥3:1
  ['win-close-fg', 'win-close-bg', 3, '关闭图标 / 悬停红底'],
  ['win-close-fg', 'win-close-bg-active', 3, '关闭图标 / 按下红底'],
  // 图表（RTI 工具）：画布底 = --surface，全部在画布里画，不继承 CSS 颜色
  // 文字类（刻度 / 轴标题 / 标注）按正文阈值；线条与数据点按图形对象阈值 ≥3:1
  ['chart-axis', 'surface', 4.5, '图表刻度文字 / 画布'],
  ['chart-thr-ink', 'surface', 4.5, '阈值线标注 / 画布'],
  ['chart-warn', 'surface', 4.5, '外推点标注 / 画布'],
  ['chart-frame', 'surface', 3, '坐标轴 / 画布'],
  ['chart-thr', 'surface', 3, '阈值线 / 画布'],
  ['chart-1', 'surface', 3, '系列 1 / 画布'],
  ['chart-2', 'surface', 3, '系列 2 / 画布'],
  ['chart-3', 'surface', 3, '系列 3 / 画布'],
  ['chart-4', 'surface', 3, '系列 4 / 画布'],
  ['chart-5', 'surface', 3, '系列 5 / 画布'],
  ['chart-6', 'surface', 3, '系列 6 / 画布'],
  ['chart-7', 'surface', 3, '系列 7 / 画布'],
  ['chart-8', 'surface', 3, '系列 8 / 画布'],
  // 日历视图（2026-11-10 补齐）：格子底与 chip 底不是普通的 surface，
  // 选中框 / 跨月格 / 今天格这些新搭配得单独锁，不能只靠通用组间接覆盖。
  ['text', 'accent-soft', 4.5, '今天格日期 / 强调浅底'],
  ['text-2', 'surface-3', 4.5, '日历 chip 文字 / 跨月格底'],
  ['muted', 'surface-3', 4.5, '跨月格日期 / 跨月格底（刚过线，最容易被压淡）'],
  ['accent', 'surface-2', 3, '选中格内框 / 次级填充（图形边界）'],
  // 优先级四档字阶徽章（2026-11-10）：高档是唯一「反白」的搭配，明暗两套
  // 底色与前景都反过来，必须各自过 4.5；中档描边落在日历 chip 的 surface-2 上。
  ['prio-strong-fg', 'prio-strong-bg', 4.5, '高优先级反白字 / 实心徽章底'],
  ['prio-strong-bg', 'surface', 3, '高优先级实心徽章 / 卡片（图形边界）'],
  ['control-line', 'surface-2', 3, '中优先级徽章描边 / 日历 chip 底'],
  // 日历 chip 底色（2026-11-16 十五改）：格子里只剩标题，档位改由整块底色表达，
  // 所以四个「字 / 底」组合都按正文口径 ≥4.5 锁住。
  ['chip-high-fg', 'chip-high-bg', 4.5, 'chip·高（红）文字 / 底色'],
  ['chip-mid-fg', 'chip-mid-bg', 4.5, 'chip·中（橙）文字 / 底色'],
  ['chip-low-fg', 'chip-low-bg', 4.5, 'chip·低（蓝）文字 / 底色'],
  ['chip-none-fg', 'chip-none-bg', 4.5, 'chip·无（灰）文字 / 底色'],
  // 「无」档的灰必须与日期格底色分得开 —— 这是用户点名的周末格混色问题。
  // 相邻色块的区分度看的是明度差，不看 4.5 那种正文比值，所以下限取 1.12。
  ['chip-none-bg', 'surface', 1.12, 'chip·无 底色 / 普通格底（块与格必须两层）'],
  ['chip-none-bg', 'surface-2', 1.12, 'chip·无 底色 / 周末格底（混色问题）'],
  // 番茄钟舞台（2026-11-26）：工具自有暖粉纸面 + 红色主按钮。
  // 这组令牌不随皮肤换（与 --chart-* 同一先例），但仍要逐套跑 —— 皮肤换的是
  // 压在上面的 --text / --muted / --text-2。
  ['text', 'pomo-card', 4.5, '番茄钟读数 / 舞台'],
  ['muted', 'pomo-card', 4.5, '番茄钟轮次 / 舞台'],
  ['text-2', 'pomo-ring-track', 4.5, '番茄钟未选标签 / 胶囊轨道'],
  ['text', 'pomo-active', 4.5, '番茄钟选中标签 / 选中底'],
  ['pomo-start', 'pomo-card', 3, '番茄钟主按钮 / 舞台（图形边界）'],
  ['pomo-start-fg', 'pomo-start', 3, '番茄钟主按钮图标 / 实心红'],
  ['text-2', 'pomo-foot', 3, '番茄钟重置 / 跳过图标 / 底栏'],
  // 计算器（2026-11-29）：错误读数压在凹槽显示的次级填充上
  ['danger', 'surface-2', 4.5, '计算器错误读数 / 显示底'],
];

// 装饰性发丝线：只划区域、不承担"控件是否存在"的信息，WCAG 无硬性要求。
// 仍然打印数值，避免改令牌时把它压成完全不可见。
const REFERENCE = [
  ['border', 'surface', '发丝线 / 卡片'],
  ['border', 'bg', '发丝线 / 页面底'],
  ['border-strong', 'surface', '次级发丝线 / 卡片'],
  ['border-strong', 'bg', '次级发丝线 / 页面底'],
  ['chart-grid', 'surface', '图表网格线 / 画布（纯装饰，须远弱于数据）'],
  // 逾期 chip 的描边是装饰：逾期语义由 danger 文字 + danger-soft 底共同承担，
  // 不靠这条线表达，所以按 WCAG 不要求 3:1，但仍打印数值防止它被改成全透明。
  ['danger-line', 'surface', '逾期 chip 描边 / 卡片'],
  ['danger-line', 'bg', '逾期 chip 描边 / 页面底'],
  // 「无」档虚线空框：它表达的是「没填」，是装饰性占位而非承载等级的图形，
  // 信息由「空」本身 + aria-hidden 承担，所以只留参考值防止被改成全透明。
  ['prio-empty-line', 'surface', '无优先级虚线空框 / 卡片'],
  ['prio-empty-line', 'surface-2', '无优先级虚线空框 / 日历 chip 底'],
  ['prio-empty-line', 'bg', '无优先级虚线空框 / 页面底'],
];

let failures = 0;
let checks = 0;

for (const set of sets) {
  const { tokens } = set;
  console.log(`\n=== ${set.label} ===`);
  for (const [fgName, bgName, min, label] of PAIRS) {
    const fg = toRgb(tokens[fgName] || '');
    const bg = toRgb(tokens[bgName] || '');
    if (!fg || !bg) {
      console.log(`  ?  ${label}  (令牌缺失: --${fgName} / --${bgName})`);
      failures++;
      continue;
    }
    const r = ratio(fg, bg);
    const ok = r >= min;
    checks++;
    if (!ok) failures++;
    console.log(
      `  ${ok ? '✓' : '✗'}  ${r.toFixed(2).padStart(5)}:1  (需 ≥${min})  ${label}   --${fgName} on --${bgName}`
    );
  }
}

console.log('\n--- 装饰性线条（参考值，不设阈值） ---');
for (const set of sets) {
  for (const [fgName, bgName, label] of REFERENCE) {
    const fg = toRgb(set.tokens[fgName] || '');
    const bg = toRgb(set.tokens[bgName] || '');
    if (!fg || !bg) continue;
    console.log(
      `      ${ratio(fg, bg).toFixed(2).padStart(5)}:1  ${label}   --${fgName} on --${bgName}   [${set.label}]`
    );
  }
}

/* ---------------------------------------------------------------------------
   顺序色阶（--ramp-1..5）—— 统计工具的条形图靠它编码"第几档"。

   这一节校验的不是"某一档够不够黑"，而是"这套色阶还能不能当色阶用"。
   顺序色阶的失效方式有两种，都很隐蔽：
     ① 阶与阶糊在一起（相邻两档看不出差别）→ 编码退化成单色
     ② 最浅那档等于画布/轨道（整条消失）→ 已经在 StatsTool 里踩过一次

   注意这一节的 bg 是**轨道色 --ramp-1**，不是 --surface：
   填充永远画在轨道上，所以"填充 vs 轨道"才是它真正的背景。
--------------------------------------------------------------------------- */
const RAMP_STEPS = [1, 2, 3, 4, 5];
const RAMP_CHECKS = [
  // [填充档, 轨道档, 最低比, 说明]
  [2, 1, 1.15, '最浅档填充 / 轨道（必须还能看出"有条"）'],
  [3, 1, 1.5, '次浅档填充 / 轨道'],
  [4, 1, 3, '次深档填充 / 轨道（图形对象阈值）'],
  [5, 1, 4.5, '最深档填充 / 轨道'],
];
console.log('\n--- 顺序色阶 --ramp-1..5 ---');
for (const set of sets) {
  const { tokens } = set;
  const lum = RAMP_STEPS.map((i) => {
    const c = toRgb(tokens['ramp-' + i] || '');
    return c ? luminance(c) : null;
  });
  if (lum.some((x) => x === null)) {
    console.log(`  ?  ${set.label} 色阶令牌缺失`);
    failures++;
    continue;
  }
  // ① 单调：阶必须严格单向递进。**方向随主题而定** —— 明色下"更强调 = 更深"，
  //    暗色下"更强调 = 更亮"，所以只要求单调，不要求朝哪个方向。
  //    轨道固定取 --ramp-1：它永远是离画布最近的那一档（明色下最浅、暗色下最暗）。
  let up = true;
  let down = true;
  for (let i = 1; i < lum.length; i += 1) {
    if (lum[i] <= lum[i - 1]) up = false;
    if (lum[i] >= lum[i - 1]) down = false;
  }
  const mono = up || down;
  checks++;
  if (!mono) failures++;
  console.log(
    `  ${mono ? '✓' : '✗'}  明度严格单调（${up ? '越强调越亮' : down ? '越强调越深' : '非单调'}）   [${set.label}]`
  );

  // ② 相邻可分辨：相邻两档 ≥1.15:1
  for (let i = 1; i < RAMP_STEPS.length; i += 1) {
    const a = toRgb(tokens['ramp-' + RAMP_STEPS[i]] || '');
    const b = toRgb(tokens['ramp-' + RAMP_STEPS[i - 1]] || '');
    const r = ratio(a, b);
    const ok = r >= 1.15;
    checks++;
    if (!ok) failures++;
    console.log(
      `  ${ok ? '✓' : '✗'}  ${r.toFixed(2).padStart(5)}:1  (需 ≥1.15)  相邻档 ramp-${RAMP_STEPS[i]} / ramp-${RAMP_STEPS[i - 1]}   [${set.label}]`
    );
  }

  // ③ 填充 vs 轨道
  for (const [fi, bi, min, label] of RAMP_CHECKS) {
    const fg = toRgb(tokens['ramp-' + fi] || '');
    const bg = toRgb(tokens['ramp-' + bi] || '');
    const r = ratio(fg, bg);
    const ok = r >= min;
    checks++;
    if (!ok) failures++;
    console.log(
      `  ${ok ? '✓' : '✗'}  ${r.toFixed(2).padStart(5)}:1  (需 ≥${min})  ${label}   [${set.label}]`
    );
  }

  // ④ 「无 / 未分类」那档用中性灰而不是色阶最浅档 —— 它必须从轨道上浮出来
  const muted = toRgb(tokens.muted || '');
  const groove = toRgb(tokens['ramp-1'] || '');
  if (muted && groove) {
    const r = ratio(muted, groove);
    const ok = r >= 3;
    checks++;
    if (!ok) failures++;
    console.log(
      `  ${ok ? '✓' : '✗'}  ${r.toFixed(2).padStart(5)}:1  (需 ≥3)  「未分类」灰 / 轨道   [${set.label}]`
    );
  }
}

console.log(`\n共校验 ${checks} 组，失败 ${failures} 组。`);
if (failures) {
  console.error('[contrast] 不通过：存在低于阈值的搭配。');
  process.exit(1);
}
console.log('[contrast] ✓ 全部通过（WCAG 2.1 AA）');
