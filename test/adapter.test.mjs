import assert from "node:assert/strict"
import test from "node:test"
import { build } from "esbuild"

/**
 * v2 适配层回归测试：用 mock Context 模拟 OpenCode 2.3 的事件 / 消息形状，
 * 验证精简版只暴露侧边栏需要的主题、模型、会话状态与消息接口。
 */
const bundle = await build({
  entryPoints: ["src/host/adapter.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "es2022",
  write: false,
  logLevel: "silent",
})

const code = bundle.outputFiles[0].text
const { createV2Adapter } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
)

const RGBA = { r: 255, g: 255, b: 255, a: 255 }

function makeCtx() {
  const handlers = new Map()
  const messages = new Map()
  const sessions = new Map()
  const slots = []
  let models = []

  const ctx = {
    theme: {
      text: {
        base: RGBA,
        muted: RGBA,
        action: { primary: { base: RGBA } },
      },
    },
    data: {
      on(type, handler) {
        const list = handlers.get(type) ?? []
        list.push(handler)
        handlers.set(type, list)
        return () => {
          const current = handlers.get(type) ?? []
          handlers.set(type, current.filter((fn) => fn !== handler))
        }
      },
      session: {
        status: (sessionID) => sessions.get(sessionID)?.status ?? "idle",
        get: (sessionID) => sessions.get(sessionID),
        list: () => [...sessions.values()],
        message: {
          list: (sessionID) => (messages.get(sessionID) ?? []),
        },
      },
      location: {
        model: { list: () => models },
      },
    },
    ui: {
      slot(claim) {
        slots.push(claim)
        return () => {}
      },
    },
  }

  return {
    ctx,
    sessions,
    messages,
    slots,
    setModels: (value) => {
      models = value
    },
    emit(type, event) {
      for (const handler of handlers.get(type) ?? []) handler(event)
    },
    handlerCount(type) {
      return (handlers.get(type) ?? []).length
    },
  }
}

test("模型列表兼容 v2 ModelInfo（id + limit.context）", () => {
  const mock = makeCtx()
  mock.setModels([
    { providerID: "openai", id: "gpt-4", limit: { context: 200000 } },
    { providerID: "anthropic", id: "claude", limit: { context: 100000 } },
  ])
  const host = createV2Adapter(mock.ctx, new Set())

  assert.deepEqual(host.models(), [
    { providerID: "openai", id: "gpt-4", limit: { context: 200000 } },
    { providerID: "anthropic", id: "claude", limit: { context: 100000 } },
  ])
})

test("会话状态读取 v2 的 idle / revert 字段", () => {
  const mock = makeCtx()
  mock.sessions.set("s1", {
    id: "s1",
    status: "running",
    time: { created: 1000, busy: 1500, idle: 500 },
    revert: { messageID: "u1" },
  })
  const host = createV2Adapter(mock.ctx, new Set())

  assert.equal(host.sessionStatus("s1"), "running")
  assert.equal(host.sessionIdleAt("s1"), 500)
  assert.equal(host.sessionRevertID("s1"), "u1")
})

test("会话消息按 sessionID 读取", () => {
  const mock = makeCtx()
  mock.messages.set("s1", [
    { id: "u1", type: "user" },
    { id: "a1", type: "assistant" },
  ])
  const host = createV2Adapter(mock.ctx, new Set())

  assert.deepEqual(host.sessionMessages("s1"), [
    { id: "u1", type: "user" },
    { id: "a1", type: "assistant" },
  ])
  assert.deepEqual(host.sessionMessages("missing"), [])
})

test("subscribe 只监听会影响侧边栏的数据事件", () => {
  const mock = makeCtx()
  const host = createV2Adapter(mock.ctx, new Set())
  let invalidates = 0

  const off = host.subscribe({ onInvalidate: () => invalidates++ })
  assert.equal(mock.handlerCount("session.step.started"), 1)
  assert.equal(mock.handlerCount("session.step.ended"), 1)
  assert.equal(mock.handlerCount("session.idle"), 1)

  mock.emit("session.step.ended", {})
  mock.emit("session.idle", {})
  assert.equal(invalidates, 2)

  off()
  assert.equal(mock.handlerCount("session.step.ended"), 0)
})

test("registerSidebar 挂载到 v2 的 sidebar.content 插槽", () => {
  const mock = makeCtx()
  const host = createV2Adapter(mock.ctx, new Set())
  const received = []
  const off = host.registerSidebar((input) => {
    received.push(input)
    return null
  })

  assert.equal(mock.slots.length, 1)
  assert.equal(mock.slots[0].append, "sidebar.content")
  assert.deepEqual(mock.slots[0].render({ sessionID: "s1" }), null)
  assert.deepEqual(received, [{ sessionID: "s1" }])
  off()
})
