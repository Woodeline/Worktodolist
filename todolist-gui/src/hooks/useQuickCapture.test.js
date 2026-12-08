// 全局快速捕获 hook 的源码边界（无 jsdom：监听行为跑不起来，壳侧由 Rust 单测/实跑覆盖）。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUICK_CAPTURE_EVENT } from './useQuickCapture.js';

const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'useQuickCapture.js'), 'utf8');

describe('useQuickCapture', () => {
  it('事件名与壳侧 emit 的那条一致', () => {
    expect(QUICK_CAPTURE_EVENT).toBe('shell://quick-capture');
    const rust = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), '../../src-tauri/src/lib.rs'),
      'utf8'
    );
    expect(rust).toContain('"shell://quick-capture"');
  });

  it('浏览器里整体空转（不产生 IPC）', () => {
    expect(src).toContain('if (!isTauri()) return undefined;');
  });

  it('监听只建立一次：回调放 ref，不进依赖表', () => {
    expect(src).toContain('cbRef');
    expect(src).toContain('}, []);');
  });

  it('卸载时取消监听，竞态下也不漏', () => {
    expect(src).toContain('cancelled');
    expect(src).toContain('if (off) off();');
  });

  it('拿不到事件通道时静默降级，不抛给渲染', () => {
    expect(src).toContain('.catch(');
  });
});
