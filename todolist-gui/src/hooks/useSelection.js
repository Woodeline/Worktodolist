// 列表多选（视图状态：不落盘、不进 store）。
//
// 三种手势走同一个入口 gesture(orderedIds, id, mode)：
//   'toggle'  Ctrl/Cmd + 点击 → 切换这一条
//   'range'   Shift + 点击   → 从上一次点的那条到这一条整段
//   'single'  普通点击       → 清空多选（普通点击是「我只看这一条」）
// 键盘：X 切换当前选中行、Ctrl+A 全选本屏、Esc 清空（后两条由 App 接）。
//
// 运行时 id 每次解析现算，所以集合随时可能过期 —— prune 负责把已经不存在的 id 剔掉。
import { useCallback, useMemo, useRef, useState } from 'react';
import { allIds, mergeIds, pruneIds, rangeIds, toggleId } from '../lib/selection.js';

export default function useSelection() {
  const [ids, setIds] = useState([]);
  // 区间选择的锚点：上一次「点」的那条。放 ref —— 它不参与渲染。
  const anchorRef = useRef(null);

  const toggle = useCallback((id) => {
    setIds((cur) => toggleId(cur, id));
    anchorRef.current = id;
  }, []);

  const range = useCallback((orderedIds, id) => {
    const from = anchorRef.current;
    anchorRef.current = id;
    setIds((cur) => mergeIds(cur, rangeIds(orderedIds, from, id)));
  }, []);

  const gesture = useCallback(
    (orderedIds, id, mode) => {
      if (mode === 'toggle') {
        toggle(id);
      } else if (mode === 'range') {
        range(orderedIds, id);
      } else {
        setIds([]);
        anchorRef.current = id;
      }
    },
    [toggle, range]
  );

  const selectAll = useCallback((orderedIds) => setIds(allIds(orderedIds)), []);
  const clear = useCallback(() => {
    setIds([]);
    anchorRef.current = null;
  }, []);
  const prune = useCallback((validIds) => setIds((cur) => pruneIds(cur, validIds)), []);
  const has = useCallback((id) => ids.includes(id), [ids]);

  return useMemo(
    () => ({ ids, count: ids.length, has, toggle, range, gesture, selectAll, clear, prune }),
    [ids, has, toggle, range, gesture, selectAll, clear, prune]
  );
}
