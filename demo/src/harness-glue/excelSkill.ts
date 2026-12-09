/**
 * Excel / CSV Skill — Decision Offloading:
 * parsing, typing, stats and template selection are deterministic.
 * The small model only fills narrative insight slots.
 */

export type ColumnKind = 'number' | 'date' | 'category' | 'text'

export interface ColumnProfile {
  name: string
  kind: ColumnKind
  nulls: number
  sample: string[]
  /** Present when kind === 'number' */
  stats?: { min: number; max: number; mean: number; sum: number }
  /** Present when kind === 'category' */
  topValues?: Array<{ value: string; count: number }>
}

export interface SheetProfile {
  sheetName: string
  rowCount: number
  columnCount: number
  columns: ColumnProfile[]
  /** First rows for preview (max 8) */
  previewRows: Record<string, string | number | null>[]
}

export type GenUiTemplateId =
  | 'kpi_strip'
  | 'category_bars'
  | 'trend_line'
  | 'data_preview'

export interface GenUiBlock {
  template: GenUiTemplateId
  title: string
  /** Template-specific deterministic payload */
  data: Record<string, unknown>
}

export interface ExcelAnalysisPlan {
  profile: SheetProfile
  blocks: GenUiBlock[]
  /** Compact facts fed to the small model for captioning only */
  factSheet: string
}

function isLikelyDate(v: unknown): boolean {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return true
  if (typeof v !== 'string') return false
  return /^\d{4}[-/]\d{1,2}([-/\d]|$)/.test(v.trim()) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(v.trim())
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') {
    const t = v.replace(/,/g, '').replace(/%$/, '').trim()
    if (!t) return null
    const n = Number(t)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function inferKind(values: unknown[]): ColumnKind {
  const nonNull = values.filter(v => v !== null && v !== undefined && String(v).trim() !== '')
  if (nonNull.length === 0) return 'text'
  const dateHits = nonNull.filter(isLikelyDate).length
  if (dateHits / nonNull.length >= 0.6) return 'date'
  const numHits = nonNull.filter(v => toNumber(v) !== null).length
  if (numHits / nonNull.length >= 0.7) return 'number'
  const uniq = new Set(nonNull.map(v => String(v)))
  if (uniq.size <= Math.min(12, Math.ceil(nonNull.length * 0.5))) return 'category'
  return 'text'
}

function profileColumn(name: string, values: unknown[]): ColumnProfile {
  const kind = inferKind(values)
  const nonNull = values.filter(v => v !== null && v !== undefined && String(v).trim() !== '')
  const sample = nonNull.slice(0, 3).map(v => String(v))
  const base: ColumnProfile = {
    name,
    kind,
    nulls: values.length - nonNull.length,
    sample,
  }
  if (kind === 'number') {
    const nums = nonNull.map(toNumber).filter((n): n is number => n !== null)
    const sum = nums.reduce((a, b) => a + b, 0)
    base.stats = {
      min: Math.min(...nums),
      max: Math.max(...nums),
      mean: nums.length ? sum / nums.length : 0,
      sum,
    }
  }
  if (kind === 'category') {
    const counts = new Map<string, number>()
    for (const v of nonNull) {
      const k = String(v)
      counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    base.topValues = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([value, count]) => ({ value, count }))
  }
  return base
}

/** Build a SheetProfile from AoA (first row = headers). */
export function profileMatrix(sheetName: string, matrix: unknown[][]): SheetProfile {
  if (!matrix.length) {
    return { sheetName, rowCount: 0, columnCount: 0, columns: [], previewRows: [] }
  }
  const headers = matrix[0].map((h, i) => {
    const s = String(h ?? '').trim()
    return s || `列${i + 1}`
  })
  const body = matrix.slice(1).filter(row => row.some(c => c !== null && c !== undefined && String(c).trim() !== ''))
  const columns = headers.map((name, i) => profileColumn(name, body.map(r => r[i])))
  const previewRows = body.slice(0, 8).map(row => {
    const obj: Record<string, string | number | null> = {}
    headers.forEach((h, i) => {
      const v = row[i]
      if (v === null || v === undefined || String(v).trim() === '') obj[h] = null
      else if (typeof v === 'number') obj[h] = v
      else obj[h] = String(v)
    })
    return obj
  })
  return {
    sheetName,
    rowCount: body.length,
    columnCount: headers.length,
    columns,
    previewRows,
  }
}

/** Choose constrained Generative UI templates from data shape — no LLM. */
export function planGenerativeUi(profile: SheetProfile): ExcelAnalysisPlan {
  const blocks: GenUiBlock[] = []
  const numeric = profile.columns.filter(c => c.kind === 'number' && c.stats)
  const categorical = profile.columns.filter(c => c.kind === 'category' && c.topValues?.length)
  const dates = profile.columns.filter(c => c.kind === 'date')

  if (numeric.length) {
    blocks.push({
      template: 'kpi_strip',
      title: '关键指标',
      data: {
        kpis: numeric.slice(0, 4).map(c => ({
          label: c.name,
          value: round(c.stats!.sum),
          sub: `均值 ${round(c.stats!.mean)} · 范围 ${round(c.stats!.min)}–${round(c.stats!.max)}`,
        })),
      },
    })
  }

  if (categorical.length && numeric.length) {
    const cat = categorical[0]
    const num = numeric[0]
    // Aggregate from preview is weak; rebuild from column topValues counts as distribution
    // Prefer value distribution of category when we only have counts
    blocks.push({
      template: 'category_bars',
      title: `${cat.name} 分布`,
      data: {
        labels: cat.topValues!.map(t => t.value),
        values: cat.topValues!.map(t => t.count),
        unit: '行数',
        seriesLabel: num.name,
      },
    })
  } else if (categorical.length) {
    const cat = categorical[0]
    blocks.push({
      template: 'category_bars',
      title: `${cat.name} 分布`,
      data: {
        labels: cat.topValues!.map(t => t.value),
        values: cat.topValues!.map(t => t.count),
        unit: '行数',
      },
    })
  }

  if (dates.length && numeric.length) {
    // Build crude trend from preview rows ordered by date index
    const dateCol = dates[0].name
    const numCol = numeric[0].name
    const points = profile.previewRows
      .map(r => ({ x: String(r[dateCol] ?? ''), y: toNumber(r[numCol]) }))
      .filter(p => p.x && p.y !== null) as Array<{ x: string; y: number }>
    if (points.length >= 2) {
      blocks.push({
        template: 'trend_line',
        title: `${numCol} 随 ${dateCol}`,
        data: {
          labels: points.map(p => p.x),
          values: points.map(p => p.y),
          unit: numCol,
        },
      })
    }
  }

  blocks.push({
    template: 'data_preview',
    title: `数据预览 · ${profile.sheetName}`,
    data: {
      columns: profile.columns.map(c => c.name),
      rows: profile.previewRows,
      totalRows: profile.rowCount,
    },
  })

  const factSheet = [
    `工作表：${profile.sheetName}`,
    `行数：${profile.rowCount}，列数：${profile.columnCount}`,
    `数值列：${numeric.map(c => `${c.name}(sum=${round(c.stats!.sum)}, mean=${round(c.stats!.mean)})`).join('；') || '无'}`,
    `类别列：${categorical.map(c => `${c.name}→${c.topValues!.slice(0, 3).map(t => t.value).join('/')}`).join('；') || '无'}`,
    `选用模板：${blocks.map(b => b.template).join(', ')}`,
  ].join('\n')

  return { profile, blocks, factSheet }
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

/** Built-in sample workbook (sales) for zero-upload demos. */
export function sampleSalesMatrix(): { fileName: string; sheetName: string; matrix: unknown[][] } {
  return {
    fileName: 'sample-sales.xlsx',
    sheetName: '销售明细',
    matrix: [
      ['日期', '区域', '产品', '销量', '营收', '毛利率'],
      ['2026-01-03', '华北', 'Pro', 120, 360000, 0.32],
      ['2026-01-10', '华东', 'Air', 80, 160000, 0.28],
      ['2026-01-17', '华南', 'Pro', 95, 285000, 0.31],
      ['2026-01-24', '华北', 'Lite', 150, 225000, 0.22],
      ['2026-02-01', '华东', 'Pro', 110, 330000, 0.33],
      ['2026-02-08', '西南', 'Air', 70, 140000, 0.27],
      ['2026-02-15', '华南', 'Lite', 160, 240000, 0.21],
      ['2026-02-22', '华北', 'Pro', 130, 390000, 0.34],
      ['2026-03-01', '华东', 'Pro', 125, 375000, 0.33],
      ['2026-03-08', '华南', 'Air', 88, 176000, 0.29],
      ['2026-03-15', '西南', 'Lite', 140, 210000, 0.2],
      ['2026-03-22', '华北', 'Air', 92, 184000, 0.3],
    ],
  }
}
