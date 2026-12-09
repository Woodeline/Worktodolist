// 「窗口是不是窄窗」—— 与 index.css 的 @media (max-width: 768px) 同一个断点。
//
// 为什么不用 useLayoutMode 里的 narrow：那个 narrow 指的是「列表布局降级成日历 / 列表
// 覆盖」的滞回区间（480 进 / 560 出），和侧栏形态不是一回事；这里要的是和 CSS 同一条线，
// 两侧各写一个数字迟早漂移 —— 所以断点字符串只在这里定义一次，注释里写明对应 CSS。
//
// 没有 window / matchMedia（SSR、单元测试）时恒为 false：窄窗只会让侧栏少展开一点，
// 判错不会丢数据。
import { useEffect, useState } from 'react';

export const NARROW_QUERY = '(max-width: 768px)';

export function isNarrowWindow() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(NARROW_QUERY).matches;
}

export default function useNarrowWindow() {
  const [narrow, setNarrow] = useState(isNarrowWindow);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = (e) => setNarrow(Boolean(e && e.matches));
    setNarrow(mq.matches);
    // 老 Safari 只有 addListener；新内核用 addEventListener。两套都接，缺一套就不跟随窗口变化。
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onChange);
    return () => {
      if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onChange);
      else if (typeof mq.removeListener === 'function') mq.removeListener(onChange);
    };
  }, []);

  return narrow;
}
