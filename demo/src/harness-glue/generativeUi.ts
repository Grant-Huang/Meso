/**
 * Excel → OpenUI Lang composer.
 *
 * Generative UI stack is OpenUI (MIT): https://github.com/thesysdev/openui
 * We do NOT invent a template/chart system — only deterministically fill
 * OpenUI Lang against openuiChatLibrary (Decision Offloading).
 *
 * Spec: https://www.openui.com/docs/openui-lang
 *
 * Important: `@openuidev/browser-bundle` exposes `openuiChatLibrary`, which
 * does NOT include `Stack`. Use `Card` for layout (it accepts Stack flex params).
 */

import type { GenUiBlock } from './excelSkill'

function q(s: string): string {
  return JSON.stringify(s)
}

function numArr(values: number[]): string {
  return `[${values.map(v => (Number.isFinite(v) ? String(v) : 'null')).join(', ')}]`
}

function strArr(values: string[]): string {
  return `[${values.map(q).join(', ')}]`
}

/** Escape-free id for OpenUI Lang identifiers. */
function idOf(prefix: string, i: number): string {
  return `${prefix}${i}`
}

/**
 * Build OpenUI Lang from Excel analysis blocks + model caption.
 * Component set = openuiChatLibrary (browser-bundle).
 */
export function buildOpenUiLang(args: {
  fileName: string
  blocks: GenUiBlock[]
  caption: string
}): string {
  const lines: string[] = []
  const rootChildren: string[] = ['hdrCard', 'tags']

  lines.push(`hdr = CardHeader(${q(args.fileName + ' 图文分析')}, ${q('工作表 → sql.js(SQLite) → SQL → OpenUI（MIT）')})`)
  lines.push(`hdrCard = Card([hdr])`)
  lines.push(`tags = TagBlock([${['Excel', 'SQLite', 'sql.js', 'OpenUI'].map(q).join(', ')}], "sm")`)

  let bi = 0
  for (const block of args.blocks) {
    if (block.template === 'kpi_strip') {
      const kpis = (block.data.kpis as Array<{ label: string; value: number; sub: string }>) ?? []
      const kpiIds: string[] = []
      kpis.forEach((k, i) => {
        const h = idOf('kpiH', bi * 10 + i)
        const t = idOf('kpiT', bi * 10 + i)
        const c = idOf('kpiC', bi * 10 + i)
        lines.push(`${h} = CardHeader(${q(k.label)}, ${q(k.sub)})`)
        lines.push(`${t} = TextContent(${q(String(k.value))}, "large-heavy")`)
        lines.push(`${c} = Card([${h}, ${t}])`)
        kpiIds.push(c)
      })
      // openuiChatLibrary Card catalog accepts ≤2 positional args (children, variant)
      const title = idOf('kpiTitle', bi)
      lines.push(`${title} = TextContent(${q(block.title)}, "small-heavy")`)
      const wrap = idOf('kpiWrap', bi)
      // Chat Card catalog: children (+ optional sources[]) — do NOT pass variant string as 2nd arg
      lines.push(`${wrap} = Card([${title}, ${kpiIds.join(', ')}])`)
      rootChildren.push(wrap)
    }

    if (block.template === 'category_bars' || block.template === 'trend_line') {
      const labels = (block.data.labels as string[]) ?? []
      const values = (block.data.values as number[]) ?? []
      const unit = String(block.data.unit ?? '')
      const seriesLabel = String(block.data.seriesLabel ?? (unit || 'value'))
      const seriesId = idOf('series', bi)
      const chartId = idOf('chart', bi)
      const cardId = idOf('chartCard', bi)
      const headId = idOf('chartHead', bi)
      lines.push(`${seriesId} = Series(${q(seriesLabel)}, ${numArr(values)})`)
      // Omit empty xLabel — empty string triggers OpenUI type-mismatch on optional fields
      if (block.template === 'category_bars') {
        lines.push(`${chartId} = BarChart(${strArr(labels)}, [${seriesId}], "grouped")`)
      } else {
        lines.push(`${chartId} = LineChart(${strArr(labels)}, [${seriesId}], "linear")`)
      }
      lines.push(`${headId} = CardHeader(${q(block.title)}, ${q('OpenUI Chart · 数值来自 SQL')})`)
      lines.push(`${cardId} = Card([${headId}, ${chartId}])`)
      rootChildren.push(cardId)
    }

    if (block.template === 'data_preview') {
      const columns = (block.data.columns as string[]) ?? []
      const rows = (block.data.rows as Array<Record<string, string | number | null>>) ?? []
      const total = (block.data.totalRows as number) ?? rows.length
      const colIds: string[] = []
      columns.forEach((col, i) => {
        const cid = idOf('col', bi * 100 + i)
        const data = rows.map(r => {
          const v = r[col]
          if (v == null) return q('')
          if (typeof v === 'number') return String(v)
          return q(String(v))
        })
        const typ = rows.some(r => typeof r[col] === 'number') ? 'number' : 'string'
        lines.push(`${cid} = Col(${q(col)}, [${data.join(', ')}], ${q(typ)})`)
        colIds.push(cid)
      })
      const tableId = idOf('table', bi)
      const headId = idOf('tableHead', bi)
      const cardId = idOf('tableCard', bi)
      lines.push(`${tableId} = Table([${colIds.join(', ')}])`)
      lines.push(`${headId} = CardHeader(${q(block.title)}, ${q(`预览 ${rows.length}/${total} 行`)})`)
      lines.push(`${cardId} = Card([${headId}, ${tableId}])`)
      rootChildren.push(cardId)
    }

    bi += 1
  }

  // MarkDownRenderer is in openuiChatLibrary — renders caption as markdown
  // TextContent supports markdown in openuiChatLibrary
  lines.push(`mdInsight = TextContent(${q(`### 分析解读\n\n${args.caption}`)})`)
  lines.push(`insight = Callout("info", ${q('Decision Offloading')}, ${q('数值来自 sql.js；解读文案由小模型填写。')})`)
  rootChildren.push('mdInsight', 'insight')
  lines.push(`root = Card([${rootChildren.join(', ')}])`)

  return lines.join('\n')
}

/** Markdown twin for chat body (OpenUI still owns the interactive dashboard). */
export function renderGenerativeUiMarkdown(args: {
  fileName: string
  blocks: GenUiBlock[]
  caption: string
}): string {
  const parts: string[] = [
    `## ${args.fileName} 图文分析`,
    '',
    args.caption,
    '',
    `_界面由 [OpenUI](https://openui.com)（MIT）渲染；请查看右侧 **Excel 看板 (OpenUI)** 标签页中的柱状图 / 表格。_`,
    '',
  ]
  for (const b of args.blocks) {
    parts.push(`### ${b.title}`)
    if (b.template === 'kpi_strip') {
      const kpis = (b.data.kpis as Array<{ label: string; value: number; sub: string }>) ?? []
      for (const k of kpis) parts.push(`- **${k.label}**: ${k.value}（${k.sub}）`)
    } else if (b.template === 'category_bars' || b.template === 'trend_line') {
      const labels = (b.data.labels as string[]) ?? []
      const values = (b.data.values as number[]) ?? []
      labels.forEach((l, i) => parts.push(`- ${l}: ${values[i]}`))
    } else if (b.template === 'data_preview') {
      parts.push(`预览 ${(b.data.rows as unknown[])?.length ?? 0} / ${b.data.totalRows} 行`)
    }
    parts.push('')
  }
  return parts.join('\n')
}

/** @deprecated kept name for orchestrator compatibility — prefer buildOpenUiLang */
export function renderGenerativeUiHtml(args: {
  fileName: string
  blocks: GenUiBlock[]
  caption: string
}): string {
  return buildOpenUiLang(args)
}
