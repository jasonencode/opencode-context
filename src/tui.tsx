/** @jsxImportSource @opentui/solid */
/**
 * TUI 入口 —— OpenCode 2.x CLI 插件。
 *
 * 宿主读取默认导出的 `id` 与 `setup(ctx)`。这里只做三件事：
 * 装配 v2 适配器、订阅会话失效事件、把 Context 面板挂到侧边栏。
 */
import { createSignal } from "solid-js"
import type { Plugin } from "@opencode/plugin/tui"
import { ContextPanel } from "./ui/panel.js"
import { createV2Adapter } from "./host/adapter.js"
import type { HostAdapter } from "./host/types.js"

/** 注册侧边栏并在数据变化时重绘。返回卸载函数。 */
function mountPanel(host: HostAdapter): () => void {
  const [sidebarRevision, setSidebarRevision] = createSignal(0)

  const unsubscribe = host.subscribe({
    onInvalidate: () => setSidebarRevision((value) => value + 1),
  })

  const offSidebar = host.registerSidebar((input) => {
    // 读取 revision 以建立响应式依赖：事件到达时插槽重新渲染
    sidebarRevision()
    return <ContextPanel host={host} sessionID={input.sessionID} />
  })

  return () => {
    offSidebar()
    unsubscribe()
  }
}

// `Plugin.define` 只是身份函数；这里用 type-only 导入并直接导出同形状对象，
// 避免运行时把宿主 SDK 及其 @opentui/solid-js peers 一并带入插件目录，
// 造成第二份 OpenTUI 运行时。
const plugin: Plugin.Definition = {
  id: "opencode.sidebar.context",
  setup(ctx) {
    try {
      const dispose = new Set<() => void>()
      const host = createV2Adapter(ctx, dispose)
      host.onDispose(mountPanel(host))
      return () => {
        for (const fn of dispose) {
          try { fn() } catch { /* ignore */ }
        }
      }
    } catch (err) {
      const message = err instanceof Error ? (err.stack ?? err.message).split("\n")[0] : String(err)
      try {
        ctx.ui.toast.show({ message: `opencode-context setup failed: ${message}`, variant: "error" })
      } catch { /* host may not expose toast */ }
      return () => {}
    }
  },
}

export default plugin
