/**
 * 上下文窗口占用计算 —— 与 OpenCode 2.x 内置实现（2.1.x 中为 `yr` / `LV`）口径保持一致。
 *
 * 规则：
 * - 取最后一条带 tokens 的 assistant 消息；
 * - 忽略最后一次 completed compaction 之前的消息（压缩后重新计数）；
 * - 有 `revert.messageID` 时，只看该消息之前的消息；
 * - `used = input + output + reasoning + cache.read + cache.write`；
 * - `percent = round(used / model.limit.context * 100)`，上限未知时省略。
 */

export interface ContextUsage {
  readonly used: number
  readonly limit: number | undefined
  readonly percent: number | undefined
  /** 本轮上下文对应的 prompt token（input + cache.read + cache.write）。 */
  readonly promptTokens: number
  /** 最近一步的缓存命中率；模型/消息不支持缓存时为 undefined。 */
  readonly cacheHitPercent: number | undefined
  /** 支持缓存但最近一步没有读到缓存（首轮或缓存失效）。 */
  readonly coldStart: boolean
}

type AnyMessage = Record<string, any>

/** 找到参与上下文统计的最后一条 assistant 消息 */
function findLastAssistant(
  messages: readonly AnyMessage[],
  revertMessageID: string | undefined,
): AnyMessage | undefined {
  let cutoff = messages.length
  if (revertMessageID) {
    const revertIndex = messages.findIndex((m) => m?.id === revertMessageID)
    if (revertIndex === -1) return undefined
    cutoff = revertIndex
  }

  let lastCompaction = -1
  for (let i = 0; i < cutoff; i++) {
    const message = messages[i]
    if (message?.type === "compaction" && message?.status === "completed") {
      lastCompaction = i
    }
  }

  for (let i = cutoff - 1; i > lastCompaction; i--) {
    const message = messages[i]
    if (message?.type === "assistant" && message?.tokens !== undefined) {
      return message
    }
  }

  return undefined
}

function tokenTotal(message: AnyMessage): number {
  const tokens = message.tokens ?? {}
  const cache = tokens.cache ?? {}
  return (
    (tokens.input ?? 0) +
    (tokens.output ?? 0) +
    (tokens.reasoning ?? 0) +
    (cache.read ?? 0) +
    (cache.write ?? 0)
  )
}

function nonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0
}

/**
 * 缓存命中率口径与 `SessionTurn.cacheHitPercent` 一致：
 * `cache.read / (input + cache.read + cache.write)`。
 * 99% 到 100% 之间保留一位小数，避免接近满命中时显示成 100%。
 */
function cacheHitPercent(input: number, read: number, write: number): number | undefined {
  const prompt = input + read + write
  if (prompt <= 0) return undefined
  const raw = (read / prompt) * 100
  if (raw >= 99 && raw < 100) return Math.floor(raw * 10) / 10
  return Math.round(raw)
}

/** 会话中是否出现过缓存 token，用于区分「不支持缓存」与「冷启动」。 */
function hasCacheSupport(messages: readonly AnyMessage[]): boolean {
  return messages.some((message) => {
    if (message?.type !== "assistant") return false
    const cache = message?.tokens?.cache ?? {}
    return nonNegative(cache.read) > 0 || nonNegative(cache.write) > 0
  })
}

function contextLimit(
  models: readonly AnyMessage[] | undefined,
  message: AnyMessage,
): number | undefined {
  const providerID = message?.model?.providerID
  const modelID = message?.model?.id
  if (!providerID || !modelID) return undefined

  for (const model of models ?? []) {
    if (model?.providerID !== providerID) continue
    if (model?.id !== modelID) continue
    const limit = model?.limit?.context
    return typeof limit === "number" && limit > 0 ? limit : undefined
  }
  return undefined
}

export function computeContextUsage(
  messages: readonly AnyMessage[] | undefined,
  models: readonly AnyMessage[] | undefined,
  revertMessageID?: string,
): ContextUsage | undefined {
  if (!messages || messages.length === 0) return undefined

  const message = findLastAssistant(messages, revertMessageID)
  if (!message) return undefined

  const used = tokenTotal(message)
  if (used <= 0) return undefined

  const tokens = message.tokens ?? {}
  const cache = tokens.cache ?? {}
  const input = nonNegative(tokens.input)
  const read = nonNegative(cache.read)
  const write = nonNegative(cache.write)
  const promptTokens = input + read + write
  const supported = hasCacheSupport(messages)
  const hit = supported ? cacheHitPercent(input, read, write) : undefined

  const limit = contextLimit(models, message)
  return {
    used,
    limit,
    percent: limit ? Math.round((used / limit) * 100) : undefined,
    promptTokens,
    cacheHitPercent: hit,
    coldStart: supported && promptTokens > 0 && read <= 0,
  }
}

/**
 * 会话累计 Token 消耗：所有 assistant 消息的 token 分量之和。
 *
 * 与上下文占用不同，这里不按 compaction 截断 —— 已经发生的 Token 消耗
 * 不会因为上下文压缩而消失。
 */
export function computeTokenConsumption(messages: readonly AnyMessage[] | undefined): number {
  if (!messages || messages.length === 0) return 0
  let total = 0
  for (const message of messages) {
    if (message?.type !== "assistant") continue
    total += tokenTotal(message)
  }
  return total
}

/**
 * 以 1024 为进制格式化 token 数（1K = 1024）。
 *
 * 保留一位小数并去掉末尾的 `.0`；四舍五入进位到 1024 时自动提升单位，
 * 例如 1048570 显示为 `1M` 而不是 `1024K`。
 */
export function formatTokensShort(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0"

  const units = ["", "K", "M", "G", "T"] as const
  let value = n
  let unit = 0

  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }

  let rounded = Number(value.toFixed(1))
  if (rounded >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
    rounded = Number(value.toFixed(1))
  }

  return `${rounded}${units[unit]}`
}
