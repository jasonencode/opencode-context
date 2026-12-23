/** @jsxImportSource @opentui/solid */
/**
 * 侧边栏 Context 面板 —— 精简版。
 *
 * Header 只显示标题和会话耗时，下面依次是分割线与三等分指标。
 */
import { RGBA } from "@opentui/core"
import type { HostAdapter } from "../host/types.js"
import { ContextMetrics } from "./metrics.js"
import { SessionTimingLine } from "./timing.js"

interface ContextPanelProps {
  host: HostAdapter
  sessionID: string
}

export function ContextPanel(props: ContextPanelProps) {
  const theme = () => props.host.theme()
  const borderColor = () => RGBA.fromInts(55, 65, 80, 255)

  return (
    <box flexDirection="column" border={true} borderStyle="rounded" borderColor={borderColor()}>
      <box flexDirection="row" justifyContent="space-between" paddingX={1}>
        <text fg={theme().primary}>Context</text>
        <SessionTimingLine host={props.host} sessionID={props.sessionID} />
      </box>

      <box border={["bottom"]} borderColor={borderColor()} height={1} flexShrink={0} />

      <ContextMetrics
        host={props.host}
        sessionID={props.sessionID}
        tokenLabel="Tokens"
        contextLabel="Context"
        cacheLabel="Cache"
      />
    </box>
  )
}
