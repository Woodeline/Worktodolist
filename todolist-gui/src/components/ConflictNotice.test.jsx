// 冲突提示条：非模态、可键盘到达、不抢焦点。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import ConflictNotice from './ConflictNotice.jsx';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'ConflictNotice.jsx'), 'utf8');

const store = {
  conflict: true,
  resolveConflictUseDisk: () => {},
  resolveConflictKeepLocal: () => {},
};

describe('冲突提示条', () => {
  it('没有冲突时不渲染', () => {
    expect(renderToStaticMarkup(<ConflictNotice store={{ conflict: false }} />)).toBe('');
  });

  it('两个决定都还在，且各自接到 store 的解决函数', () => {
    const html = renderToStaticMarkup(<ConflictNotice store={store} />);
    expect(html).toContain('采用文件内容');
    expect(html).toContain('保留本地并覆盖');
    expect(src).toContain('store.resolveConflictUseDisk');
    expect(src).toContain('store.resolveConflictKeepLocal');
  });

  it('是 alert 而不是 dialog：没有遮罩、不抢焦点', () => {
    const html = renderToStaticMarkup(<ConflictNotice store={store} />);
    expect(html).toContain('role="alert"');
    expect(html).not.toContain('aria-modal');
    expect(src).not.toContain('className="modal"');
    expect(src).not.toContain('autoFocus');
  });

  it('按钮可被 Tab 到达（没有 tabIndex=-1）', () => {
    expect(src).not.toContain('tabIndex={-1}');
  });
});
