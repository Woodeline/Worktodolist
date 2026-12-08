// 番茄钟的纯逻辑 —— 三种模式、读数、阶段推进、存档归一。
//
// 只放"算"的部分，不碰 timers / localStorage / 通知；那些在 hooks/usePomodoro.js。
// 这样模式切换和跨天规则可以在 node 里直接单测，不需要 React 或浏览器。
export const MODES = {
  focus: { label: '专注', ms: 25 * 60 * 1000 },
  short: { label: '短休息', ms: 5 * 60 * 1000 },
  long: { label: '长休息', ms: 15 * 60 * 1000 },
};

export const MODE_ORDER = ['focus', 'short', 'long'];
export const LONG_BREAK_EVERY = 4;

const pad = (n) => String(n).padStart(2, '0');

export function isMode(mode) {
  return Boolean(MODES[mode]);
}

/** 本机日期 YYYY-MM-DD（与 todo.txt 的日期口径一致）。 */
export function localDay(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function defaultState(day = localDay()) {
  return {
    mode: 'focus',
    running: false,
    endsAt: null,
    remainingMs: MODES.focus.ms,
    completed: 0,
    day,
    lastEvent: null,
  };
}

export function durationFor(mode) {
  return (MODES[mode] || MODES.focus).ms;
}

/** 毫秒 → mm:ss；向上取整到秒，避免最后一秒提前跳到 00:00。 */
export function formatClock(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/**
 * 推进到下一模式。
 * @param {'focus'|'short'|'long'} mode
 * @param {number} completed 已完成的专注段数
 * @param {boolean} countFocus 本次结束是否算完成一个番茄（手动跳过不算）
 */
export function nextMode(mode, completed, countFocus = true) {
  if (mode === 'focus') {
    const nextCompleted = completed + (countFocus ? 1 : 0);
    const next = countFocus && nextCompleted % LONG_BREAK_EVERY === 0 ? 'long' : 'short';
    return { mode: next, completed: nextCompleted, durationMs: durationFor(next) };
  }
  return { mode: 'focus', completed, durationMs: durationFor('focus') };
}

/** 读存档时的结构校验与夹紧；不认识的状态返回 null，调用方回落到 defaultState。 */
export function normalizeSaved(saved, today = localDay()) {
  if (!saved || typeof saved !== 'object') return null;
  const mode = isMode(saved.mode) ? saved.mode : null;
  if (!mode) return null;

  const completed = Number.isInteger(saved.completed) && saved.completed >= 0 ? saved.completed : 0;
  const running = saved.running === true;
  const endsAt = Number.isFinite(saved.endsAt) ? saved.endsAt : null;
  if (running && endsAt === null) return null;

  const duration = durationFor(mode);
  const rawRemaining = Number.isFinite(saved.remainingMs) ? saved.remainingMs : duration;
  const remainingMs = Math.min(duration, Math.max(0, rawRemaining));
  const day = typeof saved.day === 'string' && saved.day ? saved.day : today;

  return { mode, running, endsAt: running ? endsAt : null, remainingMs, completed, day, lastEvent: null };
}

/** 跨天且空闲时回到「专注 / 0 个」；正在计时则不打断，让当前这段跑完。 */
export function rollDay(state, today = localDay()) {
  if (!state || !today || state.day === today || state.running) return state;
  return defaultState(today);
}

/**
 * 一段结束后的下一段（自然结束与手动跳过共用同一套规则）。
 *
 * @param {object} state 当前状态（读 mode / completed / day）
 * @param {{countFocus?:boolean, today?:string}} [opts]
 *   countFocus=false 是手动跳过，专注段不计数；
 *   today 与 state.day 不同说明这段跨了午夜：跑着的那段算进新的一天，
 *   长休按新一天的计数判定，不沿用昨天的「第 4 个」。
 * @returns {{mode:string, completed:number, remainingMs:number, day:string}}
 */
export function advance(state, { countFocus = true, today = localDay() } = {}) {
  const crossed = Boolean(today) && today !== state.day;
  if (!crossed) {
    const next = nextMode(state.mode, state.completed, countFocus);
    return {
      mode: next.mode,
      completed: next.completed,
      remainingMs: next.durationMs,
      day: state.day || today,
    };
  }
  if (state.mode !== 'focus') {
    return { mode: 'focus', completed: 0, remainingMs: MODES.focus.ms, day: today };
  }
  const completed = countFocus ? 1 : 0;
  const mode = countFocus && completed % LONG_BREAK_EVERY === 0 ? 'long' : 'short';
  return { mode, completed, remainingMs: durationFor(mode), day: today };
}

/** 一段结束 / 跳过时的提示文案（页内 toast 与系统通知共用）。 */
export function describeAdvance(fromMode, toMode) {
  if (fromMode === 'focus') {
    const minutes = Math.round(durationFor(toMode) / 60000);
    return `专注结束，${toMode === 'long' ? '进入长休息' : '休息'} ${minutes} 分钟`;
  }
  return '休息结束，准备开始下一个番茄';
}

/** 读数进度 0–1：已过时间占比；时长非法按 0，剩余夹在 [0, duration]。 */
export function progressOf(remainingMs, durationMs) {
  if (!(durationMs > 0)) return 0;
  const left = Math.min(durationMs, Math.max(0, Number(remainingMs) || 0));
  return (durationMs - left) / durationMs;
}
