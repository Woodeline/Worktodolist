// 开机启动（登录时自启）：设置页「启动」开关的唯一入口。
//
// 真相在操作系统里（Windows 注册表 / macOS LaunchAgent / Linux autostart），
// 所以读状态也走壳，不在 configStore 里另存一份 —— 两份状态迟早分叉。
// 插件命令直接用 invoke 打（`plugin:autostart|…`），不引 `@tauri-apps/plugin-autostart`：
// 与 runtime.js 的零依赖 IPC 同一口径，纯浏览器里也能构建与跑单测。
import { invoke, isTauri } from './runtime.js';

/** 当前是否已登记开机启动；不在壳内（浏览器 / 单测）一律 false。 */
export async function readAutostart() {
  if (!isTauri()) return false;
  return Boolean(await invoke('plugin:autostart|is_enabled'));
}

/** 登记 / 取消登记，返回写完后的真实状态；失败抛错，调用方自己回滚开关。 */
export async function writeAutostart(on) {
  if (!isTauri()) return false;
  await invoke(on ? 'plugin:autostart|enable' : 'plugin:autostart|disable');
  return readAutostart();
}
