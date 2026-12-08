import { describe, expect, it } from 'vitest';
import {
  LONG_BREAK_EVERY,
  MODES,
  MODE_ORDER,
  advance,
  defaultState,
  describeAdvance,
  durationFor,
  formatClock,
  localDay,
  nextMode,
  normalizeSaved,
  progressOf,
  rollDay,
} from './pomodoro';

describe('formatClock', () => {
  it('毫秒 → mm:ss，向上取整到秒', () => {
    expect(formatClock(MODES.focus.ms)).toBe('25:00');
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(999)).toBe('00:01');
    expect(formatClock(60_000)).toBe('01:00');
    expect(formatClock(59_999)).toBe('01:00');
  });

  it('负数与脏值归零', () => {
    expect(formatClock(-1)).toBe('00:00');
    expect(formatClock(null)).toBe('00:00');
    expect(formatClock('nope')).toBe('00:00');
  });
});

describe('三种模式', () => {
  it('专注 25 / 短休 5 / 长休 15，顺序固定', () => {
    expect(MODE_ORDER).toEqual(['focus', 'short', 'long']);
    expect(MODES.focus.ms).toBe(25 * 60 * 1000);
    expect(MODES.short.ms).toBe(5 * 60 * 1000);
    expect(MODES.long.ms).toBe(15 * 60 * 1000);
    expect(durationFor('focus')).toBe(MODES.focus.ms);
    expect(durationFor('short')).toBe(MODES.short.ms);
    expect(durationFor('long')).toBe(MODES.long.ms);
  });
});

describe('nextMode', () => {
  it('专注结束 → 短休并计数；每 4 个进入长休', () => {
    expect(nextMode('focus', 0)).toEqual({
      mode: 'short',
      completed: 1,
      durationMs: MODES.short.ms,
    });
    expect(nextMode('focus', 3)).toEqual({
      mode: 'long',
      completed: 4,
      durationMs: MODES.long.ms,
    });
    expect(LONG_BREAK_EVERY).toBe(4);
  });

  it('手动跳过专注不计数，进入短休', () => {
    expect(nextMode('focus', 2, false)).toEqual({
      mode: 'short',
      completed: 2,
      durationMs: MODES.short.ms,
    });
  });

  it('短休 / 长休结束 → 专注，计数不变', () => {
    expect(nextMode('short', 2)).toEqual({
      mode: 'focus',
      completed: 2,
      durationMs: MODES.focus.ms,
    });
    expect(nextMode('long', 4)).toEqual({
      mode: 'focus',
      completed: 4,
      durationMs: MODES.focus.ms,
    });
  });
});

describe('localDay', () => {
  it('取本机日期 YYYY-MM-DD', () => {
    expect(localDay(new Date(2026, 10, 26, 23, 59))).toBe('2026-11-26');
    expect(localDay(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05');
  });
});

describe('normalizeSaved', () => {
  it('合法存档保留，remaining 夹在模式时长内', () => {
    const s = normalizeSaved(
      {
        mode: 'short',
        running: false,
        endsAt: null,
        remainingMs: 999_999_999,
        completed: 3,
        day: '2026-11-26',
      },
      '2026-11-26'
    );
    expect(s.mode).toBe('short');
    expect(s.remainingMs).toBe(MODES.short.ms);
    expect(s.completed).toBe(3);
    expect(s.day).toBe('2026-11-26');
  });

  it('运行中却没有 endsAt → 不认这条存档', () => {
    expect(
      normalizeSaved({ mode: 'focus', running: true, endsAt: null, remainingMs: 1000 }, '2026-11-26')
    ).toBe(null);
  });

  it('陌生模式 / 非对象 / 旧 phase 存档 → null', () => {
    expect(normalizeSaved({ mode: 'nap' }, '2026-11-26')).toBe(null);
    expect(normalizeSaved({ phase: 'focus' }, '2026-11-26')).toBe(null);
    expect(normalizeSaved(null, '2026-11-26')).toBe(null);
  });

  it('跨天且空闲 → 回到专注 / 0 个', () => {
    const old = defaultState('2026-11-25');
    old.completed = 5;
    old.mode = 'long';
    const next = rollDay(old, '2026-11-26');
    expect(next.mode).toBe('focus');
    expect(next.completed).toBe(0);
    expect(next.remainingMs).toBe(MODES.focus.ms);
    expect(next.day).toBe('2026-11-26');
  });

  it('跨天但正在计时 → 不打断当前这一段', () => {
    const running = {
      ...defaultState('2026-11-25'),
      running: true,
      endsAt: 12345,
      remainingMs: 5000,
    };
    expect(rollDay(running, '2026-11-26')).toBe(running);
  });
});

describe('advance（一段结束后的下一段，自然结束与跳过共用）', () => {
  const base = (mode, completed, day = '2026-11-26') => ({ ...defaultState(day), mode, completed });

  it('同一天：专注结束计数并按每 4 个进长休；休息结束回专注', () => {
    expect(advance(base('focus', 0), { today: '2026-11-26' })).toEqual({
      mode: 'short',
      completed: 1,
      remainingMs: MODES.short.ms,
      day: '2026-11-26',
    });
    expect(advance(base('focus', 3), { today: '2026-11-26' }).mode).toBe('long');
    expect(advance(base('long', 4), { today: '2026-11-26' })).toEqual({
      mode: 'focus',
      completed: 4,
      remainingMs: MODES.focus.ms,
      day: '2026-11-26',
    });
  });

  it('同一天手动跳过专注：不计数，进短休', () => {
    expect(advance(base('focus', 2), { countFocus: false, today: '2026-11-26' })).toEqual({
      mode: 'short',
      completed: 2,
      remainingMs: MODES.short.ms,
      day: '2026-11-26',
    });
  });

  it('跨午夜的专注段算进新的一天：计数从 1 起，不沿用昨天的「第 4 个」', () => {
    expect(advance(base('focus', 3, '2026-11-25'), { today: '2026-11-26' })).toEqual({
      mode: 'short',
      completed: 1,
      remainingMs: MODES.short.ms,
      day: '2026-11-26',
    });
  });

  it('跨午夜跳过专注 / 结束休息：新的一天从专注 / 0 个起', () => {
    expect(advance(base('focus', 3, '2026-11-25'), { countFocus: false, today: '2026-11-26' })).toEqual({
      mode: 'short',
      completed: 0,
      remainingMs: MODES.short.ms,
      day: '2026-11-26',
    });
    expect(advance(base('long', 4, '2026-11-25'), { today: '2026-11-26' })).toEqual({
      mode: 'focus',
      completed: 0,
      remainingMs: MODES.focus.ms,
      day: '2026-11-26',
    });
  });

  it('提示文案', () => {
    expect(describeAdvance('focus', 'short')).toBe('专注结束，休息 5 分钟');
    expect(describeAdvance('focus', 'long')).toBe('专注结束，进入长休息 15 分钟');
    expect(describeAdvance('short', 'focus')).toBe('休息结束，准备开始下一个番茄');
  });
});

describe('progressOf', () => {
  it('剩余 → 已过占比，夹在 0–1', () => {
    const d = MODES.focus.ms;
    expect(progressOf(d, d)).toBe(0);
    expect(progressOf(0, d)).toBe(1);
    expect(progressOf(d / 2, d)).toBe(0.5);
    expect(progressOf(-5, d)).toBe(1);
    expect(progressOf(d * 2, d)).toBe(0);
  });

  it('时长非法 / 剩余是脏值按 0 与满时长处理', () => {
    expect(progressOf(1000, 0)).toBe(0);
    expect(progressOf(1000, NaN)).toBe(0);
    expect(progressOf('nope', 1000)).toBe(1);
    expect(progressOf(null, 1000)).toBe(1);
  });
});
