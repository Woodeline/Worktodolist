import { describe, expect, it } from 'vitest';
import {
  DIGIT_LIMIT,
  EMPTY,
  HISTORY_MAX,
  calculate,
  displayExpression,
  displayValue,
  formatNumber,
  historyEntry,
  isDigit,
  normalizeHistory,
  normalizeKey,
  operate,
  pushHistory,
} from './calculator';

const press = (keys, start = EMPTY) => keys.reduce((state, key) => calculate(state, key), start);

describe('calculate 四则', () => {
  it('2 + 3 = 5', () => {
    const s = press(['2', '+', '3', '=']);
    expect(s.total).toBe('5');
    expect(s.next).toBe(null);
    expect(s.operation).toBe(null);
  });

  it('连续运算：2 + 3 + 4 = 9', () => {
    expect(press(['2', '+', '3', '+', '4', '=']).total).toBe('9');
  });

  it('改运算：2 + × 3 = 6', () => {
    expect(press(['2', '+', 'x', '3', '=']).total).toBe('6');
  });

  it('= 之后可以继续用结果运算，也可以直接输入新数', () => {
    expect(press(['2', '+', '3', '=', '+', '4', '=']).total).toBe('9');
    const fresh = press(['2', '+', '3', '=', '7']);
    expect(fresh.next).toBe('7');
    expect(fresh.total).toBe(null);
  });

  it('减 / 乘 / 除', () => {
    expect(press(['9', '-', '4', '=']).total).toBe('5');
    expect(press(['9', 'x', '4', '=']).total).toBe('36');
    expect(press(['9', '÷', '4', '=']).total).toBe('2.25');
  });

  it('0.1 + 0.2 是 0.3，不带浮点尾巴', () => {
    const s = press(['0', '.', '1', '+', '0', '.', '2', '=']);
    expect(s.total).toBe('0.3');
  });

  it('除以 0 进错误态，下一次数字自动恢复', () => {
    const err = press(['8', '÷', '0', '=']);
    expect(err.error).toBe('不能除以 0');
    expect(displayValue(err)).toBe('不能除以 0');
    const recovered = calculate(err, '5');
    expect(recovered.error).toBe(null);
    expect(recovered.next).toBe('5');
  });

  it('AC 清空', () => {
    expect(press(['2', '+', '3', 'AC'])).toEqual(EMPTY);
  });

  it('未知按键原样返回', () => {
    const s = press(['2']);
    expect(calculate(s, 'wat')).toBe(s);
  });
});

describe('输入边界', () => {
  it('前导 0 不累积，单个 0 不重复', () => {
    expect(press(['0', '5']).next).toBe('5');
    expect(press(['0', '0']).next).toBe('0');
  });

  it('小数点只能有一个；空输入从 0. 开始', () => {
    expect(press(['1', '.', '2']).next).toBe('1.2');
    const twice = press(['1', '.', '2', '.']);
    expect(twice.next).toBe('1.2');
    expect(calculate(EMPTY, '.').next).toBe('0.');
  });

  it('输入数字上限', () => {
    const long = '1234567890123456';
    const s = press(long.split(''));
    expect(s.next).toBe(long);
    expect(calculate(s, '7').next).toBe(long);
    expect(long.length).toBe(DIGIT_LIMIT);
  });

  it('退格删掉最后一位，删空回 null', () => {
    expect(press(['1', '2', '3', 'BACK']).next).toBe('12');
    expect(press(['1', 'BACK']).next).toBe(null);
    expect(press(['1', 'BACK', 'BACK']).next).toBe(null);
  });

  it('正负号在 next / total 上都生效', () => {
    expect(press(['5', '+/-']).next).toBe('-5');
    expect(press(['5', '+/-', '+/-']).next).toBe('5');
    expect(press(['5', '+', '2', '=', '+/-']).total).toBe('-7');
  });

  it('正负号保留输入中的形态：0. 变 -0.，单独的 0 不动', () => {
    expect(press(['.', '+/-']).next).toBe('-0.');
    expect(press(['.', '+/-', '5']).next).toBe('-0.5');
    expect(press(['0', '+/-']).next).toBe('0');
    expect(press(['0', '+/-', '5']).next).toBe('5');
  });

  it('有运算符待算时，前导 0 被数字替换而不是拼成 05', () => {
    expect(press(['2', '+', '0', '5']).next).toBe('5');
    expect(press(['2', '+', '0', '5', '=']).total).toBe('7');
    expect(press(['2', '+', '0', '.', '0', '5']).next).toBe('0.05');
  });

  it('退格：负号与小数点都能删，删空回 null', () => {
    expect(press(['5', '+/-', 'BACK']).next).toBe(null);
    expect(press(['1', '.', 'BACK']).next).toBe('1');
    expect(press(['.', 'BACK']).next).toBe('0');
    expect(press(['2', '+', '3', 'BACK', 'BACK']).next).toBe(null);
  });

  it('错误态下退格回到空白，不必非按 AC', () => {
    const err = press(['8', '÷', '0', '=']);
    const back = calculate(err, 'BACK');
    expect(back).toEqual(EMPTY);
    expect(calculate(err, '+')).toBe(err);
  });

  it('小数点在错误态也能开始新输入', () => {
    const err = press(['8', '÷', '0', '=']);
    expect(calculate(err, '.').next).toBe('0.');
  });
});

describe('历史', () => {
  const entry = (expr, result, at = 1) => ({ expr, result, at });

  it('= 完成一次求值才产生条目；连按 = / 出错 / 原地不动都没有', () => {
    const mid = press(['2', '+', '3']);
    const done = calculate(mid, '=');
    expect(historyEntry(mid, '=', done, 99)).toEqual({ expr: '2 + 3', result: '5', at: 99 });
    expect(historyEntry(done, '=', calculate(done, '='))).toBe(null);
    const div = press(['8', '÷']);
    expect(historyEntry(div, '=', calculate(div, '0'))).toBe(null);
    const bad = press(['8', '÷', '0']);
    expect(historyEntry(bad, '=', calculate(bad, '='))).toBe(null);
  });

  it('新条目在前；连续相同的计算只留一条；截到上限', () => {
    let list = pushHistory([], entry('2 + 3', '5', 1));
    list = pushHistory(list, entry('2 + 3', '5', 2));
    expect(list).toHaveLength(1);
    for (let i = 0; i < HISTORY_MAX + 3; i += 1) {
      list = pushHistory(list, entry(`1 + ${i}`, String(1 + i), i + 10));
    }
    expect(list).toHaveLength(HISTORY_MAX);
    expect(list[0].expr).toBe(`1 + ${HISTORY_MAX + 2}`);
  });

  it('读存档：丢掉结果不是数字的条目、补齐 at、相邻去重、截到上限', () => {
    const raw = [
      { expr: 'a', result: 'x' },
      { expr: '1 + 1', result: '2' },
      { expr: '1 + 1', result: '2', at: 5 },
      { expr: '2 + 2', result: '4', at: 'nope' },
      null,
      { result: '4' },
    ];
    const out = normalizeHistory(raw);
    expect(out).toEqual([
      { expr: '1 + 1', result: '2', at: null },
      { expr: '2 + 2', result: '4', at: null },
    ]);
    expect(normalizeHistory(null)).toEqual([]);
    expect(normalizeHistory('nope')).toEqual([]);
    const many = Array.from({ length: 30 }, (_, i) => ({ expr: String(i), result: String(i) }));
    expect(normalizeHistory(many)).toHaveLength(HISTORY_MAX);
  });
});

describe('百分比', () => {
  it('+ / - 基于 total 取百分比', () => {
    expect(press(['2', '0', '0', '+', '1', '0', '%']).total).toBe('220');
    expect(press(['2', '0', '0', '-', '1', '0', '%']).total).toBe('180');
  });

  it('× / ÷ 把百分数当 0.1', () => {
    expect(press(['2', '0', '0', 'x', '1', '0', '%']).total).toBe('20');
    expect(press(['2', '0', '0', '÷', '1', '0', '%']).total).toBe('2000');
  });

  it('没有运算时直接除以 100', () => {
    expect(press(['5', '0', '%']).next).toBe('0.5');
  });
});

describe('显示', () => {
  it('输入中原样显示，包括 0.', () => {
    expect(displayValue(EMPTY)).toBe('0');
    expect(displayValue(press(['1', '.']))).toBe('1.');
    expect(displayValue(press(['1', '.', '5']))).toBe('1.5');
  });

  it('算式行只在进行中运算时出现', () => {
    expect(displayExpression(EMPTY)).toBe('');
    expect(displayExpression(press(['2', '+', '3']))).toBe('2 + 3');
    expect(displayExpression(press(['2', 'x']))).toBe('2 ×');
    expect(displayExpression(press(['2', '+', '3', '=']))).toBe('');
  });

  it('超长 / 极大 / 极小值收成可读读数', () => {
    expect(formatNumber('0.30000000000000004')).toBe('0.3');
    expect(formatNumber('1e15')).toBe('1e15');
    expect(formatNumber('1e-10')).toBe('1e-10');
    expect(formatNumber('1000000')).toBe('1000000');
    expect(formatNumber(null)).toBe('0');
    expect(formatNumber('垃圾')).toBe('错误');
  });

  it('1 ÷ 3 的显示不撑爆屏幕', () => {
    const s = press(['1', '÷', '3', '=']);
    expect(displayValue(s).length).toBeLessThanOrEqual(16);
  });

  it('负数 / 超长整数位也收成可读读数', () => {
    expect(formatNumber('-1e15')).toBe('-1e15');
    expect(formatNumber('-1e-10')).toBe('-1e-10');
    expect(formatNumber('-0.30000000000000004')).toBe('-0.3');
    expect(formatNumber('123456789012345.6')).toBe('1.23456789012e14');
    expect(formatNumber('-0')).toBe('0');
    expect(formatNumber(undefined)).toBe('0');
  });

  it('历史回填的原始结果照样能格式化显示', () => {
    const s = { ...EMPTY, total: '0.33333333333333333333' };
    expect(displayValue(s)).toBe('0.333333333333');
  });
});

describe('符号与运算原语', () => {
  it('isDigit 只认单个数字', () => {
    expect(isDigit('0')).toBe(true);
    expect(isDigit('9')).toBe(true);
    expect(isDigit('12')).toBe(false);
    expect(isDigit('x')).toBe(false);
  });

  it('键盘符号归一到内部符号', () => {
    expect(normalizeKey('×')).toBe('x');
    expect(normalizeKey('*')).toBe('x');
    expect(normalizeKey('÷')).toBe('÷');
    expect(normalizeKey('/')).toBe('÷');
    expect(normalizeKey('−')).toBe('-');
    expect(normalizeKey(',')).toBe('.');
    expect(normalizeKey('5')).toBe('5');
  });

  it('operate 返回 big.js 字符串，除零抛错', () => {
    expect(operate('1', '2', '+')).toBe('3');
    expect(operate('1', '3', '÷').startsWith('0.3333')).toBe(true);
    expect(() => operate('1', '0', '÷')).toThrow('不能除以 0');
  });

  it('operate 缺操作数 / 未知运算直接报错，不悄悄代入 0 或 1', () => {
    expect(() => operate('8', null, '÷')).toThrow('缺少操作数');
    expect(() => operate('8', '', 'x')).toThrow('缺少操作数');
    expect(() => operate('8', '2', '%')).toThrow('未知运算');
  });
});