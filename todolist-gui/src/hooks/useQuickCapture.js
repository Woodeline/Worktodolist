// 全局快速捕获（CmdOrCtrl + Shift + T）的接收端。
//
// 热键在 Rust 侧注册（src-tauri/src/lib.rs 的 register_quick_capture）：按下后壳把主窗口
// 唤到前台，再发一条 `shell://quick-capture` 事件；这里收到就把光标放进快速添加。
// 浏览器 / 单元测试里没有壳，hook 整体空转 —— 不产生任何 IPC。
//
// 落盘仍走 QuickAdd → store.addTask 那一条既有链路：全局热键只是「把输入框送到你面前」，
// 不新增写入路径。
import { useEffect, useRef } from 'react';
import { isTauri, listen } from '../lib/runtime.js';

export const QUICK_CAPTURE_EVENT = 'shell://quick-capture';

export default function useQuickCapture(onCapture) {
  // 回调放 ref：监听只在挂载时建立一次，不该因为回调每次渲染换引用而重连。
  const cbRef = useRef(onCapture);
  cbRef.current = onCapture;

  useEffect(() => {
    if (!isTauri()) return undefined;
    let off = null;
    let cancelled = false;
    listen(QUICK_CAPTURE_EVENT, () => {
      if (cbRef.current) cbRef.current();
    })
      .then((fn) => {
        if (cancelled) fn();
        else off = fn;
      })
      .catch(() => {
        // 事件通道拿不到（壳版本不匹配等）：全局热键本来就不存在，静默降级。
      });
    return () => {
      cancelled = true;
      if (off) off();
    };
  }, []);
}
