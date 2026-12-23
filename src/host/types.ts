/**
 * 宿主能力契约。
 *
 * 精简版插件只负责侧边栏的 Context / 缓存 / Token 消耗展示，因此宿主
 * 适配层只暴露读取会话消息、模型限制和计时状态所需的最小接口。
 */
import type { RGBA } from "@opentui/core"
import type { JSX } from "@opentui/solid"

/** 归一化主题色（v2 的嵌套 token 树由 adapter 展平）。 */
export interface ThemeColors {
  readonly primary: RGBA
  readonly textBase: RGBA
  readonly textMuted: RGBA
}

/** 上下文行需要的模型上限信息。 */
export interface ContextModelInfo {
  readonly providerID: string
  readonly id: string
  readonly limit?: { readonly context?: number }
}

export interface HostEventHandlers {
  /** 会话数据变化，UI 应重新读取消息 / 状态。 */
  onInvalidate(): void
}

/** 侧边栏渲染入参 */
export interface SidebarInput {
  readonly sessionID: string
}

/** 宿主能力统一抽象。 */
export interface HostAdapter {
  theme(): ThemeColors

  /** 订阅会影响侧边栏显示的事件，返回取消订阅函数。 */
  subscribe(handlers: HostEventHandlers): () => void

  /** 挂载侧边栏 UI，返回卸载函数。 */
  registerSidebar(render: (input: SidebarInput) => JSX.Element): () => void

  /** 模型列表（含上下文上限），供上下文区计算占用比例。 */
  models(): readonly ContextModelInfo[]

  /** 会话运行状态（"running" 时耗时行每秒刷新）。 */
  sessionStatus(sessionID: string): "idle" | "running"

  /** 会话 revert 目标消息 ID；存在时上下文只统计该消息之前。 */
  sessionRevertID(sessionID: string): string | undefined

  /**
   * 会话上一次进入 idle 的时间。
   *
   * 运行中用它定位本轮第一条 user 消息：之后追加的 user 消息不会重置计时。
   */
  sessionIdleAt(sessionID: string): number | undefined

  /** 宿主退出 / 插件卸载时调用。 */
  onDispose(fn: () => void): void

  /** 当前会话消息列表。 */
  sessionMessages(sessionID: string): readonly any[]
}
