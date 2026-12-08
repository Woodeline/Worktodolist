// 番茄钟的后台计时器 + React 订阅入口。
//
// 为什么把状态放在模块级而不是组件里：用户开始一个番茄后一定会离开工具页去干活，
// 组件卸载时如果计时器跟着停，这个工具就没有意义。模块级 store 在工具页卸载后
// 继续走完当前模式，结束时有系统通知；重新进入工具页时按 endsAt 恢复读数。
//
// 权威时间是 endsAt（绝对时间戳），setInterval 只负责重绘；休眠、切页、刷新
// 都不会让计时漂移。存档走 toolStorage（localStorage），不写 todo.txt。
// 「算」的部分（下一段是什么、读数进度、存档归一）全在 lib/pomodoro.js。
import { useEffect, useMemo, useState } from 'react';
import { invoke, isTauri } from '../lib/runtime.js';
import { loadToolState, saveToolState } from '../lib/toolStorage.js';
import { advance, defaultState, describeAdvance, durationFor, isMode, localDay, normalizeSaved, rollDay } from '../lib/pomodoro.js';

const TOOL_ID = 'pomodoro';
const VERSION = 2;
const TICK_MS = 250;
// 独立窗口主权：独立窗每 2s 写一次心跳，主窗看到心跳就停表；
// 心跳消失（关窗 / 崩溃超时）后主窗从存档重载并恢复。
const OWNER_KEY = 'todolist.pomodoro.owner.v1';
const OWNER_TTL_MS = 6000;
const HEARTBEAT_MS = 2000;
const WATCHDOG_MS = 3000;
const MY_OWNER_ID = `w${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

let state = null;
let timer = null;
let externalOwner = false;
let watchdog = null;
const listeners = new Set();

/* --- 存取与广播 ---------------------------------------------------------- */

function emit() {
  for (const fn of listeners) fn(state);
}

function persist() {
  if (!state) return;
  saveToolState(TOOL_ID, VERSION, {
    mode: state.mode,
    running: state.running,
    endsAt: state.endsAt,
    remainingMs: state.remainingMs,
    completed: state.completed,
    day: state.day,
  });
}

/** 从存档读一份完整状态；读不到或认不出就回到今天的新状态。 */
function loadFresh() {
  const today = localDay();
  const saved = loadToolState(TOOL_ID, VERSION, {
    isValid: (s) => normalizeSaved(s, today) !== null,
  });
  const loaded = rollDay(normalizeSaved(saved, today) || defaultState(today), today);
  return { ...defaultState(today), ...loaded, external: false };
}

export function getPomodoroState() {
  if (!state) state = loadFresh();
  return state;
}

/** 把一次动作落到状态上：合并、落盘、通知订阅者。 */
function commit(patch) {
  state = { ...state, ...patch };
  persist();
  emit();
}

/** 跨天且空闲：回到新一天的「专注 / 0 个」。正在计时则不动，让这段跑完。 */
function rollToToday() {
  const today = localDay();
  const rolled = rollDay(state, today);
  if (rolled === state) return;
  state = { ...rolled, external: false };
  persist();
  emit();
}

/* --- 独立窗口主权 -------------------------------------------------------- */

function readOwner() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(OWNER_KEY);
    if (!raw) return null;
    const owner = JSON.parse(raw);
    if (!owner || typeof owner.id !== 'string' || !Number.isFinite(owner.at)) return null;
    return owner;
  } catch {
    return null;
  }
}

function isExternalOwner() {
  const owner = readOwner();
  return Boolean(owner && owner.id !== MY_OWNER_ID && Date.now() - owner.at < OWNER_TTL_MS);
}

function stopWatchdog() {
  if (watchdog === null) return;
  clearInterval(watchdog);
  watchdog = null;
}

function startWatchdog() {
  if (watchdog !== null || typeof setInterval === 'undefined') return;
  watchdog = setInterval(() => {
    if (!externalOwner) {
      stopWatchdog();
      return;
    }
    if (isExternalOwner()) return;
    // 独立窗关掉 / 崩了：丢掉手里这份旧表，从它留下的存档重载，再把表接回来。
    takeBack();
  }, WATCHDOG_MS);
}

function setExternal(value) {
  externalOwner = value;
  if (value) {
    stopTicker();
    startWatchdog();
  } else {
    stopWatchdog();
  }
  if (state && state.external !== value) {
    state = { ...state, external: value };
    emit();
  }
}

function takeBack() {
  externalOwner = false;
  stopWatchdog();
  stopTicker();
  state = loadFresh();
  emit();
  ensureRunning();
}

/** 动作前确认主权：独立窗在跑就交给它（返回 false）；它刚走掉就现在接回。 */
function claim() {
  if (externalOwner || isExternalOwner()) {
    setExternal(true);
    return false;
  }
  if (state.external) takeBack();
  return true;
}

/* --- 计时 ---------------------------------------------------------------- */

function stopTicker() {
  if (timer === null) return;
  clearInterval(timer);
  timer = null;
}

function startTicker() {
  if (timer !== null) return;
  timer = setInterval(tick, TICK_MS);
}

function notifySystem(title, body) {
  if (isTauri()) {
    invoke('notify', { title, body }).catch(() => {});
    return;
  }
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // 浏览器权限 / 环境不支持：静默，工具页内的 toast 仍然在
  }
}

/** 自然到点：推进到下一段并停表（不自动连跑），提醒走页内 toast 或系统通知。 */
function finish() {
  stopTicker();
  // 写之前再确认一次：两边同时到点时只让 owner 落盘，避免双通知 / 双计数。
  if (!externalOwner && isExternalOwner()) {
    setExternal(true);
    return;
  }
  const today = localDay();
  const from = state.mode;
  const next = advance(state, { countFocus: true, today });
  const type = from === 'focus' ? 'focus-end' : 'break-end';
  const text = describeAdvance(from, next.mode);
  state = {
    ...defaultState(today),
    mode: next.mode,
    running: false,
    endsAt: null,
    remainingMs: next.remainingMs,
    completed: next.completed,
    day: next.day,
    external: false,
    lastEvent: { type, text, at: Date.now() },
  };
  persist();
  emit();

  // 工具页开着且窗口在前台 → 页内 toast；否则（别的页面 / 后台 / 藏到托盘）弹系统通知。
  const pageActive =
    listeners.size > 0
    && typeof document !== 'undefined'
    && document.visibilityState === 'visible'
    && document.hasFocus();
  if (!pageActive) {
    notifySystem(type === 'focus-end' ? '番茄钟 · 专注结束' : '番茄钟 · 休息结束', text);
  }
}

function tick() {
  if (externalOwner || !state || !state.running) {
    stopTicker();
    return;
  }
  const left = Math.max(0, state.endsAt - Date.now());
  if (left <= 0) {
    finish();
    return;
  }
  // 读数按秒变化，250ms 的 tick 不必每次都触发 React 重绘。
  if (Math.ceil(left / 1000) !== Math.ceil(state.remainingMs / 1000)) {
    state = { ...state, remainingMs: left };
    emit();
  }
}

/** 订阅时校准：从存档恢复 running 的表，到点的段立即收尾。 */
function ensureRunning() {
  getPomodoroState();
  if (!claim()) return;
  rollToToday();
  if (!state.running) return;
  const left = Math.max(0, state.endsAt - Date.now());
  if (left <= 0) {
    finish();
    return;
  }
  state = { ...state, remainingMs: left };
  emit();
  startTicker();
}

/* --- 动作 ---------------------------------------------------------------- */

function start() {
  getPomodoroState();
  if (!claim()) return;
  rollToToday(); // 跨天后先从新的一天开始，不能吞掉这次点击
  if (state.running) return;
  const full = durationFor(state.mode);
  const remaining = state.remainingMs > 0 ? Math.min(state.remainingMs, full) : full;
  commit({ running: true, endsAt: Date.now() + remaining, remainingMs: remaining });
  startTicker();
}

function pause() {
  if (!state || !claim() || !state.running) return;
  const left = state.endsAt - Date.now();
  if (left <= 0) {
    finish();
    return;
  }
  stopTicker();
  commit({ running: false, endsAt: null, remainingMs: left });
}

function reset() {
  getPomodoroState();
  if (!claim()) return;
  rollToToday();
  stopTicker();
  commit({ running: false, endsAt: null, remainingMs: durationFor(state.mode) });
}

/** 手动跳过：不计数；跨午夜的段同样按 advance 的规则归到新的一天。 */
function skip() {
  getPomodoroState();
  if (!claim()) return;
  const next = advance(state, { countFocus: false, today: localDay() });
  stopTicker();
  commit({
    mode: next.mode,
    completed: next.completed,
    day: next.day,
    running: false,
    endsAt: null,
    remainingMs: next.remainingMs,
    lastEvent: {
      type: 'skip',
      text: next.mode === 'focus' ? '已跳回专注' : `已跳到${next.mode === 'long' ? '长' : '短'}休息`,
      at: Date.now(),
    },
  });
}

/** 手动切模式：选中即暂停并回到该模式的满时长。 */
function setMode(mode) {
  getPomodoroState();
  if (!claim()) return;
  rollToToday();
  if (!isMode(mode) || state.mode === mode) return;
  stopTicker();
  commit({ mode, running: false, endsAt: null, remainingMs: durationFor(mode) });
}

function toggle() {
  if (state && state.running) pause();
  else start();
}

export const pomodoroActions = Object.freeze({ start, pause, reset, skip, setMode, toggle });

function subscribe(fn) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

// 独立窗口的心跳由 storage 事件传到主窗口；主窗口据此停表，心跳断开再恢复。
if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== OWNER_KEY) return;
    if (event.newValue) {
      let owner = null;
      try {
        owner = JSON.parse(event.newValue);
      } catch {
        return;
      }
      if (
        owner
        && owner.id !== MY_OWNER_ID
        && Number.isFinite(owner.at)
        && Date.now() - owner.at < OWNER_TTL_MS
      ) {
        setExternal(true);
      }
      return;
    }
    if (externalOwner) takeBack();
  });
}

/** 工具页订阅；组件卸载后计时器继续在模块里跑。standalone 时由本窗担任 owner。 */
export function usePomodoro(standalone = false) {
  const [snap, setSnap] = useState(getPomodoroState);

  // 独立窗口每 2s 写心跳；主窗口看到它就停表，不再重复计时 / 通知。
  useEffect(() => {
    if (!standalone || typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return undefined;
    }
    const write = () => {
      try {
        localStorage.setItem(OWNER_KEY, JSON.stringify({ id: MY_OWNER_ID, at: Date.now() }));
      } catch {
        // 隐私模式 / 配额满：主窗口靠 TTL 兜底
      }
    };
    const clear = () => {
      try {
        const owner = readOwner();
        if (owner && owner.id === MY_OWNER_ID) localStorage.removeItem(OWNER_KEY);
      } catch {
        // 关窗时清不掉也无妨：TTL 会让主窗口自动接手
      }
    };
    write();
    const heartbeat = setInterval(write, HEARTBEAT_MS);
    window.addEventListener('beforeunload', clear);
    return () => {
      clearInterval(heartbeat);
      window.removeEventListener('beforeunload', clear);
      clear();
    };
  }, [standalone]);

  useEffect(() => {
    const unsubscribe = subscribe(setSnap);
    ensureRunning();
    return unsubscribe;
  }, []);

  return useMemo(() => ({ ...snap, ...pomodoroActions }), [snap]);
}
