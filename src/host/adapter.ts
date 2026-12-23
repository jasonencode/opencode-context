/**
 * v2 宿主适配层：把 OpenCode 2.x 的 `Plugin Context` 折叠为精简版
 * `HostAdapter`。
 *
 * 只保留侧边栏需要的主题、模型限制、会话消息与计时状态；
 * Token / 成本 / 性能报告等数据链路已全部移除。
 */
import type { Context } from "@opencode/plugin/tui/context"
import type {
  ContextModelInfo,
  HostAdapter,
  HostEventHandlers,
  SidebarInput,
  ThemeColors,
} from "./types.js"

/** v2 主题是嵌套 token 树，映射到内核使用的扁平色。 */
function readTheme(ctx: Context): ThemeColors {
  const text = ctx.theme.text
  return {
    primary: text.action?.primary?.base ?? text.base,
    textBase: text.base,
    textMuted: text.muted,
  }
}

/** 会影响侧边栏数据的事件类型。 */
const INVALIDATION_EVENTS = [
  "session.step.started",
  "session.step.ended",
  "session.step.failed",
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
  "session.idle",
] as const

export function createV2Adapter(ctx: Context, dispose: Set<() => void>): HostAdapter {
  return {
    theme: () => readTheme(ctx),

    subscribe(handlers: HostEventHandlers) {
      const off: Array<() => void> = []
      for (const type of INVALIDATION_EVENTS) {
        off.push(ctx.data.on(type, () => handlers.onInvalidate()))
      }
      return () => {
        for (const fn of off) {
          try {
            fn()
          } catch {
            /* ignore */
          }
        }
      }
    },

    models(): readonly ContextModelInfo[] {
      try {
        const list = (ctx.data.location.model.list() ?? []) as any[]
        const out: ContextModelInfo[] = []
        for (const raw of list) {
          const providerID = String(raw?.providerID ?? "")
          const id = String(raw?.id ?? "")
          if (!providerID || !id) continue
          const context = raw?.limit?.context
          out.push({
            providerID,
            id,
            limit: typeof context === "number" ? { context } : undefined,
          })
        }
        return out
      } catch {
        return []
      }
    },

    sessionStatus(sessionID: string): "idle" | "running" {
      try {
        return ctx.data.session.status(sessionID)
      } catch {
        return "idle"
      }
    },

    sessionRevertID(sessionID: string): string | undefined {
      try {
        return ctx.data.session.get(sessionID)?.revert?.messageID
      } catch {
        return undefined
      }
    },

    sessionIdleAt(sessionID: string): number | undefined {
      try {
        return ctx.data.session.get(sessionID)?.time?.idle
      } catch {
        return undefined
      }
    },

    registerSidebar(render: (input: SidebarInput) => any) {
      return ctx.ui.slot({
        append: "sidebar.content",
        render: (input: any) => render({ sessionID: input?.sessionID ?? "" }),
      })
    },

    onDispose(fn: () => void) {
      dispose.add(fn)
    },

    sessionMessages(sessionID: string) {
      try {
        return ctx.data.session.message.list(sessionID) ?? []
      } catch {
        return []
      }
    },
  }
}
