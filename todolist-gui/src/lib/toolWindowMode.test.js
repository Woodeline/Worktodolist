import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadToolWindowMode, saveToolWindowMode } from './toolWindowMode';

const memory = new Map();
const fakeStorage = {
  getItem: (k) => (memory.has(k) ? memory.get(k) : null),
  setItem: (k, v) => memory.set(k, String(v)),
  removeItem: (k) => memory.delete(k),
};

beforeEach(() => {
  memory.clear();
  globalThis.localStorage = fakeStorage;
});

afterEach(() => {
  delete globalThis.localStorage;
});

describe('toolWindowMode', () => {
  it('默认 standard；保存 compact 后读回 compact', () => {
    expect(loadToolWindowMode('pomodoro')).toBe('standard');
    saveToolWindowMode('pomodoro', 'compact');
    expect(loadToolWindowMode('pomodoro')).toBe('compact');
  });

  it('只影响指定工具，切回 standard 会删掉该键', () => {
    saveToolWindowMode('pomodoro', 'compact');
    saveToolWindowMode('calculator', 'compact');
    expect(loadToolWindowMode('pomodoro')).toBe('compact');
    expect(loadToolWindowMode('calculator')).toBe('compact');
    saveToolWindowMode('pomodoro', 'standard');
    expect(loadToolWindowMode('pomodoro')).toBe('standard');
    expect(loadToolWindowMode('calculator')).toBe('compact');
  });

  it('坏 JSON / 非对象不炸，回落 standard', () => {
    memory.set('worktodolist.tool-window-mode.v1', '{坏');
    expect(loadToolWindowMode('pomodoro')).toBe('standard');
    memory.set('worktodolist.tool-window-mode.v1', '[]');
    expect(loadToolWindowMode('pomodoro')).toBe('standard');
  });
});