# 31 — Harness Glue MVP（免自研底座 · OpenUI Generative UI）

面向「多层级小模型 + 现成 Harness」验证的薄胶水层 demo。  
**不自研** Agent 循环 / Excel 解析器 / Generative UI 引擎；只做路由、Decision Offloading、网关兜底与 OpenCode 升级桥。

## 入口

Demo 导航：**Harness Glue**（`#harness-glue`）

## 开源依赖（优先 MIT 成熟方案）

| 能力 | 选用 | License | 说明 |
|------|------|---------|------|
| **Generative UI（整体方案）** | [OpenUI](https://github.com/thesysdev/openui) `@openuidev/browser-bundle` | MIT | 官方 browser-bundle（`Renderer` + chat component library）。Excel Skill 只**确定性写出 OpenUI Lang**，经 CDN 在 artifact iframe 中渲染；**不**把 OpenUI React 栈打进 Vite（避免 Vercel OOM） |
| `.xlsx` 解析 | [ExcelJS](https://github.com/exceljs/exceljs)（CDN ESM） | MIT | 读取**全部工作表**；运行时 CDN，不打进 Vite |
| CSV 解析 | [Papa Parse](https://github.com/mholt/PapaParse) | MIT | 标准 CSV 解析 |
| **SQL 分析** | [sql.js](https://github.com/sql-js/sql.js)（CDN WASM） | MIT | 每张工作表 → SQLite 表；KPI / GROUP BY / 跨表 JOIN 用真 SQL |
| UI / SSE | `@meso.ai/ui` / `@meso.ai/types` | 本仓库 | 消息列表、artifact 右栏、协议状态机 |
| Mermaid 图 | [mermaid](https://github.com/mermaid-js/mermaid)（demo 动态 import） | MIT | `renderMermaid` → SVG；图表 Skill 的 `lang: mermaid` artifact 可预览 |

> 曾手写 HTML + Chart.js 看板；按「有整体方案就借用」改为直接接入 OpenUI。

## 架构

```
用户指令 + 可选 Excel/CSV
        │
        ▼
意图分流（规则）
        │
   ┌────┴──────────┬────────────┬──────────────┐
   ▼               ▼            ▼              ▼
简单问答      Excel → OpenUI   新闻/图表 Skill   升级 OpenCode
                  │
                  ▼
         ExcelJS / Papa Parse
                  │
                  ▼
         确定性画像 → OpenUI Lang
                  │
                  ▼
         OpenUI Renderer（MIT）
         + 小模型只填 Callout 解读
```

### Excel → SQLite → OpenUI 路径

1. **解析**：ExcelJS 读出**所有 sheet**（CSV → 单表）  
2. **入库**：sql.js 为每张 sheet `CREATE TABLE` + `INSERT`  
3. **SQL 分析**：`SUM/AVG/MIN/MAX`、`GROUP BY`、可选跨表 `JOIN`（示例：销售明细 ⋈ 区域目标）  
4. **Generative UI**：SQL 结果填入 OpenUI Lang（`BarChart` / `LineChart` / `Table` / `Card` / `Callout` / `TextContent`）  
5. **渲染**：`@openuidev/browser-bundle`（CDN）→ `openuiChatLibrary`（**无 `Stack`**，布局用 `Card`）  
6. **解读**：小模型只写 caption（不编造数值）；**看板以 `html preview` artifact 直接嵌入 blend 会话流**（右栏仍可同步打开）  
7. **样式**：OpenUI iframe 从宿主读取 Meso CSS token（正文 14px / line-height 1.65 / system-ui），与主会话气泡对齐

新闻/图表 Skill 另发 `lang: mermaid` artifact；demo 通过 `demo/src/lib/renderMermaid.ts` 接入 Mermaid（首次调用再动态加载）。

## 目录

```
demo/src/harness-glue/
  intentRouter.ts / gateway.ts / fuse.ts / escalation.ts
  excelParse.ts / excelSkill.ts
  generativeUi.ts      # OpenUI Lang 填充（非自研引擎）
  openuiHtml.ts        # browser-bundle HTML 壳（Meso 主题 token）
  orchestrator.ts
demo/src/lib/renderMermaid.ts
demo/src/pages/HarnessGluePage.tsx
```

## 后续

- Gateway stub → 真实 Groq / AI Studio  
- Escalation packet → 真实 OpenCode / 工程 Harness  
- 可选：在独立 Agent 应用里用 `@openuidev/react-lang` 做同页 React 渲染（需更大构建预算）
