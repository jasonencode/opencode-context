/** @jsxImportSource @opentui/solid */
/**
 * 会话耗时行 —— 放在 Context 面板 header 右侧。
 *
 * 计时规则与 `core/session-timing.ts` 保持一致：一轮以会话进入 idle
 * 为边界；运行中追加 user 消息不会重置本轮起点。
 */
import { createMemo, createSignal, onCleanup, Show } from "solid-js"
import { RGBA } from "@opentui/core"
import type { HostAdapter } from "../host/types.js"
import { computeSessionTiming, formatElapsed } from "../core/session-timing.js"

interface SessionTimingLineProps {
  host: HostAdapter
  sessionID: string
}

/** 运行中的旋转图标帧（空闲时显示静态 ↻）。 */
const SPINNER = ["◐", "◓", "◑", "◒"] as const

/**
 * 每个会话当前这一轮的执行起点。
 *
 * - 运行中：中途追加的 user 消息属于同一轮，不能重置起点；即使宿主把
 *   `time.idle` 更新为中间执行的结束时间，也要沿用已锚定的起点。
 * - 变为 idle 后：`time.idle` 已是本轮结束时间，无法再定位起点，继续沿用缓存。
 *
 * 只有在会话从 idle 重新进入 running（真正的新一轮）时才丢弃旧值。
 */
const roundStarts = new Map<string, number>()
/** 每个会话上一次观察到的运行状态，用于识别 idle → running 的新轮次。 */
const lastRunning = new Map<string, boolean>()

export function SessionTimingLine(props: SessionTimingLineProps) {
  const theme = () => props.host.theme()
  const muted = () => theme().textMuted
  const base = () => theme().textBase
  const warning = () => RGBA.fromInts(255, 193, 7, 255)
  const error = () => RGBA.fromInts(244, 67, 54, 255)

  const messages = () => {
    try {
      return props.host.sessionMessages(props.sessionID)
    } catch {
      return []
    }
  }

  const [now, setNow] = createSignal(Date.now())

  const running = createMemo(() => {
    try {
      return props.host.sessionStatus(props.sessionID) === "running"
    } catch {
      return false
    }
  })

  // 运行中每秒刷新一次，让耗时实时跳动；空闲时不更新，避免无意义重渲染。
  const timer = setInterval(() => {
    if (running()) setNow(Date.now())
  }, 1000)

  // 运行中图标旋转，约 8fps；空闲时保持静态 ↻。
  const [spin, setSpin] = createSignal(0)
  const spinner = setInterval(() => {
    if (running()) setSpin((frame) => (frame + 1) % SPINNER.length)
  }, 120)

  onCleanup(() => {
    clearInterval(timer)
    clearInterval(spinner)
  })

  const timing = createMemo(() => {
    let revertMessageID: string | undefined
    let idleAt: number | undefined
    try {
      revertMessageID = props.host.sessionRevertID(props.sessionID)
      idleAt = props.host.sessionIdleAt(props.sessionID)
    } catch {
      /* ignore */
    }

    const isRunning = running()
    // idle → running 表示进入新一轮：旧起点属于上一轮，必须丢弃。
    // running 期间追加消息不会改变状态，缓存会一直沿用到本轮结束。
    if (isRunning && lastRunning.get(props.sessionID) !== true) {
      roundStarts.delete(props.sessionID)
    }
    lastRunning.set(props.sessionID, isRunning)

    const result = computeSessionTiming(messages(), {
      now: now(),
      running: isRunning,
      revertMessageID,
      // 运行中：本轮起点 = 上次 idle 之后的第一条 user 消息
      idleAt: isRunning ? idleAt : undefined,
      // 已锚定的起点优先于重新推导：中途追加的 user 消息、
      // 以及宿主更新 time.idle 都不能重置本轮计时。
      roundStart: roundStarts.get(props.sessionID),
    })

    if (isRunning && result) {
      roundStarts.set(props.sessionID, result.lastRunStart)
      // 简单封顶，避免长时间运行时累积过多已访问会话
      if (roundStarts.size > 200) {
        const oldest = roundStarts.keys().next().value
        if (oldest !== undefined) roundStarts.delete(oldest)
      }
    }

    return result
  })

  /** 本轮执行时间越长颜色越警示：1m 起琥珀色，3m/5m 逐步加深，10m 起红色。 */
  const lastRunColor = (ms: number) => {
    if (ms >= 10 * 60_000) return error()
    if (ms >= 5 * 60_000) return RGBA.fromInts(255, 87, 34, 255)
    if (ms >= 3 * 60_000) return RGBA.fromInts(255, 152, 0, 255)
    if (ms >= 60_000) return warning()
    return base()
  }

  return (
    <Show when={timing()}>
      {(value) => (
        <text wrapMode="none" truncate selectable={false}>
          <span style={{ fg: muted() } as any}>
            {value().running ? `${SPINNER[spin()]} ` : "↻ "}
          </span>
          <span style={{ fg: lastRunColor(value().lastRun) } as any}>{formatElapsed(value().lastRun)}</span>
          <span style={{ fg: muted() } as any}>{" · ⏱  "}</span>
          <span style={{ fg: base() } as any}>{formatElapsed(value().elapsed)}</span>
        </text>
      )}
    </Show>
  )
}
