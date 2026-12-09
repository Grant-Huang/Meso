import type { OrchestratorOptions, RouteDecision, RouteIntent } from './types'

/**
 * Deterministic intent router — Decision Offloading principle #1:
 * do NOT ask the small model "what should we do next?".
 * Rules + keywords classify; the model only fills high-certainty slots later.
 */
export function routeIntent(userText: string, opts: OrchestratorOptions = {}): RouteDecision {
  const text = userText.trim()
  const lower = text.toLowerCase()

  if (opts.forceEscalate) {
    return {
      intent: 'escalate_opencode',
      reason: '演示强制升级：跳过轻量 Harness，直接构造 OpenCode 交接包',
      confidence: 1,
      suggestedMaxSteps: 1,
    }
  }

  // Attachment present → Excel Generative UI (unless explicit heavy escalate)
  const hasExcel = !!opts.excel
  const wantsExcel =
    hasExcel ||
    /excel|xlsx|csv|表格|电子表格|上传.*表|分析.*表|图文分析|generative\s*ui/i.test(text)
  const wantsNews = /新闻|资讯|headline|news|搜索.*?(今日|最近|最新)|今日.*?(AI|Agent)/i.test(text)
  const wantsChart =
    !wantsExcel &&
    /图表|柱状|折线|统计图|可视化|对比.*(延迟|latency|吞吐)|plot|chart/i.test(text)
  const wantsHeavyCode =
    /重构|整个\s*packages|多文件|修\s*\d+\s*个测试|深度修复|大规模|全面改造|opencode/i.test(text) ||
    /refactor\s+(the\s+)?whole|multi[- ]file|fix\s+\d+\s+tests/i.test(lower)
  const wantsLightCode =
    /解释.*(代码|函数)|这段代码|单文件|小改|lint|格式化|rename\s+\w+/i.test(text)
  const isShortQa =
    text.length < 80 &&
    /^(什么是|为何|为什么|怎么理解|简述|介绍一下|对比一下|有何区别)/.test(text)

  let intent: RouteIntent
  let reason: string
  let confidence: number
  let skillId: string | undefined
  let suggestedMaxSteps: number

  if (wantsHeavyCode && !hasExcel) {
    intent = 'escalate_opencode'
    reason = '检测到多文件工程/深修意图 → 升级 OpenCode 重型 Harness'
    confidence = 0.92
    suggestedMaxSteps = 1
  } else if (wantsExcel) {
    intent = 'skill_excel_ui'
    skillId = 'excel_generative_ui'
    reason = hasExcel
      ? '已附带表格文件 → Excel Skill 解析 + 受限 Generative UI 模板，小模型只写解读'
      : '表格/图文分析意图 → 使用示例表或请上传 Excel/CSV'
    confidence = hasExcel ? 0.96 : 0.82
    suggestedMaxSteps = 5
  } else if (wantsNews) {
    intent = 'skill_news'
    skillId = 'news_digest'
    reason = '新闻/检索类任务 → Skill 模板改写查询，小模型只做摘要填充'
    confidence = 0.9
    suggestedMaxSteps = 4
  } else if (wantsChart) {
    intent = 'skill_chart'
    skillId = 'chart_sandbox'
    reason = '图表/统计 → 确定性沙箱出图，小模型只写图注'
    confidence = 0.9
    suggestedMaxSteps = 4
  } else if (wantsLightCode) {
    intent = 'code_light'
    skillId = 'code_explain'
    reason = '轻量代码问答 → 轻量 Harness + 小模型局部解释'
    confidence = 0.78
    suggestedMaxSteps = 3
  } else if (isShortQa) {
    intent = 'simple_qa'
    reason = '短问答 → 网关直连小模型，不进入工具循环'
    confidence = 0.85
    suggestedMaxSteps = 2
  } else {
    intent = 'simple_qa'
    reason = '未命中专用 Skill / 升级规则 → 默认轻量问答'
    confidence = 0.55
    suggestedMaxSteps = 3
  }

  return { intent, reason, confidence, skillId, suggestedMaxSteps }
}
