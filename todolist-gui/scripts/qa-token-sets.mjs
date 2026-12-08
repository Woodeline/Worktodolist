// 共享的 :root 令牌块解析器 —— 按选择器还原「皮肤 × 明暗」的级联结果。
//
// 为什么按选择器而不是节标题：qa-contrast / qa-typography 过去只解析基线明暗两套，
// 皮肤块换了 --text / --surface / --control-line 之后对比度完全没人测；而按节标题
// 定位又会在章节重排后整段失效（R-19 要移动 index.css）。选择器是级联事实，
// 与章节顺序无关，同一份解析能同时当重排前后的基线。
//
// 只收**顶层** :root 块：@media 里的 :root 是另一个级联上下文（粗指针行高等），
// 不是皮肤 / 明暗令牌层，不能混进来。

export const SKIN_LABELS = { classic: '原版', paper: '素纸', night: '夜航' };

export function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseTokens(body) {
  const out = {};
  for (const m of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out[m[1].trim()] = m[2].trim();
  }
  return out;
}

/** 扫描顶层规则块；@media / @supports 里的嵌套块整段跳过。 */
export function scanTopLevelBlocks(css) {
  const text = stripCssComments(css);
  const blocks = [];
  let i = 0;
  let selectorStart = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '{') {
      const selector = text.slice(selectorStart, i).trim();
      let depth = 1;
      let j = i + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') depth -= 1;
        j += 1;
      }
      blocks.push({ selector, body: text.slice(i + 1, j - 1), index: i });
      i = j;
      selectorStart = j;
      continue;
    }
    if (ch === ';') selectorStart = i + 1;
    i += 1;
  }
  return blocks;
}

/** 只留 :root 开头的令牌块，并标出它属于哪档皮肤 / 哪种明暗。 */
export function parseRootTokenBlocks(css) {
  return scanTopLevelBlocks(css)
    .filter(({ selector, body }) => /^:root(?:\s|\[|$)/.test(selector) && /--[a-z0-9-]+\s*:/i.test(body))
    .map(({ selector, body, index }) => {
      const skin = /data-skin\s*=\s*["']([^"']+)["']/i.exec(selector)?.[1] || null;
      const theme = /data-theme\s*=\s*["']([^"']+)["']/i.exec(selector)?.[1] || null;
      return { selector, body, index, skin, theme, tokens: parseTokens(body) };
    });
}

/**
 * 还原每一档皮肤在明暗两种投影下的最终令牌。
 *
 * 级联账（与 index.css §1 头注一致）：
 *   明色 = 基线 :root → 皮肤明块
 *   深色 = 基线 :root → 基线暗块 → 皮肤明块 → 皮肤暗块
 * 后三步的源码顺序与特异性共同保证后者覆盖前者（皮肤暗 (0,3,0) 最高）。
 */
export function buildTokenSets(css) {
  const blocks = parseRootTokenBlocks(css);
  const issues = [];
  const baseLight = blocks.find((b) => !b.skin && !b.theme);
  const baseDark = blocks.find((b) => !b.skin && b.theme === 'dark');
  if (!baseLight) {
    return { blocks, sets: [], issues: ['没找到基线 :root 令牌块'] };
  }
  if (!baseDark) {
    return { blocks, sets: [], issues: ['没找到 :root[data-theme="dark"] 令牌块'] };
  }

  const skinNames = [];
  for (const b of blocks) {
    if (b.skin && !skinNames.includes(b.skin)) skinNames.push(b.skin);
  }
  const ordered = ['classic', ...skinNames.filter((s) => s !== 'classic')];
  const sets = [];

  for (const skin of ordered) {
    const lightBlocks = blocks.filter((b) => b.skin === skin && !b.theme);
    const darkBlocks = blocks.filter((b) => b.skin === skin && b.theme === 'dark');
    if (skin !== 'classic') {
      if (lightBlocks.length === 0) issues.push(`皮肤 ${skin} 没有浅色令牌块`);
      if (darkBlocks.length === 0) issues.push(`皮肤 ${skin} 没有深色令牌块`);
      // 皮肤明块 (0,2,0) 与基线暗块 (0,2,0) 同特异性，靠源码顺序分胜负；
      // 挪到基线暗块之前会让浅色值反过来覆盖深色，解析模型也就失真了。
      for (const b of lightBlocks) {
        if (b.index < baseDark.index) {
          issues.push(`皮肤 ${skin} 的浅色块排在基线暗块之前（同特异性时会被基线暗覆盖）`);
        }
      }
      // 皮肤暗块必须把皮肤明块改过的令牌逐条重述：漏一条，浅色值就会漏进深色。
      const lightKeys = new Set(lightBlocks.flatMap((b) => Object.keys(b.tokens)));
      const darkKeys = new Set(darkBlocks.flatMap((b) => Object.keys(b.tokens)));
      for (const key of lightKeys) {
        if (!darkKeys.has(key)) {
          issues.push(`皮肤 ${skin} 的深色块漏写 --${key}（浅色值会漏进深色）`);
        }
      }
    }

    const light = { ...baseLight.tokens };
    for (const b of lightBlocks) Object.assign(light, b.tokens);
    const dark = { ...baseLight.tokens, ...baseDark.tokens };
    for (const b of lightBlocks) Object.assign(dark, b.tokens);
    for (const b of darkBlocks) Object.assign(dark, b.tokens);

    const label = SKIN_LABELS[skin] || skin;
    sets.push({ id: `${skin}-light`, skin, theme: 'light', label: `${label} · 浅色`, tokens: light });
    sets.push({ id: `${skin}-dark`, skin, theme: 'dark', label: `${label} · 深色`, tokens: dark });
  }

  return { blocks, sets, issues };
}
