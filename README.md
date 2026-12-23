# opencode-context

[![npm](https://img.shields.io/npm/v/@jasonencode/opencode-context)](https://www.npmjs.com/package/@jasonencode/opencode-context)
[![license](https://img.shields.io/npm/l/@jasonencode/opencode-context)](./LICENSE)

为 OpenCode 2.x 侧边栏提供一个精简的 **Context** 面板：

```text
╭────────────────────────────────────────╮
│ Context         ↻ 12m 33s · ⏱  12m 33s │
│────────────────────────────────────────│
│   101.9K        52%         86%        │
│   Tokens      Context      Cache       │
╰────────────────────────────────────────╯
```

- **Tokens**：当前会话累计 Token 消耗；
- **Context**：当前上下文窗口占用百分比；
- **Cache**：最近一步的 prompt cache 命中率；
- **Header**：本轮耗时与会话总耗时。

插件 ID 固定为 `opencode.sidebar.context`，用于覆盖宿主内置的 Context 面板。

## 统计口径

### Context

与 OpenCode v2 内置实现一致：

1. 取最后一条带 `tokens` 的 assistant 消息；
2. 只统计最后一次 **completed** `compaction` 之后的消息；
3. 存在 `revert.messageID` 时只统计该消息之前的内容；
4. `used = input + output + reasoning + cache.read + cache.write`；
5. `percent = round(used / model.limit.context * 100)`，上限未知时显示 `—`。

### Cache

`cache.read / (input + cache.read + cache.write) * 100`，只取最近一步的
prompt cache 命中率；没有缓存支持时显示 `—`。

### Tokens

当前会话全部 assistant 消息的 token 分量之和。Token 消耗是累计值，
不会因为 compaction 而减少。

### 耗时

- `↻`：本轮耗时，本轮第一条 user 消息 → 最后一条消息完成（运行中算到当前）；
- `⏱`：会话总耗时，首条消息 → 最后一条消息完成（运行中算到当前）。

一轮以 agent 结束输出（会话进入 idle）为边界。运行中继续追加的 user
消息仍属于同一轮，不会重置本轮计时；只有 `idle → running` 才重新锚定起点。

## 环境要求

| 依赖 | 要求 |
| --- | --- |
| OpenCode | v2 |
| OpenTUI | ≥ 0.9.2（由宿主提供，无需单独安装） |
| Node.js | ≥ 22（仅构建/本地开发时需要；运行时以宿主为准） |

## 安装

```sh
opencode plugin add @jasonencode/opencode-context
```

或在 `opencode.jsonc` 中配置：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["@jasonencode/opencode-context"]
}
```

### 从本地源码加载

```sh
git clone <repo-url> opencode-context
cd opencode-context
pnpm install
pnpm build
```

```jsonc
{
  "plugins": ["D:/path/to/opencode-context"]
}
```

本地目录插件通过 `index.ts`（服务端入口）与 `tui.ts`（TUI 入口）解析，
二者都转发到 `dist/`；修改源码后必须重新构建。

## 开发

```sh
pnpm install
pnpm test       # 纯函数单元测试（esbuild 即时打包源码）
pnpm build      # clean → tsc 生成 .d.ts → esbuild 打包 dist
pnpm clean      # 仅清理 dist
```

### 目录结构

```text
src/
├── tui.tsx              # 插件入口（id + setup + 侧边栏挂载）
├── server.ts            # 服务端空插件（不加载 TUI 代码）
├── host/
│   ├── adapter.ts       # OpenCode v2 宿主适配层
│   └── types.ts         # HostAdapter 契约
├── core/
│   ├── context.ts        # 上下文 / 缓存 / Token 消耗纯函数
│   └── session-timing.ts # 会话耗时纯函数
└── ui/
    ├── panel.tsx        # Context 面板外壳（header + divider）
    ├── metrics.tsx      # Tokens / Context / Cache 三等分
    └── timing.tsx       # header 右侧耗时行
```

- `tsc` 只生成 `.d.ts`；`build.tui.mjs` 用 esbuild + `esbuild-plugin-solid` 预编译 JSX。
- `solid-js`、`@opentui/*`、`@opencode/*` 保持 external，由宿主提供；请勿加入 `dependencies`，否则会出现第二份 OpenTUI 运行时。
- `pnpm build` 会先清理 `dist/`，避免删除的源文件留下过期声明。

## 常见问题

**侧边栏没有 Context 面板？**

- 确认 OpenCode 为 v2，且插件已加入 `plugins`；
- 新会话在第一条 assistant 回复完成前没有 token 数据，属正常现象；
- 本地加载时确认已执行 `pnpm build` 并执行 `opencode reload`。

**运行中追加消息后 `↻` 会清零吗？**

不会。一轮以 agent 结束输出（会话进入 idle）为边界；追加消息仍属于同一轮。

**Context 或 Cache 显示 `—`？**

- Context：当前模型没有提供上下文上限；
- Cache：当前模型或消息没有缓存支持；
- 新会话尚未产生 token 数据时两者都可能为空。

## 许可证

[MIT](./LICENSE) © 2026 jasonencode

## 致谢

- [TTWK/opencode-tokenwatch](https://github.com/TTWK/opencode-tokenwatch)：早期 TokenWatch 面板与统计实现的来源
- OpenCode / OpenTUI 社区
