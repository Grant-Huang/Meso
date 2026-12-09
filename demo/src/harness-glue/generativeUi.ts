/**
 * Excel → OpenUI Lang composer.
 *
 * Generative UI stack is OpenUI (MIT): https://github.com/thesysdev/openui
 * We do NOT invent a template/chart system — only deterministically fill
 * OpenUI Lang against openuiLibrary (Decision Offloading).
 *
 * Spec: https://www.openui.com/docs/openui-lang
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
 * Uses only components from `@openuidev/react-ui` openuiLibrary.
 */
export function buildOpenUiLang(args: {
  fileName: string
  blocks: GenUiBlock[]
  caption: string
}): string {
  const lines: string[] = []
  const rootChildren: string[] = ['hdrCard', 'tags']

  lines.push(`hdr = CardHeader(${q(args.fileName + ' 图文分析')}, ${q('ExcelJS / Papa Parse 解析 · OpenUI Generative UI（MIT）')})`)
  lines.push(`hdrCard = Card([hdr])`)
  lines.push(`tags = TagBlock([${['Excel', 'OpenUI', 'Decision Offloading'].map(q).join(', ')}], "sm")`)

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
      const row = idOf('kpiRow', bi)
      lines.push(`${row} = Stack([${kpiIds.join(', ')}], "row", 12, "stretch", "start", true)`)
      const title = idOf('kpiTitle', bi)
      lines.push(`${title} = TextContent(${q(block.title)}, "small-heavy")`)
      const wrap = idOf('kpiWrap', bi)
      lines.push(`${wrap} = Stack([${title}, ${row}], "column", 8)`)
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
      if (block.template === 'category_bars') {
        lines.push(
          `${chartId} = BarChart(${strArr(labels)}, [${seriesId}], "grouped", ${q('')}, ${q(unit)}, 260)`,
        )
      } else {
        lines.push(
          `${chartId} = LineChart(${strArr(labels)}, [${seriesId}], "linear", ${q('')}, ${q(unit)}, 260)`,
        )
      }
      lines.push(`${headId} = CardHeader(${q(block.title)}, ${q('OpenUI Chart · 数值来自确定性 Skill')})`)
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

  lines.push(`insight = Callout("info", ${q('分析解读')}, ${q(args.caption)})`)
  rootChildren.push('insight')
  lines.push(`root = Stack([${rootChildren.join(', ')}], "column", 16)`)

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
    `_界面由 [OpenUI](https://openui.com)（MIT）渲染；下方 / 右侧为 Generative UI 看板。_`,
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
  // No longer emit custom HTML; OpenUI Lang is the artifact payload.
  return buildOpenUiLang(args)
}
