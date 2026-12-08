// 番茄钟 —— 只读工具：专注 25 / 短休 5 / 长休 15，参照稿的三段模式 + 大圆环。
//
// 计时状态在 hooks/usePomodoro.js 的模块级 store 里，所以离开工具页后仍然继续；
// 结束时工具页开着就弹页内 toast，不在本页/不在前台就交给系统通知。不写 todo.txt。
// 这里只管画：读数、圆环、三段模式、底栏三枚控制，以及独立窗口的收起 / 展开。
import { useEffect } from 'react';
import ToolShell from './ToolShell.jsx';
import Icon from '../Icon.jsx';
import { useToolToast } from '../../hooks/useToolShell.js';
import { usePomodoro } from '../../hooks/usePomodoro.js';
import { isTauri, resizeToolWindow } from '../../lib/runtime.js';
import { saveToolWindowMode } from '../../lib/toolWindowMode.js';
import { MODES, MODE_ORDER, durationFor, formatClock, progressOf } from '../../lib/pomodoro.js';

const RING_R = 46;
const RING_C = 2 * Math.PI * RING_R;
/** 挂载时只把最近这段时间内的事件弹成 toast，旧存档里的 lastEvent 不算。 */
const FRESH_EVENT_MS = 5000;

function Ring({ progress }) {
  return (
    <svg className="pomodoro-ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r={RING_R} stroke="var(--pomo-ring-track)" vectorEffect="non-scaling-stroke" />
      {progress > 0 && (
        <circle
          cx="50"
          cy="50"
          r={RING_R}
          stroke="var(--pomo-ring)"
          strokeDasharray={RING_C}
          strokeDashoffset={RING_C * (1 - progress)}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

function ModeTabs({ mode, onSelect }) {
  return (
    <div className="pomodoro-tabs" role="tablist" aria-label="番茄钟模式">
      {MODE_ORDER.map((m) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={mode === m}
          className={'pomodoro-tab' + (mode === m ? ' is-on' : '')}
          onClick={() => onSelect(m)}
        >
          {MODES[m].label}
        </button>
      ))}
    </div>
  );
}

/** 迷你窗顶行：点模式名轮换，右侧展开为标准窗口（显隐由 CSS 按窗口尺寸决定）。 */
function MiniHead({ label, round, onCycle, desktop, onExpand }) {
  return (
    <div className="pomodoro-mini-head">
      <button type="button" className="pomodoro-mini-mode" onClick={onCycle} title="切换模式">
        {label}
        {round > 0 ? ` · #${round}` : ''}
      </button>
      {desktop && (
        <button
          type="button"
          className="pomodoro-mini-expand"
          onClick={onExpand}
          title="展开为标准窗口"
          aria-label="展开为标准窗口"
        >
          <Icon name="maximize-2" size={14} />
        </button>
      )}
    </div>
  );
}

function Controls({ running, canReset, onReset, onToggle, onSkip }) {
  return (
    <div className="pomodoro-foot">
      <button
        type="button"
        className="pomodoro-icon-btn"
        onClick={onReset}
        disabled={!canReset}
        title="重置当前模式"
        aria-label="重置当前模式"
      >
        <Icon name="rotate-ccw" size={20} />
      </button>
      <button
        type="button"
        className="pomodoro-play"
        onClick={onToggle}
        title={running ? '暂停' : '开始'}
        aria-label={running ? '暂停' : '开始'}
      >
        <Icon name={running ? 'pause' : 'play'} size={24} />
      </button>
      <button
        type="button"
        className="pomodoro-icon-btn pomodoro-skip"
        onClick={onSkip}
        title="跳过当前模式"
        aria-label="跳过当前模式"
      >
        <Icon name="skip-forward" size={20} />
      </button>
    </div>
  );
}

/** 空格开 / 暂：焦点在输入框或按钮上时不抢（按钮上的空格由按钮自己响应）。 */
function useSpaceToggle(enabled, onToggle) {
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (e) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (
        t
        && (t.tagName === 'BUTTON'
          || t.tagName === 'INPUT'
          || t.tagName === 'TEXTAREA'
          || t.tagName === 'SELECT'
          || t.isContentEditable)
      ) {
        return;
      }
      e.preventDefault(); // 别让页面滚动
      onToggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, onToggle]);
}

export default function PomodoroTool({ standalone = false }) {
  const { toast, showToast } = useToolToast();
  const {
    mode,
    running,
    remainingMs,
    completed,
    external,
    lastEvent,
    toggle,
    reset,
    skip,
    setMode,
  } = usePomodoro(standalone);

  const duration = durationFor(mode);
  const remaining = Math.max(0, Math.min(duration, remainingMs));
  const progress = progressOf(remainingMs, duration);
  const label = MODES[mode].label;
  const round = mode === 'focus' ? completed + 1 : completed;
  const canReset = running || remaining < duration;
  const desktop = isTauri();

  useEffect(() => {
    if (!lastEvent || Date.now() - lastEvent.at > FRESH_EVENT_MS) return;
    showToast(lastEvent.text);
  }, [lastEvent, showToast]);

  useSpaceToggle(!external, toggle);

  const setCompact = async (next) => {
    saveToolWindowMode('pomodoro', next ? 'compact' : 'standard');
    if (!desktop) return;
    try {
      await resizeToolWindow('pomodoro', next);
    } catch {
      // 窗口可能刚被关掉；偏好已经写了，下次打开按新模式
    }
  };

  const cycleMode = () => {
    const i = MODE_ORDER.indexOf(mode);
    setMode(MODE_ORDER[(i + 1) % MODE_ORDER.length]);
  };

  if (!standalone && external) {
    return (
      <ToolShell layout="workbench">
        <div className="tool-empty">
          <b>番茄钟正在独立窗口中运行</b>
          关闭独立窗口后会自动回到这里。
        </div>
      </ToolShell>
    );
  }

  return (
    <ToolShell layout="workbench" toast={toast}>
      <div className="tool-sec pomodoro-stage">
        {standalone && (
          <MiniHead
            label={label}
            round={round}
            onCycle={cycleMode}
            desktop={desktop}
            onExpand={() => setCompact(false)}
          />
        )}

        {standalone && desktop && (
          <button
            type="button"
            className="pomodoro-compact"
            onClick={() => setCompact(true)}
            title="收起为迷你窗口"
            aria-label="收起为迷你窗口"
          >
            <Icon name="minimize-2" size={14} />
          </button>
        )}

        <ModeTabs mode={mode} onSelect={setMode} />

        <div className="pomodoro-dial">
          <Ring progress={progress} />
          <div className="pomodoro-read">
            <div
              className="pomodoro-clock"
              role="timer"
              aria-label={`${label}剩余 ${formatClock(remaining)}`}
            >
              {formatClock(remaining)}
            </div>
            {round > 0 && <span className="pomodoro-round">#{round}</span>}
          </div>
        </div>

        <div className="pomodoro-mini-track" aria-hidden="true">
          <span style={{ width: `${progress * 100}%` }} />
        </div>

        <Controls
          running={running}
          canReset={canReset}
          onReset={reset}
          onToggle={toggle}
          onSkip={skip}
        />
      </div>
    </ToolShell>
  );
}
