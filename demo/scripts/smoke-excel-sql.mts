/**
 * Smoke: every worksheet → SQLite table → SQL aggregates (sql.js).
 * Run: pnpm exec tsx scripts/smoke-excel-sql.mts
 */
import { analyzeSheetsWithSql, sampleWorkbookSheets } from '../src/harness-glue/excelSql.ts'

async function main() {
  const { sheets } = sampleWorkbookSheets()
  const result = await analyzeSheetsWithSql(sheets)

  console.log('tables:', result.tables.map(t => `${t.tableName}(${t.rowCount})`).join(', '))
  console.log('primary:', result.primaryTable)
  console.log('blocks:', result.blocks.map(b => b.template).join(', '))
  console.log('sql count:', result.queries.length)
  console.log('--- fact ---')
  console.log(result.factSheet)

  if (result.tables.length < 2) throw new Error('expected ≥2 tables from sample workbook')
  if (!result.blocks.some(b => b.template === 'kpi_strip')) throw new Error('missing kpi_strip')
  if (!result.blocks.some(b => b.template === 'category_bars')) throw new Error('missing category_bars')
  if (!result.queries.some(q => /JOIN/i.test(q.sql))) throw new Error('expected cross-sheet JOIN SQL')
  console.log('SMOKE OK')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
