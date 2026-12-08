// 番茄钟后台 store 的状态机：组件卸载后计时器仍然在模块里跑，这一层必须能单测。
// 用假时钟推进，验证「专注 → 短休 / 计数 / 暂停不走 / 跳过不计数 / 手动切长休」，
// 以及从存档恢复、跨午夜、独立窗口主权（心跳与 TTL 兜底）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DAY = new Date(2026, 10, 26, 9, 0, 0);
const FOCUS_MS = 25 * 60 * 1000;
const SHORT_MS = 5 * 60 * 1000;
const LONG_MS = 15 * 60 * 1000;
const STORE_KEY = 'todolist.tool.pomodoro.v2';
const OWNER_KEY = 'todolist.pomodoro.owner.v1';

const memory = new Map();
const setItem = (k, v) => memory.set(k, String(v));
const fakeStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem,
  removeItem: (k) => memory.delete(k),
};

async function freshStore() {
  vi.resetModules();
  return import('./usePomodoro.js');
}

const saved = () => JSON.parse(memory.get(STORE_KEY) || 'null');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(DAY);
  memory.clear();
  globalThis.localStorage = fakeStorage;
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  delete globalThis.localStorage;
  fakeStorage.setItem = setItem;
});

describe('pomodoro store', () => {
  it('专注 25 分钟后自动进入 5 分钟短休，并计 1 个番茄', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    expect(getPomodoroState().running).toBe(true);

    vi.advanceTimersByTime(FOCUS_MS);
    const s = getPomodoroState();
    expect(s.mode).toBe('short');
    expect(s.running).toBe(false);
    expect(s.completed).toBe(1);
    expect(s.remainingMs).toBe(SHORT_MS);
    expect(s.lastEvent.type).toBe('focus-end');
    expect(s.lastEvent.text).toBe('专注结束，休息 5 分钟');
  });

  it('暂停后时间不再走，继续时从剩余时间接着跑', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    vi.advanceTimersByTime(2 * 60 * 1000);
    pomodoroActions.pause();

    const left = getPomodoroState().remainingMs;
    expect(left).toBeLessThan(FOCUS_MS);
    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(getPomodoroState().remainingMs).toBe(left);

    pomodoroActions.start();
    vi.advanceTimersByTime(1000);
    expect(getPomodoroState().running).toBe(true);
    expect(getPomodoroState().remainingMs).toBeLessThan(left);
  });

  it('手动跳过专注不计数，直接进入短休', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.skip();
    const s = getPomodoroState();
    expect(s.mode).toBe('short');
    expect(s.completed).toBe(0);
    expect(s.remainingMs).toBe(SHORT_MS);
  });

  it('手动切长休：暂停并回到 15 分钟满时长', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    vi.advanceTimersByTime(1000);
    pomodoroActions.setMode('long');
    const s = getPomodoroState();
    expect(s.mode).toBe('long');
    expect(s.running).toBe(false);
    expect(s.remainingMs).toBe(LONG_MS);
  });

  it('每 4 个番茄进长休；长休结束回专注且计数不变', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    for (let i = 0; i < 3; i += 1) {
      pomodoroActions.start();
      vi.advanceTimersByTime(FOCUS_MS + 1000);
      pomodoroActions.skip(); // 短休 → 专注
    }
    pomodoroActions.start();
    vi.advanceTimersByTime(FOCUS_MS + 1000);
    let s = getPomodoroState();
    expect(s.mode).toBe('long');
    expect(s.completed).toBe(4);

    pomodoroActions.start();
    vi.advanceTimersByTime(LONG_MS + 1000);
    s = getPomodoroState();
    expect(s.mode).toBe('focus');
    expect(s.completed).toBe(4);
    expect(s.running).toBe(false);
  });

  it('重置：计时中回到满时长并停表；空闲且满时长时仍可调用且无副作用', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.reset();
    expect(getPomodoroState().running).toBe(false);
    expect(getPomodoroState().remainingMs).toBe(FOCUS_MS);

    pomodoroActions.start();
    vi.advanceTimersByTime(3 * 60 * 1000);
    pomodoroActions.reset();
    expect(getPomodoroState().running).toBe(false);
    expect(getPomodoroState().remainingMs).toBe(FOCUS_MS);
    vi.advanceTimersByTime(60 * 1000);
    expect(getPomodoroState().remainingMs).toBe(FOCUS_MS);
  });

  it('非法模式与重复切换不改状态', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    pomodoroActions.setMode('focus'); // 同一模式：不打断
    expect(getPomodoroState().running).toBe(true);
    pomodoroActions.setMode('nap'); // 陌生模式：忽略
    expect(getPomodoroState().running).toBe(true);
    expect(getPomodoroState().mode).toBe('focus');
  });
});

describe('pomodoro store · 存档与跨天', () => {
  it('新模块按存档恢复运行中的表，到点后照常收尾', async () => {
    memory.set(
      STORE_KEY,
      JSON.stringify({
        v: 2,
        mode: 'short',
        running: true,
        endsAt: DAY.getTime() + 60_000,
        remainingMs: 60_000,
        completed: 2,
        day: '2026-11-26',
      })
    );
    const { pomodoroActions, getPomodoroState } = await freshStore();
    expect(getPomodoroState().running).toBe(true);
    expect(getPomodoroState().completed).toBe(2);

    pomodoroActions.toggle(); // 暂停 → 继续，表从 endsAt 接上
    pomodoroActions.toggle();
    vi.advanceTimersByTime(61_000);
    const s = getPomodoroState();
    expect(s.mode).toBe('focus');
    expect(s.completed).toBe(2);
    expect(s.running).toBe(false);
    expect(saved().mode).toBe('focus');
  });

  it('坏 JSON / 陌生模式 / 运行中却没有 endsAt → 回到默认', async () => {
    const cases = ['{坏', JSON.stringify({ v: 2, mode: 'nap' }), JSON.stringify({ v: 2, mode: 'focus', running: true })];
    for (const raw of cases) {
      memory.set(STORE_KEY, raw);
      const { getPomodoroState } = await freshStore();
      const s = getPomodoroState();
      expect(s.mode).toBe('focus');
      expect(s.running).toBe(false);
      expect(s.completed).toBe(0);
      expect(s.remainingMs).toBe(FOCUS_MS);
    }
  });

  it('跨天后空闲的存档回到专注 / 0 个；跨午夜跑着的那段算进新的一天', async () => {
    vi.setSystemTime(new Date(2026, 10, 26, 23, 50, 0));
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    expect(getPomodoroState().day).toBe('2026-11-26');

    vi.advanceTimersByTime(FOCUS_MS); // 00:15
    const s = getPomodoroState();
    expect(s.day).toBe('2026-11-27');
    expect(s.mode).toBe('short');
    expect(s.completed).toBe(1);
  });

  it('空闲跨天后再点开始：从新一天的专注 / 0 个起', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    vi.advanceTimersByTime(FOCUS_MS + 1000);
    expect(getPomodoroState().completed).toBe(1);
    vi.setSystemTime(new Date(2026, 10, 27, 9, 0, 0));
    pomodoroActions.start();
    const s = getPomodoroState();
    expect(s.day).toBe('2026-11-27');
    expect(s.mode).toBe('focus');
    expect(s.completed).toBe(0);
    expect(s.running).toBe(true);
  });

  it('localStorage 写不进去时照样能计时（只是不落盘）', async () => {
    fakeStorage.setItem = () => {
      throw new Error('QuotaExceeded');
    };
    const { pomodoroActions, getPomodoroState } = await freshStore();
    expect(() => pomodoroActions.start()).not.toThrow();
    vi.advanceTimersByTime(FOCUS_MS + 1000);
    expect(getPomodoroState().mode).toBe('short');
    expect(getPomodoroState().completed).toBe(1);
  });
});

describe('pomodoro store · 独立窗口主权', () => {
  /** 独立窗当时正在跑的存档（它每 2s 写心跳）。 */
  const seedStandaloneRunning = (endsInMs) => {
    memory.set(
      STORE_KEY,
      JSON.stringify({
        v: 2,
        mode: 'focus',
        running: true,
        endsAt: Date.now() + endsInMs,
        remainingMs: endsInMs,
        completed: 1,
        day: '2026-11-26',
      })
    );
    memory.set(OWNER_KEY, JSON.stringify({ id: 'standalone', at: Date.now() }));
  };

  it('看到独立窗心跳：主窗显示占位、动作不生效、不抢着收尾；心跳消失后从存档接回', async () => {
    seedStandaloneRunning(10 * 60 * 1000);
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.toggle(); // 主窗点暂停：被独立窗挡下
    expect(getPomodoroState().external).toBe(true);
    pomodoroActions.reset();
    expect(getPomodoroState().external).toBe(true);
    expect(saved().running).toBe(true); // 存档没被主窗改写

    // 心跳还在：主窗一直旁观
    vi.advanceTimersByTime(3000);
    expect(getPomodoroState().external).toBe(true);

    // 心跳过期（关窗 / 崩溃）：watchdog 3s 一轮，TTL 6s → 接回并继续走
    vi.advanceTimersByTime(4000);
    expect(getPomodoroState().external).toBe(false);
    expect(getPomodoroState().running).toBe(true);
    expect(getPomodoroState().completed).toBe(1);

    vi.advanceTimersByTime(10 * 60 * 1000);
    expect(getPomodoroState().mode).toBe('short');
    expect(getPomodoroState().completed).toBe(2);
  });

  it('过期的旧心跳不算数，主窗照常开始', async () => {
    memory.set(OWNER_KEY, JSON.stringify({ id: 'gone', at: DAY.getTime() - 7000 }));
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    expect(getPomodoroState().external).toBe(false);
    expect(getPomodoroState().running).toBe(true);
  });

  it('心跳是坏 JSON / 缺字段时不算数', async () => {
    for (const raw of ['{坏', JSON.stringify({ at: DAY.getTime() }), JSON.stringify({ id: 'x', at: 'now' })]) {
      memory.set(OWNER_KEY, raw);
      const { pomodoroActions, getPomodoroState } = await freshStore();
      pomodoroActions.start();
      expect(getPomodoroState().external).toBe(false);
      vi.clearAllTimers();
    }
  });

  it('到点时若独立窗刚接管，主窗不重复收尾；心跳断了再由主窗补上', async () => {
    const { pomodoroActions, getPomodoroState } = await freshStore();
    pomodoroActions.start();
    // 独立窗在到点前一刻接管：写下心跳
    vi.setSystemTime(DAY.getTime() + FOCUS_MS - 500);
    memory.set(OWNER_KEY, JSON.stringify({ id: 'standalone', at: Date.now() }));
    vi.advanceTimersByTime(1000);
    expect(getPomodoroState().external).toBe(true);
    expect(saved().completed).toBe(0); // 没写存档
    expect(saved().mode).toBe('focus');

    vi.advanceTimersByTime(7000); // 心跳过期
    expect(getPomodoroState().external).toBe(false);
    expect(getPomodoroState().mode).toBe('short');
    expect(getPomodoroState().completed).toBe(1);
  });
});
