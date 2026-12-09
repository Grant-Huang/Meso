import type { GatewayCallResult, ModelEndpoint, OrchestratorOptions } from './types'

/** Overseas free / low-cost small-model pool (MVP stubs — swap for real fetch later). */
export const MODEL_POOL: ModelEndpoint[] = [
  { id: 'groq', name: 'Groq', model: 'llama-3.1-8b-instant', tier: 'free' },
  { id: 'ai_studio', name: 'Google AI Studio', model: 'gemini-2.0-flash', tier: 'free' },
  { id: 'local_stub', name: 'Local Stub', model: 'meso-stub-4b', tier: 'local' },
]

const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

function mockCompletion(provider: ModelEndpoint, prompt: string, role: string): string {
  const topic = prompt.replace(/\s+/g, ' ').slice(0, 48)
  if (role === 'summarize') {
    return (
      `【${provider.model} 摘要】围绕「${topic}…」：` +
      `小模型只做提炼与措辞填充；查询改写与结果筛选已由 Skill 模板完成（Decision Offloading）。`
    )
  }
  if (role === 'caption') {
    return `图注（${provider.model}）：对比展示不同参数量小模型的相对延迟；数值由确定性沙箱生成，模型未参与计算。`
  }
  if (role === 'excel_insight') {
    return (
      `【${provider.model} 解读】基于确定性画像：` +
      `数值与图表布局来自 Excel Skill / 受限 Generative UI 模板，模型未改写统计结果。` +
      `建议关注占比最高的类别与关键指标的极值区间；若需更深因果分析，可升级工程级 Harness。` +
      `\n\n事实摘要：${topic}${prompt.length > 48 ? '…' : ''}`
    )
  }
  if (role === 'code') {
    return (
      `这段逻辑的核心是「状态 + 事件 → 下一状态」的纯函数归约。` +
      `建议保持 applyEvent 单入口，避免在 UI 层再复制一份状态机。`
    )
  }
  // simple qa
  return (
    `Decision Offloading 指：把小模型容易出错的决策（复杂查询改写、多步规划、路径校验、图表计算）` +
    `下沉到确定性代码 / Skill 模板，只让小模型做高确定性的局部选择、摘要与填充。` +
    `\n\n本 MVP 的 Model Gateway 当前命中：${provider.name} · ${provider.model}。`
  )
}

/**
 * Thin Model Gateway: ordered failover on simulated 429 / error.
 * Real deployments replace `callOne` with OpenAI-compatible fetch.
 */
export async function callModelGateway(
  prompt: string,
  role: 'qa' | 'summarize' | 'caption' | 'code' | 'excel_insight',
  opts: OrchestratorOptions & { prefer?: string } = {},
): Promise<GatewayCallResult> {
  const pool = [...MODEL_POOL]
  let previousError: string | undefined
  let failover = false
  let simulate429Once = !!opts.simulate429

  for (const provider of pool) {
    try {
      if (simulate429Once && provider.id === 'groq') {
        simulate429Once = false
        await delay(180)
        throw Object.assign(new Error('429 Too Many Requests'), { code: 'RATE_LIMIT' })
      }
      const t0 = performance.now()
      await delay(220 + Math.floor(Math.random() * 180))
      const text = mockCompletion(provider, prompt, role)
      return {
        provider,
        text,
        latencyMs: Math.round(performance.now() - t0),
        failover,
        previousError,
      }
    } catch (err) {
      previousError = err instanceof Error ? err.message : String(err)
      failover = true
      // continue to next provider
    }
  }

  // Absolute last resort
  const fallback = MODEL_POOL[MODEL_POOL.length - 1]
  return {
    provider: fallback,
    text: mockCompletion(fallback, prompt, role),
    latencyMs: 12,
    failover: true,
    previousError: previousError ?? 'all_providers_failed',
  }
}
