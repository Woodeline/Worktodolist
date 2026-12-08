import { describe, expect, it } from 'vitest';
import { isIsoDate, isValidDate, isValidRemind, postponeDue, shiftDate } from './date';

describe('isIsoDate', () => {
  it('形状必须是 YYYY-MM-DD', () => {
    expect(isIsoDate('2026-10-05')).toBe(true);
    expect(isIsoDate('2026-1-5')).toBe(false);
    expect(isIsoDate('2026-10-05T09:00')).toBe(false);
    expect(isIsoDate(' 2026-10-05')).toBe(false);
    expect(isIsoDate('')).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });

  it('真实历法校验，不接受进位归一化', () => {
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('2026-13-45')).toBe(false);
    expect(isIsoDate('2026-00-10')).toBe(false);
    expect(isIsoDate('2026-04-31')).toBe(false);
    expect(isIsoDate('2026-12-31')).toBe(true);
  });

  it('闰年按 4 / 100 / 400 规则', () => {
    expect(isIsoDate('2024-02-29')).toBe(true);
    expect(isIsoDate('2025-02-29')).toBe(false);
    expect(isIsoDate('2000-02-29')).toBe(true);
    expect(isIsoDate('1900-02-29')).toBe(false);
  });

  it('年份必须是四位（0000-0999 不接受）', () => {
    // 界面按四位年输出；0-99 还会被 Date 映射到 1900+
    expect(isIsoDate('0999-12-31')).toBe(false);
    expect(isIsoDate('1000-01-01')).toBe(true);
  });

  it('isValidDate 是同一契约的别名', () => {
    expect(isValidDate).toBe(isIsoDate);
  });
});

describe('isValidRemind', () => {
  it('日期合法 + 时刻在范围内', () => {
    expect(isValidRemind('2026-10-23T15:00')).toBe(true);
    expect(isValidRemind('2026-10-23T00:00')).toBe(true);
    expect(isValidRemind('2026-10-23T23:59')).toBe(true);
  });

  it('拒绝非法日期 / 时刻 / 形状', () => {
    expect(isValidRemind('2026-02-30T09:00')).toBe(false);
    expect(isValidRemind('2026-10-23T24:00')).toBe(false);
    expect(isValidRemind('2026-10-23T15:60')).toBe(false);
    expect(isValidRemind('2026-10-23 15:00')).toBe(false);
    expect(isValidRemind('15:00')).toBe(false);
  });
});

describe('shiftDate', () => {
  it('合法日期按天平移（跨月 / 跨年）', () => {
    expect(shiftDate('2026-10-30', 3)).toBe('2026-11-02');
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDate('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('非法值回落到 fallback', () => {
    expect(shiftDate('2026-02-30', 1, '2026-10-05')).toBe('2026-10-06');
    expect(shiftDate('', 1, '2026-10-05')).toBe('2026-10-06');
    expect(shiftDate(null, -1, '2026-10-05')).toBe('2026-10-04');
  });

  it('没有可用锚点返回 null', () => {
    expect(shiftDate('垃圾', 1)).toBe(null);
    expect(shiftDate('', 1, '也非法')).toBe(null);
  });
});

describe('postponeDue（顺延 N 天）', () => {
  it('有截止日：从它往后推（跨月 / 跨年都对）', () => {
    expect(postponeDue('2026-10-30', '2026-10-05', 1)).toBe('2026-10-31');
    expect(postponeDue('2026-12-31', '2026-12-08', 1)).toBe('2027-01-01');
  });

  it('没有截止日：从今天起算（顺延 1 天 = 明天）', () => {
    expect(postponeDue(null, '2026-12-08', 1)).toBe('2026-12-09');
    expect(postponeDue('', '2026-12-08', 2)).toBe('2026-12-10');
  });

  it('非法 due 当作「没有截止日」，不写假日期也不报错', () => {
    expect(postponeDue('2026-02-30', '2026-12-08', 1)).toBe('2026-12-09');
  });

  it('两个锚点都非法 → null（调用方不改这一条）', () => {
    expect(postponeDue('垃圾', '也非法', 1)).toBe(null);
  });

  it('默认顺延 1 天', () => {
    expect(postponeDue('2026-12-08', '2026-12-08')).toBe('2026-12-09');
  });
});
