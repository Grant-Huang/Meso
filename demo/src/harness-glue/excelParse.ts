/**
 * Spreadsheet I/O — reuse mature MIT libraries, do not reimplement parsers.
 *   - ExcelJS (MIT): .xlsx / .xls read
 *   - Papa Parse (MIT): CSV
 */
import Papa from 'papaparse'
import { planGenerativeUi, profileMatrix, sampleSalesMatrix } from './excelSkill'
import type { ExcelAnalysisPlan } from './excelSkill'

export interface ExcelAttachment {
  fileName: string
  buffer?: ArrayBuffer
  matrix?: unknown[][]
  sheetName?: string
}

export interface ParsedExcel {
  fileName: string
  sheetName: string
  plan: ExcelAnalysisPlan
}

function cellToPrimitive(value: unknown): unknown {
  if (value == null) return null
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    // ExcelJS rich text / formula / hyperlink shapes
    const v = value as { text?: string; result?: unknown; richText?: Array<{ text: string }> }
    if (typeof v.result === 'number' || typeof v.result === 'string') return v.result
    if (typeof v.text === 'string') return v.text
    if (Array.isArray(v.richText)) return v.richText.map(t => t.text).join('')
  }
  return String(value)
}

async function matrixFromXlsx(buffer: ArrayBuffer): Promise<{ sheetName: string; matrix: unknown[][] }> {
  // Dynamic import keeps ExcelJS out of the demo main chunk / Vercel memory budget
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  // exceljs typings expect Node Buffer; ArrayBuffer works in browsers
  await wb.xlsx.load(buffer as never)
  const sheet = wb.worksheets[0]
  if (!sheet) return { sheetName: 'Sheet1', matrix: [] }

  const matrix: unknown[][] = []
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: unknown[] = []
    const max = Math.max(row.cellCount, sheet.columnCount || 0)
    for (let c = 1; c <= max; c++) {
      cells.push(cellToPrimitive(row.getCell(c).value))
    }
    matrix.push(cells)
  })
  return { sheetName: sheet.name || 'Sheet1', matrix }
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

/** Parse upload or sample into an analysis plan. */
export async function parseExcelAttachment(att: ExcelAttachment): Promise<ParsedExcel> {
  let sheetName = att.sheetName ?? 'Sheet1'
  let matrix = att.matrix

  if (!matrix && att.buffer) {
    const name = att.fileName.toLowerCase()
    if (name.endsWith('.csv') || name.endsWith('.tsv')) {
      const text = new TextDecoder('utf-8').decode(att.buffer)
      matrix = matrixFromCsv(text)
      sheetName = 'CSV'
    } else {
      const parsed = await matrixFromXlsx(att.buffer)
      matrix = parsed.matrix
      sheetName = parsed.sheetName
    }
  }

  if (!matrix) {
    const sample = sampleSalesMatrix()
    matrix = sample.matrix
    sheetName = sample.sheetName
  }

  const profile = profileMatrix(sheetName, matrix)
  const plan = planGenerativeUi(profile)
  return { fileName: att.fileName, sheetName, plan }
}

export function loadSampleAttachment(): ExcelAttachment {
  const sample = sampleSalesMatrix()
  return {
    fileName: sample.fileName,
    sheetName: sample.sheetName,
    matrix: sample.matrix,
  }
}
