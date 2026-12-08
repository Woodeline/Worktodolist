import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import StandaloneApp from './StandaloneApp.jsx';
import AppBoundary from './components/AppBoundary.jsx';
import { findTool } from './components/tools/registry.js';
import { ContextMenuProvider } from './hooks/useContextMenu.jsx';
import { initTheme } from './lib/theme.js';
import { initSkin } from './lib/skin.js';
import { initDensity } from './lib/readingDensity.js';
import './index.css';

// 主题要在第一帧之前就落到 <html data-theme> 上：暗色令牌只认这个属性，
// 晚一步就是一屏亮色。
initTheme();

// 外观主题同理：皮肤令牌只认 <html data-skin>，晚一步会先闪一帧原版。
initSkin();

// 阅读密度同理：字号 / 行距偏好要在第一帧就投到 --pref-* 上，晚一步会先闪一帧默认档。
initDensity();

// 独立工具窗口：壳用 ?standalone=<tool> 打开同一个 index.html。
// 这里不挂 App / 侧栏 / 工具墙，只渲染 StandaloneApp；主窗口照旧走完整应用。
const standaloneParam = new URLSearchParams(window.location.search).get('standalone');
const standaloneTool = findTool(standaloneParam || '');
const isStandalone = Boolean(standaloneTool && standaloneTool.standalone);

// Provider 放在最外层：App 内部的任何组件都能挂自己的右键菜单，
// 且"禁用浏览器默认菜单"这条规则由它统一兜底，不需要每个组件各写一遍。
//
// AppBoundary 再包一层：渲染期异常在没有边界时会被 React 当成"整棵树不能要了"，
// 表现是白屏 + 点哪都没反应（跟卡死一样）。独立窗口已经有 ToolBoundary，
// 且原生标题栏与 AppBoundary 的自绘窗控不是一套，所以只在主窗口套它。
const appTree = (
  <ContextMenuProvider>
    {isStandalone ? <StandaloneApp toolId={standaloneTool.id} /> : <App />}
  </ContextMenuProvider>
);

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {isStandalone ? appTree : <AppBoundary>{appTree}</AppBoundary>}
  </React.StrictMode>
);
