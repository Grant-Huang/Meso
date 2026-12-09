import { MessageList, ChatComposer } from '@meso.ai/ui'
import type { ExtensionEvent, Message } from '@meso.ai/ui'
import { useEffect, useRef, useState } from 'react'
import { marked } from 'marked'
import { EXAMPLE_PROMPTS } from '../harness-glue/orchestrator'
import { MODEL_POOL } from '../harness-glue/gateway'
import { sampleWorkbookSheets } from '../harness-glue/excelSql'
import type { ExcelAttachmentInput } from '../harness-glue/types'
import { renderMermaid } from '../lib/renderMermaid'

function loadSampleAttachment(): ExcelAttachmentInput {
  const sample = sampleWorkbookSheets()
  return {
    fileName: sample.fileName,
    sheetName: sample.sheets[0]?.sheetName,
    sheets: sample.sheets,
  }
}
import { useHarnessGlueStream } from '../hooks/useHarnessGlueStream'
import { useArtifactContext, ARTIFACT_LABELS } from '../components/ArtifactContext'
import type { SharedArtifact } from '../components/ArtifactContext'

function renderMarkdown(source: string): string {
  return marked.parse(source, { async: false }) as string
}

function RouteDecisionCard({ data }: { data: Record<string, unknown> }) {
  return (
    <div style={{
      margin: '8px 0',
      padding: '10px 12px',
      borderLeft: '2px solid var(--color-accent)',
      background: 'var(--color-bg-elevated)',
      borderRadius: '0 8px 8px 0',
      fontSize: 12,
      lineHeight: 1.55,
      color: 'var(--color-text)',
    }}>
      <div style={{ fontWeight: 650, marginBottom: 4, color: 'var(--color-accent)' }}>
        意图分流 · {(data.intent as string) ?? '—'}
      </div>
      <div style={{ color: 'var(--color-text-secondary)' }}>{String(data.reason ?? '')}</div>
      <div style={{ marginTop: 6, color: 'var(--color-text-muted)', fontSize: 11 }}>
        confidence {typeof data.confidence === 'number' ? data.confidence.toFixed(2) : '—'}
        {data.skillId ? ` · skill ${String(data.skillId)}` : ''}
        {` · maxSteps ${(data.fuse as { maxSteps?: number } | undefined)?.maxSteps ?? '—'}`}
      </div>
    </div>
  )
}

function GatewayTraceCard({ data }: { data: Record<string, unknown> }) {
  const failover = !!data.failover
  return (
    <div style={{
      margin: '8px 0',
      padding: '8px 12px',
      border: '1px solid var(--color-border-light)',
      borderRadius: 8,
      background: failover ? 'rgba(184, 134, 50, 0.08)' : 'var(--color-bg-elevated)',
      fontSize: 12,
      color: 'var(--color-text)',
    }}>
      <div style={{ fontWeight: 600, marginBottom: 2 }}>
        Model Gateway · {String(data.provider)} / {String(data.model)}
      </div>
      <div style={{ color: 'var(--color-text-secondary)', fontSize: 11 }}>
        {data.latencyMs != null ? `${data.latencyMs} ms` : ''}
        {failover ? ` · failover ← ${String(data.previousError)}` : ' · primary hit'}
      </div>
    </div>
  )
}

function FuseStatusCard({ data }: { data: Record<string, unknown> }) {
  const tripped = !!data.tripped
  return (
    <div style={{
      margin: '8px 0',
      padding: '8px 12px',
      borderRadius: 8,
      border: `1px solid ${tripped ? 'var(--color-warning)' : 'var(--color-border-light)'}`,
      background: 'var(--color-bg-elevated)',
      fontSize: 12,
    }}>
      <div style={{ fontWeight: 600, color: tripped ? 'var(--color-warning)' : 'var(--color-text)' }}>
        步数/失败熔断器 · {tripped ? '已触发' : '未触发'}
      </div>
      <div style={{ color: 'var(--color-text-secondary)', marginTop: 2 }}>
        steps {String(data.steps)}/{String(data.maxSteps)} · failures {String(data.failures)}/{String(data.maxFailures)}
      </div>
      {data.tripReason ? (
        <div style={{ marginTop: 4, color: 'var(--color-text-muted)' }}>{String(data.tripReason)}</div>
      ) : null}
    </div>
  )
}

function ExcelProfileCard({ data }: { data: Record<string, unknown> }) {
  const cols = (data.columns as Array<{ name: string; kind: string }> | undefined) ?? []
  const tables = (data.tables as Array<{ tableName: string; sheetName: string; rowCount: number }> | undefined) ?? []
  const queries = (data.queries as Array<{ sql: string; rowCount: number }> | undefined) ?? []
  return (
    <div style={{
      margin: '8px 0',
      padding: '10px 12px',
      borderRadius: 8,
      border: '1px solid var(--color-border-light)',
      background: 'var(--color-bg-elevated)',
      fontSize: 12,
    }}>
      <div style={{ fontWeight: 650, marginBottom: 4, color: 'var(--color-accent)' }}>
        Excel → SQLite · {String(data.fileName)}
      </div>
      <div style={{ color: 'var(--color-text-secondary)' }}>
        引擎 {String(data.engine ?? 'sql.js')} · {tables.length || 1} 张表
      </div>
      {tables.length > 0 && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {tables.map(t => (
            <div key={t.tableName} style={{ color: 'var(--color-text-secondary)', fontSize: 11 }}>
              <code>{t.tableName}</code> ← {t.sheetName} · {t.rowCount} rows
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {cols.map(c => (
          <span key={c.name} style={{
            fontSize: 11,
            padding: '2px 7px',
            borderRadius: 6,
            background: 'var(--color-bg-white)',
            border: '1px solid var(--color-border-light)',
            color: 'var(--color-text-secondary)',
          }}>
            {c.name}
            <span style={{ color: 'var(--color-text-muted)' }}> · {c.kind}</span>
          </span>
        ))}
      </div>
      {queries.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 11, color: 'var(--color-text-muted)' }}>
          SQL {queries.filter(q => /SELECT/i.test(q.sql)).length} 条 SELECT · 模板 {(data.templates as string[] | undefined)?.join(' → ') ?? '—'}
        </div>
      )}
    </div>
  )
}

function GenUiCard({ data }: { data: Record<string, unknown> }) {
  return (
    <div style={{
      margin: '8px 0',
      padding: '8px 12px',
      borderRadius: 8,
      borderLeft: '2px solid var(--color-accent)',
      background: 'var(--color-bg-elevated)',
      fontSize: 12,
      color: 'var(--color-text-secondary)',
    }}>
      <div style={{ fontWeight: 650, color: 'var(--color-accent)', marginBottom: 4 }}>
        OpenUI Generative UI（{String(data.license ?? 'MIT')}）
      </div>
      已生成 OpenUI Lang · {String(data.blockCount)} 区块
      （{(data.templates as string[] | undefined)?.join(', ') ?? '—'}）
      · 看板已嵌入会话流（OpenUI browser-bundle）
    </div>
  )
}

function renderExtension(event: ExtensionEvent) {
  const data = (event.payload.data ?? {}) as Record<string, unknown>
  if (event.payload.name === 'route_decision') return <RouteDecisionCard data={data} />
  if (event.payload.name === 'gateway_trace') return <GatewayTraceCard data={data} />
  if (event.payload.name === 'fuse_status') return <FuseStatusCard data={data} />
  if (event.payload.name === 'excel_profile') return <ExcelProfileCard data={data} />
  if (event.payload.name === 'generative_ui') return <GenUiCard data={data} />
  return null
}

export function HarnessGluePage() {
  const { state, send, abort, reset } = useHarnessGlueStream()
  const { setArtifacts, clearArtifacts } = useArtifactContext()
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [verbosity, setVerbosity] = useState<'compact' | 'standard' | 'detailed'>('detailed')
  const [attachment, setAttachment] = useState<ExcelAttachmentInput | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Sync stream artifacts to right pane (Excel Generative UI dashboard)
  useEffect(() => {
    if (state.status === 'idle' || state.artifactOrder.length === 0) return
    const arts: SharedArtifact[] = state.artifactOrder.map(id => {
      const a = state.artifacts[id]
      return {
        id,
        label: ARTIFACT_LABELS[id] ?? id,
        lang: a?.lang ?? 'text',
        content: a?.content ?? '',
        streaming: state.status === 'streaming' && !a?.done,
      }
    })
    setArtifacts(arts)
  }, [state.status, state.artifacts, state.artifactOrder, setArtifacts])

  useEffect(() => {
    if (state.status === 'done') {
      const content = state.textContent || '编排完成。'
      setMessages(prev => [...prev, {
        id: crypto.randomUUID(),
        role: 'assistant',
        content,
        timestamp: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
        trace: { ...state, status: 'done' },
      }])
      reset()
    }
  }, [state.status, state.textContent, reset])

  const handleSend = (text: string, excelOverride?: ExcelAttachmentInput | null) => {
    const q = text.trim()
    if (!q || state.status === 'streaming') return
    clearArtifacts()
    const excel = excelOverride === undefined ? attachment : excelOverride
    setMessages(prev => [...prev, {
      id: crypto.randomUUID(),
      role: 'user',
      content: excel ? `${q}\n\n📎 ${excel.fileName}` : q,
      timestamp: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
    }])
    setInput('')
    void send(q, excel ? { excel } : {})
  }

  const onPickFile = async (file: File | null) => {
    if (!file) return
    const buffer = await file.arrayBuffer()
    setAttachment({ fileName: file.name, buffer })
  }

  const leadingSlot = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        style={{ display: 'none' }}
        onChange={e => { void onPickFile(e.target.files?.[0] ?? null); e.target.value = '' }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        title="上传 Excel / CSV"
        style={{
          padding: '4px 8px',
          borderRadius: 6,
          border: '1px solid var(--color-border)',
          background: attachment ? 'rgba(61,107,82,0.12)' : 'var(--color-bg-white)',
          color: attachment ? 'var(--color-accent)' : 'var(--color-text-secondary)',
          fontSize: 12,
          cursor: 'pointer',
          fontFamily: 'inherit',
        }}
      >
        {attachment ? `表 · ${attachment.fileName.slice(0, 16)}` : '上传表格'}
      </button>
      {attachment ? (
        <button
          type="button"
          onClick={() => setAttachment(null)}
          style={{
            padding: '4px 6px',
            border: 'none',
            background: 'transparent',
            color: 'var(--color-text-muted)',
            fontSize: 12,
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
        >
          清除
        </button>
      ) : null}
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
      <div style={{
        padding: '8px 16px',
        background: 'var(--color-bg-elevated)',
        borderBottom: '1px solid var(--color-border)',
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--color-text)' }}>
            Harness Glue MVP
          </span>
          <span style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>
            Excel → 受限 Generative UI · 薄编排 · OpenCode 升级桥
          </span>
          <label style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: 6 }}>
            显示
            <select
              value={verbosity}
              onChange={e => setVerbosity(e.target.value as typeof verbosity)}
              style={{
                padding: '3px 8px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                background: 'var(--color-bg-white)',
                color: 'var(--color-text)',
                fontSize: 12,
                fontFamily: 'inherit',
              }}
            >
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="detailed">Detailed</option>
            </select>
          </label>
          {state.status === 'streaming' && (
            <button
              type="button"
              onClick={abort}
              style={{
                padding: '3px 10px',
                borderRadius: 6,
                border: '1px solid var(--color-border)',
                background: 'var(--color-bg-white)',
                color: 'var(--color-error)',
                fontSize: 12,
                cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              停止
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {MODEL_POOL.map(p => (
            <span
              key={p.id}
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 6,
                border: '1px solid var(--color-border-light)',
                background: 'var(--color-bg-white)',
                color: 'var(--color-text-secondary)',
              }}
            >
              {p.name} · {p.model}
            </span>
          ))}
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <MessageList
          messages={messages}
          streaming={state.status === 'streaming' ? state : undefined}
          renderMarkdown={renderMarkdown}
          renderMermaid={renderMermaid}
          renderExtension={renderExtension}
          simplify={{ verbosity }}
          hiddenArtifactLangs={['text']}
          emptyStateAlign="top"
          emptyState={
            <div style={{ padding: '28px 20px', maxWidth: 640 }}>
              <div style={{ fontSize: 22, fontWeight: 650, color: 'var(--color-text)', marginBottom: 8 }}>
                Excel 图文分析 · OpenUI + Harness Glue
              </div>
              <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.65, margin: '0 0 16px' }}>
                上传 Excel/CSV，或加载示例销售表。表格用 ExcelJS / Papa Parse 解析；柱状图等看板由
                {' '}<strong>OpenUI</strong>（MIT）直接嵌入会话流渲染，不自研图表引擎。
                小模型只写解读文案（Decision Offloading）。
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                <button
                  type="button"
                  onClick={() => {
                    const sample = loadSampleAttachment()
                    setAttachment(sample)
                    handleSend('请对这份销售明细做图文分析', sample)
                  }}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--color-accent)',
                    background: 'var(--color-accent)',
                    color: '#fff',
                    fontSize: 13,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  加载示例销售表并分析
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--color-border)',
                    background: 'var(--color-bg-elevated)',
                    color: 'var(--color-text)',
                    fontSize: 13,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  上传我的 Excel / CSV
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {EXAMPLE_PROMPTS.map(prompt => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      if (/示例销售表|图文分析/.test(prompt)) {
                        const sample = loadSampleAttachment()
                        setAttachment(sample)
                        handleSend(prompt, sample)
                      } else {
                        handleSend(prompt)
                      }
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--color-border)',
                      background: 'var(--color-bg-elevated)',
                      color: 'var(--color-text)',
                      fontSize: 13,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      lineHeight: 1.45,
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          }
        />
      </div>

      <div style={{ flexShrink: 0, borderTop: '1px solid var(--color-border)', background: 'var(--color-bg-elevated)' }}>
        <ChatComposer
          value={input}
          onChange={setInput}
          onSubmit={() => handleSend(input)}
          onStop={abort}
          streaming={state.status === 'streaming'}
          leadingSlot={leadingSlot}
          placeholder={attachment ? `已附带 ${attachment.fileName}，描述你想看的分析…` : '上传表格，或输入：示例销售表图文分析 / 新闻 / 升级…'}
        />
      </div>
    </div>
  )
}
