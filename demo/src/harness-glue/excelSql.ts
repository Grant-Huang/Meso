/**
 * Excel → SQLite tables → SQL analysis.
 *
 * Engine: sql.js (MIT) — SQLite compiled to WebAssembly
 *   https://github.com/sql-js/sql.js
 *
 * Every worksheet becomes a real SQLite table; KPIs / GROUP BY / trends
 * come from SQL (Decision Offloading — numbers are not invented in JS/LLM).
 */

import type { Database, SqlValue } from 'sql.js'
import type { GenUiBlock, SheetProfile } from './excelSkill'
import { profileMatrix } from './excelSkill'

export interface SheetMatrix {
  sheetName: string
  matrix: unknown[][]
}

export interface SqlTableInfo {
  tableName: string
  sheetName: string
  rowCount: number
  columns: string[]
}

export interface SqlQueryTrace {
  sql: string
  rowCount: number
  sample: Record<string, unknown>[]
}

export interface SqlAnalysisResult {
  tables: SqlTableInfo[]
  queries: SqlQueryTrace[]
  blocks: GenUiBlock[]
  profiles: SheetProfile[]
  factSheet: string
  primaryTable: string
}

function sanitizeIdent(raw: string, fallback: string): string {
  const s = raw
    .trim()
    .replace(/[^\w\u4e00-\u9fa5]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return s || fallback
}

function qIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`
}

function matrixToObjects(matrix: unknown[][]): { columns: string[]; rows: Record<string, unknown>[] } {
  if (!matrix.length) return { columns: [], rows: [] }
  const headers = matrix[0].map((h, i) => {
    const name = String(h ?? '').trim()
    return sanitizeIdent(name || `col_${i + 1}`, `col_${i + 1}`)
  })
  const seen = new Map<string, number>()
  const columns = headers.map(h => {
    const n = (seen.get(h) ?? 0) + 1
    seen.set(h, n)
    return n === 1 ? h : `${h}_${n}`
  })
  const rows = matrix
    .slice(1)
    .filter(row => row.some(c => c !== null && c !== undefined && String(c).trim() !== ''))
    .map(row => {
      const obj: Record<string, unknown> = {}
      columns.forEach((col, i) => {
        const v = row[i]
        obj[col] = v === undefined || v === '' ? null : v
      })
      return obj
    })
  return { columns, rows }
}

function inferSqliteType(rows: Record<string, unknown>[], col: string): 'REAL' | 'TEXT' {
  let nums = 0
  let n = 0
  for (const r of rows) {
    const v = r[col]
    if (v === null || v === undefined || v === '') continue
    n++
    if (typeof v === 'number' && Number.isFinite(v)) nums++
    else if (typeof v === 'string' && Number.isFinite(Number(v.replace(/,/g, '')))) nums++
  }
  return n > 0 && nums / n >= 0.7 ? 'REAL' : 'TEXT'
}

function isNumericColumn(rows: Record<string, unknown>[], col: string): boolean {
  return inferSqliteType(rows, col) === 'REAL'
}

function isDateColumn(rows: Record<string, unknown>[], col: string): boolean {
  let hits = 0
  let n = 0
  for (const r of rows) {
    const v = r[col]
    if (v === null || v === undefined || v === '') continue
    n++
    const s = String(v)
    if (/^\d{4}[-/]\d{1,2}/.test(s) || v instanceof Date) hits++
  }
  return n > 0 && hits / n >= 0.6
}

function isCategoryColumn(rows: Record<string, unknown>[], col: string): boolean {
  if (isNumericColumn(rows, col) || isDateColumn(rows, col)) return false
  const vals = rows.map(r => r[col]).filter(v => v !== null && v !== undefined && String(v).trim() !== '')
  const uniq = new Set(vals.map(v => String(v)))
  return uniq.size > 0 && uniq.size <= Math.min(12, Math.ceil(vals.length * 0.5))
}

function toSqlValue(v: unknown): SqlValue {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'boolean') return v ? 1 : 0
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v)
}

function queryObjects(db: Database, sql: string): Record<string, unknown>[] {
  const res = db.exec(sql)
  if (!res.length) return []
  const { columns, values } = res[0]
  return values.map(row => {
    const obj: Record<string, unknown> = {}
    columns.forEach((c, i) => {
      obj[c] = row[i]
    })
    return obj
  })
}

async function loadSqlJsWasm(): Promise<ArrayBuffer> {
  // fetch works in browser and Node ≥18; avoids bundling .wasm / node:fs into Vite
  const cdn = 'https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/sql-wasm.wasm'
  const res = await fetch(cdn)
  if (!res.ok) throw new Error(`Failed to load sql.js wasm: ${res.status}`)
  return res.arrayBuffer()
}

async function openSqlite(): Promise<Database> {
  const initSqlJs = (await import('sql.js')).default
  const SQL = await initSqlJs({ wasmBinary: await loadSqlJsWasm() })
  return new SQL.Database()
}

function createTable(db: Database, tableName: string, columns: string[], rows: Record<string, unknown>[]): void {
  const colDefs = columns.map(c => `${qIdent(c)} ${inferSqliteType(rows, c)}`).join(', ')
  db.run(`DROP TABLE IF EXISTS ${qIdent(tableName)}`)
  db.run(`CREATE TABLE ${qIdent(tableName)} (${colDefs})`)
  if (!rows.length) return
  const placeholders = columns.map(() => '?').join(', ')
  const insert = db.prepare(
    `INSERT INTO ${qIdent(tableName)} (${columns.map(qIdent).join(', ')}) VALUES (${placeholders})`,
  )
  for (const row of rows) {
    insert.run(columns.map(c => toSqlValue(row[c])))
  }
  insert.free()
}

/**
 * Load every worksheet as a SQLite table, then run deterministic analysis SQL.
 */
export async function analyzeSheetsWithSql(sheets: SheetMatrix[]): Promise<SqlAnalysisResult> {
  const db = await openSqlite()
  const tables: SqlTableInfo[] = []
  const queries: SqlQueryTrace[] = []
  const profiles: SheetProfile[] = []
  const usedNames = new Set<string>()
  const sheetRows = new Map<string, { columns: string[]; rows: Record<string, unknown>[] }>()

  try {
    for (let i = 0; i < sheets.length; i++) {
      const sheet = sheets[i]
      const base = sanitizeIdent(sheet.sheetName, `sheet_${i + 1}`)
      let tableName = base
      let n = 2
      while (usedNames.has(tableName)) tableName = `${base}_${n++}`
      usedNames.add(tableName)

      const parsed = matrixToObjects(sheet.matrix)
      sheetRows.set(tableName, parsed)
      createTable(db, tableName, parsed.columns, parsed.rows)

      tables.push({
        tableName,
        sheetName: sheet.sheetName,
        rowCount: parsed.rows.length,
        columns: parsed.columns,
      })
      profiles.push(profileMatrix(sheet.sheetName, sheet.matrix))
      queries.push({
        sql: `CREATE TABLE ${tableName} (…); INSERT … /* ${parsed.rows.length} rows from sheet "${sheet.sheetName}" */`,
        rowCount: parsed.rows.length,
        sample: parsed.rows.slice(0, 3),
      })
    }

    const primary = [...tables].sort((a, b) => b.rowCount - a.rowCount)[0]
    const blocks: GenUiBlock[] = []

    if (primary && primary.rowCount > 0) {
      const t = qIdent(primary.tableName)
      const { columns, rows } = sheetRows.get(primary.tableName)!
      const numericCols = columns.filter(c => isNumericColumn(rows, c))
      const categoryCols = columns.filter(c => isCategoryColumn(rows, c))
      const dateCols = columns.filter(c => isDateColumn(rows, c))

      if (numericCols.length) {
        const parts = numericCols.slice(0, 4).map(c => {
          const id = qIdent(c)
          return `SUM(${id}) AS ${qIdent(`${c}__sum`)}, AVG(${id}) AS ${qIdent(`${c}__avg`)}, MIN(${id}) AS ${qIdent(`${c}__min`)}, MAX(${id}) AS ${qIdent(`${c}__max`)}`
        })
        const sql = `SELECT ${parts.join(', ')} FROM ${t}`
        const result = queryObjects(db, sql)[0] ?? {}
        queries.push({ sql, rowCount: 1, sample: [result] })
        blocks.push({
          template: 'kpi_strip',
          title: `关键指标 · ${primary.sheetName}`,
          data: {
            kpis: numericCols.slice(0, 4).map(c => ({
              label: c,
              value: round(Number(result[`${c}__sum`] ?? 0)),
              sub: `均值 ${round(Number(result[`${c}__avg`] ?? 0))} · 范围 ${round(Number(result[`${c}__min`] ?? 0))}–${round(Number(result[`${c}__max`] ?? 0))}`,
            })),
          },
        })
      }

      if (categoryCols.length) {
        const cat = categoryCols[0]
        const metric = numericCols[0]
        const sql = metric
          ? `SELECT ${qIdent(cat)} AS cat, SUM(${qIdent(metric)}) AS value FROM ${t} GROUP BY ${qIdent(cat)} ORDER BY value DESC`
          : `SELECT ${qIdent(cat)} AS cat, COUNT(*) AS value FROM ${t} GROUP BY ${qIdent(cat)} ORDER BY value DESC`
        const res = queryObjects(db, sql) as Array<{ cat: string; value: number }>
        queries.push({ sql, rowCount: res.length, sample: res.slice(0, 8) })
        blocks.push({
          template: 'category_bars',
          title: metric ? `${metric} by ${cat}` : `${cat} 分布`,
          data: {
            labels: res.map(r => String(r.cat)),
            values: res.map(r => Number(r.value) || 0),
            unit: metric ?? '行数',
            seriesLabel: metric ?? 'count',
          },
        })
      }

      if (dateCols.length && numericCols.length) {
        const d = dateCols[0]
        const m = numericCols[0]
        const sql = `SELECT ${qIdent(d)} AS dt, SUM(${qIdent(m)}) AS value FROM ${t} GROUP BY ${qIdent(d)} ORDER BY dt`
        const res = queryObjects(db, sql) as Array<{ dt: string; value: number }>
        queries.push({ sql, rowCount: res.length, sample: res.slice(0, 12) })
        if (res.length >= 2) {
          blocks.push({
            template: 'trend_line',
            title: `${m} 随 ${d}`,
            data: {
              labels: res.map(r => String(r.dt)),
              values: res.map(r => Number(r.value) || 0),
              unit: m,
              seriesLabel: m,
            },
          })
        }
      }

      // Optional cross-sheet join when 区域目标 exists
      const target = tables.find(tb => /目标|target/i.test(tb.sheetName) || /目标|target/i.test(tb.tableName))
      if (target && categoryCols.includes('区域') && numericCols.includes('营收')) {
        const sql =
          `SELECT s.${qIdent('区域')} AS cat, SUM(s.${qIdent('营收')}) AS actual, MAX(t.${qIdent('季度目标营收')}) AS target ` +
          `FROM ${qIdent(primary.tableName)} s ` +
          `LEFT JOIN ${qIdent(target.tableName)} t ON s.${qIdent('区域')} = t.${qIdent('区域')} ` +
          `GROUP BY s.${qIdent('区域')} ORDER BY actual DESC`
        try {
          const res = queryObjects(db, sql) as Array<{ cat: string; actual: number; target: number }>
          queries.push({ sql, rowCount: res.length, sample: res })
          if (res.length) {
            blocks.push({
              template: 'category_bars',
              title: '营收 vs 区域目标（跨表 JOIN）',
              data: {
                labels: res.map(r => String(r.cat)),
                values: res.map(r => Number(r.actual) || 0),
                unit: '营收',
                seriesLabel: '实际营收',
              },
            })
          }
        } catch {
          // join optional — ignore if column names differ
        }
      }

      const previewSql = `SELECT * FROM ${t} LIMIT 8`
      const previewRows = queryObjects(db, previewSql)
      queries.push({ sql: previewSql, rowCount: previewRows.length, sample: previewRows.slice(0, 3) })
      blocks.push({
        template: 'data_preview',
        title: `数据预览 · ${primary.sheetName}`,
        data: {
          columns: primary.columns,
          rows: previewRows.map(r => {
            const out: Record<string, string | number | null> = {}
            for (const c of primary.columns) {
              const v = r[c]
              out[c] = v == null ? null : typeof v === 'number' ? v : String(v)
            }
            return out
          }),
          totalRows: primary.rowCount,
        },
      })
    }

    const catalog = tables.map(tb => {
      const n = (queryObjects(db, `SELECT COUNT(*) AS n FROM ${qIdent(tb.tableName)}`)[0]?.n as number) ?? 0
      return { table_name: tb.tableName, n }
    })
    queries.push({
      sql: tables.map(tb => `SELECT COUNT(*) AS n FROM ${tb.tableName}`).join(';\n'),
      rowCount: catalog.length,
      sample: catalog,
    })

    const factSheet = [
      '引擎：sql.js (SQLite WASM, MIT)',
      `表：${tables.map(t => `${t.tableName}(${t.rowCount} rows ← sheet:${t.sheetName})`).join('；') || '无'}`,
      `主表：${primary?.tableName ?? '—'}`,
      `已执行 SQL：${queries.length} 条`,
      `OpenUI 区块：${blocks.map(b => b.template).join(', ') || '无'}`,
    ].join('\n')

    return {
      tables,
      queries,
      blocks,
      profiles,
      factSheet,
      primaryTable: primary?.tableName ?? '',
    }
  } finally {
    db.close()
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

/** Multi-sheet sample workbook for SQL demo (sales + regional targets). */
export function sampleWorkbookSheets(): { fileName: string; sheets: SheetMatrix[] } {
  return {
    fileName: 'sample-sales.xlsx',
    sheets: [
      {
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
      },
      {
        sheetName: '区域目标',
        matrix: [
          ['区域', '季度目标营收', '负责人'],
          ['华北', 1200000, '张三'],
          ['华东', 1000000, '李四'],
          ['华南', 900000, '王五'],
          ['西南', 500000, '赵六'],
        ],
      },
    ],
  }
}
