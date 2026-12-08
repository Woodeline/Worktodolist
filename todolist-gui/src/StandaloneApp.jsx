// 独立工具窗口的根：只挂工具本体，不挂侧栏 / 工具墙 / 页头。
//
// 壳用 index.html?standalone=<tool> 创建窗口；这里按 registry 懒加载对应工具，
// 并把 standalone 传给工具（番茄钟据此担任跨窗口计时 owner）。
import { Suspense, lazy, useEffect } from 'react';
import ToolBoundary from './components/tools/ToolBoundary.jsx';
import { findTool } from './components/tools/registry.js';

const LAZY = new Map();
function lazyFor(tool) {
  if (!LAZY.has(tool.id)) LAZY.set(tool.id, lazy(tool.load));
  return LAZY.get(tool.id);
}

export default function StandaloneApp({ toolId }) {
  const tool = findTool(toolId);
  const Active = tool && tool.standalone ? lazyFor(tool) : null;

  useEffect(() => {
    if (tool) document.title = `${tool.name} · Worktodolist`;
  }, [tool]);

  if (!Active) {
    return <div className="standalone-missing">这个工具暂不支持独立窗口。</div>;
  }

  return (
    <div className="standalone-app" data-tool={toolId}>
      <main className="standalone-main">
        <ToolBoundary toolId={toolId}>
          <Suspense fallback={<div className="tool-loading">正在载入工具…</div>}>
            <Active standalone />
          </Suspense>
        </ToolBoundary>
      </main>
    </div>
  );
}