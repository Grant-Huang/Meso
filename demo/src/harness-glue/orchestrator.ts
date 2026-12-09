import type { SSEEvent } from '@meso.ai/types'
import { buildEscalationPacket, formatEscalationMarkdown } from './escalation'
import { bumpFailure, bumpStep, createFuse, resetFailures } from './fuse'
import { callModelGateway } from './gateway'
import { routeIntent } from './intentRouter'
import {
  buildChartSpec,
  buildCodeExplainContext,
  buildNewsQuery,
  runChartSkill,
  runNewsSkill,
} from './skills'
import type { FuseState, OrchestratorOptions, RouteDecision } from './types'

export type EmitFn = (event: SSEEvent) => void

const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

type EventSeed = {
  [K in SSEEvent['type']]: { type: K; payload: Extract<SSEEvent, { type: K }>['payload'] }
}[SSEEvent['type']]

function ev(e: EventSeed): SSEEvent {
  return { ...e, schema_version: '1.0' } as SSEEvent
}

async function emitText(emit: EmitFn, text: string, chunk = 28) {
  for (let i = 0; i < text.length; i += chunk) {
    emit(ev({ type: 'text', payload: { delta: text.slice(i, i + chunk) } }))
    await delay(16)
  }
}

async function emitThink(emit: EmitFn, text: string, phaseId?: string) {
  emit(ev({
    type: 'think',
    payload: { delta: text, done: true, ...(phaseId ? { phase_id: phaseId } : {}) },
  }))
  await delay(40)
}

async function runTool(
  emit: EmitFn,
  id: string,
  name: string,
  args: Record<string, unknown>,
  output: string,
  opts: { provider?: 'builtin' | 'local'; error?: string; durationMs?: number; narration?: string } = {},
) {
  emit(ev({
    type: 'tool_call',
    payload: {
      id,
      name,
      args,
      risk: 'safe',
      provider: opts.provider ?? 'local',
    },
  }))
  emit(ev({ type: 'tool_status', payload: { id, status: 'running' } }))
  await delay(opts.durationMs ?? 200)
  emit(ev({
    type: 'tool_result',
    payload: {
      tool_call_id: id,
      output: opts.error ? output : output,
      error: opts.error,
      duration_ms: opts.durationMs ?? 200,
      narration: opts.narration,
    },
  }))
}

function detectDemoFlags(userText: string): OrchestratorOptions {
  return {
    simulate429: /限流|429|failover|兜底/.test(userText),
    forceEscalate: /强制升级|force\s*escalate/i.test(userText),
    maxFailures: 2,
    maxSteps: /熔断|步数上限/.test(userText) ? 3 : 6,
  }
}

async function runEscalatePath(
  emit: EmitFn,
  userText: string,
  route: RouteDecision,
  fuse: FuseState,
  attempted: string[],
  signal: AbortSignal,
) {
  if (signal.aborted) return
  emit(ev({ type: 'phase', payload: { id: 'escalate', name: '升级 OpenCode', state: 'running' } }))
  emit(ev({
    type: 'skill_active',
    payload: {
      id: 'opencode_bridge',
      name: 'OpenCode Escalation Bridge',
      version: '0.1.0',
      provider: 'local',
      focus: ['handoff', 'no_retry'],
      description: '停止轻量试错，输出结构化交接包',
    },
  }))

  const packet = buildEscalationPacket({
    userGoal: userText,
    route,
    fuse,
    attemptedSteps: attempted,
    mode: 'multi_file_repair',
  })
  const json = JSON.stringify(packet, null, 2)

  await runTool(
    emit,
    'tc-handoff',
    'build_opencode_handoff',
    { schema: packet.schema },
    `handoff bytes=${json.length}`,
    { narration: '已生成 OpenCode 结构化交接包' },
  )

  emit(ev({
    type: 'artifact',
    payload: { id: 'opencode-handoff', lang: 'json', delta: json, done: true },
  }))

  await emitText(emit, formatEscalationMarkdown(packet))
  emit(ev({ type: 'phase', payload: { id: 'escalate', name: '升级 OpenCode', state: 'done' } }))
}

async function maybeTripFuseChaos(
  emit: EmitFn,
  userText: string,
  fuse: FuseState,
  attempted: string[],
  signal: AbortSignal,
): Promise<{ fuse: FuseState; escalated: boolean }> {
  if (!/熔断|连续失败|步数上限/.test(userText)) {
    return { fuse, escalated: false }
  }

  emit(ev({ type: 'phase', payload: { id: 'chaos', name: '熔断演示', state: 'running' } }))
  let f = fuse
  for (let i = 1; i <= f.maxFailures; i++) {
    if (signal.aborted) return { fuse: f, escalated: false }
    f = bumpStep(f, `chaos_fail_${i}`)
    attempted.push(`simulated_failure_${i}`)
    await runTool(
      emit,
      `tc-chaos-${i}`,
      'unstable_tool',
      { attempt: i },
      `error: simulated failure #${i}`,
      {
        error: `simulated failure #${i}`,
        durationMs: 180,
        narration: `不稳定工具第 ${i} 次失败`,
      },
    )
    f = bumpFailure(f, `simulated failure #${i}`)
    if (f.tripped) break
  }
  emit(ev({ type: 'phase', payload: { id: 'chaos', name: '熔断演示', state: 'done' } }))
  return { fuse: f, escalated: f.tripped }
}

/**
 * Lightweight glue orchestrator.
 * Emits Meso SSE events; does NOT implement a full agent harness loop.
 */
export async function runHarnessGlue(
  userText: string,
  emit: EmitFn,
  signal: AbortSignal,
  overrides: OrchestratorOptions = {},
): Promise<void> {
  const opts: OrchestratorOptions = { ...detectDemoFlags(userText), ...overrides }
  let fuse = createFuse(opts)
  const attempted: string[] = []
  const runId = `glue-${Date.now().toString(36)}`

  emit(ev({
    type: 'capabilities',
    payload: {
      tools: [
        { name: 'model_gateway', description: '多源小模型路由与 429 兜底', provider: 'local', risk: 'safe' },
        { name: 'excel_parse', description: '解析 Excel/CSV 全部工作表', provider: 'local', risk: 'safe' },
        { name: 'sqlite_load', description: '工作表 → sql.js SQLite 表', provider: 'local', risk: 'safe' },
        { name: 'sqlite_analyze', description: '用 SQL 聚合/JOIN 做分析', provider: 'local', risk: 'safe' },
        { name: 'generative_ui_compose', description: 'OpenUI Lang 拼装（数值来自 SQL）', provider: 'local', risk: 'safe' },
        { name: 'news_skill', description: '确定性新闻检索 Skill', provider: 'builtin', risk: 'safe' },
        { name: 'chart_sandbox', description: '确定性图表/统计沙箱', provider: 'local', risk: 'safe' },
        { name: 'build_opencode_handoff', description: '升级 OpenCode 交接包', provider: 'local', risk: 'safe' },
      ],
      skills: [
        { id: 'excel_generative_ui', name: 'Excel 图文分析', focus_points: [{ id: 'parse', name: '确定性解析' }, { id: 'templates', name: '受限 UI 模板' }] },
        { id: 'news_digest', name: '新闻摘要 Skill', focus_points: [{ id: 'offload', name: '查询卸载' }] },
        { id: 'chart_sandbox', name: '图表沙箱', focus_points: [{ id: 'deterministic', name: '确定性数值' }] },
        { id: 'opencode_bridge', name: 'OpenCode 升级桥', focus_points: [{ id: 'handoff', name: '结构化交接' }] },
      ],
      resources: [],
      mcp_servers: [],
    },
  }))

  emit(ev({
    type: 'soul',
    payload: {
      id: 'glue-router',
      name: 'Harness Glue',
      version: '0.1.0',
      traits: ['薄编排', 'Decision Offloading', '现成 Harness'],
    },
  }))

  // ── Phase: route ──────────────────────────────────────────────────────────
  emit(ev({ type: 'phase', payload: { id: 'route', name: '意图分流', state: 'running' } }))
  emit(ev({
    type: 'workflow_node',
    payload: { run_id: runId, node_id: 'n-route', name: 'intent_router', state: 'active', started_at: Date.now() },
  }))
  fuse = bumpStep(fuse, 'intent_router')
  attempted.push('intent_router')

  await emitThink(
    emit,
    '不让小模型自评「下一步做什么」。用规则/关键词做前置分流，失败计数与步数熔断由确定性计数器负责。',
    'route',
  )

  const route = routeIntent(userText, opts)
  await delay(120)

  emit(ev({
    type: 'extension',
    payload: {
      name: 'route_decision',
      data: {
        intent: route.intent,
        reason: route.reason,
        confidence: route.confidence,
        skillId: route.skillId ?? null,
        suggestedMaxSteps: route.suggestedMaxSteps,
        fuse: { maxSteps: fuse.maxSteps, maxFailures: fuse.maxFailures },
      },
    },
  }))

  emit(ev({
    type: 'workflow_node',
    payload: {
      run_id: runId,
      node_id: 'n-route',
      name: 'intent_router',
      state: 'done',
      duration_ms: 120,
      metadata: { intent: route.intent, confidence: route.confidence },
    },
  }))
  emit(ev({ type: 'phase', payload: { id: 'route', name: '意图分流', state: 'done' } }))

  if (signal.aborted) return

  const chaos = await maybeTripFuseChaos(emit, userText, fuse, attempted, signal)
  fuse = chaos.fuse
  if (chaos.escalated) {
    route.intent = 'escalate_opencode'
    route.reason = fuse.tripReason ?? route.reason
    await runEscalatePath(emit, userText, route, fuse, attempted, signal)
    emit(ev({ type: 'done', payload: {} }))
    return
  }

  if (route.intent === 'escalate_opencode') {
    await runEscalatePath(emit, userText, route, fuse, attempted, signal)
    emit(ev({ type: 'done', payload: {} }))
    return
  }

  // ── Light harness paths ───────────────────────────────────────────────────
  emit(ev({ type: 'phase', payload: { id: 'light', name: '轻量 Harness', state: 'running' } }))
  emit(ev({
    type: 'workflow_node',
    payload: { run_id: runId, node_id: 'n-light', name: 'light_harness', parent_id: 'n-route', state: 'active' },
  }))

  if (route.intent === 'skill_excel_ui') {
    emit(ev({
      type: 'skill_active',
      payload: {
        id: 'excel_generative_ui',
        name: 'Excel 图文分析',
        version: '0.2.0',
        provider: 'local',
        focus: ['sqlite', 'sql_agg', 'openui', 'caption_only'],
        description: '全 sheet → SQLite 表 → SQL 查询 → OpenUI；小模型只写解读',
      },
    }))

    const { loadSampleAttachment, parseExcelAttachment } = await import('./excelParse')
    const { buildOpenUiLang, renderGenerativeUiMarkdown } = await import('./generativeUi')
    const { wrapOpenUiLangAsHtml } = await import('./openuiHtml')

    const attachment = opts.excel ?? loadSampleAttachment()
    fuse = bumpStep(fuse, 'excel_parse')
    attempted.push('excel_parse')

    emit(ev({
      type: 'tool_call',
      payload: {
        id: 'tc-excel-parse',
        name: 'excel_parse',
        args: { fileName: attachment.fileName },
        risk: 'safe',
        provider: 'local',
      },
    }))
    emit(ev({ type: 'tool_status', payload: { id: 'tc-excel-parse', status: 'running' } }))
    const parsed = await parseExcelAttachment(attachment)
    await delay(120)
    emit(ev({
      type: 'tool_result',
      payload: {
        tool_call_id: 'tc-excel-parse',
        output: JSON.stringify({
          sheets: parsed.sql.tables.map(t => ({ sheet: t.sheetName, table: t.tableName, rows: t.rowCount })),
        }),
        duration_ms: 120,
        narration: `已解析 ${parsed.fileName} · ${parsed.sql.tables.length} 张工作表`,
      },
    }))

    fuse = bumpStep(fuse, 'sqlite_load')
    attempted.push('sqlite_load')
    await runTool(
      emit,
      'tc-sqlite-load',
      'sqlite_load',
      { engine: 'sql.js', tables: parsed.sql.tables.map(t => t.tableName) },
      parsed.sql.tables.map(t => `${t.tableName}←${t.sheetName}(${t.rowCount})`).join(', '),
      {
        durationMs: 140,
        narration: `sql.js：${parsed.sql.tables.length} 张表已从工作表导入`,
      },
    )

    fuse = bumpStep(fuse, 'sqlite_analyze')
    attempted.push('sqlite_analyze')
    const analysisSql = parsed.sql.queries.filter(q => /SELECT/i.test(q.sql)).slice(0, 4)
    await runTool(
      emit,
      'tc-sqlite-analyze',
      'sqlite_analyze',
      { queries: analysisSql.map(q => q.sql) },
      analysisSql.map(q => q.sql.replace(/\s+/g, ' ').slice(0, 120)).join('\n'),
      {
        durationMs: 160,
        narration: `已执行 ${parsed.sql.queries.length} 条 SQL（聚合 / GROUP BY / JOIN）`,
      },
    )

    emit(ev({
      type: 'extension',
      payload: {
        name: 'excel_profile',
        data: {
          fileName: parsed.fileName,
          sheetName: parsed.sheetName,
          engine: 'sql.js',
          tables: parsed.sql.tables,
          queries: parsed.sql.queries.map(q => ({
            sql: q.sql,
            rowCount: q.rowCount,
          })),
          rowCount: parsed.plan.profile.rowCount,
          columnCount: parsed.plan.profile.columnCount,
          columns: parsed.plan.profile.columns.map(c => ({
            name: c.name,
            kind: c.kind,
            nulls: c.nulls,
          })),
          templates: parsed.plan.blocks.map(b => b.template),
        },
      },
    }))

    fuse = bumpStep(fuse, 'generative_ui_compose')
    attempted.push('generative_ui_compose')
    await runTool(
      emit,
      'tc-genui',
      'generative_ui_compose',
      { templates: parsed.plan.blocks.map(b => b.template), source: 'sqlite' },
      parsed.plan.blocks.map(b => b.template).join(', '),
      {
        durationMs: 160,
        narration: `OpenUI 区块由 SQL 结果填充：${parsed.plan.blocks.map(b => b.template).join(', ')}`,
      },
    )
    fuse = resetFailures(fuse)

    fuse = bumpStep(fuse, 'model_excel_insight')
    attempted.push('model_excel_insight')
    emit(ev({
      type: 'tool_call',
      payload: {
        id: 'tc-gw-excel',
        name: 'model_gateway',
        args: { role: 'excel_insight', simulate429: !!opts.simulate429 },
        risk: 'safe',
        provider: 'local',
      },
    }))
    emit(ev({ type: 'tool_status', payload: { id: 'tc-gw-excel', status: 'running' } }))
    const gw = await callModelGateway(parsed.plan.factSheet, 'excel_insight', opts)
    emit(ev({
      type: 'tool_result',
      payload: {
        tool_call_id: 'tc-gw-excel',
        output: `${gw.provider.name}/${gw.provider.model} ${gw.latencyMs}ms`,
        duration_ms: gw.latencyMs,
        narration: `小模型仅填充解读文案（${gw.provider.model}）`,
      },
    }))
    emit(ev({
      type: 'extension',
      payload: {
        name: 'gateway_trace',
        data: {
          provider: gw.provider.id,
          model: gw.provider.model,
          latencyMs: gw.latencyMs,
          failover: gw.failover,
          previousError: gw.previousError ?? null,
        },
      },
    }))

    const openuiLang = buildOpenUiLang({
      fileName: parsed.fileName,
      blocks: parsed.plan.blocks,
      caption: gw.text,
    })
    const md = renderGenerativeUiMarkdown({
      fileName: parsed.fileName,
      blocks: parsed.plan.blocks,
      caption: gw.text,
    })

    // HTML wraps official OpenUI browser-bundle (CDN) — no Vite-bundled GenUI engine
    const html = wrapOpenUiLangAsHtml({ fileName: parsed.fileName, openuiLang })
    emit(ev({
      type: 'artifact',
      payload: { id: 'excel-genui', lang: 'html preview', delta: html, done: true },
    }))
    emit(ev({
      type: 'artifact',
      payload: {
        id: 'excel-openui-lang',
        lang: 'text',
        delta: openuiLang,
        done: true,
      },
    }))
    const sqlMd =
      `### SQLite 表（sql.js）\n\n` +
      parsed.sql.tables.map(t => `- \`${t.tableName}\` ← sheet **${t.sheetName}** · ${t.rowCount} rows · cols: ${t.columns.join(', ')}`).join('\n') +
      `\n\n### 分析 SQL\n\n` +
      analysisSql.map(q => `\`\`\`sql\n${q.sql}\n\`\`\`\n`).join('\n') +
      `\n### 引擎摘要\n\n\`\`\`\n${parsed.plan.factSheet}\n\`\`\`\n`

    emit(ev({
      type: 'artifact',
      payload: {
        id: 'excel-profile-md',
        lang: 'markdown',
        delta: sqlMd,
        done: true,
      },
    }))
    emit(ev({
      type: 'extension',
      payload: {
        name: 'generative_ui',
        data: {
          framework: 'openui',
          license: 'MIT',
          runtime: '@openuidev/browser-bundle',
          sqlEngine: 'sql.js',
          fileName: parsed.fileName,
          templates: parsed.plan.blocks.map(b => b.template),
          blockCount: parsed.plan.blocks.length,
          tableCount: parsed.sql.tables.length,
        },
      },
    }))

    await emitText(
      emit,
      md +
        '\n\n数据路径：**全部工作表 → sql.js(SQLite) 表 → SQL 查询**；上方看板由 [OpenUI](https://openui.com) browser-bundle **嵌入本会话流**渲染。',
    )
  } else if (route.intent === 'skill_news') {
    emit(ev({
      type: 'skill_active',
      payload: {
        id: 'news_digest',
        name: '新闻摘要 Skill',
        version: '0.1.0',
        provider: 'builtin',
        focus: ['query_template', 'summarize_only'],
      },
    }))

    const input = buildNewsQuery(userText)
    fuse = bumpStep(fuse, 'news_query_template')
    attempted.push('news_query_template')

    await runTool(
      emit,
      'tc-news-q',
      'news_query_template',
      input as unknown as Record<string, unknown>,
      JSON.stringify(input),
      { provider: 'builtin', durationMs: 160, narration: 'Skill 模板已改写检索词（非模型生成）' },
    )

    const news = runNewsSkill(input)
    fuse = bumpStep(fuse, 'news_fetch')
    attempted.push('news_fetch')
    await runTool(
      emit,
      'tc-news-fetch',
      'news_skill',
      { query: news.query },
      news.hits.map(h => `• ${h.title} (${h.source})`).join('\n'),
      { provider: 'builtin', durationMs: 240, narration: `新闻 Skill 返回 ${news.hits.length} 条命中` },
    )
    fuse = resetFailures(fuse)

    emit(ev({
      type: 'artifact',
      payload: {
        id: 'news-hits',
        lang: 'markdown',
        delta:
          `### 检索命中（Skill 确定性输出）\n\n查询：\`${news.query}\`\n\n` +
          news.hits.map(h => `- **${h.title}** — ${h.source} · ${h.published}\n  ${h.snippet}`).join('\n'),
        done: true,
      },
    }))

    fuse = bumpStep(fuse, 'model_summarize')
    attempted.push('model_summarize')
    emit(ev({
      type: 'tool_call',
      payload: {
        id: 'tc-gw-sum',
        name: 'model_gateway',
        args: { role: 'summarize', simulate429: !!opts.simulate429 },
        risk: 'safe',
        provider: 'local',
      },
    }))
    emit(ev({ type: 'tool_status', payload: { id: 'tc-gw-sum', status: 'running' } }))
    const gw = await callModelGateway(
      news.hits.map(h => h.snippet).join('\n'),
      'summarize',
      opts,
    )
    emit(ev({
      type: 'tool_result',
      payload: {
        tool_call_id: 'tc-gw-sum',
        output: `${gw.provider.name}/${gw.provider.model} ${gw.latencyMs}ms` +
          (gw.failover ? ` failover←${gw.previousError}` : ''),
        duration_ms: gw.latencyMs,
        narration: gw.failover
          ? `网关 failover → ${gw.provider.model}`
          : `小模型摘要完成（${gw.provider.model}）`,
      },
    }))

    emit(ev({
      type: 'extension',
      payload: {
        name: 'gateway_trace',
        data: {
          provider: gw.provider.id,
          model: gw.provider.model,
          latencyMs: gw.latencyMs,
          failover: gw.failover,
          previousError: gw.previousError ?? null,
        },
      },
    }))

    await emitText(
      emit,
      `## 新闻摘要\n\n${gw.text}\n\n---\n共 ${news.hits.length} 条命中；查询由 Skill 模板生成，模型未改写检索词。`,
    )
  } else if (route.intent === 'skill_chart') {
    emit(ev({
      type: 'skill_active',
      payload: {
        id: 'chart_sandbox',
        name: '图表沙箱',
        version: '0.1.0',
        provider: 'local',
        focus: ['no_llm_math'],
      },
    }))

    const spec = buildChartSpec(userText)
    fuse = bumpStep(fuse, 'chart_sandbox')
    attempted.push('chart_sandbox')
    const chart = runChartSkill(spec)
    await runTool(
      emit,
      'tc-chart',
      'chart_sandbox',
      spec as unknown as Record<string, unknown>,
      'sandbox ok',
      { durationMs: 200, narration: '确定性沙箱已生成图表数值' },
    )

    emit(ev({
      type: 'artifact',
      payload: { id: 'chart-table', lang: 'markdown', delta: chart.tableMarkdown, done: true },
    }))
    emit(ev({
      type: 'artifact',
      payload: { id: 'chart-mermaid', lang: 'mermaid', delta: chart.mermaid, done: true },
    }))

    fuse = bumpStep(fuse, 'model_caption')
    attempted.push('model_caption')
    const gw = await callModelGateway(spec.title, 'caption', opts)
    emit(ev({
      type: 'extension',
      payload: {
        name: 'gateway_trace',
        data: {
          provider: gw.provider.id,
          model: gw.provider.model,
          latencyMs: gw.latencyMs,
          failover: gw.failover,
          previousError: gw.previousError ?? null,
        },
      },
    }))
    await emitText(emit, `## ${spec.title}\n\n${gw.text}\n\n数值来源：确定性沙箱（非模型生成）。`)
  } else if (route.intent === 'code_light') {
    const ctx = buildCodeExplainContext(userText)
    fuse = bumpStep(fuse, 'code_context')
    attempted.push('code_context')
    emit(ev({
      type: 'artifact',
      payload: { id: 'code-focus', lang: 'typescript', delta: ctx.snippet, done: true },
    }))
    fuse = bumpStep(fuse, 'model_code')
    attempted.push('model_code')
    const gw = await callModelGateway(ctx.focus, 'code', opts)
    emit(ev({
      type: 'extension',
      payload: {
        name: 'gateway_trace',
        data: {
          provider: gw.provider.id,
          model: gw.provider.model,
          latencyMs: gw.latencyMs,
          failover: gw.failover,
          previousError: gw.previousError ?? null,
        },
      },
    }))
    await emitText(emit, `## 代码说明\n\n${gw.text}`)
  } else {
    // simple_qa
    fuse = bumpStep(fuse, 'model_qa')
    attempted.push('model_qa')
    emit(ev({
      type: 'tool_call',
      payload: {
        id: 'tc-gw-qa',
        name: 'model_gateway',
        args: { role: 'qa', simulate429: !!opts.simulate429 },
        risk: 'safe',
        provider: 'local',
      },
    }))
    emit(ev({ type: 'tool_status', payload: { id: 'tc-gw-qa', status: 'running' } }))
    const gw = await callModelGateway(userText, 'qa', opts)
    emit(ev({
      type: 'tool_result',
      payload: {
        tool_call_id: 'tc-gw-qa',
        output: `${gw.provider.name}/${gw.provider.model} ${gw.latencyMs}ms` +
          (gw.failover ? ` · failover from ${gw.previousError}` : ''),
        duration_ms: gw.latencyMs,
        narration: gw.failover
          ? `429 兜底至 ${gw.provider.model}`
          : `网关命中 ${gw.provider.model}`,
      },
    }))
    emit(ev({
      type: 'extension',
      payload: {
        name: 'gateway_trace',
        data: {
          provider: gw.provider.id,
          model: gw.provider.model,
          latencyMs: gw.latencyMs,
          failover: gw.failover,
          previousError: gw.previousError ?? null,
        },
      },
    }))
    await emitText(emit, gw.text)
  }

  if (signal.aborted) return

  if (fuse.tripped) {
    await runEscalatePath(emit, userText, {
      ...route,
      intent: 'escalate_opencode',
      reason: fuse.tripReason ?? 'fuse tripped',
    }, fuse, attempted, signal)
  }

  emit(ev({
    type: 'workflow_node',
    payload: {
      run_id: runId,
      node_id: 'n-light',
      name: 'light_harness',
      parent_id: 'n-route',
      state: 'done',
      duration_ms: 400,
      metadata: { steps: fuse.steps, failures: fuse.failures },
    },
  }))
  emit(ev({ type: 'phase', payload: { id: 'light', name: '轻量 Harness', state: 'done' } }))

  emit(ev({
    type: 'extension',
    payload: {
      name: 'fuse_status',
      data: {
        steps: fuse.steps,
        failures: fuse.failures,
        maxSteps: fuse.maxSteps,
        maxFailures: fuse.maxFailures,
        tripped: fuse.tripped,
        tripReason: fuse.tripReason ?? null,
      },
    },
  }))

  emit(ev({ type: 'done', payload: {} }))
}

export const EXAMPLE_PROMPTS = [
  '用示例销售表做图文分析',
  '什么是 Decision Offloading？',
  '帮我搜索今日 AI Agent 新闻并摘要',
  '用柱状图对比 4B/7B/8B/9B 模型延迟',
  '重构整个 packages/meso-ui 的状态机并修 12 个测试',
  '触发限流后兜底到下一个小模型：简述 Harness 薄胶水层',
  '演示连续失败直到熔断并升级 OpenCode',
] as const
