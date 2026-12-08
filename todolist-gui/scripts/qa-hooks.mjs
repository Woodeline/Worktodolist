// QA 静态检查：不许出现「条件式 Hook」。
//
// 背景（v1.1.0 事故）：EditDrawer 把 useMemo 写在了 `if (!task || !form) return null;`
// 之后。组件是常驻挂载的 —— 第一次渲染（没在编辑）只调了 3 个 Hook 就 return，
// 第二次（正在编辑）多调了那一个 useMemo。React 认定前后不是同一个组件，抛
// "Rendered more hooks than during the previous render."；树上没有错误边界，
// 于是整棵 root 被卸载 —— 用户看到的是白屏 + 点哪都没反应，跟卡死一模一样。
//
// 这类 bug 纯函数测试一条也拦不住（逻辑全对），lint 没装（react-hooks 规则缺），
// 只能静态守：规则很简单 —— **提前 return 之后，同一个函数体里不许再有 Hook 调用**。
//
// 判定走 @babel/parser（随 @vitejs/plugin-react → @babel/core 一起装进来），
// 不再靠缩进：`if (...) { return null; }`、多行条件、无分号、嵌套块缩进 4
// 这些写法过去都能绕过正则（R-25）。扫描范围也从「*.jsx + hooks/*.js」扩到
// `src/**/*.{js,jsx}`（排除测试），lib 里的组件式函数同样在守。
import { readFileSync, globSync } from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';

const root = path.resolve(import.meta.dirname, '..', 'src');
const files = [
  ...globSync('**/*.js', { cwd: root }),
  ...globSync('**/*.jsx', { cwd: root }),
]
  .filter((f) => !f.includes('.test.'))
  .map((f) => `${root}/${f}`);

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
  'ObjectMethod',
  'ClassMethod',
  'ClassPrivateMethod',
]);

const isFunctionNode = (node) => Boolean(node) && FUNCTION_TYPES.has(node.type);

function isHookCall(node) {
  if (!node || node.type !== 'CallExpression') return false;
  const callee = node.callee;
  if (callee.type === 'Identifier') return /^use[A-Z]\w*$/.test(callee.name);
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
    return /^use[A-Z]\w*$/.test(callee.property.name);
  }
  return false;
}

function walk(node, fn) {
  if (!node || typeof node.type !== 'string') return;
  fn(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) walk(child, fn);
    } else if (value && typeof value.type === 'string') {
      walk(value, fn);
    }
  }
}

/** 在一段语句里找 Hook 调用；不进入嵌套函数（它们各自单独判定）。 */
function findHookIn(node) {
  let found = null;
  const visit = (n) => {
    if (!n || found || typeof n.type !== 'string') return;
    if (isFunctionNode(n)) return;
    if (isHookCall(n)) {
      found = n;
      return;
    }
    for (const key of Object.keys(n)) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
      const value = n[key];
      if (Array.isArray(value)) {
        for (const child of value) visit(child);
      } else if (value && typeof value.type === 'string') {
        visit(value);
      }
    }
  };
  visit(node);
  return found;
}

/** 逐条语句分析；进入同一个函数的控制流块，但不进入嵌套函数。 */
function processStatement(stmt, state) {
  if (!stmt) return;
  if (state.guard) {
    const hook = findHookIn(stmt);
    if (hook) {
      state.violations.push({ hook, guard: state.guard });
    }
  }
  switch (stmt.type) {
    case 'BlockStatement':
      for (const s of stmt.body) processStatement(s, state);
      break;
    case 'IfStatement':
      processStatement(stmt.consequent, state);
      processStatement(stmt.alternate, state);
      break;
    case 'ForStatement':
    case 'ForInStatement':
    case 'ForOfStatement':
    case 'WhileStatement':
    case 'DoWhileStatement':
    case 'LabeledStatement':
    case 'WithStatement':
      processStatement(stmt.body, state);
      break;
    case 'TryStatement':
      processStatement(stmt.block, state);
      if (stmt.handler) processStatement(stmt.handler.body, state);
      processStatement(stmt.finalizer, state);
      break;
    case 'SwitchStatement':
      for (const c of stmt.cases) {
        for (const s of c.consequent) processStatement(s, state);
      }
      break;
    case 'ReturnStatement':
      if (!state.guard) state.guard = stmt.loc.start.line;
      break;
    default:
      break;
  }
}

function analyzeFunction(fnNode, lines) {
  if (!fnNode.body || fnNode.body.type !== 'BlockStatement') return [];
  const state = { guard: null, violations: [] };
  for (const stmt of fnNode.body.body) processStatement(stmt, state);
  return state.violations.map(({ hook, guard }) => ({
    line: hook.loc.start.line,
    guard,
    snippet: (lines[hook.loc.start.line - 1] || '').trim(),
  }));
}

function scanSource(source) {
  const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] });
  const lines = source.split('\n');
  const out = [];
  walk(ast, (node) => {
    if (!isFunctionNode(node)) return;
    for (const v of analyzeFunction(node, lines)) out.push(v);
  });
  return out;
}

// 门禁自检：先证明自己抓得住三种常见写法，再扫真代码。
// 少了这一步，正则换成 AST 之后仍可能「静默什么都不报」而全绿。
const SELF_CASES = [
  {
    name: '单行提前 return 后的 Hook',
    src: 'function A({ x }) {\n  if (!x) return null;\n  useEffect(() => {}, []);\n  return <div />;\n}',
    expect: 1,
  },
  {
    name: '花括号 + 多行提前 return 后的 Hook',
    src: 'function B({ x }) {\n  if (\n    !x\n  ) {\n    return null;\n  }\n  const y = useMemo(() => 1, []);\n  return <div>{y}</div>;\n}',
    expect: 1,
  },
  {
    name: 'Hook 在提前 return 之前（合法）',
    src: 'function C({ x }) {\n  const y = useMemo(() => 1, []);\n  if (!x) return null;\n  return <div>{y}</div>;\n}',
    expect: 0,
  },
  {
    name: '嵌套回调里的提前 return 后的 Hook',
    src: 'function D() {\n  useEffect(() => {\n    if (!ok) return;\n    useThing();\n  }, []);\n  return null;\n}',
    expect: 1,
  },
  {
    name: '嵌套回调里的提前 return（无后续 Hook，合法）',
    src: 'function E() {\n  useEffect(() => {\n    if (!ok) return;\n    doThing();\n  }, []);\n  return null;\n}',
    expect: 0,
  },
];

for (const c of SELF_CASES) {
  let got;
  try {
    got = scanSource(c.src).length;
  } catch (err) {
    console.error(`[hooks-check] 自检用例解析失败：${c.name} —— ${err.message}`);
    process.exit(1);
  }
  if (got !== c.expect) {
    console.error(
      `[hooks-check] 自检失败：${c.name} 预期 ${c.expect} 处，实际 ${got} 处。` +
        '判定逻辑坏了，先修门禁再谈全绿。'
    );
    process.exit(1);
  }
}

const violations = [];

for (const file of files) {
  let found;
  try {
    found = scanSource(readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`[hooks-check] 解析失败：${path.relative(root, file)} —— ${err.message}`);
    process.exit(1);
  }
  for (const v of found) {
    violations.push({
      file: path.relative(root, file),
      ...v,
    });
  }
}

if (violations.length > 0) {
  console.error('[hooks-check] 不通过：以下 Hook 出现在提前 return 之后 —— Hooks 数量会在渲染之间变化，React 会抛错并卸载整棵树。');
  violations.forEach((v) =>
    console.error(`  · ${v.file}:${v.line}  （提前 return 在第 ${v.guard} 行）  ${v.snippet}`)
  );
  process.exit(1);
}

console.log(`[hooks-check] 通过：${files.length} 个文件，无「提前 return 之后调 Hook」。`);
