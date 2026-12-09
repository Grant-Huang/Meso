/**
 * Skill adapters — deterministic I/O envelopes.
 * Small models never invent search queries or chart numbers here.
 */

export interface NewsSkillInput {
  topic: string
  locale: 'zh' | 'en'
  window: '24h' | '7d'
}

export interface NewsSkillHit {
  title: string
  source: string
  url: string
  published: string
  snippet: string
}

export interface NewsSkillOutput {
  query: string
  hits: NewsSkillHit[]
}

/** Template-based query rewrite — Decision Offloading. */
export function buildNewsQuery(userText: string): NewsSkillInput {
  const topicMatch = userText.match(/关于?\s*([^\s，。,]{2,40})/)
  const topic =
    topicMatch?.[1] ??
    ( /AI\s*Agent/i.test(userText) ? 'AI Agent' :
      /小模型|SLM|4B|7B|9B/i.test(userText) ? 'small language models' :
      'LLM tooling')
  return { topic, locale: 'zh', window: '24h' }
}

export function runNewsSkill(input: NewsSkillInput): NewsSkillOutput {
  const q = `${input.topic} harness OR agent OR tool-use when:${input.window}`
  return {
    query: q,
    hits: [
      {
        title: `${input.topic}：小模型 + Harness 协同的新实践`,
        source: 'Example Labs',
        url: 'https://example.com/slm-harness',
        published: '今天',
        snippet: '研究表明读出已有事实强于主动检索决策；推荐 Decision Offloading。',
      },
      {
        title: `Open-weight ${input.topic} 在免费推理池的延迟对比`,
        source: 'Cloud Bench',
        url: 'https://example.com/latency',
        published: '昨天',
        snippet: '8B 级模型在 Groq / AI Studio 上适合短链路摘要，不适合长试错。',
      },
      {
        title: `何时该把任务升级到工程级 Agent（OpenCode）`,
        source: 'Agent Ops',
        url: 'https://example.com/escalate',
        published: '2 天前',
        snippet: '多文件重构、深修与长上下文工程任务应交给重型 Harness。',
      },
    ],
  }
}

export interface ChartSkillInput {
  title: string
  labels: string[]
  values: number[]
  unit: string
}

export interface ChartSkillOutput {
  mermaid: string
  tableMarkdown: string
  numbers: ChartSkillInput
}

/** Deterministic chart numbers — never ask the LLM to invent stats. */
export function buildChartSpec(userText: string): ChartSkillInput {
  const wantsLatency = /延迟|latency/i.test(userText)
  if (wantsLatency) {
    return {
      title: '小模型相对延迟（归一化）',
      labels: ['4B', '7B', '8B', '9B'],
      values: [0.72, 1.0, 0.85, 1.18],
      unit: '× baseline',
    }
  }
  return {
    title: '任务成功率（Decision Offloading 开/关）',
    labels: ['Offload 开', '纯 Prompt'],
    values: [0.81, 0.54],
    unit: 'rate',
  }
}

export function runChartSkill(input: ChartSkillInput): ChartSkillOutput {
  // Mermaid xychart-beta may not render everywhere; also provide a table artifact.
  const bars = input.labels.map((l, i) => `    ${l} : ${input.values[i]}`).join('\n')
  const mermaid = `xychart-beta\n    title "${input.title}"\n    x-axis [${input.labels.map(l => `"${l}"`).join(', ')}]\n    y-axis "${input.unit}" 0 --> ${Math.max(...input.values) * 1.2}\n    bar [${input.values.join(', ')}]\n`
  const tableMarkdown =
    `| 项 | 值 (${input.unit}) |\n|---|---|\n` +
    input.labels.map((l, i) => `| ${l} | ${input.values[i]} |`).join('\n') +
    `\n\n\`\`\`\n${bars}\n\`\`\``
  return { mermaid, tableMarkdown, numbers: input }
}

export function buildCodeExplainContext(userText: string): { focus: string; snippet: string } {
  return {
    focus: userText.slice(0, 120),
    snippet:
      `// applyEvent(state, event) → nextState\n` +
      `export function applyEvent(state: StreamState, raw: string): StreamState {\n` +
      `  const event = parse(raw)\n` +
      `  switch (event.type) { /* ... */ }\n` +
      `}`,
  }
}
