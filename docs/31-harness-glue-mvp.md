# 31 — Harness Glue MVP（免自研底座 · OpenUI Generative UI）

面向「多层级小模型 + 现成 Harness」验证的薄胶水层 demo。  
**不自研** Agent 循环 / Excel 解析器 / Generative UI 引擎；只做路由、Decision Offloading、网关兜底与 OpenCode 升级桥。

## 入口

Demo 导航：**Harness Glue**（`#harness-glue`）

## 开源依赖（优先 MIT 成熟方案）

| 能力 | 选用 | License | 说明 |
|------|------|---------|------|
| **Generative UI（整体方案）** | [OpenUI](https://github.com/thesysdev/openui) `@openuidev/react-lang` + `@openuidev/react-ui` | MIT | 官方 `Renderer` + `openuiLibrary`（Chart / Table / Card / Callout…）。Excel Skill 只**确定性写出 OpenUI Lang**，不自研模板体系 |
| `.xlsx` 解析 | [ExcelJS](https://github.com/exceljs/exceljs) | MIT | 成熟读写库 |
| CSV 解析 | [Papa Parse](https://github.com/mholt/PapaParse) | MIT | 标准 CSV 解析 |
| UI / SSE | `@meso.ai/ui` / `@meso.ai/types` | 本仓库 | 消息列表、artifact 右栏、协议状态机 |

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

### Excel → OpenUI 路径

1. **解析**：ExcelJS / Papa Parse  
2. **画像**：列类型 / KPI / 分布（确定性）  
3. **Generative UI**：`buildOpenUiLang()` 输出 OpenUI Lang（`BarChart` / `LineChart` / `Table` / `Card` / `Callout`）  
4. **渲染**：`OpenUiRenderer` → `@openuidev/react-lang` `Renderer` + `openuiLibrary`  
5. **解读**：Model Gateway 小模型只写 caption

## 目录

```
demo/src/harness-glue/
  intentRouter.ts / gateway.ts / fuse.ts / escalation.ts
  excelParse.ts / excelSkill.ts
  generativeUi.ts      # OpenUI Lang 填充（非自研引擎）
  orchestrator.ts
demo/src/components/OpenUiRenderer.tsx
demo/src/pages/HarnessGluePage.tsx
```

## 后续

- Gateway stub → 真实 Groq / AI Studio  
- Escalation packet → 真实 OpenCode / 工程 Harness  
- 可选：用 OpenUI `library.prompt()` 让小模型在**允许组件白名单内**补全布局（仍不做自研 GenUI）
