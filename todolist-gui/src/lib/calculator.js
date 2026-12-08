// 标准四则计算器 —— 状态机移植自 andrewagain/calculator（原 ahfaromer/calculator，MIT）。
//
// 保留它的核心约定：按键只产生 { total, next, operation } 的增量，UI 不自己算数；
// 运算走 big.js（十进制精确，0.1 + 0.2 不会出现浮点尾巴）。与参考实现不同的地方：
//   · 不弹 alert：除以 0 进 error 态，下一次数字 / 小数点 / 退格 / AC 自动恢复；
//   · 百分比按常见计算器语义（+/- 基于 total，×/÷ 把百分数当 0.1）；
//   · 加退格、输入长度上限和显示格式化，避免 1÷3 把屏幕撑爆。
//
// 这一文件只做「算」：不碰 localStorage / DOM。历史记录的归一与追加也放这里，
// 是因为它们是纯函数，能在 node 里直接锁住存档容错。
import Big from 'big.js';

export const EMPTY = Object.freeze({ total: null, next: null, operation: null, error: null });
/** 单个操作数最多 16 位数字（不含符号与小数点）。 */
export const DIGIT_LIMIT = 16;
/** 历史最多留这么多条（最新在前）。 */
export const HISTORY_MAX = 20;
export const OP_SYMBOLS = Object.freeze({ '+': '+', '-': '−', x: '×', '÷': '÷' });

const OPERATORS = new Set(['+', '-', 'x', '÷']);
const TAIL_ZEROS = /(\.\d*?[1-9])0+$|\.0+$/;

export function isDigit(key) {
  return /^[0-9]$/.test(key);
}

/** 把键盘 / 视觉符号收敛到状态机内部符号。 */
export function normalizeKey(key) {
  if (key === '×' || key === '*') return 'x';
  if (key === '÷' || key === '/') return '÷';
  if (key === '−' || key === '–') return '-';
  if (key === ',') return '.';
  return key;
}

function fail(err) {
  return { ...EMPTY, error: err instanceof Error ? err.message : '计算错误' };
}

function operateSafe(one, two, operation) {
  try {
    return { ...EMPTY, total: operate(one, two, operation) };
  } catch (err) {
    return fail(err);
  }
}

/** 单步四则运算；两个操作数都必须是能被 big.js 读的字符串。 */
export function operate(one, two, operation) {
  if (!OPERATORS.has(operation)) throw new Error('未知运算');
  if (two === null || two === undefined || two === '') throw new Error('缺少操作数');
  const b = new Big(two);
  if (operation === '÷' && b.eq(0)) throw new Error('不能除以 0');
  const a = new Big(one || '0');
  if (operation === '+') return a.plus(b).toString();
  if (operation === '-') return a.minus(b).toString();
  if (operation === 'x') return a.times(b).toString();
  return a.div(b).toString();
}

/* --- 单类按键 ---------------------------------------------------------------- */

function inputDigit(obj, digit) {
  const next = obj.next;
  const total = obj.operation ? obj.total : null;
  if (next === null) return { ...obj, next: digit, total };
  const digits = next.replace(/\D/g, '').length;
  if (digits >= DIGIT_LIMIT) return obj;
  // 「0」「-0」后面按数字是替换，不是拼成 05；小数位上的 0 照常追加（0.05）。
  if (next === '0') return { ...obj, next: digit, total };
  if (next === '-0') return { ...obj, next: '-' + digit, total };
  return { ...obj, next: next + digit, total };
}

function inputDot(obj) {
  const next = obj.next;
  if (next === null) return { ...obj, next: '0.', total: obj.operation ? obj.total : null };
  if (next.includes('.')) return obj;
  return { ...obj, next: next + '.' };
}

function backspace(obj) {
  if (obj.next === null) return obj;
  const rest = obj.next.slice(0, -1);
  return { ...obj, next: rest === '' || rest === '-' ? null : rest };
}

/** 正负号：在输入串上直接翻符号，保留「0.」这类输入中的形态，不做数值往返。 */
function negate(obj) {
  if (obj.next !== null) {
    if (obj.next === '0') return obj;
    return { ...obj, next: flipSign(obj.next) };
  }
  if (obj.total !== null && obj.total !== '0') return { ...obj, total: flipSign(obj.total) };
  return obj;
}

function flipSign(text) {
  return text.startsWith('-') ? text.slice(1) : '-' + text;
}

function percent(obj) {
  if (obj.next === null) return obj;
  try {
    const next = new Big(obj.next);
    if (!obj.operation) return { ...obj, next: next.div(100).toString() };
    const total = new Big(obj.total || '0');
    const operand =
      obj.operation === '+' || obj.operation === '-'
        ? total.times(next).div(100)
        : next.div(100);
    return operateSafe(total.toString(), operand.toString(), obj.operation);
  } catch (err) {
    return fail(err);
  }
}

/** 等号：没有第二个操作数（连按 =）时原样返回，不重复计算也不重复入历史。 */
function equals(obj) {
  if (obj.next === null || !obj.operation) return obj;
  return operateSafe(obj.total, obj.next, obj.operation);
}

function inputOperator(obj, key) {
  if (!obj.operation) {
    if (obj.next === null) return { ...obj, operation: key };
    return { ...obj, total: obj.next, next: null, operation: key };
  }
  if (obj.next === null) return { ...obj, operation: key };
  return { ...operateSafe(obj.total, obj.next, obj.operation), operation: key };
}

/**
 * 一个按键 → 新的计算器状态。
 * @param {{total:string|null,next:string|null,operation:string|null,error:string|null}} state
 * @param {string} rawKey 数字 / . / + - × ÷ / = / AC / BACK / % / +/-
 * @returns 同一个对象表示「这次按键没有效果」（UI 据此跳过重绘与落盘）。
 */
export function calculate(state, rawKey) {
  const obj = state || EMPTY;
  const key = normalizeKey(rawKey);

  if (key === 'AC') return { ...EMPTY };
  // 错误态只接受「开始一段新输入」的键：数字 / 小数点 / 退格 / AC。
  if (obj.error) {
    if (isDigit(key) || key === '.' || key === 'BACK') return calculate(EMPTY, key);
    return obj;
  }
  if (isDigit(key)) return inputDigit(obj, key);
  switch (key) {
    case '.':
      return inputDot(obj);
    case 'BACK':
      return backspace(obj);
    case '+/-':
      return negate(obj);
    case '%':
      return percent(obj);
    case '=':
      return equals(obj);
    default:
      return OPERATORS.has(key) ? inputOperator(obj, key) : obj;
  }
}

/**
 * 这次按键若完成了一次求值，返回可入历史的条目；否则 null。
 * 连按 =、除零出错、原地不动的按键都不产生条目。
 */
export function historyEntry(prev, key, next, at = Date.now()) {
  if (next === prev || !next || next.error) return null;
  if (key !== '=' || !prev.operation || prev.next === null || next.total === null) return null;
  return { expr: displayExpression(prev), result: next.total, at };
}

/** 新条目放到最前；与上一条完全相同的连续计算只留一条；截到上限。 */
export function pushHistory(list, entry) {
  const top = list[0];
  if (top && top.expr === entry.expr && top.result === entry.result) return list;
  return [entry, ...list].slice(0, HISTORY_MAX);
}

function isNumberString(text) {
  try {
    // eslint-disable-next-line no-new
    new Big(text);
    return true;
  } catch {
    return false;
  }
}

/** 读存档：只认「算式是字符串、结果能当数字读」的条目；相邻重复去重；截到上限。 */
export function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const h of raw) {
    if (!h || typeof h.expr !== 'string' || typeof h.result !== 'string') continue;
    if (!isNumberString(h.result)) continue;
    const entry = { expr: h.expr, result: h.result, at: Number.isFinite(h.at) ? h.at : null };
    const last = out[out.length - 1];
    if (last && last.expr === entry.expr && last.result === entry.result) continue;
    out.push(entry);
    if (out.length >= HISTORY_MAX) break;
  }
  return out;
}

/* --- 显示 ---------------------------------------------------------------- */

/** 去掉 big.js 按定位数补出来的尾零；科学计数的指数去掉「+」与多余前导零。 */
function tidy(str) {
  const [mantissa, exponent] = str.split('e');
  const m = mantissa.replace(TAIL_ZEROS, '$1');
  return exponent === undefined ? m : `${m}e${Number(exponent)}`;
}

/** 显示层格式化：常规值原样；超长 / 极大 / 极小收成可读读数（≤ 12 位有效数字）。 */
export function formatNumber(value) {
  if (value === null || value === undefined || value === '') return '0';
  let b;
  try {
    b = new Big(value);
  } catch {
    return '错误';
  }
  if (b.eq(0)) return '0';
  const abs = b.abs();
  if (abs.gte('1e15') || abs.lt('1e-9')) return tidy(b.toExponential(8));
  const raw = b.toString();
  return raw.length <= 16 ? raw : tidy(b.toPrecision(12));
}

/** 大读数：正在输入的 next 原样显示（保留 0. / 5.），结果再格式化。 */
export function displayValue(state) {
  if (!state) return '0';
  if (state.error) return state.error;
  if (state.next !== null && state.next !== undefined) return state.next;
  return formatNumber(state.total ?? '0');
}

/** 显示屏上方那行算式：12 × 3；没有进行中的运算时为空。 */
export function displayExpression(state) {
  if (!state || state.error || !state.operation) return '';
  const left = formatNumber(state.total ?? '0');
  const right = state.next !== null && state.next !== undefined ? formatNumber(state.next) : '';
  return `${left} ${OP_SYMBOLS[state.operation]}${right ? ' ' + right : ''}`;
}
