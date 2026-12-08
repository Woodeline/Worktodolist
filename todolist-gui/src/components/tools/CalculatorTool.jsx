// 标准四则计算器 —— 键帽、显示屏、历史与键盘；算的逻辑全在 lib/calculator.js。
//
// 算式与历史放在同一个 reducer 里：一次按键要么整体生效，要么原地不动，
// 不会出现「算式进了、历史没进」的半步。历史走 toolStorage（localStorage），
// 不写 todo.txt；离开工具页再回来历史还在。
import { useEffect, useReducer } from 'react';
import ToolShell from './ToolShell.jsx';
import Icon from '../Icon.jsx';
import { useToolToast } from '../../hooks/useToolShell.js';
import { loadToolState, saveToolState } from '../../lib/toolStorage.js';
import {
  EMPTY,
  calculate,
  displayExpression,
  displayValue,
  formatNumber,
  historyEntry,
  normalizeHistory,
  pushHistory,
} from '../../lib/calculator.js';

const TOOL_ID = 'calculator';
const VERSION = 1;

/** 键盘 → 状态机按键；小键盘的 Enter / 逗号与主键盘同义。 */
const KEY_MAP = Object.freeze({
  0: '0',
  1: '1',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  '.': '.',
  ',': '.',
  '+': '+',
  '-': '-',
  '*': 'x',
  x: 'x',
  X: 'x',
  '/': '÷',
  Enter: '=',
  '=': '=',
  Backspace: 'BACK',
  Delete: 'AC',
  c: 'AC',
  C: 'AC',
  '%': '%',
  F9: '+/-',
});

const KEYS = [
  { label: 'AC', key: 'AC', kind: 'util' },
  { label: '±', key: '+/-', kind: 'util', aria: '正负号' },
  { label: '%', key: '%', kind: 'util' },
  { label: '÷', key: '÷', kind: 'op', aria: '除' },
  { label: '7', key: '7' },
  { label: '8', key: '8' },
  { label: '9', key: '9' },
  { label: '×', key: 'x', kind: 'op', aria: '乘' },
  { label: '4', key: '4' },
  { label: '5', key: '5' },
  { label: '6', key: '6' },
  { label: '−', key: '-', kind: 'op', aria: '减' },
  { label: '1', key: '1' },
  { label: '2', key: '2' },
  { label: '3', key: '3' },
  { label: '+', key: '+', kind: 'op', aria: '加' },
  { label: '0', key: '0', span: 2 },
  { label: '.', key: '.' },
  { label: '=', key: '=', kind: 'eq', aria: '等于' },
];

function loadSession() {
  const saved = loadToolState(TOOL_ID, VERSION, { isValid: (s) => Array.isArray(s.history) });
  return { calc: { ...EMPTY }, history: normalizeHistory(saved ? saved.history : []) };
}

/**
 * @param {{calc:object,history:object[]}} session
 * @param {string|{type:string}} action 字符串 = 一次按键；对象 = 非按键动作
 */
function reducer(session, action) {
  if (typeof action !== 'string') {
    if (action.type === 'recall') {
      return { ...session, calc: { ...EMPTY, total: action.result } };
    }
    if (action.type === 'clear-history') return { ...session, history: [] };
    return session;
  }
  const calc = calculate(session.calc, action);
  if (calc === session.calc) return session;
  const entry = historyEntry(session.calc, action, calc);
  return { calc, history: entry ? pushHistory(session.history, entry) : session.history };
}

function CalculatorKey({ k, onPress }) {
  const className =
    'calculator-key' + (k.kind ? ` is-${k.kind}` : '') + (k.span === 2 ? ' span-2' : '');
  return (
    <button
      type="button"
      className={className}
      onClick={() => onPress(k.key)}
      aria-label={k.aria || k.label}
      title={k.label}
    >
      {k.label}
    </button>
  );
}

function HistoryPanel({ history, onRecall, onClear }) {
  return (
    <section className="tool-sec calculator-history">
      <div className="calculator-history-head">
        <h3 className="tool-sec-title">历史</h3>
        <button type="button" className="btn btn-sm" onClick={onClear} disabled={history.length === 0}>
          清空
        </button>
      </div>
      {history.length === 0 ? (
        <p className="calculator-empty">还没有计算记录。</p>
      ) : (
        <div className="calculator-history-list">
          {history.map((h, i) => (
            <button
              key={`${h.at ?? 't'}-${i}`}
              type="button"
              className="calculator-history-row"
              onClick={() => onRecall(h)}
              title="回填这个结果"
            >
              <span className="calculator-history-expr">{h.expr} =</span>
              <span className="calculator-history-result">{formatNumber(h.result)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export default function CalculatorTool() {
  const { toast, showToast } = useToolToast();
  const [session, dispatch] = useReducer(reducer, undefined, loadSession);
  const { calc, history } = session;

  useEffect(() => {
    saveToolState(TOOL_ID, VERSION, { history });
  }, [history]);

  const blurFocus = () => {
    const el = typeof document !== 'undefined' ? document.activeElement : null;
    if (el && typeof el.blur === 'function') el.blur();
  };

  // 键盘直达：焦点在卡片内、或在 body 上（工具刚打开）时收键；
  // 焦点在工具页别处（返回按钮等）或在输入框里时不抢。
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      const inCard = Boolean(active && active.closest && active.closest('.calculator-card'));
      const onBody = !active || active === document.body;
      if (!inCard && !onBody) return;
      const key = KEY_MAP[e.key];
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();
      dispatch(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const copyResult = async () => {
    const text = displayValue(calc);
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      showToast('已复制');
    } catch {
      showToast('复制失败');
    }
  };

  const recall = (entry) => {
    dispatch({ type: 'recall', result: entry.result });
    blurFocus(); // 焦点回到 body，键盘可以继续输入
  };

  return (
    <ToolShell layout="workbench" toast={toast}>
      <div className="calculator-layout">
        <section className="tool-sec calculator-card">
          <div className="calculator-display">
            <div className="calculator-display-top">
              <span className="calculator-expr">{displayExpression(calc)}</span>
              <button
                type="button"
                className="calculator-copy"
                onClick={copyResult}
                title="复制结果"
                aria-label="复制结果"
              >
                <Icon name="copy" size={16} />
              </button>
              <button
                type="button"
                className="calculator-back"
                onClick={() => dispatch('BACK')}
                title="退格"
                aria-label="退格"
              >
                <Icon name="backspace" size={16} />
              </button>
            </div>
            <div
              className={'calculator-value' + (calc.error ? ' is-error' : '')}
              role="status"
              aria-live="polite"
            >
              {displayValue(calc)}
            </div>
          </div>

          <div className="calculator-keys">
            {KEYS.map((k) => (
              <CalculatorKey key={k.key} k={k} onPress={dispatch} />
            ))}
          </div>
        </section>

        <HistoryPanel
          history={history}
          onRecall={recall}
          onClear={() => {
            dispatch({ type: 'clear-history' });
            blurFocus();
          }}
        />
      </div>
    </ToolShell>
  );
}
