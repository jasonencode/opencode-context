/** @jsxImportSource @opentui/solid */
/**
 * 面板内的指标区 —— Tokens、Context、Cache 三等分横向排列。
 *
 * 数值在上、说明在下，全部居中；不使用进度条。
 */
import { createMemo, createSignal, Show } from "solid-js"
import { RGBA } from "@opentui/core"
import type { HostAdapter } from "../host/types.js"
import { computeContextUsage, computeTokenConsumption, formatTokensShort } from "../core/context.js"

interface ContextMetricsProps {
  host: HostAdapter
  sessionID: string
  /** 已本地化的标签 */
  tokenLabel: string
  contextLabel: string
  cacheLabel: string
}

function visualWidth(value: string): number {
  let width = 0
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    const wide =
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1faff)
    width += wide ? 2 : 1
  }
  return width
}

function centerAlign(text: string, width: number): string {
  const visual = visualWidth(text)
  if (visual >= width) return text
  const left = Math.floor((width - visual) / 2)
  return " ".repeat(left) + text + " ".repeat(width - visual - left)
}

export function ContextMetrics(props: ContextMetricsProps) {
  const [width, setWidth] = createSignal(36)
  let boxRef: any = null

  const measure = (el: any) => {
    const measured = Number(el?.width)
    if (Number.isFinite(measured) && measured > 0) setWidth(measured)
  }

  const theme = () => props.host.theme()
  const muted = () => theme().textMuted
  const base = () => theme().textBase
  const success = () => RGBA.fromInts(76, 175, 80, 255)
  const warning = () => RGBA.fromInts(255, 193, 7, 255)
  const error = () => RGBA.fromInts(244, 67, 54, 255)

  const messages = () => {
    try {
      return props.host.sessionMessages(props.sessionID)
    } catch {
      return []
    }
  }

  const usage = createMemo(() => {
    let models: readonly any[] = []
    let revertMessageID: string | undefined
    try {
      models = props.host.models()
      revertMessageID = props.host.sessionRevertID(props.sessionID)
    } catch {
      /* host may not expose the data yet */
    }
    return computeContextUsage(messages(), models, revertMessageID)
  })

  const tokenConsumption = createMemo(() => computeTokenConsumption(messages()))

  const percentColor = (percent: number | undefined) => {
    if (percent === undefined) return muted()
    if (percent >= 90) return error()
    if (percent >= 70) return warning()
    return success()
  }

  const hitColor = (rate: number | undefined) => {
    if (rate === undefined) return muted()
    if (rate >= 85) return success()
    if (rate >= 70) return warning()
    return error()
  }

  /** 三等分列宽：扣除左右 padding 后均分，余数给最后一列。 */
  const columnWidths = () => {
    const total = Math.max(12, width() - 2)
    const first = Math.floor(total / 3)
    return [first, first, total - first * 2] as const
  }

  const tokenText = () => formatTokensShort(tokenConsumption())
  const contextText = () => (usage()?.percent !== undefined ? `${usage()!.percent}%` : "—")
  const cacheText = () => (usage()?.cacheHitPercent !== undefined ? `${usage()!.cacheHitPercent}%` : "—")

  return (
    <Show when={usage() || tokenConsumption() > 0}>
      <box
        ref={(el: any) => {
          boxRef = el
        }}
        onSizeChange={() => measure(boxRef)}
        flexDirection="column"
        width="100%"
        flexShrink={0}
      >
        <box flexDirection="row" paddingX={1} flexShrink={0}>
          <box width={columnWidths()[0]} flexDirection="column">
            <text fg={base()}>
              <b>{centerAlign(tokenText(), columnWidths()[0])}</b>
            </text>
            <text fg={muted()}>{centerAlign(props.tokenLabel, columnWidths()[0])}</text>
          </box>

          <box width={columnWidths()[1]} flexDirection="column">
            <text fg={percentColor(usage()?.percent)}>
              <b>{centerAlign(contextText(), columnWidths()[1])}</b>
            </text>
            <text fg={muted()}>{centerAlign(props.contextLabel, columnWidths()[1])}</text>
          </box>

          <box width={columnWidths()[2]} flexDirection="column">
            <text fg={hitColor(usage()?.cacheHitPercent)}>
              <b>{centerAlign(cacheText(), columnWidths()[2])}</b>
            </text>
            <text fg={muted()}>{centerAlign(props.cacheLabel, columnWidths()[2])}</text>
          </box>
        </box>
      </box>
    </Show>
  )
}
