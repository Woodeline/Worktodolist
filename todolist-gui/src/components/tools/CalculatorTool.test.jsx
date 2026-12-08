// 计算器渲染冒烟：显示屏、四则键帽、退格和历史空态必须在首屏。
// 状态机由 lib/calculator.test.js 锁，这里只防「壳接上了但键帽/显示器没渲染」。
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CalculatorTool from './CalculatorTool.jsx';

const render = () => renderToStaticMarkup(<CalculatorTool />);

describe('CalculatorTool', () => {
  it('首屏有显示屏与 0', () => {
    const html = render();
    expect(html).toContain('calculator-layout');
    expect(html).toContain('calculator-value');
    expect(html).toContain('>0<');
    expect(html).toContain('role="status"');
  });

  it('四则键帽齐全（AC / ± / % / ÷ / × / − / + / =）', () => {
    const html = render();
    for (const label of ['AC', '±', '%', '÷', '7', '×', '−', '+', '=']) {
      expect(html).toContain(`>${label}</button>`);
    }
    expect(html).toContain('aria-label="正负号"');
    expect(html).toContain('aria-label="等于"');
  });

  it('有退格、复制结果、历史空态与清空按钮', () => {
    const html = render();
    expect(html).toContain('aria-label="退格"');
    expect(html).toContain('aria-label="复制结果"');
    expect(html).toContain('历史');
    expect(html).toContain('还没有计算记录。');
    expect(html).toContain('清空');
  });

  it('键帽 4×5 共 19 枚，0 占两格，等号用语义名', () => {
    const html = render();
    expect(html.match(/class="calculator-key[ "]/g)).toHaveLength(19);
    expect(html).toContain('span-2');
    expect(html).toContain('aria-label="等于"');
  });
});