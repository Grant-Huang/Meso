/**
 * Spreadsheet I/O — reuse mature MIT libraries, do not reimplement parsers.
 *   - ExcelJS (MIT): .xlsx read (all worksheets) via CDN ESM — keep Vite/Vercel graph light
 *   - Papa Parse (MIT): CSV
 *   - sql.js (MIT): SQLite analysis — see excelSql.ts
 */
import Papa from 'papaparse'
import { analyzeSheetsWithSql, sampleWorkbookSheets } from './excelSql'
import type { SheetMatrix, SqlAnalysisResult } from './excelSql'
import type { ExcelAnalysisPlan } from './excelSkill'

const EXCELJS_CDN = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/+esm'

export interface ExcelAttachment {
  fileName: string
  buffer?: ArrayBuffer
  /** Single-sheet shortcut (sample / CSV) */
  matrix?: unknown[][]
  sheetName?: string
  /** Multi-sheet workbook */
  sheets?: SheetMatrix[]
}

export interface ParsedExcel {
  fileName: string
  sheetName: string
  plan: ExcelAnalysisPlan
  sql: SqlAnalysisResult
}

type ExcelJsWorkbook = {
  xlsx: { load: (data: ArrayBuffer) => Promise<unknown> }
  worksheets: Array<{
    name: string
    columnCount: number
    eachRow: (
      opts: { includeEmpty: boolean },
      cb: (row: { cellCount: number; getCell: (c: number) => { value: unknown } }) => void,
    ) => void
  }>
}

type ExcelJsModule = { Workbook: new () => ExcelJsWorkbook }

async function loadExcelJs(): Promise<ExcelJsModule> {
  // Runtime CDN — do not add exceljs to package.json (avoids ~1MB Vite chunk / Vercel OOM)
  const mod = (await import(/* @vite-ignore */ EXCELJS_CDN)) as {
    default?: ExcelJsModule
  } & ExcelJsModule
  return mod.default ?? mod
}

function cellToPrimitive(value: unknown): unknown {
  if (value == null) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    const v = value as { text?: string; result?: unknown; richText?: Array<{ text: string }> }
    if (typeof v.result === 'number' || typeof v.result === 'string') return v.result
    if (typeof v.text === 'string') return v.text
    if (Array.isArray(v.richText)) return v.richText.map(t => t.text).join('')
  }
  return String(value)
}

async function sheetsFromXlsx(buffer: ArrayBuffer): Promise<SheetMatrix[]> {
  const ExcelJS = await loadExcelJs()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const out: SheetMatrix[] = []
  for (const sheet of wb.worksheets) {
    const matrix: unknown[][] = []
    sheet.eachRow({ includeEmpty: false }, row => {
      const cells: unknown[] = []
      const max = Math.max(row.cellCount, sheet.columnCount || 0)
      for (let c = 1; c <= max; c++) {
        cells.push(cellToPrimitive(row.getCell(c).value))
      }
      matrix.push(cells)
    })
    if (matrix.length) {
      out.push({ sheetName: sheet.name || `Sheet${out.length + 1}`, matrix })
    }
  }
  return out
}

function matrixFromCsv(text: string): unknown[][] {
  const parsed = Papa.parse<string[]>(text, {
    header: false,
    skipEmptyLines: 'greedy',
    dynamicTyping: true,
  })
  if (parsed.errors.length && !parsed.data.length) {
    throw new Error(parsed.errors[0]?.message || 'CSV parse failed')
  }
  return parsed.data as unknown[][]
}

/** Parse upload or sample → SQLite tables → SQL-driven Generative UI plan. */
export async function parseExcelAttachment(att: ExcelAttachment): Promise<ParsedExcel> {
  let sheets: SheetMatrix[] | undefined = att.sheets

  if (!sheets && att.matrix) {
    sheets = [{ sheetName: att.sheetName ?? 'Sheet1', matrix: att.matrix }]
  }

  if (!sheets && att.buffer) {
    const name = att.fileName.toLowerCase()
    if (name.endsWith('.csv') || name.endsWith('.tsv')) {
      const text = new TextDecoder('utf-8').decode(att.buffer)
      sheets = [{ sheetName: 'CSV', matrix: matrixFromCsv(text) }]
    } else {
      sheets = await sheetsFromXlsx(att.buffer)
    }
  }

  if (!sheets || !sheets.length) {
    const sample = sampleWorkbookSheets()
    sheets = sample.sheets
  }

  const sql = await analyzeSheetsWithSql(sheets)
  const primaryProfile = sql.profiles[0] ?? {
    sheetName: sheets[0].sheetName,
    rowCount: 0,
    columnCount: 0,
    columns: [],
    previewRows: [],
  }

  const plan: ExcelAnalysisPlan = {
    profile: primaryProfile,
    blocks: sql.blocks,
    factSheet: sql.factSheet,
  }

  return {
    fileName: att.fileName,
    sheetName: primaryProfile.sheetName,
    plan,
    sql,
  }
}

export function loadSampleAttachment(): ExcelAttachment {
  const sample = sampleWorkbookSheets()
  return {
    fileName: sample.fileName,
    sheets: sample.sheets,
    sheetName: sample.sheets[0]?.sheetName,
  }
}
