import { afterEach, describe, expect, it, vi } from 'vitest';
import { readAutostart, writeAutostart } from './autostart.js';

const originalWindow = globalThis.window;

function stubShell(invoke) {
  globalThis.window = { __TAURI__: { core: { invoke } } };
}

afterEach(() => {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
});

describe('不在壳内（浏览器 / 单测）', () => {
  it('读状态是 false，且不打 IPC', async () => {
    const invoke = vi.fn();
    globalThis.window = {};
    expect(await readAutostart()).toBe(false);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('写状态不抛错，也返回 false', async () => {
    globalThis.window = {};
    expect(await writeAutostart(true)).toBe(false);
  });
});

describe('在壳内', () => {
  it('读状态走 plugin:autostart|is_enabled', async () => {
    const invoke = vi.fn(async () => true);
    stubShell(invoke);
    expect(await readAutostart()).toBe(true);
    expect(invoke).toHaveBeenCalledWith('plugin:autostart|is_enabled', {});
  });

  it('写开：先 enable 再回读真实状态', async () => {
    const invoke = vi.fn(async (cmd) => (cmd === 'plugin:autostart|is_enabled' ? true : null));
    stubShell(invoke);
    expect(await writeAutostart(true)).toBe(true);
    expect(invoke.mock.calls.map((c) => c[0])).toEqual([
      'plugin:autostart|enable',
      'plugin:autostart|is_enabled',
    ]);
  });

  it('写关：走 disable', async () => {
    const invoke = vi.fn(async () => false);
    stubShell(invoke);
    expect(await writeAutostart(false)).toBe(false);
    expect(invoke.mock.calls[0][0]).toBe('plugin:autostart|disable');
  });

  it('登记失败时抛错，调用方据此回滚开关', async () => {
    const invoke = vi.fn(async (cmd) => {
      if (cmd === 'plugin:autostart|enable') throw new Error('denied');
      return false;
    });
    stubShell(invoke);
    await expect(writeAutostart(true)).rejects.toThrow('denied');
  });
});
