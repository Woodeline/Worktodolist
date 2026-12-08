// 番茄钟渲染冒烟：参照稿的三段模式、25:00、#1、圆环和底栏三枚控制必须在首屏。
// 计时器的状态机由 lib/pomodoro.test.js / hooks/usePomodoro.test.js 锁。
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import PomodoroTool from './PomodoroTool.jsx';

const render = () => renderToStaticMarkup(<PomodoroTool />);

describe('PomodoroTool', () => {
  it('首屏是专注 25:00 + #1', () => {
    const html = render();
    expect(html).toContain('pomodoro-stage');
    expect(html).toContain('pomodoro-tabs');
    expect(html).toContain('25:00');
    expect(html).toContain('>#1<');
  });

  it('三段模式按 专注 / 短休息 / 长休息 排列', () => {
    const html = render();
    expect(html).toContain('role="tablist"');
    expect(html).toContain('>专注</button>');
    expect(html).toContain('>短休息</button>');
    expect(html).toContain('>长休息</button>');
    expect(html).toContain('aria-selected="true"');
  });

  it('计时器有圆环与无障碍读数', () => {
    const html = render();
    expect(html).toContain('pomodoro-ring');
    expect(html).toContain('role="timer"');
    expect(html).toContain('aria-label="专注剩余 25:00"');
  });

  it('底栏是重置 / 开始 / 跳过三枚控制', () => {
    const html = render();
    expect(html).toContain('aria-label="重置当前模式"');
    expect(html).toContain('aria-label="开始"');
    expect(html).toContain('aria-label="跳过当前模式"');
    expect(html).toContain('pomodoro-play');
  });

  it('独立窗口带迷你头与线性进度元素（由窗口尺寸决定显隐）', () => {
    const html = renderToStaticMarkup(<PomodoroTool standalone />);
    expect(html).toContain('pomodoro-mini-head');
    expect(html).toContain('pomodoro-mini-track');
    expect(html).toContain('pomodoro-mini-mode');
  });
});
