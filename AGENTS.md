# opencode-context — Agent Context

> 本文档供 AI 编程助手快速了解项目。最后更新：2026-12-23。

## 项目

`opencode-context` 是 OpenCode 2.x 的 TUI 插件，在侧边栏提供一个精简的
`Context` 面板，只展示：

- Tokens：当前会话累计 Token 消耗；
- Context：当前上下文窗口占用百分比；
- Cache：最近一步的 prompt cache 命中率；
- Header：面板标题与会话耗时（本轮 / 总耗时）。

- **npm 包名**：`@jasonencode/opencode-context`
- **插件 ID**：`opencode.sidebar.context`（必须保持不变）
- **运行环境**：OpenCode 2.x，OpenTUI ≥ 0.9.2，Node.js ≥ 22（构建）
- **构建**：`tsc`（仅生成 `.d.ts`）+ `esbuild`（SolidJS JSX 预编译）

## 架构

```text
OpenCode 2.x host
  ├─ package "."     → dist/server.js   空插件（不加载 TUI 代码）
  └─ package "./tui" → dist/tui.js      { id, setup(ctx) }
        ├─ createV2Adapter(ctx)         host/adapter.ts
        │     └─ HostAdapter             host/types.ts
        └─ mountPanel(host)
              └─ ContextPanel           ui/panel.tsx
                    ├─ SessionTimingLine ui/timing.tsx
                    │     └─ core/session-timing.ts
                    └─ ContextMetrics    ui/metrics.tsx
                          ├─ core/context.ts      上下文 / Token 消耗
                          └─ core/session-timing.ts
```

目录：

```text
src/
  tui.tsx             插件入口（id + setup + 侧边栏挂载）
  server.ts           合法空插件
  host/
    adapter.ts        OpenCode v2 宿主适配层
    types.ts          HostAdapter 契约
  core/
    context.ts         上下文占用、缓存命中、Token 消耗纯函数
    session-timing.ts  会话耗时纯函数
  ui/
    panel.tsx         Context 面板外壳（header + divider）
    metrics.tsx       Tokens / Context / Cache 三等分
    timing.tsx        header 右侧耗时行
```

## 上下文规则（与 OpenCode v2 内置实现一致）

- 取最后一条带 `tokens` 的 assistant 消息。
- 只考虑最后一次 **completed** `compaction` 之后的消息；存在
  `revert.messageID` 时只考虑该消息之前的消息。
- `used = input + output + reasoning + cache.read + cache.write`。
- `percent = round(used / model.limit.context * 100)`，上限未知时显示 `—`。
- 缓存命中率：`cache.read / (input + cache.read + cache.write) * 100`。
- Token 消耗：会话内全部 assistant 消息的 token 分量之和，不按 compaction 截断。

## 计时规则

- `elapsed`：首条消息 → 最后一条消息完成；运行中取 `now`。
- `lastRun`：本轮起点 → 最后一条消息完成；运行中取 `now`。
- **一轮以 agent 结束输出（会话进入 idle）为边界**。运行中用户继续追加的
  user 消息仍属于同一轮，不能重置 `lastRun`。
- 本轮起点：
  - `running`：上次 idle 之后的第一条 user 消息；首次锚定后写入组件级缓存并优先沿用；
  - `idle`：继续沿用缓存；
  - 只有 `idle → running`（真正的新一轮）才丢弃缓存并重新锚定；
  - 两者都不可用：回退到最后一组连续 user 消息的第一条。
- 运行中追加 user 消息、宿主更新 `time.idle` 都不能重置 `lastRun`。
- 纯函数实现位于 `core/session-timing.ts`，新增逻辑需补 `test/session-timing.test.mjs`。

## 插件 ID

ID **必须是** `opencode.sidebar.context`。宿主 TUI 插件注册表以 ID 为键，
外部插件覆盖同名内置插件；改成其他 ID 会恢复宿主内置 Context 行。

## 样式约定

- Header：左侧 `Context`，右侧 `↻ 本轮耗时 · ⏱ 总耗时`。
- Header 下一条细分割线。
- 指标区三等分横向排列，数值在上、说明在下，全部居中。
- 数值使用 `bold`；标签使用 `textMuted`；百分比按阈值变色。
- 面板宽度通过 `onSizeChange` 测量，字符宽度需按 CJK 占 2 列计算。

## 命令

```sh
pnpm install
pnpm build     # tsc + esbuild → dist/tui.js + dist/server.js
pnpm test      # context + session-timing + v2 adapter 测试
```

## 注意事项

- ESM only；导入带 `.js` 扩展名（`.tsx` 源文件同样）。
- `solid-js`、`@opentui/*`、`@opencode/*` 作为 external peer，由宿主提供；
  不要加入 `dependencies`（第二份 OpenTUI 运行时会导致插件失效）。
- `@opencode/plugin` 只读类型，入口用 type-only import。
- 实时事件只用于触发侧边栏重绘：`session.step.*`、`session.execution.*`、
  `session.idle`；不订阅流式 delta。
