import XLSX from 'xlsx-js-style'
import { normalizeText } from './tariffTranslate.js'

export function isDescriptionHeader(text) {
  const n = normalizeText(text)
  return n.includes('description of repairer') || (n.includes('description') && n.includes('repair'))
}

export function isCodeHeader(text) {
  const n = normalizeText(text).replace(/[^a-z0-9]/g, '')
  return /^(ma|macode|mach|mahang|mahanghoa|mamu|mamanh|code|codehang|itemcode|partno|partnumber)$/.test(n)
}

export function cellText(value) {
  if (value === undefined || value === null) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).trim()
}

export async function parseExcelFile(file) {
  const buf = await file.arrayBuffer()
  const wb = XLSX.read(buf, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws) throw new Error('File Excel không có sheet nào')
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
  if (!matrix.length) throw new Error('File Excel trống')

  let headerRow = -1
  const scanLimit = Math.min(matrix.length, 40)
  for (let i = 0; i < scanLimit; i++) {
    if ((matrix[i] || []).some(c => isDescriptionHeader(cellText(c)))) {
      headerRow = i
      break
    }
  }
  const hasDescription = headerRow !== -1
  if (!hasDescription) headerRow = 0

  const headers = (matrix[headerRow] || []).map((c, i) => cellText(c) || `Cột ${i + 1}`)
  let descriptionColumn = headers.findIndex(isDescriptionHeader)
  if (descriptionColumn === -1 && hasDescription) {
    descriptionColumn = (matrix[headerRow] || []).findIndex(c => isDescriptionHeader(cellText(c)))
  }
  if (descriptionColumn === -1 && hasDescription) descriptionColumn = 0

  // Một số file Tariff có dòng phụ tiêu đề (HOUR / MARTIAL / ...) ngay dưới dòng DESCRIPTION
  let skipRow = -1
  for (let i = headerRow + 1; i <= Math.min(matrix.length - 1, headerRow + 6); i++) {
    const row = matrix[i] || []
    if (cellText(row[0])) continue
    const labels = row.slice(1).map(cellText).filter(Boolean)
    if (labels.length < 2 || labels.some(v => /^\d+(\.\d+)?$/.test(v))) continue
    const prevBest = skipRow === -1 ? 0 : (matrix[skipRow] || []).slice(1).map(cellText).filter(Boolean).length
    if (skipRow === -1 || labels.length > prevBest) skipRow = i
  }
  if (skipRow !== -1) {
    const sub = matrix[skipRow] || []
    sub.forEach((c, i) => {
      const v = cellText(c)
      if (!v) return
      const current = headers[i] || ''
      if (i !== descriptionColumn && (!current || /^Cột \d+$/.test(current) || /[\u4e00-\u9fff]/.test(current))) {
        headers[i] = v
      }
    })
  }

  // Nếu file có sẵn cột MÃ / CODE thì gộp giá trị vào cột MÃ chung (ngay sau STT)
  const codeColumn = descriptionColumn >= 0
    ? headers.findIndex((h, ci) => ci !== descriptionColumn && isCodeHeader(h))
    : headers.findIndex(isCodeHeader)
  const codeColumnName = codeColumn >= 0 ? headers[codeColumn] : ''
  const outHeaders = headers.filter((_, ci) => ci !== codeColumn)
  const outDescriptionColumn = descriptionColumn < 0 ? -1
    : (codeColumn < 0 ? descriptionColumn
      : (descriptionColumn > codeColumn ? descriptionColumn - 1 : (descriptionColumn === codeColumn ? -1 : descriptionColumn)))

  const rows = []
  for (let i = headerRow + 1; i < matrix.length; i++) {
    if (i === skipRow) continue
    const raw = matrix[i] || []
    if (!raw.some(c => cellText(c))) continue
    const cells = []
    let code = ''
    for (let ci = 0; ci < raw.length; ci++) {
      const v = cellText(raw[ci])
      if (ci === codeColumn) { code = v; continue }
      cells.push(v)
    }
    for (let ci = cells.length; ci < outHeaders.length; ci++) cells.push('')
    for (let ci = outHeaders.length; ci < cells.length; ci++) {
      if (cells[ci]) outHeaders.push(`Cột ${ci + 1}`)
    }
    rows.push({ cells, vi: '', manual: false, code })
  }

  return {
    name: (file.name || 'Tariff').replace(/\.[^.]+$/, ''),
    sourceFile: file.name || '',
    headers: outHeaders,
    descriptionColumn: outDescriptionColumn,
    codeColumnName,
    headerRow,
    rows,
  }
}
