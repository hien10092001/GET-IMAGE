import { useState, useEffect, useRef } from 'react'
import { Table, Button, Input, InputNumber, Select, AutoComplete, Space, Tag, Modal, Form, Row, Col, Card, DatePicker, Radio, Divider, Popconfirm, message, Tooltip, Upload, Tabs, Checkbox, Popover, Spin } from 'antd'
import { DeleteOutlined, EditOutlined, ExportOutlined, EyeOutlined, LockOutlined, UploadOutlined, UnlockOutlined, SearchOutlined, CopyOutlined, CheckCircleOutlined, FilterOutlined, ContainerOutlined, ShopOutlined, FileExcelOutlined, DownloadOutlined, MailOutlined } from '@ant-design/icons'
const XLSX = window.XLSX
import dayjs from 'dayjs'
import api from '../services/api'
import * as XLSXStyle from 'xlsx-js-style'
import dailyClassifyFileUrl from '../file/SAN LUONG CANG/FILE PHAN LOẠI CẢNG DAILY 19.10.xlsx?url'
import recapMnrFileUrl from '../file/SAN LUONG CANG/RECAP-MNR CANG 19.10.xlsx?url'
import depotDailyClassifyFileUrl from '../file/SAN LUONG DEPOT/FILE PHAN LOẠI DEPOT DAILY 03.11.xlsx?url'
import depotRecapMnrFileUrl from '../file/SAN LUONG DEPOT/RECAP-MNR DEPOT PHƯỚC AN 03.11.xlsx?url'

const CANG_PRODUCTION_FILES = [
  { name: 'FILE PHAN LOẠI CẢNG DAILY 19.10.xlsx', url: dailyClassifyFileUrl },
  { name: 'RECAP-MNR CANG 19.10.xlsx', url: recapMnrFileUrl },
]

const DEPOT_PRODUCTION_FILES = [
  { name: 'FILE PHAN LOẠI DEPOT DAILY 03.11.xlsx', url: depotDailyClassifyFileUrl },
  { name: 'RECAP-MNR DEPOT PHƯỚC AN 03.11.xlsx', url: depotRecapMnrFileUrl },
]

const getProductionFiles = (type) => (type === 'depot' ? DEPOT_PRODUCTION_FILES : CANG_PRODUCTION_FILES)

const EMAIL_TEMPLATE_STORAGE_KEY = 'recapEmailTemplates'
const EMAIL_CC_STORAGE_KEY = 'recapEmailCc'
const EMAIL_ATTACHMENT_KEYS = ['daily', 'recap']
const DEFAULT_EMAIL_TEMPLATES = {
  dailySubject: 'FILE PHAN LOAI CANG DAILY {shortDate}',
  dailyBody: 'Gửi file báo cáo sản lượng ngày {date}.',
  recapSubject: 'RECAP-MNR CANG {shortDate}',
  recapBody: 'Gửi file báo cáo sản lượng ngày {date}.',
  bothSubject: 'BÁO CÁO SẢN LƯỢNG {shortDate}',
  bothBody: 'Gửi file báo cáo sản lượng ngày {date} gồm:\n- FILE PHAN LOAI CANG DAILY\n- RECAP-MNR CANG',
  signature: '',
}

const DEFAULT_DEPOT_EMAIL_TEMPLATES = {
  dailySubject: 'FILE PHAN LOAI DEPOT DAILY {shortDate}',
  recapSubject: 'RECAP-MNR DEPOT {shortDate}',
  bothSubject: 'BÁO CÁO SẢN LƯỢNG DEPOT {shortDate}',
  bothBody: 'Gửi file báo cáo sản lượng ngày {date} gồm:\n- FILE PHAN LOAI DEPOT DAILY\n- RECAP-MNR DEPOT',
}

const resolveEmailTemplates = (templates, type) => {
  if (type !== 'depot') return templates
  const resolved = { ...templates }
  Object.keys(DEFAULT_DEPOT_EMAIL_TEMPLATES).forEach((key) => {
    if (!resolved[key] || resolved[key] === DEFAULT_EMAIL_TEMPLATES[key]) {
      resolved[key] = DEFAULT_DEPOT_EMAIL_TEMPLATES[key]
    }
  })
  return resolved
}

const EMAIL_STORAGE_KEYS = {
  container: { to: 'recapEmailTo', cc: EMAIL_CC_STORAGE_KEY, templates: EMAIL_TEMPLATE_STORAGE_KEY },
  depot: { to: 'depotRecapEmailTo', cc: 'depotRecapEmailCc', templates: 'depotRecapEmailTemplates' },
}

const getEmailStorage = (type) => EMAIL_STORAGE_KEYS[type] || EMAIL_STORAGE_KEYS.container

const emailDefaultsFor = (type) => (type === 'depot'
  ? { ...DEFAULT_EMAIL_TEMPLATES, ...DEFAULT_DEPOT_EMAIL_TEMPLATES }
  : DEFAULT_EMAIL_TEMPLATES)

const loadEmailTemplates = (type) => {
  try {
    const saved = JSON.parse(localStorage.getItem(getEmailStorage(type).templates) || '{}')
    return { ...emailDefaultsFor(type), ...saved }
  } catch {
    return emailDefaultsFor(type)
  }
}

const formatEmailTemplate = (template, values) =>
  String(template || '')
    .replace(/\{shortDate\}/g, values.shortDate || '')
    .replace(/\{date\}/g, values.date || '')
    .replace(/\{file\}/g, values.file || '')
    .replace(/\{type\}/g, values.type || '')

const workbookToBase64 = (wb) => {
  const arrayBuffer = XLSXStyle.write(wb, { type: 'array', bookType: 'xlsx' })
  const bytes = new Uint8Array(arrayBuffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

const escapeHtml = (value) =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const plainTextToHtml = (value) =>
  String(value || '')
    .split('\n')
    .map((line) => `<div>${escapeHtml(line) || '<br>'}</div>`)
    .join('')

const ensureHtml = (value) => {
  const text = String(value || '')
  if (!text.trim()) return ''
  return /<[a-z][\s\S]*>/i.test(text) ? text : plainTextToHtml(text)
}

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })

const inlineEditorImages = async (root) => {
  if (!root) return false
  let changed = false
  const images = [...root.querySelectorAll('img')]
  for (const image of images) {
    const rawSrc = image.getAttribute('src') || ''
    if (!rawSrc || /^data:/i.test(rawSrc) || /^cid:/i.test(rawSrc)) continue
    const src = rawSrc.startsWith('//') ? `https:${rawSrc}` : rawSrc
    try {
      const response = await fetch(src)
      if (!response.ok) continue
      const blob = await response.blob()
      if (!/^image\//i.test(blob.type)) continue
      image.setAttribute('src', await blobToDataUrl(blob))
      changed = true
    } catch {
      // cross-origin or auth-protected images cannot be read here
    }
  }
  return changed
}

const inlineHtmlBlobImages = async (html) => {
  if (!html || !/<img/i.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const changed = await inlineEditorImages(doc.body)
  return changed ? doc.body.innerHTML : html
}

const RichTextEditor = ({ value, onChange, minHeight = 140 }) => {
  const ref = useRef(null)
  const fileInputRef = useRef(null)
  const selectedImageRef = useRef(null)
  const savedRangeRef = useRef(null)
  useEffect(() => {
    if (ref.current && ref.current.innerHTML !== (value || '')) {
      ref.current.innerHTML = value || ''
      selectedImageRef.current = null
      savedRangeRef.current = null
    }
  }, [value])
  const sync = () => onChange?.(ref.current?.innerHTML || '')
  const saveSelection = () => {
    const root = ref.current
    const selection = window.getSelection()
    if (!root || !selection || !selection.rangeCount) return
    const range = selection.getRangeAt(0)
    if (root.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange()
    }
  }
  const selectImage = (image) => {
    const current = selectedImageRef.current
    if (current && current !== image) current.style.outline = ''
    selectedImageRef.current = image || null
    if (image) image.style.outline = '2px solid #1677ff'
  }
  const insertImage = (src) => {
    const root = ref.current
    if (!root) return
    const image = document.createElement('img')
    image.setAttribute('src', src)
    const selection = window.getSelection()
    let range = savedRangeRef.current
    if (!range || !root.contains(range.commonAncestorContainer)) {
      range = null
      if (selection && selection.rangeCount && root.contains(selection.anchorNode)) {
        range = selection.getRangeAt(0).cloneRange()
      }
    }
    root.focus()
    if (range) {
      range.deleteContents()
      range.insertNode(image)
      const after = document.createRange()
      after.setStartAfter(image)
      after.collapse(true)
      if (selection) {
        selection.removeAllRanges()
        selection.addRange(after)
      }
      savedRangeRef.current = after.cloneRange()
    } else {
      root.appendChild(image)
    }
    sync()
  }
  const handlePickImage = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      const target = selectedImageRef.current
      if (target && ref.current?.contains(target)) {
        target.setAttribute('src', reader.result)
        target.style.outline = ''
        selectedImageRef.current = null
        sync()
      } else {
        insertImage(reader.result)
      }
    }
    reader.readAsDataURL(file)
  }
  const handleEditorClick = (e) => {
    if (e.target?.tagName === 'IMG') selectImage(e.target)
    else selectImage(null)
    saveSelection()
  }
  const handleEditorDoubleClick = (e) => {
    if (e.target?.tagName === 'IMG') {
      selectImage(e.target)
      handlePickImageFile()
    }
  }
  const handlePickImageFile = () => fileInputRef.current?.click()
  const handlePaste = (e) => {
    const items = [...(e.clipboardData?.items || [])]
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter(Boolean)
    if (imageFiles.length) {
      e.preventDefault()
      imageFiles.forEach((file) => {
        const reader = new FileReader()
        reader.onload = () => {
          document.execCommand('insertImage', false, reader.result)
          sync()
        }
        reader.readAsDataURL(file)
      })
      return
    }
    setTimeout(async () => {
      if (await inlineEditorImages(ref.current)) sync()
    }, 0)
  }
  const hasSelectedImage = Boolean(selectedImageRef.current)
  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-1">
        <span className="text-xs text-gray-500">
          {hasSelectedImage ? 'Bấm nút để thay ảnh đang chọn' : 'Dán chữ ký, hoặc chèn ảnh/logo'}
        </span>
        <Button size="small" icon={<UploadOutlined />} onMouseDown={(e) => e.preventDefault()} onClick={handlePickImageFile}>
          {hasSelectedImage ? 'Thay ảnh/logo' : 'Chèn ảnh/logo'}
        </Button>
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePickImage} />
      </div>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={sync}
        onPaste={handlePaste}
        onKeyUp={saveSelection}
        onMouseUp={saveSelection}
        onBlur={saveSelection}
        onClick={handleEditorClick}
        onDoubleClick={handleEditorDoubleClick}
        className="border rounded px-3 py-2 bg-white"
        style={{ minHeight, outline: 'none' }}
      />
    </div>
  )
}

const BORDER_THIN = {
  top: { style: 'thin', color: { rgb: '000000' } },
  bottom: { style: 'thin', color: { rgb: '000000' } },
  left: { style: 'thin', color: { rgb: '000000' } },
  right: { style: 'thin', color: { rgb: '000000' } },
}

const HEADER_STYLE = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: 'FFFF00' } },
  border: BORDER_THIN,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
}

const SECTION_STYLE = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: 'FFFF00' } },
  border: BORDER_THIN,
  alignment: { horizontal: 'left', vertical: 'center' },
}

const TITLE_STYLE = {
  font: { bold: true, sz: 13 },
  fill: { patternType: 'solid', fgColor: { rgb: 'FFFF00' } },
  alignment: { horizontal: 'center', vertical: 'center' },
}

const TOTAL_STYLE = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: 'FFE699' } },
  border: BORDER_THIN,
  alignment: { horizontal: 'center', vertical: 'center' },
}

const BODY_STYLE = { border: BORDER_THIN, alignment: { vertical: 'center' } }
const CENTER_BODY_STYLE = { border: BORDER_THIN, alignment: { horizontal: 'center', vertical: 'center' } }

const cloneStyle = (style) => (style ? JSON.parse(JSON.stringify(style)) : style)

const styleRange = (ws, r0, c0, r1, c1, cb) => {
  for (let R = r0; R <= r1; R++) {
    ws['!rows'] = ws['!rows'] || []
    for (let C = c0; C <= c1; C++) {
      const addr = XLSXStyle.utils.encode_cell({ r: R, c: C })
      const existing = ws[addr]
      const value = cb ? cb(R, C, existing) : undefined
      const hasValue = existing && existing.v !== undefined && existing.v !== ''
      if (!hasValue && value === undefined) {
        ws[addr] = { t: 's', v: '' }
      }
      const target = ws[addr] || (ws[addr] = { t: 's', v: '' })
      const style = (typeof value === 'object' ? value : null)
      target.s = cloneStyle(style)
    }
  }
}

const RECAP_SIZE_COLS = ['20DC', '22RF', '40DC', '45RF']
const RECAP_SECTIONS = ['SURVEY', 'SURVEY + VỆ SINH', 'VỆ SINH', 'SỬA CHỮA']
const RECAP_VS_SURVEY_KEYWORDS = ['DVS', 'VS - DVS', 'DVSXB']

const resolveRecapLine = (item, remark) => {
  const line = String(item.shippingLine || '').toUpperCase().trim()
  if (/GDL/.test(normalizeForMatch(remark))) return 'GDL'
  return line
}

const remarkMatchesAnyExact = (remark, keys) => {
  const rem = normalizeForMatch(remark)
  return keys.some(k => normalizeForMatch(k) === rem)
}

const resolveRecapSection = (remark, keywords) => {
  const repair = remarkMatchesAnyLoose(remark, keywords.dsc)
  const vs = remarkMatchesAnyLoose(remark, keywords.vs)
  const xuLi = remarkMatchesAnyLoose(remark, keywords.xuLi)
  const vsSurvey = remarkMatchesAnyExact(remark, RECAP_VS_SURVEY_KEYWORDS)
  const vsOnly = vs && !vsSurvey
  let section
  if (repair) section = vs || vsSurvey ? 'SURVEY + VỆ SINH' : 'SỬA CHỮA'
  else if (vsSurvey) section = 'SURVEY + VỆ SINH'
  else if (vsOnly) section = 'VỆ SINH'
  else section = 'SURVEY'
  if (/GDL/.test(normalizeForMatch(remark))) section = 'SURVEY'
  return { section, xuLi }
}

const DEFAULT_SIZE_OVERRIDES_CONTAINER = {
  '22G1': '20DC',
  '22G0': '20DC',
  '2200': '20DC',
  '2230': '22RF',
  '22RF': '22RF',
  '4500': '40DC',
  '45G1': '40DC',
  '45G0': '40DC',
  '45RF': '45RF',
  '4530': '45RF',
}

const sizeGroupOf = (size, type = 'container', extraMap = null) => {
  const s = String(size || '').toUpperCase().trim()
  const map = (extraMap && typeof extraMap === 'object') ? extraMap : (DEFAULT_RECAP_RULES[type]?.sizeMap || {})
  const override = map[s]
  if (override) return override
  if (s.startsWith('45')) return '45RF'
  if (s.startsWith('40')) return '40DC'
  if (s.startsWith('22')) return '22RF'
  if (s.startsWith('2')) return '20DC'
  return ''
}

const RECAP_RULES_STORAGE_KEY = 'recapRulesConfig'

const DEFAULT_RECAP_RULES = {
  container: {
    sizeMap: { '22G1': '20DC', '22G0': '20DC', '2200': '20DC', '2230': '22RF', '22RF': '22RF', '4500': '40DC', '45G1': '40DC', '45G0': '40DC', '45RF': '45RF', '4530': '45RF' },
    noteRules: [
      { keyword: 'DVS', note: 'DVS', match: 'exact' },
    ],
  },
  depot: {
    sizeMap: {},
    noteRules: [],
  },
}

const normalizeRecapRules = (raw) => {
  const base = JSON.parse(JSON.stringify(DEFAULT_RECAP_RULES))
  if (!raw || typeof raw !== 'object') return base
  ;['container', 'depot'].forEach(type => {
    const src = raw[type] && typeof raw[type] === 'object' ? raw[type] : {}
    if (src.sizeMap && typeof src.sizeMap === 'object') {
      Object.entries(src.sizeMap).forEach(([k, v]) => {
        const key = String(k || '').toUpperCase().trim()
        const val = String(v || '').toUpperCase().trim()
        if (key && val) base[type].sizeMap[key] = val
      })
    }
    if (Array.isArray(src.noteRules)) {
      const rules = src.noteRules
        .map(r => ({ keyword: String(r?.keyword || '').trim(), note: String(r?.note || '').trim(), match: r?.match === 'contains' ? 'contains' : 'exact' }))
        .filter(r => r.keyword && r.note)
      // keep defaults unless user explicitly provided (including empty to clear?) - if provided, use provided merged with defaults by keyword
      if (src.noteRules.length >= 0) {
        // merge: user rules override/add; keep defaults not overridden
        const byKey = new Map()
        base[type].noteRules.forEach(r => byKey.set(r.keyword.toUpperCase() + '|' + r.match, r))
        rules.forEach(r => byKey.set(r.keyword.toUpperCase() + '|' + r.match, r))
        base[type].noteRules = Array.from(byKey.values())
        // if user passed empty array explicitly, respect it
        if (src.noteRules.length === 0) base[type].noteRules = []
        else base[type].noteRules = rules
      }
    }
  })
  return base
}

const loadRecapRules = () => {
  try {
    const raw = localStorage.getItem(RECAP_RULES_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    return normalizeRecapRules(parsed)
  } catch {
    return normalizeRecapRules(null)
  }
}

const saveRecapRules = (data) => {
  try { localStorage.setItem(RECAP_RULES_STORAGE_KEY, JSON.stringify(data || {})) } catch { /* ignore */ }
}

const buildRecapData = (items, keywords, rules = null, type = 'container') => {
  const bucket = {}
  const lines = {}
  const cfg = rules?.[type] || DEFAULT_RECAP_RULES[type] || DEFAULT_RECAP_RULES.container
  const noteRules = Array.isArray(cfg.noteRules) ? cfg.noteRules : []
  items.forEach(i => {
    const remark = i.remark || ''
    const { section, xuLi } = resolveRecapSection(remark, keywords)
    const line = resolveRecapLine(i, remark)
    const grp = sizeGroupOf(i.size, type, cfg.sizeMap)
    if (!line || !grp) return
    if (!lines[section]) lines[section] = []
    if (!lines[section].includes(line)) lines[section].push(line)
    const k = `${section}|${line}`
    if (!bucket[k]) bucket[k] = { counts: { '20DC': 0, '22RF': 0, '40DC': 0, '45RF': 0 }, xuLi: 0, notes: {} }
    bucket[k].counts[grp] += 1
    if (xuLi) bucket[k].xuLi += 1
    const remNorm = normalizeForMatch(remark)
    noteRules.forEach(rule => {
      const kw = normalizeForMatch(rule.keyword)
      if (!kw) return
      const matched = rule.match === 'contains' ? remNorm.includes(kw) : remNorm === kw
      if (matched) {
        const noteKey = String(rule.note || rule.keyword).trim().toUpperCase()
        bucket[k].notes[noteKey] = (bucket[k].notes[noteKey] || 0) + 1
      }
    })
  })

  Object.values(bucket).forEach(entry => {
    RECAP_SIZE_COLS.forEach(g => { if (entry.counts[g] < 0) entry.counts[g] = 0 })
    if (entry.xuLi < 0) entry.xuLi = 0
  })

  return { bucket, lines }
}

const DEPOT_SECTIONS = ['SURVEY', 'VỆ SINH', 'SỬA CHỮA']
const DEPOT_SIZE_COLS = ['20DC', '20RF', '40DC', '40RF']
const DEPOT_TOTAL_LABELS = ['TỔNG CỘNG', 'TOTAL']

const findDepotPersonnelRow = (aoa) => {
  for (let i = 0; i < aoa.length; i++) {
    const label = String(aoa[i]?.[0] || '').trim().toUpperCase()
    if (label.includes('NHÂN SỰ') || label.includes('NHAN SU')) return i
  }
  return aoa.length
}

const depotSizeGroupOf = (size, extraMap = null) => {
  const s = String(size || '').toUpperCase().trim()
  const map = (extraMap && typeof extraMap === 'object') ? extraMap : {}
  const override = map[s]
  if (override) return override
  const isRf = s.includes('RF') || /R\d/.test(s) || s.endsWith('30')
  if (s.startsWith('2')) return isRf ? '20RF' : '20DC'
  if (s.startsWith('4')) return isRf ? '40RF' : '40DC'
  return ''
}

const resolveDepotSection = (remark, keywords) => {
  const dscKeywords = [...(keywords?.dsc || []), 'DSC']
  const vsKeywords = [...(keywords?.vs || []), 'DVS']
  if (remarkMatchesAnyLoose(remark, dscKeywords)) return 'SỬA CHỮA'
  if (remarkMatchesAnyLoose(remark, vsKeywords)) return 'VỆ SINH'
  return 'SURVEY'
}

const buildDepotRecapData = (items, keywords, rules = null, type = 'depot') => {
  const bucket = {}
  const lines = {}
  const cfg = rules?.[type] || DEFAULT_RECAP_RULES[type] || DEFAULT_RECAP_RULES.depot
  items.forEach(i => {
    const remark = i.remark || ''
    const line = String(i.shippingLine || '').toUpperCase().trim()
    const grp = depotSizeGroupOf(i.size, cfg.sizeMap)
    if (!line || !grp) return
    const section = resolveDepotSection(remark, keywords)
    if (!lines[section]) lines[section] = []
    if (!lines[section].includes(line)) lines[section].push(line)
    const k = `${section}|${line}`
    if (!bucket[k]) bucket[k] = Object.fromEntries(DEPOT_SIZE_COLS.map(g => [g, 0]))
    bucket[k][grp] += 1
  })



  Object.values(bucket).forEach(entry => {
    DEPOT_SIZE_COLS.forEach(g => { if (entry[g] < 0) entry[g] = 0 })
  })

  return { bucket, lines }
}

const excelSerialFromISODate = (iso) => {
  const [y, m, d] = String(iso || '').split('-').map(Number)
  if (!y || !m || !d) return ''
  const ms = Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)
  return Math.floor(ms / 86400000)
}


const insertSheetRows = (ws, at, count) => {
  const range = XLSX.utils.decode_range(ws['!ref'])
  for (let R = range.e.r; R >= at; R--) {
    for (let C = range.s.c; C <= range.e.c; C++) {
      const from = XLSX.utils.encode_cell({ r: R, c: C })
      const to = XLSX.utils.encode_cell({ r: R + count, c: C })
      if (ws[from]) ws[to] = ws[from]
      else delete ws[to]
    }
  }
  for (let R = at; R < at + count; R++) {
    for (let C = range.s.c; C <= range.e.c; C++) {
      delete ws[XLSX.utils.encode_cell({ r: R, c: C })]
    }
  }
  range.e.r += count
  ws['!ref'] = XLSX.utils.encode_range(range)
  if (ws['!merges']) {
    ws['!merges'] = ws['!merges'].map(m => {
      if (m.s.r >= at) return { s: { ...m.s, r: m.s.r + count }, e: { ...m.e, r: m.e.r + count } }
      if (m.e.r >= at) return { s: m.s, e: { ...m.e, r: m.e.r + count } }
      return m
    })
  }
  if (ws['!rows']) {
    const rows = ws['!rows']
    for (let i = rows.length - 1; i >= at; i--) rows[i + count] = rows[i]
    for (let i = at; i < at + count; i++) rows[i] = {}
  }
}

const addMissingRecapLines = (ws, aoa, titleRows, shiftData, keywords, recapRules, lockType) => {
  for (let bi = titleRows.length - 1; bi >= 0; bi--) {
    const start = titleRows[bi]
    const end = bi < titleRows.length - 1 ? titleRows[bi + 1] - 1 : aoa.length - 1
    const items = shiftData[bi]?.items || shiftData[0]?.items || []
    const { lines } = buildRecapData(items, keywords, recapRules, lockType)
    for (let R = end; R >= start; R--) {
      const label = String(aoa[R]?.[0] || '').trim().toUpperCase()
      if (!RECAP_SECTIONS.includes(label)) continue
      const needed = lines[label] || []
      if (!needed.length) continue
      let lastLine = R
      const existing = new Set()
      for (let R2 = R + 1; R2 <= end; R2++) {
        const lineName = String(aoa[R2]?.[0] || '').trim()
        const upper = lineName.toUpperCase()
        if (!lineName || RECAP_SECTIONS.includes(upper) || upper === 'TOTAL') break
        existing.add(upper)
        lastLine = R2
      }
      const missing = needed.filter(l => !existing.has(String(l).toUpperCase()))
      if (!missing.length) continue
      const insertAt = lastLine + 1
      insertSheetRows(ws, insertAt, missing.length)
      missing.forEach((name, i) => {
        ws[XLSX.utils.encode_cell({ r: insertAt + i, c: 0 })] = { t: 's', v: name }
      })
    }
  }
}

const normalizeForMatch = (str) => String(str || '').toUpperCase().trim().replace(/[.,;:!?()\-_]+/g, ' ').replace(/\s+/g, ' ')

const remarkMatchesAnyLoose = (remark, keys) => {
  if (!keys || !keys.length) return false
  const rem = normalizeForMatch(remark)
  if (!rem) return false
  const remTokens = rem.split(' ').filter(Boolean)
  const kwTokens = new Set()
  for (const k of keys) {
    const kw = normalizeForMatch(k)
    if (!kw) continue
    if (rem.includes(kw)) return true
    kw.split(' ').filter(Boolean).forEach(t => kwTokens.add(t))
  }
  return remTokens.every(t => kwTokens.has(t))
}

const { Option } = Select

const renderMultiTag = (v, color) => {
  if (!v) return <span className="text-gray-400">--</span>
  return v.split(', ').map((d, i) => <Tag key={i} color={color} style={{ marginBottom: 2 }}>{d.trim()}</Tag>)
}

const dateInRange = (dateStr, from, to) => {
  if (!dateStr || !from || !to) return false
  return dateStr.split(', ').some(d => {
    const ts = dayjs(d.trim()).valueOf()
    return ts >= from.valueOf() && ts <= to.valueOf()
  })
}

function LockProduction() {
  const [locks, setLocks] = useState([])
  const [loading, setLoading] = useState(false)
  const [lockDate, setLockDate] = useState(dayjs().format('YYYY-MM-DD'))
  const [lockShift, setLockShift] = useState('sáng')
  const [detailOpen, setDetailOpen] = useState(false)
  const [currentLock, setCurrentLock] = useState(null)
  const [detailShippingMap, setDetailShippingMap] = useState({})
  const openLockDetail = (lock) => {
    setCurrentLock(lock)
    setDetailContainerSearch('')
    setDetailShippingLineSearch('')
    setDetailShippingMap({})
    setDetailOpen(true)
    const containerNos = [...new Set((lock?.items || []).map(i => i.containerNo).filter(Boolean))]
    if (containerNos.length) {
      api.post('/shipping-lists/by-nos', { containerNos })
        .then(res => setDetailShippingMap(res.data || {}))
        .catch(() => setDetailShippingMap({}))
    }
  }
  const [itemModalOpen, setItemModalOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [itemForm] = Form.useForm()
  const [detailContainerSearch, setDetailContainerSearch] = useState('')
  const [detailShippingLineSearch, setDetailShippingLineSearch] = useState('')
  const detailContainerKeyword = detailContainerSearch.trim().toLowerCase()
  const detailShippingLineKeyword = detailShippingLineSearch.trim().toLowerCase()
  const detailItems = (currentLock?.items || []).filter(item =>
    (!detailContainerKeyword || String(item.containerNo || '').toLowerCase().includes(detailContainerKeyword)) &&
    (!detailShippingLineKeyword || String(item.shippingLine || '').toLowerCase().includes(detailShippingLineKeyword))
  )
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const searchTimerRef = useRef(null)
  const [filterDateRange, setFilterDateRange] = useState(null)
  const [filterShift, setFilterShift] = useState('')
  const [filterShippingLine, setFilterShippingLine] = useState('')
  const [filterSize, setFilterSize] = useState('')
  const [filterYear, setFilterYear] = useState('')
  const [lockType, setLockType] = useState('container')
  const [sanLuongTab, setSanLuongTab] = useState('san-luong-container')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewItems, setPreviewItems] = useState([])
  const [previewSource, setPreviewSource] = useState(null)
  const [previewEditIndex, setPreviewEditIndex] = useState(-1)
  const [previewEditOpen, setPreviewEditOpen] = useState(false)
  const [previewForm] = Form.useForm()
  const [shippingLists, setShippingLists] = useState([])
  const [slLoading, setSlLoading] = useState(false)
  const [createSlOpen, setCreateSlOpen] = useState(false)
  const [createSlName, setCreateSlName] = useState('')
  const [createSlShippingLine, setCreateSlShippingLine] = useState('')
  const [createSlItems, setCreateSlItems] = useState([])
  const [createSlDupMap, setCreateSlDupMap] = useState({})
  const [detailSlOpen, setDetailSlOpen] = useState(false)
  const [detailSl, setDetailSl] = useState(null)
  const [detailSlLoading, setDetailSlLoading] = useState(false)
  const [slFilter, setSlFilter] = useState('all')
  const [createSlFilter, setCreateSlFilter] = useState('all')
  const [previewFilter, setPreviewFilter] = useState('all')
  const [slSearchText, setSlSearchText] = useState('')
  const [slSelectedRowKeys, setSlSelectedRowKeys] = useState([])
  const [slDateRange, setSlDateRange] = useState(null)
  const [slDetailDateRange, setSlDetailDateRange] = useState(null)
  const [fileViewOpen, setFileViewOpen] = useState(false)
  const [fileViewLoading, setFileViewLoading] = useState(false)
  const [fileViewData, setFileViewData] = useState([])
  const [fileFillDate, setFileFillDate] = useState(dayjs())
  const fileViewDate = fileFillDate.format('DD.MM')
  const [includeYearInDaily, setIncludeYearInDaily] = useState(() => {
    try {
      const saved = localStorage.getItem('includeYearInDaily')
      return saved === null ? true : saved === '1'
    } catch {
      return true
    }
  })
  const [fileFilling, setFileFilling] = useState(false)
  const [emailOpen, setEmailOpen] = useState(false)
  const [emailSending, setEmailSending] = useState(false)
  const [emailFile, setEmailFile] = useState(null)
  const [emailForm] = Form.useForm()
  const [emailTemplateOpen, setEmailTemplateOpen] = useState(false)
  const [emailTemplateForm] = Form.useForm()
  const [emailTemplatesByType, setEmailTemplatesByType] = useState(() => ({
    container: loadEmailTemplates('container'),
    depot: loadEmailTemplates('depot'),
  }))
  const emailTemplates = emailTemplatesByType[lockType] || emailTemplatesByType.container
  const emailAttachmentKeys = EMAIL_ATTACHMENT_KEYS
  const [fileFillCounts, setFileFillCounts] = useState({ sang: null, toi: null })
  const [recapRulesOpen, setRecapRulesOpen] = useState(false)
  const [recapRules, setRecapRules] = useState(() => loadRecapRules())
  const [recapRulesDraft, setRecapRulesDraft] = useState(() => loadRecapRules())
  const [sizeRowsDraft, setSizeRowsDraft] = useState({ container: [], depot: [] })
  const sizeRowIdRef = useRef(0)

  const [selectedExportFields, setSelectedExportFields] = useState({
    containerNo: true,
    shippingLine: false,
    size: false,
    year: false,
    location: true,
    remark: true,
    bay: false,
    createdAt: false,
    shippingLists: false,
  })

  const exportFieldLabels = {
    containerNo: 'Container No',
    shippingLine: 'Hãng tàu',
    size: 'Size',
    year: 'Năm',
    location: 'Phân Loại',
    remark: 'Ghi chú',
    bay: 'Bay',
    createdAt: 'Ngày tạo',
    shippingLists: 'List tàu',
  }

  const getActiveExportFields = () =>
    Object.entries(selectedExportFields).filter(([, v]) => v).map(([k]) => exportFieldLabels[k])

  const getShippingListNamesArray = (containerNo) => {
    const key = String(containerNo || '').toUpperCase().trim()
    if (detailShippingMap[key]?.length) return detailShippingMap[key]
    return shippingLists
      .filter(sl => sl.items?.some(i => String(i.containerNo || '').toUpperCase().trim() === key))
      .map(sl => sl.name)
  }

  const getShippingListNames = (containerNo) => {
    const names = getShippingListNamesArray(containerNo)
    return names.length ? names.join(', ') : ''
  }

  const buildExportRow = (item, fields) => {
    const row = { STT: (item._idx || 0) + 1 }
    fields.forEach(f => {
      if (f === 'Container No') row[f] = item.containerNo || ''
      else if (f === 'Hãng tàu') row[f] = item.shippingLine || ''
      else if (f === 'Size') row[f] = item.size || ''
      else if (f === 'Năm') row[f] = item.year || ''
      else if (f === 'Phân Loại') row[f] = item.location || ''
      else if (f === 'Ghi chú') row[f] = item.remark || ''
      else if (f === 'Bay') row[f] = item.bay || ''
      else if (f === 'Ngày tạo') row[f] = item.createdAt ? dayjs(item.createdAt).format('DD/MM/YYYY') : ''
      else if (f === 'Đã sửa chữa') row[f] = item.dsc || item.choHtxnDvs || item.sc || ''
      else if (f === 'Xử lý lại') row[f] = item.xuLiLai || ''
      else if (f === 'Vệ sinh') row[f] = item.vsDvs || ''
      else if (f === 'List tàu') row[f] = getShippingListNames(item.containerNo)
    })
    return row
  }

  const fetchLocks = () => {
    queueMicrotask(() => setLoading(true))
    const params = {}
    if (search) params.search = search
    if (filterDateRange && filterDateRange[0] && filterDateRange[1]) {
      params.dateFrom = filterDateRange[0].format('YYYY-MM-DD')
      params.dateTo = filterDateRange[1].format('YYYY-MM-DD')
    }
    if (filterShift) params.shift = filterShift
    if (filterShippingLine) params.shippingLine = filterShippingLine
    if (filterSize) params.size = filterSize
    if (filterYear) params.year = filterYear
    params.type = lockType
    api.get('/locks', { params }).then(res => {
      setLocks(res.data)
    }).catch(() => {
      message.error('Lỗi tải dữ liệu')
    }).finally(() => setLoading(false))
  }

  useEffect(() => { fetchLocks() }, [search, filterDateRange, filterShift, filterShippingLine, filterSize, filterYear, lockType])

  const handleLock = async () => {
    try {
      const existing = locks.find(l => l.date === lockDate && l.shift === lockShift)
      if (existing) {
        openLockDetail(existing)
        return
      }
      const res = await api.post('/locks', { date: lockDate, shift: lockShift, items: [], type: lockType })
      message.success(`Đã chốt sản lượng ca ${lockShift} ngày ${lockDate}`)
      fetchLocks()
      openLockDetail(res.data)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi chốt sản lượng')
    }
  }

  const handleViewLock = (lock) => {
    openLockDetail(lock)
  }

  const buildSheetPreview = (ws) => {
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false })
    let rows = aoa.filter(r => r.some(c => String(c ?? '').trim() !== ''))
    let hi = rows.findIndex(r => r.filter(c => String(c ?? '').trim() !== '').length >= 2)
    if (hi < 0) hi = 0
    const header = rows[hi] || []
    let lastCol = header.length - 1
    while (lastCol >= 0 && String(header[lastCol] ?? '').trim() === '') lastCol--
    const cut = lastCol + 1
    const body = rows.slice(hi + 1).map(r => r.slice(0, cut))
    return {
      title: hi > 0 ? String(rows[0]?.[0] ?? '').trim() : '',
      header: header.slice(0, cut),
      body,
    }
  }

  const loadFileViewData = async (dateStr, isCancelled) => {
    setFileViewLoading(true)
    setFileFillCounts({ sang: null, toi: null })
    try {
      const [sang, toi] = await Promise.all([
        fetchFileItemsByShift(dateStr, 'sáng'),
        fetchFileItemsByShift(dateStr, 'tối'),
      ])
      if (isCancelled?.()) return
      setFileFillCounts({ sang: sang.length, toi: toi.length })
      let classifyInfo = { keywords: { dsc: [], xuLi: [], vs: [] } }
      try { classifyInfo = await fetchClassifyInfo() } catch { classifyInfo = { keywords: { dsc: [], xuLi: [], vs: [] } } }
      if (isCancelled?.()) return
      const dateLabel = dayjs(dateStr).format('DD/MM/YYYY')
      const data = []
      for (const f of getProductionFiles(lockType)) {
        const res = await fetch(f.url)
        if (!res.ok) throw new Error(`Không tải được ${f.name}`)
        const wb = XLSXStyle.read(await res.arrayBuffer(), { type: 'array' })
        fillWorkbook(wb, f, sang, toi, classifyInfo, dateLabel, dateStr, includeYearInDaily)
        data.push({ ...f, sheets: wb.SheetNames.map(sn => ({ name: sn, ...buildSheetPreview(wb.Sheets[sn]) })) })
      }
      if (isCancelled?.()) return
      setFileViewData(data)
    } catch (e) {
      if (!isCancelled?.()) {
        message.error(e.message || 'Lỗi đọc file')
        setFileViewData([])
      }
    } finally {
      if (!isCancelled?.()) setFileViewLoading(false)
    }
  }

  const openFileView = (record) => {
    if (record?.date) setFileFillDate(dayjs(record.date))
    else {
      const latest = locks.find(l => l.items?.length)?.date || locks[0]?.date
      if (latest) setFileFillDate(dayjs(latest))
    }
    setFileViewOpen(true)
  }

  const renderFileSheetTable = (sheet, fileKey) => {
    const columns = sheet.header.map((h, i) => ({
      title: h === '' ? (i === 0 ? 'STT' : `C${i + 1}`) : String(h),
      dataIndex: i,
      key: `${fileKey}-${sheet.name}-${i}`,
      width: 140,
      ellipsis: true,
    }))
    const dataSource = sheet.body.map((r, ri) => {
      const row = { key: `${fileKey}-${sheet.name}-row-${ri}` }
      r.forEach((c, ci) => { row[ci] = c instanceof Date ? dayjs(c).format('DD/MM/YYYY HH:mm') : String(c ?? '') })
      return row
    })
    return (
      <div>
        {sheet.title ? (
          <div className="text-center font-semibold bg-yellow-200 border border-gray-400 py-2 mb-2">{sheet.title}</div>
        ) : null}
        <Table
          columns={columns}
          dataSource={dataSource}
          pagination={false}
          size="small"
          scroll={{ x: 'max-content', y: 420 }}
          bordered
        />
      </div>
    )
  }

  const openFileDownload = (file) => {
    const a = document.createElement('a')
    a.href = file.url
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }

  const fetchFileItemsByShift = async (dateStr, shift) => {
    const res = await api.get('/locks', { params: { dateFrom: dateStr, dateTo: dateStr, shift, type: lockType } })
    const locksOfShift = Array.isArray(res.data) ? res.data : [res.data]
    const items = locksOfShift.flatMap(l => l.items || [])
    const containerNos = [...new Set(items.map(i => i.containerNo).filter(Boolean))]
    let createdMap = {}
    let remarkMap = {}
    if (containerNos.length) {
      try {
        const cres = await api.post('/containers/by-nos', { containerNos })
        const latestMap = {}
        ;(cres.data || []).forEach(c => {
          const cn = String(c.containerNo || '').toUpperCase().trim()
          if (!cn) return
          if (c.createdAt) createdMap[cn] = c.createdAt
          const stamp = c.updatedAt ? dayjs(c.updatedAt).valueOf() : (c.createdAt ? dayjs(c.createdAt).valueOf() : 0)
          if (!latestMap[cn] || stamp >= latestMap[cn].stamp) latestMap[cn] = { stamp, remark: c.remark }
        })
        if (lockType === 'container') {
          Object.entries(latestMap).forEach(([cn, v]) => {
            if (v.remark !== undefined && v.remark !== null && String(v.remark).trim() !== '') remarkMap[cn] = v.remark
          })
        }
      } catch {
        createdMap = {}
        remarkMap = {}
      }
    }
    return items.map(i => {
      const cn = String(i.containerNo || '').toUpperCase().trim()
      const lockRemark = i.remark
      const hasLockRemark = lockRemark !== undefined && lockRemark !== null && String(lockRemark).trim() !== ''
      return {
        ...i,
        remark: hasLockRemark ? lockRemark : (remarkMap[cn] !== undefined ? remarkMap[cn] : lockRemark),
        _createdAt: createdMap[cn] || null,
      }
    })
  }

  const openRecapRulesModal = () => {
    setRecapRulesDraft(JSON.parse(JSON.stringify(recapRules)))
    const rows = {};
    ['container', 'depot'].forEach(type => {
      rows[type] = Object.entries(recapRules?.[type]?.sizeMap || {}).map(([k, v]) => {
        sizeRowIdRef.current += 1;
        return { id: sizeRowIdRef.current, sizeCode: k, group: v };
      });
    });
    setSizeRowsDraft(rows);
    setRecapRulesOpen(true);
  };

  const saveRecapRulesConfig = () => {
    const nextDraft = JSON.parse(JSON.stringify(recapRulesDraft));
    ['container', 'depot'].forEach(type => {
      const map = {};
      (sizeRowsDraft[type] || []).forEach(row => {
        const key = String(row.sizeCode || '').trim().toUpperCase();
        const val = String(row.group || '').trim().toUpperCase();
        if (key && val) map[key] = val;
      });
      nextDraft[type].sizeMap = map;
    });
    const cleaned = normalizeRecapRules(nextDraft);
    setRecapRules(cleaned);
    saveRecapRules(cleaned);
    setRecapRulesOpen(false);
    message.success('Đã lưu cấu hình quy tắc RECAP');
  };

  const addSizeMapRow = (type) => {
    sizeRowIdRef.current += 1;
    const defaultGroup = type === 'depot' ? '20DC' : '20DC';
    setSizeRowsDraft(prev => ({
      ...prev,
      [type]: [...(prev[type] || []), { id: sizeRowIdRef.current, sizeCode: '', group: defaultGroup }],
    }));
  };

  const updateSizeMapRow = (type, id, field, value) => {
    setSizeRowsDraft(prev => ({
      ...prev,
      [type]: (prev[type] || []).map(r => (r.id === id ? { ...r, [field]: value } : r)),
    }));
  };

  const removeSizeMapRow = (type, id) => {
    setSizeRowsDraft(prev => ({
      ...prev,
      [type]: (prev[type] || []).filter(r => r.id !== id),
    }));
  };

  const addNoteRuleRow = (type) => {
    setRecapRulesDraft(prev => {
      const next = JSON.parse(JSON.stringify(prev))
      next[type].noteRules.push({ keyword: '', note: '', match: 'exact' })
      return next
    })
  }

  const updateNoteRuleRow = (type, index, field, value) => {
    setRecapRulesDraft(prev => {
      const next = JSON.parse(JSON.stringify(prev))
      next[type].noteRules[index] = { ...next[type].noteRules[index], [field]: value }
      return next
    })
  }

  const removeNoteRuleRow = (type, index) => {
    setRecapRulesDraft(prev => {
      const next = JSON.parse(JSON.stringify(prev))
      next[type].noteRules.splice(index, 1)
      return next
    })
  }

  const fetchClassifyInfo = async () => {
    const clsRes = await api.get('/classification').catch(() => ({ data: {} }))
    return {
      keywords: { dsc: clsRes.data?.dsc || [], xuLi: clsRes.data?.xuLi || [], vs: clsRes.data?.vs || [] },
    }
  }

  const clearSheetBody = (ws, fromRow) => {
    const range = XLSX.utils.decode_range(ws['!ref'])
    for (let R = fromRow; R <= range.e.r; ++R) {
      for (let C = 0; C <= range.e.c; ++C) {
        delete ws[XLSX.utils.encode_cell({ r: R, c: C })]
      }
    }
  }

  const fillRecapBlock = (ws, aoa, startRow, endRow, items, keywords, dateLabel, timeLabel) => {
    for (let R = startRow; R <= Math.min(startRow + 3, endRow); R++) {
      if (String(aoa[R]?.[0] || '').trim().startsWith('NGÀY')) {
        ws[XLSX.utils.encode_cell({ r: R, c: 0 })] = { t: 's', v: `NGÀY ${dateLabel} ${timeLabel}` }
        break
      }
    }
    const { bucket } = buildRecapData(items, keywords, recapRules, lockType)
    const sizeColTotals = { '20DC': 0, '22RF': 0, '40DC': 0, '45RF': 0 }
    for (let R = startRow; R <= endRow; R++) {
      const label = String(aoa[R]?.[0] || '').trim().toUpperCase()
      if (label === 'TOTAL') {
        RECAP_SIZE_COLS.forEach((g, gi) => {
          const tv = sizeColTotals[g]
          ws[XLSX.utils.encode_cell({ r: R, c: 1 + gi })] = tv ? { t: 'n', v: tv } : { t: 's', v: '' }
        })
        continue
      }
      if (!RECAP_SECTIONS.includes(label)) continue
      const sizeColIdx = {}
      let remarkCol = -1
      for (let C = 1; C < (aoa[R]?.length || 0); C++) {
        const h = String(aoa[R][C]).trim().toUpperCase()
        if (RECAP_SIZE_COLS.includes(h)) sizeColIdx[h] = C
        else if (h === '' && remarkCol < 0 && Object.keys(sizeColIdx).length === RECAP_SIZE_COLS.length) remarkCol = C
      }
      if (remarkCol < 0) remarkCol = (Math.max(...Object.values(sizeColIdx)) ?? 0) + 1
      for (let R2 = R + 1; R2 <= endRow; R2++) {
        const lineName = String(aoa[R2]?.[0] || '').trim()
        const upper = lineName.toUpperCase()
        if (!lineName || RECAP_SECTIONS.includes(upper) || upper === 'TOTAL') break
        const entry = bucket[`${label}|${upper}`]
        RECAP_SIZE_COLS.forEach(g => {
          const c = sizeColIdx[g]
          if (c == null) return
          const addr = XLSX.utils.encode_cell({ r: R2, c })
          const v = entry ? entry.counts[g] : 0
          if (v) ws[addr] = { t: 'n', v }
          else ws[addr] = { t: 's', v: '' }
          if (entry && upper !== 'GDL') sizeColTotals[g] += entry.counts[g]
        })
        const rAddr = XLSX.utils.encode_cell({ r: R2, c: remarkCol })
        const parts = []
        if (entry?.xuLi) parts.push(`${entry.xuLi} XU LI`)
        if (entry?.notes) {
          Object.entries(entry.notes).forEach(([note, count]) => {
            if (count > 0) parts.push(`${count} ${note}`)
          })
        }
        ws[rAddr] = { t: 's', v: parts.join(', ') }
      }
    }
  }

  const addMissingDepotLines = (ws, aoa, items, keywords) => {
    const { lines } = buildDepotRecapData(items, keywords, recapRules, 'depot')
    const personnelRow = findDepotPersonnelRow(aoa)
    const sectionRows = []
    aoa.forEach((r, i) => {
      if (i >= personnelRow) return
      const label = String(r?.[0] || '').trim().toUpperCase()
      if (DEPOT_SECTIONS.includes(label)) sectionRows.push({ label, row: i })
    })
    for (let si = sectionRows.length - 1; si >= 0; si--) {
      const { label, row } = sectionRows[si]
      let end = personnelRow - 1
      for (let R = row + 1; R < aoa.length; R++) {
        const l = String(aoa[R]?.[0] || '').trim().toUpperCase()
        if (!l || DEPOT_SECTIONS.includes(l) || DEPOT_TOTAL_LABELS.includes(l)) { end = R - 1; break }
      }
      const existing = new Set()
      let lastLine = row
      for (let R = row + 1; R <= end; R++) {
        const ln = String(aoa[R]?.[0] || '').trim().toUpperCase()
        if (!ln) break
        if (ln.includes('GIÁM ĐỊNH')) continue
        existing.add(ln)
        lastLine = R
      }
      const needed = (lines[label] || []).map(l => String(l).toUpperCase())
      const missing = needed.filter(l => !existing.has(l) && !l.includes('GIÁM ĐỊNH'))
      if (!missing.length) continue
      const insertAt = lastLine + 1
      insertSheetRows(ws, insertAt, missing.length)
      missing.forEach((name, i) => {
        ws[XLSX.utils.encode_cell({ r: insertAt + i, c: 0 })] = { t: 's', v: name }
      })
    }
  }

  const fillDepotDaily = (ws, items, dateLabel, dateSerial) => {
    if (!ws) throw new Error('Không tìm thấy sheet CA')
    ws['A1'] = { t: 's', v: `NGÀY ${dateLabel}` }
    clearSheetBody(ws, 2)
    const rows = items.map((it, idx) => [
      idx + 1,
      it.containerNo || '',
      it.shippingLine || '',
      it.size || '',
      dateSerial,
      it.location || '',
      it.remark || '',
    ])
    XLSX.utils.sheet_add_aoa(ws, rows, { origin: { r: 2, c: 0 } })
    const lastRow = Math.max(2, 1 + rows.length)
    for (let R = 2; R <= lastRow; R++) {
      const addr = XLSX.utils.encode_cell({ r: R, c: 4 })
      if (ws[addr] && ws[addr].v !== '') {
        ws[addr].z = 'DD/MM/YYYY'
        ws[addr].w = dateLabel
      }
    }
    styleRange(ws, 0, 0, 0, 6, () => TITLE_STYLE)
    styleRange(ws, 1, 0, 1, 6, () => HEADER_STYLE)
    styleRange(ws, 2, 0, lastRow, 6, (R, C, cell) => (C === 0 || C === 4 || (cell && cell.t === 'n') ? CENTER_BODY_STYLE : BODY_STYLE))
    ws['!rows'] = ws['!rows'] || []
    ws['!rows'][0] = { ...(ws['!rows'][0] || {}), hpt: 24 }
    ws['!rows'][1] = { ...(ws['!rows'][1] || {}), hpt: 22 }
    ws['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 8 }, { wch: 8 }, { wch: 13 }, { wch: 10 }, { wch: 26 }]
  }

  const fillDepotRecap = (ws, items, keywords, dateLabel) => {
    if (!ws) throw new Error('Không tìm thấy sheet RECAP')
    let aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
    const ngayRow = aoa.findIndex(r => String(r?.[0] || '').trim().toUpperCase().startsWith('NGÀY'))
    if (ngayRow >= 0) ws[XLSX.utils.encode_cell({ r: ngayRow, c: 0 })] = { t: 's', v: `NGÀY ${dateLabel}` }

    addMissingDepotLines(ws, aoa, items, keywords)
    aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })

    const { bucket } = buildDepotRecapData(items, keywords, recapRules, 'depot')
    const totals = Object.fromEntries(DEPOT_SIZE_COLS.map(g => [g, 0]))
    const personnelRow = findDepotPersonnelRow(aoa)

    for (let R = 0; R < personnelRow; R++) {
      const label = String(aoa[R]?.[0] || '').trim().toUpperCase()
      const sizeColIdx = {}
      for (let C = 1; C < (aoa[R]?.length || 0); C++) {
        const h = String(aoa[R][C] || '').trim().toUpperCase()
        if (DEPOT_SIZE_COLS.includes(h)) sizeColIdx[h] = C
      }
      if (DEPOT_SECTIONS.includes(label)) {
        for (let R2 = R + 1; R2 < personnelRow; R2++) {
          const lineName = String(aoa[R2]?.[0] || '').trim()
          const upper = lineName.toUpperCase()
          if (!lineName) break
          if (DEPOT_SECTIONS.includes(upper) || DEPOT_TOTAL_LABELS.includes(upper)) break
          if (upper.includes('GIÁM ĐỊNH')) continue
          const entry = bucket[`${label}|${upper}`]
          DEPOT_SIZE_COLS.forEach(g => {
            const c = sizeColIdx[g]
            if (c == null) return
            const addr = XLSX.utils.encode_cell({ r: R2, c })
            const v = entry ? entry[g] : 0
            if (v) {
              ws[addr] = { t: 'n', v }
              totals[g] += v
            } else {
              ws[addr] = { t: 's', v: '' }
            }
          })
        }
      } else if (DEPOT_TOTAL_LABELS.includes(label)) {
        DEPOT_SIZE_COLS.forEach((g, gi) => {
          const c = sizeColIdx[g] ?? (gi + 1)
          const tv = totals[g]
          ws[XLSX.utils.encode_cell({ r: R, c })] = tv ? { t: 'n', v: tv } : { t: 's', v: '' }
        })
      }
    }

    const range = XLSXStyle.utils.decode_range(ws['!ref'])
    ws['!rows'] = ws['!rows'] || []
    for (let R = range.s.r; R <= range.e.r; R++) {
      const firstLabel = String(aoa[R]?.[0] || '').trim().toUpperCase()
      const isTitleRow = firstLabel.startsWith('BÁO CÁO') || firstLabel.startsWith('NGÀY')
      const isSectionRow = DEPOT_SECTIONS.includes(firstLabel) || firstLabel === 'NHÂN SỰ'
      const isTotalRow = DEPOT_TOTAL_LABELS.includes(firstLabel)
      const isBodyRow = !isTitleRow && !isSectionRow && !isTotalRow && firstLabel !== ''
      for (let C = range.s.c; C <= range.e.c; C++) {
        const addr = XLSXStyle.utils.encode_cell({ r: R, c: C })
        if (isSectionRow) {
          ws[addr] = ws[addr] || { t: 's', v: '' }
          ws[addr].s = cloneStyle(C === 0 ? SECTION_STYLE : HEADER_STYLE)
        } else if (isTotalRow) {
          ws[addr] = ws[addr] || { t: 's', v: '' }
          ws[addr].s = cloneStyle(C === 0 ? { ...TOTAL_STYLE, alignment: { horizontal: 'left', vertical: 'center' } } : TOTAL_STYLE)
        } else if (isBodyRow) {
          ws[addr] = ws[addr] || { t: 's', v: '' }
          ws[addr].s = cloneStyle(C === 0 ? { ...BODY_STYLE, alignment: { horizontal: 'left', vertical: 'center' } } : CENTER_BODY_STYLE)
        } else if (isTitleRow) {
          ws[addr] = ws[addr] || { t: 's', v: '' }
          ws[addr].s = cloneStyle(TITLE_STYLE)
        }
      }
      if (isSectionRow || isTotalRow) ws['!rows'][R] = { ...(ws['!rows'][R] || {}), hpt: 20 }
      else if (isTitleRow) ws['!rows'][R] = { ...(ws['!rows'][R] || {}), hpt: 22 }
    }
    ws['!cols'] = [{ wch: 18 }, { wch: 10 }, { wch: 10 }]
  }

  const fillWorkbook = (wb, file, sang, toi, { keywords }, dateLabel, dateStr, includeYear = false) => {
    const isDepot = file.name.includes('DEPOT')
    if (isDepot) {
      const allItems = [...sang, ...toi]
      if (file.name.includes('PHAN LOẠI')) {
        const ws = wb.Sheets['CA'] || wb.Sheets[wb.SheetNames[0]]
        fillDepotDaily(ws, allItems, dateLabel, excelSerialFromISODate(dateStr))
      } else {
        const ws = wb.Sheets['RECAP'] || wb.Sheets[wb.SheetNames[0]]
        fillDepotRecap(ws, allItems, keywords, dateLabel)
      }
      return
    }
    if (file.name.includes('PHAN LOẠI')) {
      const setupSheet = (sheetName, title, items) => {
        const ws = wb.Sheets[sheetName]
        if (!ws) return
        const lastCol = includeYear ? 7 : 6
        const headers = ['', 'CONTAINER', 'HT', 'SIZE', ...(includeYear ? ['NĂM'] : []), 'NGÀY', 'PL', 'GHI CHÚ']
        ws['A1'] = { t: 's', v: title }
        clearSheetBody(ws, 2)
        headers.forEach((h, C) => {
          ws[XLSXStyle.utils.encode_cell({ r: 1, c: C })] = { t: 's', v: h }
        })
        const titleMerge = (ws['!merges'] || []).find(m => m.s.r === 0 && m.e.r === 0)
        if (titleMerge) titleMerge.e.c = lastCol
        const rows = items.map((it, idx) => [
          idx + 1,
          it.containerNo || '',
          it.shippingLine || '',
          it.size || '',
          ...(includeYear ? [it.year || ''] : []),
          it._createdAt ? dayjs(it._createdAt).format('DD/MM/YYYY') : dateLabel,
          it.location || '',
          it.remark || '',
        ])
        XLSX.utils.sheet_add_aoa(ws, rows, { origin: { r: 2, c: 0 } })
        const lastRow = Math.max(2, 1 + rows.length)
        styleRange(ws, 0, 0, 0, lastCol, () => TITLE_STYLE)
        styleRange(ws, 1, 0, 1, lastCol, () => HEADER_STYLE)
        styleRange(ws, 2, 0, lastRow, lastCol, (R, C, cell) => (C === 0 || (includeYear && C === 4) || (cell && cell.t === 'n') ? CENTER_BODY_STYLE : BODY_STYLE))
        ws['!rows'] = ws['!rows'] || []
        ws['!rows'][0] = { ...(ws['!rows'][0] || {}), hpt: 24 }
        ws['!rows'][1] = { ...(ws['!rows'][1] || {}), hpt: 22 }
        ws['!cols'] = includeYear
          ? [{ wch: 6 }, { wch: 16 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 13 }, { wch: 10 }, { wch: 24 }]
          : [{ wch: 6 }, { wch: 16 }, { wch: 8 }, { wch: 8 }, { wch: 13 }, { wch: 10 }, { wch: 24 }]
      }
      setupSheet('CA SANG', `TỪ 06H00 NGÀY ${dateLabel}`, sang)
      setupSheet('CA TOI', `TỪ 18H00 NGÀY ${dateLabel}`, toi)
    } else {
      const ws = wb.Sheets['RECAP']
      if (!ws) throw new Error('Không tìm thấy sheet RECAP')
      let aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      const findTitleRows = () => {
        const rows = []
        aoa.forEach((r, i) => {
          if (String(r?.[0] || '').trim().toUpperCase().startsWith('BÁO CÁO')) rows.push(i)
        })
        return rows
      }
      let titleRows = findTitleRows()
      if (!titleRows.length) throw new Error('Không tìm thấy cấu trúc RECAP')
      const shiftData = [
        { items: sang, timeLabel: 'TỪ 06H00' },
        { items: toi, timeLabel: 'TỪ 18H00' },
      ]
      addMissingRecapLines(ws, aoa, titleRows, shiftData, keywords, recapRules, lockType)
      aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' })
      titleRows = findTitleRows()
      const headerRows = new Set()
      const totalRows = new Set()
      titleRows.forEach((start, idx) => {
        const end = idx < titleRows.length - 1 ? titleRows[idx + 1] - 1 : aoa.length - 1
        const sd = shiftData[idx] || shiftData[0]
        fillRecapBlock(ws, aoa, start, end, sd.items, keywords, dateLabel, sd.timeLabel)
        for (let R = start; R <= end; R++) {
          const label = String(aoa[R]?.[0] || '').trim().toUpperCase()
          if (RECAP_SECTIONS.includes(label)) headerRows.add(R)
          else if (label === 'TOTAL') totalRows.add(R)
        }
      })
      const range = XLSXStyle.utils.decode_range(ws['!ref'])
      ws['!rows'] = ws['!rows'] || []
      for (let R = range.s.r; R <= range.e.r; R++) {
        const firstLabel = String(aoa[R]?.[0] || '').trim().toUpperCase()
        const isTitleRow = firstLabel.startsWith('BÁO CÁO') || firstLabel.startsWith('NGÀY')
        const isBodyRow = !isTitleRow && (headerRows.has(R) || totalRows.has(R) ||
          (R > 0 && aoa[R] && aoa[R].some((c, ci) => ci === 0 && String(c || '').trim() !== '')))
        for (let C = range.s.c; C <= range.e.c; C++) {
          const addr = XLSXStyle.utils.encode_cell({ r: R, c: C })
          if (headerRows.has(R)) {
            ws[addr] = ws[addr] || { t: 's', v: '' }
            ws[addr].s = cloneStyle(C === 0 ? SECTION_STYLE : HEADER_STYLE)
          } else if (totalRows.has(R)) {
            ws[addr] = ws[addr] || { t: 's', v: '' }
            ws[addr].s = cloneStyle(C === 0 ? { ...TOTAL_STYLE, alignment: { horizontal: 'left', vertical: 'center' } } : TOTAL_STYLE)
          } else if (isBodyRow) {
            const existing = ws[addr]
            if (!existing) ws[addr] = { t: 's', v: '' }
            ws[addr].s = cloneStyle(C === 0 ? { ...BODY_STYLE, font: { bold: false }, alignment: { horizontal: 'left', vertical: 'center' } } : CENTER_BODY_STYLE)
          } else if (isTitleRow) {
            ws[addr] = ws[addr] || { t: 's', v: '' }
            ws[addr].s = cloneStyle(TITLE_STYLE)
          }
        }
        if (headerRows.has(R) || totalRows.has(R)) ws['!rows'][R] = { ...(ws['!rows'][R] || {}), hpt: 20 }
        else if (isTitleRow) ws['!rows'][R] = { ...(ws['!rows'][R] || {}), hpt: 22 }
      }
      ws['!cols'] = [{ wch: 18 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 9 }, { wch: 14 }]
    }
  }

  const buildFilledFile = async (file, includeYear = false) => {
    const dateStr = fileFillDate.format('YYYY-MM-DD')
    const dateLabel = fileFillDate.format('DD/MM/YYYY')
    const isDaily = file.name.includes('PHAN LOẠI')
    const [sang, toi] = await Promise.all([
      fetchFileItemsByShift(dateStr, 'sáng'),
      fetchFileItemsByShift(dateStr, 'tối'),
    ])
    if (!sang.length && !toi.length) {
      message.warning(`Không có phiếu sản lượng nào ngày ${dateLabel}`)
      return null
    }
    let classifyInfo = { keywords: { dsc: [], xuLi: [], vs: [] } }
    if (!isDaily) {
      try { classifyInfo = await fetchClassifyInfo() } catch { classifyInfo = { keywords: { dsc: [], xuLi: [], vs: [] } } }
    }
    const res = await fetch(file.url)
    if (!res.ok) throw new Error('Không tải được template')
    const wb = XLSXStyle.read(await res.arrayBuffer(), { type: 'array' })
    fillWorkbook(wb, file, sang, toi, classifyInfo, dateLabel, dateStr, includeYear)
    const isDepot = file.name.includes('DEPOT')
    const shortDate = fileFillDate.format('DD.MM')
    return {
      wb,
      sang,
      toi,
      isDaily,
      filename: isDepot
        ? (isDaily
          ? `FILE PHAN LOAI DEPOT DAILY ${shortDate}.xlsx`
          : `RECAP-MNR DEPOT PHƯỚC AN ${shortDate}.xlsx`)
        : (isDaily
          ? `FILE PHAN LOAI CANG DAILY ${shortDate}.xlsx`
          : `RECAP-MNR CANG ${shortDate}.xlsx`),
    }
  }

  const downloadFilledFile = async (file) => {
    setFileFilling(true)
    try {
        const built = await buildFilledFile(file, includeYearInDaily)
      if (!built) return
      XLSXStyle.writeFile(built.wb, built.filename)
      message.success(`Đã điền ${built.sang.length} container ca sáng, ${built.toi.length} ca tối`)
    } catch (e) {
      message.error(e.message || 'Lỗi điền dữ liệu')
    } finally {
      setFileFilling(false)
    }
  }

  const getEmailFile = (key) =>
    getProductionFiles(lockType).find((file) => key === 'daily' ? file.name.includes('PHAN LOẠI') : file.name.includes('RECAP'))

  const getEmailFiles = (keys) => keys.map(getEmailFile).filter(Boolean)

  const getEmailTemplateValues = (keys) => {
    const files = getEmailFiles(keys)
    const filenames = files.map((file) => file.name.replace(/\d{2}\.\d{2}/, fileViewDate))
    const isDepot = lockType === 'depot'
    const type = files.map((file) => {
      if (file.name.includes('PHAN LOẠI')) return isDepot ? 'FILE PHAN LOAI DEPOT DAILY' : 'FILE PHAN LOAI CANG DAILY'
      return isDepot ? 'RECAP-MNR DEPOT' : 'RECAP-MNR CANG'
    }).join(' + ')
    return {
      shortDate: fileViewDate,
      date: fileFillDate.format('DD/MM/YYYY'),
      file: filenames.join(', '),
      type,
    }
  }

  const applyEmailTemplates = (keys, templates = emailTemplates) => {
    const values = getEmailTemplateValues(keys)
    const active = resolveEmailTemplates(templates, lockType)
    const both = keys.includes('daily') && keys.includes('recap')
    const subjectTemplate = both
      ? active.bothSubject
      : keys.includes('daily') ? active.dailySubject : active.recapSubject
    const bodyTemplate = both
      ? active.bothBody
      : keys.includes('daily') ? active.dailyBody : active.recapBody
    const bodyHtml = ensureHtml(formatEmailTemplate(bodyTemplate, values))
    const signatureHtml = ensureHtml(formatEmailTemplate(active.signature || '', values))
    emailForm.setFieldsValue({
      subject: formatEmailTemplate(subjectTemplate, values),
      text: signatureHtml ? `${bodyHtml}<br><br>${signatureHtml}` : bodyHtml,
    })
  }

  const openEmailModal = (file) => {
    setEmailFile(file)
    const storage = getEmailStorage(lockType)
    emailForm.setFieldsValue({
      to: localStorage.getItem(storage.to) || '',
      cc: localStorage.getItem(storage.cc) || '',
    })
    applyEmailTemplates(EMAIL_ATTACHMENT_KEYS)
    setEmailOpen(true)
  }

  const openEmailTemplateModal = () => {
    emailTemplateForm.setFieldsValue(emailTemplates)
    setEmailTemplateOpen(true)
  }

  const saveEmailTemplates = async () => {
    try {
      const values = await emailTemplateForm.validateFields()
      const next = { ...emailTemplates, ...values }
      setEmailTemplatesByType((prev) => ({ ...prev, [lockType]: next }))
      localStorage.setItem(getEmailStorage(lockType).templates, JSON.stringify(next))
      if (emailFile) applyEmailTemplates(EMAIL_ATTACHMENT_KEYS, next)
      setEmailTemplateOpen(false)
      message.success('Đã lưu mẫu email')
    } catch (e) {
      if (e?.errorFields) return
      message.error(e.message || 'Lỗi lưu mẫu email')
    }
  }

  const sendEmail = async () => {
    try {
      const values = await emailForm.validateFields()
      const files = getEmailFiles(EMAIL_ATTACHMENT_KEYS)
      if (!files.length) {
        message.warning('Chọn ít nhất 1 file đính kèm')
        return
      }
      setEmailSending(true)
      const attachments = []
      for (const file of files) {
      const built = await buildFilledFile(file, includeYearInDaily)
        if (!built) throw new Error(`Không có dữ liệu cho ${file.name}`)
        attachments.push({
          filename: built.filename,
          contentBase64: workbookToBase64(built.wb),
        })
      }
      const res = await api.post('/email/send-recap', {
        to: values.to,
        cc: values.cc,
        subject: values.subject,
        html: await inlineHtmlBlobImages(values.text),
        attachments,
      })
      const storage = getEmailStorage(lockType)
      if (values.to?.trim()) localStorage.setItem(storage.to, values.to.trim())
      localStorage.setItem(storage.cc, values.cc?.trim() || '')
      message.success(`Đã gửi email kèm ${attachments.map((attachment) => attachment.filename).join(', ')}`)
      if (res.data?.warnings?.length) {
        message.warning(`Logo/chữ ký có ${res.data.warnings.length} ảnh không nhúng được: ${res.data.warnings[0]}. Dùng nút "Chèn ảnh/logo" để chọn lại ảnh.`, 8)
      }
      setEmailOpen(false)
    } catch (e) {
      if (e?.errorFields) return
      message.error(e.response?.data?.message || e.message || 'Lỗi gửi email')
    } finally {
      setEmailSending(false)
    }
  }

  useEffect(() => {
    if (!fileViewOpen) return
    let cancelled = false
    loadFileViewData(fileFillDate.format('YYYY-MM-DD'), () => cancelled)
    return () => { cancelled = true }
  }, [fileViewOpen, fileFillDate, lockType, includeYearInDaily])

  const openEditItem = (item) => {
    setEditingItem(item)
    itemForm.setFieldsValue(item)
    setItemModalOpen(true)
  }

  const handleEditItem = async () => {
    try {
      const values = await itemForm.validateFields()
      setSubmitting(true)
      const res = await api.put(`/locks/${currentLock._id}/items/${editingItem._id}`, values)
      setCurrentLock(res.data)
      setItemModalOpen(false)
      setEditingItem(null)
      message.success('Đã sửa')
    } catch (e) {
      if (e.response) message.error(e.response.data?.message || 'Lỗi')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteItem = async (itemId) => {
    try {
      const res = await api.delete(`/locks/${currentLock._id}/items/${itemId}`)
      setCurrentLock(res.data)
      message.success('Đã xóa')
    } catch (e) {
      message.error('Lỗi xóa')
    }
  }

  const handleDeleteLock = async (lockId) => {
    try {
      await api.delete(`/locks/${lockId}`)
      message.success('Đã xóa')
      setDetailOpen(false)
      setCurrentLock(null)
      fetchLocks()
    } catch (e) {
      message.error('Lỗi xóa')
    }
  }

  const parseExcelFile = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result)
          const wb = XLSX.read(data, { type: 'array' })
          const ws = wb.Sheets[wb.SheetNames[0]]
          const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
          if (rows.length < 2) { reject(new Error('File không có dữ liệu')); return }
          const header = rows[0].map(h => String(h).toLowerCase().trim())
          const ci = header.findIndex(h => /cont|soc/i.test(h))
          const si = header.findIndex(h => /hang|shipping|hãng|tàu/i.test(h))
          const zi = header.findIndex(h => /size/i.test(h))
          const yi = header.findIndex(h => /^(năm|nam|year)( .*)?$/i.test(h))
          const li = header.findIndex(h => /phân|loại|location/i.test(h))
          const bi = header.findIndex(h => /bay/i.test(h))
          const ri = header.findIndex(h => /ghi|chú|remark/i.test(h))
          const dsci = header.findIndex(h => /dsc/i.test(h))
          const choi = header.findIndex(h => /cho.*htxn|chờ.*xử.*lý|htxn.*dvs/i.test(h))
          const sci = header.findIndex(h => /^sc$/i.test(h))
          const vsi = header.findIndex(h => /vs.*dvs|vệ sinh/i.test(h))
          const xuli = header.findIndex(h => /x[uúùủũụứừửữự] l[iíìĩị] l[aàáãạ]i|xu li lai/i.test(h))
          if (ci === -1) { reject(new Error('Không tìm thấy cột Container No')); return }
          const items = rows.slice(1).filter(r => r[ci]).map(r => ({
            containerNo: String(r[ci]).toUpperCase().trim(),
            shippingLine: si >= 0 && r[si] ? String(r[si]).trim() : '',
            size: zi >= 0 && r[zi] ? String(r[zi]).toUpperCase().trim() : '',
            year: yi >= 0 && r[yi] ? String(r[yi]).trim() : '',
            location: li >= 0 && r[li] ? String(r[li]).trim() : '',
            bay: bi >= 0 && r[bi] ? String(r[bi]).toUpperCase().trim() : '',
            remark: ri >= 0 && r[ri] ? String(r[ri]).trim() : '',
            dsc: dsci >= 0 && r[dsci] ? String(r[dsci]).trim() : '',
            choHtxnDvs: choi >= 0 && r[choi] ? String(r[choi]).trim() : '',
            sc: sci >= 0 && r[sci] ? String(r[sci]).trim() : '',
            vsDvs: vsi >= 0 && r[vsi] ? String(r[vsi]).trim() : '',
            xuLiLai: xuli >= 0 && r[xuli] ? String(r[xuli]).trim() : '',
            _tempId: Math.random().toString(36).slice(2),
          })).filter(i => i.containerNo && i.shippingLine && i.size)
          if (!items.length) { reject(new Error('Không có dữ liệu hợp lệ')); return }
          resolve(items)
        } catch (err) { reject(err) }
      }
      reader.onerror = () => reject(new Error('Lỗi đọc file'))
      reader.readAsArrayBuffer(file)
    })
  }

  const copyItemsToClipboard = (items) => {
    const activeFields = getActiveExportFields()
    if (activeFields.length === 0) { message.warning('Chọn ít nhất một cột'); return }
    const header = activeFields.join('\t')
    const rows = items.map((i, idx) => {
      const row = buildExportRow({ ...i, _idx: idx }, activeFields)
      return activeFields.map(f => String(row[f] ?? '')).join('\t')
    })
    navigator.clipboard.writeText(header + '\n' + rows.join('\n')).then(() => {
      message.success(`Đã copy ${rows.length} dòng`)
    }).catch(() => {
      message.error('Lỗi copy')
    })
  }

  const handleSavePreview = async () => {
    try {
      setSubmitting(true)
      if (previewSource?.type === 'main') {
        const existing = locks.find(l => l.date === previewSource.date && l.shift === previewSource.shift)
        if (existing) {
          await api.put(`/locks/${existing._id}/items`, { items: previewItems })
        } else {
          const res = await api.post('/locks', { date: previewSource.date, shift: previewSource.shift, items: previewItems, type: lockType })
          openLockDetail(res.data)
        }
      } else if (previewSource?.type === 'detail' && previewSource.lockId) {
        const res = await api.put(`/locks/${previewSource.lockId}/items`, { items: previewItems })
        setCurrentLock(res.data)
      }
      message.success(`Đã thêm ${previewItems.length} container`)
      setPreviewOpen(false)
      setPreviewItems([])
      setPreviewSource(null)
      fetchLocks()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi lưu dữ liệu')
    } finally {
      setSubmitting(false)
    }
  }

  const openPreviewEdit = (item, index) => {
    setPreviewEditIndex(index)
    previewForm.setFieldsValue(item)
    setPreviewEditOpen(true)
  }

  const handlePreviewEdit = async () => {
    try {
      const values = await previewForm.validateFields()
      const updated = [...previewItems]
      updated[previewEditIndex] = { ...updated[previewEditIndex], ...values }
      setPreviewItems(updated)
      setPreviewEditOpen(false)
      setPreviewEditIndex(-1)
      message.success('Đã sửa')
    } catch (e) { /* validation failed */ }
  }

  const handlePreviewDelete = (index) => {
    const updated = previewItems.filter((_, i) => i !== index)
    setPreviewItems(updated)
    message.success('Đã xóa')
  }

  const exportLockExcel = () => {
    if (!currentLock) return
    const activeFields = getActiveExportFields()
    if (activeFields.length === 0) { message.warning('Chọn ít nhất một cột'); return }
    const rows = detailItems.map((c, i) =>
      buildExportRow({ ...c, createdAt: currentLock.date, _idx: i }, activeFields)
    )
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'SanLuong')
    ws['!cols'] = [{ wch: 5 }, ...activeFields.map(() => ({ wch: 18 }))]
    XLSX.writeFile(wb, `sanluong_${currentLock.date}_${currentLock.shift}.xlsx`)
    message.success('Xuất Excel thành công')
  }

  const fetchShippingLists = async (dates) => {
    try {
      setSlLoading(true)
      const params = {}
      if (dates && dates[0] && dates[1]) {
        params.dateFrom = dates[0].format('YYYY-MM-DD')
        params.dateTo = dates[1].format('YYYY-MM-DD')
      }
      const res = await api.get('/shipping-lists', { params })
      setShippingLists(res.data)
    } catch { message.error('Lỗi tải danh sách tàu')
    } finally { setSlLoading(false) }
  }

  const handleCreateSl = async () => {
    if (!createSlName.trim() || !createSlItems.length) {
      message.warning('Nhập tên list và tải Excel'); return
    }
    try {
      await api.post('/shipping-lists', { name: createSlName, shippingLine: createSlShippingLine, items: createSlItems })
      message.success('Đã tạo list tàu')
      setCreateSlOpen(false)
      setCreateSlName('')
      setCreateSlShippingLine('')
      setCreateSlItems([])
      setCreateSlDupMap({})
      fetchShippingLists()
    } catch (e) { message.error(e.response?.data?.message || 'Lỗi tạo list') }
  }

  const handleViewSl = async (id) => {
    try {
      setDetailSlLoading(true)
      const res = await api.get(`/shipping-lists/${id}`)
      setDetailSl(res.data)
      setDetailSlOpen(true)
    } catch { message.error('Lỗi tải chi tiết')
    } finally { setDetailSlLoading(false) }
  }

  const handleDeleteSl = async (id) => {
    try {
      await api.delete(`/shipping-lists/${id}`)
      message.success('Đã xóa')
      fetchShippingLists()
    } catch { message.error('Lỗi xóa') }
  }

  const handleDeleteSlItem = async (listId, itemId) => {
    try {
      await api.delete(`/shipping-lists/${listId}/items/${itemId}`)
      message.success('Đã xóa')
      handleViewSl(listId)
    } catch { message.error('Lỗi xóa') }
  }

  useEffect(() => { fetchShippingLists(slDateRange) }, [slDateRange])

  const columns = [
    { title: 'STT', key: 'stt', width: 60, render: (_, __, i) => i + 1 },
    { title: 'Container No', dataIndex: 'containerNo', key: 'containerNo' },
    { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine', width: 100 },
    { title: 'Size', dataIndex: 'size', key: 'size', width: 80 },
    { title: 'Năm', dataIndex: 'year', key: 'year', width: 60 },
    { title: 'Nguồn', dataIndex: 'source', key: 'source', width: 80,
      render: v => {
        if (v === 'depot') return <Tag color="purple">Depot</Tag>
        if (v === 'container') return <Tag color="blue">Container</Tag>
        return <Tag color="default">Manual</Tag>
      },
    },
    { title: 'Phân Loại', dataIndex: 'location', key: 'location', width: 100 },
    { title: 'Ghi chú', dataIndex: 'remark', key: 'remark', width: 150, ellipsis: true },
    { title: 'Bay', dataIndex: 'bay', key: 'bay', width: 80 },
    {
      title: 'List tàu', key: 'shippingLists', width: 180,
      render: (_, r) => {
        const names = getShippingListNamesArray(r.containerNo)
        return names.length ? names.map((name, i) => <Tag key={i} color="geekblue" style={{ marginBottom: 2 }}>{name}</Tag>) : <span className="text-gray-400">--</span>
      },
    },
    {
      title: 'Hành động', key: 'action', width: 105,
      render: (_, record) => (
        <Space>
          <Tooltip title="Sửa"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => openEditItem(record)} /></Tooltip>
          <Popconfirm title="Xóa item này?" onConfirm={() => handleDeleteItem(record._id)} okText="Xóa" cancelText="Hủy">
            <Tooltip title="Xóa"><Button type="text" danger size="small" icon={<DeleteOutlined />} /></Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const addColumns = [
    { title: 'STT', key: 'stt', width: 60, render: (_, __, i) => i + 1 },
    { title: 'Ngày', dataIndex: 'date', key: 'date', width: 110 },
    { title: 'Ca', dataIndex: 'shift', key: 'shift', width: 60 },
    { title: 'Số lượng', key: 'count', width: 80, render: (_, r) => r.items?.length || 0 },
    { title: 'Người chốt', dataIndex: 'createdBy', key: 'createdBy', width: 100 },
    {
      title: 'Ngày chốt', dataIndex: 'createdAt', key: 'createdAt', width: 120,
      render: v => dayjs(v).format('DD/MM/YYYY HH:mm'),
    },
    {
      title: 'Hành động', key: 'action', width: 130,
      render: (_, record) => (
        <Space>
          <Tooltip title="Xem chi tiết">
            <Button type="primary" size="small" icon={<EyeOutlined />} onClick={() => handleViewLock(record)} />
          </Tooltip>
          <Tooltip title={lockType === 'depot' ? 'File báo cáo depot' : 'File báo cáo cảng'}>
            <Button size="small" icon={<FileExcelOutlined />} style={{ color: '#52c41a', borderColor: '#52c41a' }} onClick={() => openFileView(record)} />
          </Tooltip>
        </Space>
      ),
    },
  ]

  const exportPreviewExcel = () => {
    const activeFields = getActiveExportFields()
    if (activeFields.length === 0) { message.warning('Chọn ít nhất một cột'); return }
    const rows = previewItems.map((c, i) => buildExportRow({ ...c, _idx: i }, activeFields))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Preview')
    ws['!cols'] = [{ wch: 5 }, ...activeFields.map(() => ({ wch: 18 }))]
    XLSX.writeFile(wb, `preview_sanluong_${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`)
    message.success('Xuất Excel thành công')
  }

  const exportSlExcel = (items, name) => {
    const activeFields = getActiveExportFields()
    if (activeFields.length === 0) { message.warning('Chọn ít nhất một cột'); return }
    const rows = items.map((c, i) => buildExportRow({ ...c, _idx: i }, activeFields))
    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'DSContainer')
    ws['!cols'] = [
      { wch: 5 }, { wch: 20 }, { wch: 16 }, { wch: 10 }, { wch: 18 }, { wch: 18 },
    ]
    XLSX.writeFile(wb, `ds_${name || 'tau'}_${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`)
    message.success('Xuất Excel thành công')
  }

  const fetchContainerStatus = async (items) => {
    try {
      const containerNos = items.map(i => i.containerNo)
      const res = await api.post('/locks/check-status', { containerNos })
      return items.map(i => ({ ...i, locked: !!res.data[i.containerNo] }))
    } catch {
      return items.map(i => ({ ...i, locked: false }))
    }
  }

  const previewColumns = [
    { title: 'STT', key: 'stt', width: 60, render: (_, __, i) => i + 1 },
    { title: 'Container No', dataIndex: 'containerNo', key: 'containerNo', width: 160 },
    { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine', width: 140 },
    { title: 'Size', dataIndex: 'size', key: 'size', width: 80 },
    { title: 'Năm', dataIndex: 'year', key: 'year', width: 60 },
    { title: 'Nguồn', dataIndex: 'source', key: 'source', width: 80,
      render: v => {
        if (v === 'depot') return <Tag color="purple">Depot</Tag>
        if (v === 'container') return <Tag color="blue">Container</Tag>
        return <Tag color="default">Manual</Tag>
      },
    },
    { title: 'Phân Loại', dataIndex: 'location', key: 'location', width: 120 },
    { title: 'Ghi chú', dataIndex: 'remark', key: 'remark', width: 150, ellipsis: true },
    { title: 'Bay', dataIndex: 'bay', key: 'bay', width: 80 },
    {
      title: 'List tàu', key: 'shippingLists', width: 180,
      render: (_, r) => {
        const names = getShippingListNamesArray(r.containerNo)
        return names.length ? names.map((name, i) => <Tag key={i} color="geekblue" style={{ marginBottom: 2 }}>{name}</Tag>) : <span className="text-gray-400">--</span>
      },
    },
    {
      title: 'DA SUA CHUA', key: 'dscGroup', width: 160,
      render: (_, r) => renderMultiTag(r.dsc || r.choHtxnDvs || r.sc, 'green'),
    },
    {
      title: 'XU LI LAI', dataIndex: 'xuLiLai', key: 'xuLiLai', width: 120,
      render: v => renderMultiTag(v, 'red'),
    },
    {
      title: 'DA VE SINH', dataIndex: 'vsDvs', key: 'vsDvs', width: 120,
      render: v => renderMultiTag(v, 'blue'),
    },
    {
      title: 'Hành động', key: 'action', width: 100,
      render: (_, record, index) => (
        <Space>
          <Tooltip title="Sửa"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => openPreviewEdit(record, index)} /></Tooltip>
          <Popconfirm title="Xóa?" onConfirm={() => handlePreviewDelete(index)} okText="Xóa" cancelText="Hủy">
            <Tooltip title="Xóa"><Button type="text" danger size="small" icon={<DeleteOutlined />} /></Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <Card className="mb-4">
        <Row gutter={16} align="middle">
          <Col>
            <DatePicker
              value={dayjs(lockDate)}
              onChange={d => setLockDate(d.format('YYYY-MM-DD'))}
              format="DD/MM/YYYY"
              allowClear={false}
            />
          </Col>
          <Col>
            <Radio.Group value={lockShift} onChange={e => setLockShift(e.target.value)}>
              <Radio.Button value="sáng">Sáng</Radio.Button>
              <Radio.Button value="tối">Tối</Radio.Button>
            </Radio.Group>
          </Col>
          <Col>
            <Button
              type="primary"
              icon={<LockOutlined />}
              onClick={handleLock}
              size="large"
              style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', border: 'none', fontWeight: 600, boxShadow: '0 2px 8px rgba(102,126,234,0.4)' }}
            >
              Chốt sản lượng
            </Button>
          </Col>
          <Col>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={async (file) => {
              try {
                const items = await parseExcelFile(file)
                const itemsWithStatus = await fetchContainerStatus(items)
                setPreviewItems(itemsWithStatus)
                setPreviewSource({ type: 'main', date: lockDate, shift: lockShift })
                setPreviewOpen(true)
              } catch (err) {
                message.error(err.message || 'Lỗi đọc file')
              }
              return false
            }}>
              <Button type="primary" icon={<UploadOutlined />} style={{ background: '#52c41a', borderColor: '#52c41a' }}>Tải Excel</Button>
            </Upload>
          </Col>
          <Col>
            <Button icon={<EyeOutlined />} onClick={() => { setCreateSlDupMap({}); setCreateSlOpen(true) }}>
              DS Tàu
            </Button>
          </Col>
        </Row>
      </Card>

      <Card className="mb-4">
        <Row gutter={[8, 8]} align="middle">
          <Col xs={24} md={6}>
            <Input
              placeholder="Tìm kiếm container..."
              prefix={<SearchOutlined />}
              value={searchText}
              onChange={e => {
                const val = e.target.value
                setSearchText(val)
                clearTimeout(searchTimerRef.current)
                searchTimerRef.current = setTimeout(() => setSearch(val), 300)
              }}
              allowClear
              onClear={() => { setSearchText(''); setSearch('') }}
            />
          </Col>
          <Col xs={12} md={5}>
            <DatePicker.RangePicker
              value={filterDateRange}
              onChange={dates => setFilterDateRange(dates)}
              format="DD/MM/YYYY"
              placeholder={['Từ ngày', 'Đến ngày']}
              style={{ width: '100%' }}
            />
          </Col>
          <Col xs={12} md={3}>
            <Select
              placeholder="Ca"
              allowClear
              className="w-full"
              value={filterShift || undefined}
              onChange={v => setFilterShift(v || '')}
            >
              <Option value="sáng">Sáng</Option>
              <Option value="tối">Tối</Option>
            </Select>
          </Col>
          <Col xs={12} md={3}>
            <Input
              placeholder="Hãng tàu"
              value={filterShippingLine}
              onChange={e => setFilterShippingLine(e.target.value)}
              allowClear
              onClear={() => setFilterShippingLine('')}
            />
          </Col>
          <Col xs={12} md={3}>
            <Input
              placeholder="Size"
              value={filterSize}
              onChange={e => setFilterSize(e.target.value.toUpperCase())}
              allowClear
              onClear={() => setFilterSize('')}
            />
          </Col>
          <Col xs={12} md={3}>
            <Input
              placeholder="Năm"
              value={filterYear}
              onChange={e => setFilterYear(e.target.value.trim())}
              allowClear
              onClear={() => setFilterYear('')}
            />
          </Col>
        </Row>
      </Card>

      <Card className="mb-4">
        <Tabs
          activeKey={sanLuongTab}
          onChange={key => {
            setSanLuongTab(key)
            if (key === 'san-luong-container') setLockType('container')
            else if (key === 'san-luong-depot') setLockType('depot')
          }}
          items={[
            {
              key: 'san-luong-container',
              label: <span><ContainerOutlined /> Sản lượng Container</span>,
              children: (
                <Table
                  columns={addColumns}
                  dataSource={locks}
                  rowKey="_id"
                  loading={loading}
                  scroll={{ x: 700 }}
                  pagination={{ pageSize: 10, showTotal: t => `Tổng ${t} phiếu` }}
                />
              ),
            },
            {
              key: 'san-luong-depot',
              label: <span><ShopOutlined /> Sản lượng Depot</span>,
              children: (
                <Table
                  columns={addColumns}
                  dataSource={locks}
                  rowKey="_id"
                  loading={loading}
                  scroll={{ x: 700 }}
                  pagination={{ pageSize: 10, showTotal: t => `Tổng ${t} phiếu` }}
                />
              ),
            },
            {
              key: 'tau',
              label: <span><EyeOutlined /> Danh sách tàu</span>,
              children: (
                <>
                <div className="mb-3 flex flex-wrap gap-2 items-center">
                  <DatePicker.RangePicker
                    value={slDateRange}
                    onChange={dates => setSlDateRange(dates)}
                    format="DD/MM/YYYY"
                    placeholder={['Từ ngày', 'Đến ngày']}
                    allowClear
                    onClear={() => setSlDateRange(null)}
                  />
                </div>
                <Table
                  rowKey="_id"
                  loading={slLoading}
                  scroll={{ x: 700 }}
                  pagination={{ pageSize: 10, showTotal: t => `Tổng ${t} list` }}
                  dataSource={shippingLists}
                  columns={[
                    { title: 'STT', key: 'stt', width: 60, render: (_, __, i) => i + 1 },
                    { title: 'Tên list', dataIndex: 'name', key: 'name', width: 180 },
                    { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine', width: 140, render: v => v || <span className="text-gray-400">--</span> },
                    { title: 'Số lượng', key: 'count', width: 80, render: (_, r) => r.items?.length || 0 },
                    { title: 'Người tạo', dataIndex: 'createdBy', key: 'createdBy', width: 100 },
                    {
                      title: 'Ngày tạo', dataIndex: 'createdAt', key: 'createdAt', width: 120,
                      render: v => dayjs(v).format('DD/MM/YYYY HH:mm'),
                    },
                    {
                      title: 'Hành động', key: 'action', width: 120,
                      render: (_, record) => (
                        <Space>
                          <Tooltip title="Xem chi tiết">
                            <Button type="primary" size="small" icon={<EyeOutlined />} onClick={() => handleViewSl(record._id)} />
                          </Tooltip>
                          <Popconfirm title="Xóa list này?" onConfirm={() => handleDeleteSl(record._id)} okText="Xóa" cancelText="Hủy">
                            <Tooltip title="Xóa">
                              <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                            </Tooltip>
                          </Popconfirm>
                        </Space>
                      ),
                    },
                  ]}
                />
                </>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        title={currentLock ? `Sản lượng ca ${currentLock.shift} - ${dayjs(currentLock.date).format('DD/MM/YYYY')}` : ''}
        open={detailOpen}
        onCancel={() => setDetailOpen(false)}
        footer={null}
        width="100%"
        style={{ top: 0, left: 0, right: 0, bottom: 0, height: '100vh', maxWidth: '100vw', margin: 0, padding: 0 }}
        styles={{ wrapper: { height: '100vh', padding: 0 }, container: { height: '100vh' }, body: { height: 'calc(100vh - 116px)', overflowY: 'auto' } }}
      >
        {currentLock && (
          <>
            <div className="flex items-center justify-between mb-3">
              <Space>
                <Popover
                  trigger="click"
                  title="Chọn cột xuất"
                  content={
                    <Space direction="vertical" style={{ minWidth: 160 }}>
                      {Object.entries(exportFieldLabels).map(([key, label]) => (
                        <Checkbox
                          key={key}
                          checked={selectedExportFields[key]}
                          onChange={e => setSelectedExportFields(p => ({ ...p, [key]: e.target.checked }))}
                        >
                          {label}
                        </Checkbox>
                      ))}
                    </Space>
                  }
                >
                  <Button icon={<FilterOutlined />}>Chọn cột</Button>
                </Popover>
                <Button type="primary" icon={<ExportOutlined />} style={{ background: '#52c41a', borderColor: '#52c41a' }} onClick={exportLockExcel}>
                  Xuất Excel
                </Button>
                <Button icon={<CopyOutlined />} onClick={() => copyItemsToClipboard(detailItems)}>
                  Copy
                </Button>
                <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={async (file) => {
                  try {
                    const items = await parseExcelFile(file)
                    const itemsWithStatus = await fetchContainerStatus(items)
                    setPreviewItems(itemsWithStatus)
                    setPreviewSource({ type: 'detail', lockId: currentLock._id })
                    setPreviewOpen(true)
                  } catch (err) {
                    message.error(err.message || 'Lỗi đọc file')
                  }
                  return false
                }}>
                  <Button type="primary" icon={<UploadOutlined />} style={{ background: '#fa8c16', borderColor: '#fa8c16' }}>Tải Excel</Button>
                </Upload>
              </Space>
              <Popconfirm title="Xóa toàn bộ phiếu này?" onConfirm={() => handleDeleteLock(currentLock._id)} okText="Xóa" cancelText="Hủy">
                <Button danger icon={<DeleteOutlined />}>Xóa phiếu</Button>
              </Popconfirm>
            </div>

            <Divider />

            <Row gutter={12} className="mb-3">
              <Col xs={24} md={8}>
                <Input prefix={<SearchOutlined />} placeholder="Tìm số cont" value={detailContainerSearch} onChange={e => setDetailContainerSearch(e.target.value)} allowClear />
              </Col>
              <Col xs={24} md={8}>
                <Input prefix={<SearchOutlined />} placeholder="Tìm hãng tàu" value={detailShippingLineSearch} onChange={e => setDetailShippingLineSearch(e.target.value)} allowClear />
              </Col>
            </Row>

            <Table
              columns={columns}
              dataSource={detailItems}
              rowKey="_id"
              scroll={{ x: 'max-content' }}
              pagination={false}
              locale={{ emptyText: 'Không tìm thấy container' }}
            />
          </>
        )}
      </Modal>

      <Modal
        title="Sửa container"
        open={itemModalOpen}
        onOk={handleEditItem}
        onCancel={() => { setItemModalOpen(false); setEditingItem(null) }}
        confirmLoading={submitting}
        okText="Cập nhật"
        cancelText="Hủy"
        width={600}
      >
        <Form form={itemForm} layout="vertical">
          <Form.Item name="containerNo" label="Container No" rules={[{ required: true, message: 'Nhập số container' }]}>
            <Input placeholder="VD: TEMU5750298" />
          </Form.Item>
          <Form.Item name="shippingLine" label="Hãng tàu" rules={[{ required: true, message: 'Chọn hãng tàu' }]}>
            <AutoComplete placeholder="Chọn hoặc nhập hãng tàu"
              options={[
                { value: 'MSC' },
                { value: 'MAERSK' },
                { value: 'CMA CGM' },
                { value: 'COSCO' },
                { value: 'HAPAG-LLOYD' },
                { value: 'ONE' },
                { value: 'EVERGREEN' },
                { value: 'YANG MING' },
                { value: 'ZIM' },
                { value: 'WAN HAI' },
                { value: 'Other' },
              ]}
              filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="size" label="Size" rules={[{ required: true, message: 'Nhập size' }]}>
                <Input placeholder="VD: 40HC" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="year" label="Năm">
                <Input placeholder="VD: 2024" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="location" label="Phân Loại">
                <Input placeholder="VD: Hư hỏng nặng / Nhẹ / ..." onInput={e => e.target.value = e.target.value.toUpperCase()} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="remark" label="Ghi chú">
                <Input placeholder="Ghi chú" onInput={e => e.target.value = e.target.value.toUpperCase()} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bay" label="Bay">
                <Input placeholder="VD: A01" onInput={e => e.target.value = e.target.value.toUpperCase()} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        title={`Xem trước dữ liệu từ Excel (${previewItems.length} container)`}
        open={previewOpen}
        onCancel={() => { setPreviewOpen(false); setPreviewItems([]); setPreviewSource(null); setPreviewFilter('all') }}
        footer={
          <Space>
            <Button type="primary" icon={<CheckCircleOutlined />} onClick={handleSavePreview} loading={submitting} style={{ background: '#52c41a', borderColor: '#52c41a' }}>
              Lưu dữ liệu
            </Button>
            <Popover
              trigger="click"
              title="Chọn cột xuất"
              content={
                <Space direction="vertical" style={{ minWidth: 160 }}>
                  {Object.entries(exportFieldLabels).map(([key, label]) => (
                    <Checkbox
                      key={key}
                      checked={selectedExportFields[key]}
                      onChange={e => setSelectedExportFields(p => ({ ...p, [key]: e.target.checked }))}
                    >
                      {label}
                    </Checkbox>
                  ))}
                </Space>
              }
            >
              <Button icon={<FilterOutlined />}>Chọn cột</Button>
            </Popover>
            <Button icon={<ExportOutlined />} onClick={exportPreviewExcel}>
              Xuất Excel
            </Button>
            <Button icon={<CopyOutlined />} onClick={() => copyItemsToClipboard(previewItems)}>
              Copy
            </Button>
            <Button onClick={() => { setPreviewOpen(false); setPreviewItems([]); setPreviewSource(null) }}>
              Hủy
            </Button>
          </Space>
        }
        width={1100}
      >
        {previewItems.length > 0 && (() => {
          const countDsc = previewItems.filter(i => i.dsc || i.choHtxnDvs || i.sc).length
          const countVs = previewItems.filter(i => i.vsDvs).length
          const countBoth = previewItems.filter(i => (i.dsc || i.choHtxnDvs || i.sc) && i.vsDvs).length
          const countXuli = previewItems.filter(i => i.xuLiLai).length
          const filtered = previewItems.filter(i => {
            if (previewFilter === 'dsc') return i.dsc || i.choHtxnDvs || i.sc
            if (previewFilter === 'vs') return i.vsDvs
            if (previewFilter === 'both') return (i.dsc || i.choHtxnDvs || i.sc) && i.vsDvs
            if (previewFilter === 'xuli') return i.xuLiLai
            return true
          })
          return (
          <>
            <div className="mb-3 flex flex-wrap gap-2 items-center">
              <Tag color="blue" className="font-semibold">{previewItems.length} container</Tag>
              {[...new Set(previewItems.map(i => i.shippingLine).filter(Boolean))].map(line => (
                <Tag key={line} color="geekblue">{line}</Tag>
              ))}
              {[...new Set(previewItems.map(i => i.size).filter(Boolean))].map(s => (
                <Tag key={s} color="purple">Size {s}</Tag>
              ))}
              <Tag className="cursor-pointer" color={previewFilter === 'all' ? 'cyan' : 'default'} onClick={() => setPreviewFilter('all')}>Tất cả ({previewItems.length})</Tag>
              <Tag className="cursor-pointer" color={previewFilter === 'dsc' ? 'green' : 'default'} onClick={() => setPreviewFilter('dsc')}>Đã sửa chữa ({countDsc})</Tag>
              <Tag className="cursor-pointer" color={previewFilter === 'vs' ? 'blue' : 'default'} onClick={() => setPreviewFilter('vs')}>Vệ sinh ({countVs})</Tag>
              <Tag className="cursor-pointer" color={previewFilter === 'xuli' ? 'red' : 'default'} onClick={() => setPreviewFilter('xuli')}>Xử lý lại ({countXuli})</Tag>
              <Tag className="cursor-pointer" color={previewFilter === 'both' ? 'purple' : 'default'} onClick={() => setPreviewFilter('both')}>Cả hai ({countBoth})</Tag>
            </div>
            <Table
              columns={previewColumns}
              dataSource={filtered}
              rowKey="_tempId"
              scroll={{ x: 900 }}
              pagination={{ pageSize: 20, showTotal: t => `${t} container` }}
              size="small"
            />
          </>
        )
        })()}
      </Modal>

      <Modal
        title="Sửa container"
        open={previewEditOpen}
        onOk={handlePreviewEdit}
        onCancel={() => { setPreviewEditOpen(false); setPreviewEditIndex(-1) }}
        okText="Cập nhật"
        cancelText="Hủy"
        width={600}
      >
        <Form form={previewForm} layout="vertical">
          <Form.Item name="containerNo" label="Container No" rules={[{ required: true, message: 'Nhập số container' }]}>
            <Input placeholder="VD: TEMU5750298" />
          </Form.Item>
          <Form.Item name="shippingLine" label="Hãng tàu" rules={[{ required: true, message: 'Chọn hãng tàu' }]}>
            <AutoComplete placeholder="Chọn hoặc nhập hãng tàu"
              options={[
                { value: 'MSC' },
                { value: 'MAERSK' },
                { value: 'CMA CGM' },
                { value: 'COSCO' },
                { value: 'HAPAG-LLOYD' },
                { value: 'ONE' },
                { value: 'EVERGREEN' },
                { value: 'YANG MING' },
                { value: 'ZIM' },
                { value: 'WAN HAI' },
                { value: 'Other' },
              ]}
              filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="size" label="Size" rules={[{ required: true, message: 'Nhập size' }]}>
                <Input placeholder="VD: 40HC" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="year" label="Năm">
                <Input placeholder="VD: 2024" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="location" label="Phân Loại">
                <Input placeholder="VD: Hư hỏng nặng / Nhẹ / ..." onInput={e => e.target.value = e.target.value.toUpperCase()} />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="remark" label="Ghi chú">
                <Input placeholder="Ghi chú" onInput={e => e.target.value = e.target.value.toUpperCase()} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="bay" label="Bay">
                <Input placeholder="VD: A01" onInput={e => e.target.value = e.target.value.toUpperCase()} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal
        title="Tạo list tàu mới"
        open={createSlOpen}
        onCancel={() => { setCreateSlOpen(false); setCreateSlName(''); setCreateSlShippingLine(''); setCreateSlItems([]); setCreateSlDupMap({}); setCreateSlFilter('all') }}
        footer={
          <Space>
            <Button type="primary" icon={<CheckCircleOutlined />} onClick={handleCreateSl} disabled={!createSlItems.length}>
              Lưu list
            </Button>
            <Button onClick={() => { setCreateSlOpen(false); setCreateSlName(''); setCreateSlShippingLine(''); setCreateSlItems([]); setCreateSlDupMap({}) }}>
              Hủy
            </Button>
          </Space>
        }
        width={800}
      >
        <Row gutter={12} className="mb-3">
          <Col span={12}>
            <Input placeholder="Tên list (VD: Tàu MSC DITTA)" value={createSlName} onChange={e => setCreateSlName(e.target.value)} />
          </Col>
          <Col span={6}>
            <Input placeholder="Hãng tàu (không bắt buộc)" value={createSlShippingLine} onChange={e => setCreateSlShippingLine(e.target.value)} />
          </Col>
          <Col span={6}>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={async (file) => {
              try {
                const items = await parseExcelFile(file)
                const itemsWithStatus = await fetchContainerStatus(items)
                setCreateSlItems(itemsWithStatus)
                try {
                  const containerNos = itemsWithStatus.map(i => String(i.containerNo || '').toUpperCase().trim()).filter(Boolean)
                  if (containerNos.length) {
                    const dupRes = await api.post('/shipping-lists/by-nos', { containerNos })
                    setCreateSlDupMap(dupRes.data || {})
                  } else {
                    setCreateSlDupMap({})
                  }
                } catch { setCreateSlDupMap({}) }
              } catch (err) {
                message.error(err.message || 'Lỗi đọc file')
              }
              return false
            }}>
              <Button icon={<UploadOutlined />} style={{ background: '#fa8c16', borderColor: '#fa8c16', color: '#fff' }}>Tải Excel</Button>
            </Upload>
          </Col>
        </Row>
        {createSlItems.length > 0 && (() => {
          const countDsc = createSlItems.filter(i => i.dsc || i.choHtxnDvs || i.sc).length
          const countVs = createSlItems.filter(i => i.vsDvs).length
          const countBoth = createSlItems.filter(i => (i.dsc || i.choHtxnDvs || i.sc) && i.vsDvs).length
          const countXuli = createSlItems.filter(i => i.xuLiLai).length
          const isDup = (i) => {
            const cn = String(i.containerNo || '').toUpperCase().trim()
            return !!createSlDupMap[cn]?.length
          }
          const countDup = createSlItems.filter(isDup).length
          const filtered = createSlItems.filter(i => {
            if (createSlFilter === 'dsc') return i.dsc || i.choHtxnDvs || i.sc
            if (createSlFilter === 'vs') return i.vsDvs
            if (createSlFilter === 'both') return (i.dsc || i.choHtxnDvs || i.sc) && i.vsDvs
            if (createSlFilter === 'xuli') return i.xuLiLai
            if (createSlFilter === 'dup') return isDup(i)
            return true
          })
          return (
          <>
            <div className="mb-2 flex flex-wrap gap-2 items-center">
              <Tag className="cursor-pointer" color={createSlFilter === 'all' ? 'cyan' : 'default'} onClick={() => setCreateSlFilter('all')}>Tất cả ({createSlItems.length})</Tag>
              <Tag className="cursor-pointer" color={createSlFilter === 'dsc' ? 'green' : 'default'} onClick={() => setCreateSlFilter('dsc')}>Đã sửa chữa ({countDsc})</Tag>
              <Tag className="cursor-pointer" color={createSlFilter === 'vs' ? 'blue' : 'default'} onClick={() => setCreateSlFilter('vs')}>Vệ sinh ({countVs})</Tag>
              <Tag className="cursor-pointer" color={createSlFilter === 'xuli' ? 'red' : 'default'} onClick={() => setCreateSlFilter('xuli')}>Xử lý lại ({countXuli})</Tag>
              <Tag className="cursor-pointer" color={createSlFilter === 'both' ? 'purple' : 'default'} onClick={() => setCreateSlFilter('both')}>Cả hai ({countBoth})</Tag>
              <Tag className="cursor-pointer" color={createSlFilter === 'dup' ? 'red' : 'default'} onClick={() => setCreateSlFilter('dup')}>Trùng list cũ ({countDup})</Tag>
              {countDup > 0 && (
                <Button danger size="small" onClick={() => { setCreateSlItems(prev => prev.filter(i => !isDup(i))); setCreateSlFilter('all') }}>
                  Loại bỏ trùng ({countDup})
                </Button>
              )}
            </div>
            <Table
              rowKey="_tempId"
              dataSource={filtered}
              onRow={(record) => isDup(record) ? { style: { background: '#fff1f0' } } : {}}
              size="small"
              scroll={{ x: 700 }}
              pagination={{ pageSize: 15, showTotal: t => `${t} container` }}
              columns={[
                { title: 'STT', key: 'stt', width: 50, render: (_, __, i) => i + 1 },
                { title: 'Container No', dataIndex: 'containerNo', key: 'containerNo', width: 160,
                  render: (v, r) => isDup(r)
                    ? <span style={{ color: '#cf1322', fontWeight: 600 }}>{v} <Tag color="red">Trùng</Tag></span>
                    : v,
                },
                { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine', width: 130 },
                { title: 'Size', dataIndex: 'size', key: 'size', width: 70 },
                { title: 'Năm', dataIndex: 'year', key: 'year', width: 60 },
                {
                  title: 'List tàu', key: 'shippingLists', width: 180,
                  render: (_, r) => {
                    const cn = String(r.containerNo || '').toUpperCase().trim()
                    const names = createSlDupMap[cn]?.length ? createSlDupMap[cn] : getShippingListNamesArray(r.containerNo)
                    return names.length ? names.map((name, i) => <Tag key={i} color="geekblue" style={{ marginBottom: 2 }}>{name}</Tag>) : <span className="text-gray-400">--</span>
                  },
                },
                {
                  title: 'List tàu', key: 'shippingLists', width: 180,
                  render: (_, r) => {
                    const cn = String(r.containerNo || '').toUpperCase().trim()
                    const names = createSlDupMap[cn]?.length ? createSlDupMap[cn] : getShippingListNamesArray(r.containerNo)
                    return names.length ? names.map((name, i) => <Tag key={i} color="geekblue" style={{ marginBottom: 2 }}>{name}</Tag>) : <span className="text-gray-400">--</span>
                  },
                },
                {
                  title: '', key: 'action', width: 50,
                  render: (_, record) => (
                    <Popconfirm title="Xóa?" onConfirm={() => {
                      setCreateSlItems(prev => prev.filter(i => i._tempId !== record._tempId))
                    }} okText="Xóa" cancelText="Hủy">
                      <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                    </Popconfirm>
                  ),
                },
              ]}
            />
          </>
        )
      })()}
      </Modal>

      <Modal
        title={detailSl ? `DS Tàu: ${detailSl.name}` : ''}
        open={detailSlOpen}
        onCancel={() => { setDetailSlOpen(false); setDetailSl(null); setSlFilter('all'); setSlSearchText(''); setSlSelectedRowKeys([]); setSlDetailDateRange(null) }}
        footer={null}
        width={1000}
      >
          {detailSl && (() => {
            const items = detailSl.items || []
            const countDsc = items.filter(i => i.dsc || i.choHtxnDvs || i.sc).length
            const countVs = items.filter(i => i.vsDvs).length
            const countBoth = items.filter(i => (i.dsc || i.choHtxnDvs || i.sc) && i.vsDvs).length
            const countXuli = items.filter(i => i.xuLiLai).length
            const searched = slSearchText
              ? items.filter(i => i.containerNo.toLowerCase().includes(slSearchText.toLowerCase()))
              : items
            const dateFiltered = slDetailDateRange && slDetailDateRange[0] && slDetailDateRange[1]
              ? searched.filter(i => {
                  const from = slDetailDateRange[0].startOf('day')
                  const to = slDetailDateRange[1].endOf('day')
                  return dateInRange(i.dsc || i.choHtxnDvs || i.sc, from, to)
                    || dateInRange(i.vsDvs, from, to)
                    || dateInRange(i.xuLiLai, from, to)
                })
              : searched
            const filtered = dateFiltered.filter(i => {
              if (slFilter === 'dsc') return i.dsc || i.choHtxnDvs || i.sc
              if (slFilter === 'vs') return i.vsDvs
              if (slFilter === 'both') return (i.dsc || i.choHtxnDvs || i.sc) && i.vsDvs
              if (slFilter === 'xuli') return i.xuLiLai
              return true
            })
            const rowSelection = {
              selectedRowKeys: slSelectedRowKeys,
              onChange: setSlSelectedRowKeys,
            }
            return (
              <>
                <div className="mb-3 flex flex-wrap gap-2 items-center">
                  {detailSl.shippingLine && <Tag color="geekblue">{detailSl.shippingLine}</Tag>}
                  <Tag className="cursor-pointer" color={slFilter === 'all' ? 'cyan' : 'default'} onClick={() => setSlFilter('all')}>Tất cả ({items.length})</Tag>
                  <Tag className="cursor-pointer" color={slFilter === 'dsc' ? 'green' : 'default'} onClick={() => setSlFilter('dsc')}>Đã sửa chữa ({countDsc})</Tag>
                  <Tag className="cursor-pointer" color={slFilter === 'vs' ? 'blue' : 'default'} onClick={() => setSlFilter('vs')}>Vệ sinh ({countVs})</Tag>
                  <Tag className="cursor-pointer" color={slFilter === 'xuli' ? 'red' : 'default'} onClick={() => setSlFilter('xuli')}>Xử lý lại ({countXuli})</Tag>
                  <Tag className="cursor-pointer" color={slFilter === 'both' ? 'purple' : 'default'} onClick={() => setSlFilter('both')}>Cả hai ({countBoth})</Tag>
                </div>
                <div className="mb-3 flex flex-wrap gap-2 items-center justify-between">
                  <Space wrap>
                    <DatePicker.RangePicker
                      value={slDetailDateRange}
                      onChange={dates => setSlDetailDateRange(dates)}
                      format="DD/MM/YYYY"
                      placeholder={['Từ ngày', 'Đến ngày']}
                      allowClear
                      onClear={() => setSlDetailDateRange(null)}
                      size="small"
                    />
                    <Input.Search
                      placeholder="Tìm số container..."
                      value={slSearchText}
                      onChange={e => setSlSearchText(e.target.value)}
                      onSearch={v => setSlSearchText(v)}
                      allowClear
                      onClear={() => setSlSearchText('')}
                      style={{ width: 200 }}
                    />
                  </Space>
                  <Space>
                    <Popover
                      trigger="click"
                      title="Chọn cột xuất"
                      content={
                        <Space direction="vertical" style={{ minWidth: 160 }}>
                          {Object.entries(exportFieldLabels).map(([key, label]) => (
                            <Checkbox
                              key={key}
                              checked={selectedExportFields[key]}
                              onChange={e => setSelectedExportFields(p => ({ ...p, [key]: e.target.checked }))}
                            >
                              {label}
                            </Checkbox>
                          ))}
                        </Space>
                      }
                    >
                      <Button icon={<FilterOutlined />}>Chọn cột</Button>
                    </Popover>
                    <Button icon={<ExportOutlined />} onClick={() => exportSlExcel(
                      slSelectedRowKeys.length ? items.filter(i => slSelectedRowKeys.includes(i._id)) : filtered,
                      detailSl.name
                    )} disabled={!filtered.length}>
                      {slSelectedRowKeys.length ? `Xuất ${slSelectedRowKeys.length} cont` : 'Xuất Excel'}
                    </Button>
                  </Space>
                </div>
                <Table
                  rowKey="_id"
                  dataSource={filtered}
                  loading={detailSlLoading}
                  size="small"
                  scroll={{ x: 800 }}
                  pagination={{ pageSize: 20, showTotal: t => `${t} container` }}
                  rowSelection={rowSelection}
                  columns={[
                    { title: 'STT', key: 'stt', width: 50, render: (_, __, i) => i + 1 },
                    { title: 'Container No', dataIndex: 'containerNo', key: 'containerNo', width: 160 },
                    { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine', width: 140 },
                    { title: 'Size', dataIndex: 'size', key: 'size', width: 70 },
                    {
                      title: '', key: 'action', width: 50,
                      render: (_, record) => (
                        <Popconfirm title="Xóa container này?" onConfirm={() => handleDeleteSlItem(detailSl._id, record._id)} okText="Xóa" cancelText="Hủy">
                          <Tooltip title="Xóa"><Button type="text" danger size="small" icon={<DeleteOutlined />} /></Tooltip>
                        </Popconfirm>
                      ),
                    },
                  ]}
                />
              </>
            )
          })()}
      </Modal>

      <Modal
        title={lockType === 'depot' ? 'File báo cáo depot' : 'File báo cáo cảng'}
        open={fileViewOpen}
        onCancel={() => setFileViewOpen(false)}
        footer={null}
        width={1200}
      >
        {fileViewLoading ? (
          <div className="flex flex-col justify-center items-center gap-3" style={{ minHeight: 200 }}>
            <Spin size="large" />
            <span className="text-gray-500">Đang đọc file...</span>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between mb-3">
              <Space>
                <span>Ngày điền dữ liệu:</span>
                <DatePicker value={fileFillDate} onChange={v => { if (v) { setFileFillDate(v); setFileFillCounts({ sang: null, toi: null }) } }} allowClear={false} />
                <span className="text-gray-500 text-sm">
                  {fileFillCounts.sang === null ? 'Đang đếm...' :
                    fileFillCounts.sang + fileFillCounts.toi === 0 ? <span className="text-red-500">Không có phiếu sản lượng ngày này</span> :
                    <>Có <b>{fileFillCounts.sang}</b> container ca sáng, <b>{fileFillCounts.toi}</b> ca tối</>}
                </span>
              </Space>
              <span className="text-gray-500 text-sm">Xem trước dữ liệu sẽ điền — phiếu sản lượng {lockType === 'depot' ? 'Depot' : 'Container'}</span>
            </div>
            <Tabs
              items={fileViewData.map((file) => ({
                key: file.url,
                label: fileViewDate ? file.name.replace(/\d{2}\.\d{2}/, fileViewDate) : file.name,
                children: (
                  <>
                    <div className="mb-3">
                      <Space wrap>
                        <Button type="primary" icon={<DownloadOutlined />} loading={fileFilling} style={{ background: '#52c41a', borderColor: '#52c41a' }} onClick={() => downloadFilledFile(file)}>
                          Tải file đã điền dữ liệu
                        </Button>
                        <Button icon={<ExportOutlined />} onClick={() => openFileDownload(file)}>
                          Tải file gốc
                        </Button>
                        {file.name.includes('RECAP') && (
                          <Button onClick={openRecapRulesModal}>
                            Cấu hình quy tắc RECAP
                          </Button>
                        )}
                        <Button icon={<MailOutlined />} onClick={() => openEmailModal(file)}>
                          Gửi email tự động
                        </Button>
                        {file.name.includes('PHAN LOẠI') && !file.name.includes('DEPOT') && (
                          <Checkbox
                            checked={includeYearInDaily}
                            onChange={(e) => {
                              const checked = e.target.checked
                              setIncludeYearInDaily(checked)
                              try { localStorage.setItem('includeYearInDaily', checked ? '1' : '0') } catch { /* ignore */ }
                            }}
                          >
                            Hiện cột Năm
                          </Checkbox>
                        )}
                      </Space>
                    </div>
                    {file.sheets.length > 1 ? (
                      <Tabs
                        items={file.sheets.map((sheet) => ({
                          key: sheet.name,
                          label: sheet.name.toUpperCase().includes('TOI') ? 'Ca tối' : sheet.name.toUpperCase().includes('SANG') ? 'Ca sáng' : sheet.name,
                          children: renderFileSheetTable(sheet, file.name),
                        }))}
                      />
                    ) : file.sheets[0] ? (
                      renderFileSheetTable(file.sheets[0], file.name)
                    ) : (
                      <span className="text-gray-400">File trống</span>
                    )}
                  </>
                ),
              }))}
            />
          </>
        )}
      </Modal>

      <Modal
        title={<>Gửi email tự động <Button type="link" size="small" onClick={openEmailTemplateModal}>Cài đặt mẫu email</Button></>}
        open={emailOpen}
        onCancel={() => setEmailOpen(false)}
        onOk={sendEmail}
        okText="Gửi email"
        cancelText="Hủy"
        confirmLoading={emailSending}
        okButtonProps={{ icon: <MailOutlined /> }}
        width={620}
      >
        <Form form={emailForm} layout="vertical">
          <Form.Item
            name="to"
            label="Email nhận"
            extra="Để trống để dùng email mặc định trong cấu hình máy chủ."
            rules={[{
              validator: (_, value) => {
                const list = String(value || '').split(/[,;]/).map((v) => v.trim()).filter(Boolean)
                const invalid = list.find((v) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
                return invalid ? Promise.reject(new Error(`Email không hợp lệ: ${invalid}`)) : Promise.resolve()
              },
            }]}
          >
            <Input placeholder="nguoinhan@congty.com" />
          </Form.Item>
          <Form.Item
            name="cc"
            label="CC"
            extra="Danh sách CC sẽ được tự động lưu cho lần gửi sau."
            rules={[{
              validator: (_, value) => {
                const list = String(value || '').split(/[,;]/).map((v) => v.trim()).filter(Boolean)
                const invalid = list.find((v) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
                return invalid ? Promise.reject(new Error(`Email không hợp lệ: ${invalid}`)) : Promise.resolve()
              },
            }]}
          >
            <Input placeholder="Có thể nhập nhiều email, cách nhau bởi dấu phẩy" />
          </Form.Item>
          <Form.Item
            name="subject" label="Tiêu đề" rules={[{ required: true, message: 'Nhập tiêu đề email' }]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="text"
            label="Nội dung"
            extra="Có thể dán trực tiếp chữ ký từ Gmail/Outlook; định dạng sẽ được giữ nguyên."
          >
            <RichTextEditor minHeight={180} />
          </Form.Item>
          <div className="text-sm text-gray-500">
            File đính kèm (cả 2 file): <b>{emailAttachmentKeys.map((key) => getEmailFile(key)?.name.replace(/\d{2}\.\d{2}/, fileViewDate)).filter(Boolean).join(', ')}</b>
          </div>
        </Form>
      </Modal>

      <Modal
        title={`Cấu hình quy tắc RECAP - ${lockType === 'depot' ? 'Depot' : 'Cảng'}`}
        open={recapRulesOpen}
        onCancel={() => setRecapRulesOpen(false)}
        onOk={saveRecapRulesConfig}
        okText="Lưu cấu hình"
        cancelText="Hủy"
        width={900}
      >
        <div className="text-sm text-gray-500 mb-3">
          Cấu hình cách RECAP tự tính số lượng từ phiếu sản lượng. Ví dụ: size <b>22G1</b> → tính vào <b>20DC</b>; ghi chú chứa/đúng <b>DVS</b> → ghi note <b>DVS</b>.
        </div>
        <Tabs
          items={[
            {
              key: 'size',
              label: 'Quy tắc SIZE',
              children: (
                <>
                  <div className="mb-2 flex justify-between items-center">
                    <span className="text-gray-500 text-sm">Map mã size thực tế về cột size trong RECAP.</span>
                    <Button size="small" onClick={() => addSizeMapRow(lockType)}>+ Thêm dòng</Button>
                  </div>
                  <Table
                    size="small"
                    rowKey="id"
                    pagination={false}
                    dataSource={sizeRowsDraft[lockType] || []}
                    columns={[
                      {
                        title: 'Mã size (từ dữ liệu)', dataIndex: 'sizeCode', width: 220,
                        render: (v, r) => <Input size="small" value={v} placeholder="VD: 22G1" onChange={e => updateSizeMapRow(lockType, r.id, 'sizeCode', e.target.value)} />,
                      },
                      {
                        title: 'Tính vào cột', dataIndex: 'group', width: 180,
                        render: (v, r) => (
                          <Select
                            size="small"
                            value={v}
                            style={{ width: 140 }}
                            onChange={(val) => updateSizeMapRow(lockType, r.id, 'group', val)}
                            options={(lockType === 'depot' ? DEPOT_SIZE_COLS : RECAP_SIZE_COLS).map(x => ({ value: x, label: x }))}
                          />
                        ),
                      },
                      {
                        title: '', key: 'action', width: 70,
                        render: (_, r) => <Button danger size="small" type="text" onClick={() => removeSizeMapRow(lockType, r.id)}>Xóa</Button>,
                      },
                    ]}
                  />
                </>
              ),
            },
            {
              key: 'note',
              label: 'Quy tắc GHI CHÚ / NOTE',
              children: (
                <>
                  <div className="mb-2 flex justify-between items-center">
                    <span className="text-gray-500 text-sm">Khi ghi chú khớp từ khóa, sẽ cộng note vào cột ghi chú của RECAP (vd: DVS → "1 DVS").</span>
                    <Button size="small" onClick={() => addNoteRuleRow(lockType)}>+ Thêm dòng</Button>
                  </div>
                  <Table
                    size="small"
                    rowKey={(_, idx) => idx}
                    pagination={false}
                    dataSource={(recapRulesDraft?.[lockType]?.noteRules || []).map((r, idx) => ({ ...r, _idx: idx }))}
                    columns={[
                      {
                        title: 'Từ khóa trong ghi chú', dataIndex: 'keyword', width: 220,
                        render: (v, r) => <Input size="small" value={v} placeholder="VD: DVS" onChange={e => updateNoteRuleRow(lockType, r._idx, 'keyword', e.target.value)} />,
                      },
                      {
                        title: 'Kiểu khớp', dataIndex: 'match', width: 140,
                        render: (v, r) => (
                          <Select size="small" value={v || 'exact'} style={{ width: 130 }} onChange={(val) => updateNoteRuleRow(lockType, r._idx, 'match', val)}
                            options={[{ value: 'exact', label: 'Đúng chính xác' }, { value: 'contains', label: 'Có chứa' }]} />
                        ),
                      },
                      {
                        title: 'Note ghi ra RECAP', dataIndex: 'note', width: 180,
                        render: (v, r) => <Input size="small" value={v} placeholder="VD: DVS" onChange={e => updateNoteRuleRow(lockType, r._idx, 'note', e.target.value)} />,
                      },
                      {
                        title: '', key: 'action', width: 70,
                        render: (_, r) => <Button danger size="small" type="text" onClick={() => removeNoteRuleRow(lockType, r._idx)}>Xóa</Button>,
                      },
                    ]}
                  />
                  <div className="text-xs text-gray-400 mt-2">Ghi chú "XU LI" vẫn được tính tự động theo cấu hình phân loại (DSC/VS/Xử lí) hiện có.</div>
                </>
              ),
            },
          ]}
        />
      </Modal>

      <Modal
        title={`Cài đặt mẫu email - ${lockType === 'depot' ? 'Sản lượng Depot' : 'Sản lượng Cảng'}`}
        open={emailTemplateOpen}
        onCancel={() => setEmailTemplateOpen(false)}
        onOk={saveEmailTemplates}
        okText="Lưu mẫu"
        cancelText="Hủy"
        width={680}
      >
        <div className="text-sm text-gray-500 mb-3">
          Có thể dùng <code>{'{date}'}</code> = 01/11/2026, <code>{'{shortDate}'}</code> = 01.11,
          <code>{'{file}'}</code> = tên file đính kèm, <code>{'{type}'}</code> = loại báo cáo.
        </div>
        <Form form={emailTemplateForm} layout="vertical">
          <Divider orientation="left" plain>CẢ 2 FILE</Divider>
          <Form.Item name="bothSubject" label="Tiêu đề" rules={[{ required: true, message: 'Nhập tiêu đề email' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="bothBody" label="Nội dung">
            <Input.TextArea rows={4} />
          </Form.Item>
          <Divider orientation="left" plain>CHỮ KÝ EMAIL</Divider>
          <Form.Item
            name="signature"
            label="Chữ ký"
            extra="Dán trực tiếp chữ ký từ Gmail/Outlook vào đây. Nếu logo bị lỗi khi người nhận xem, xóa logo đó và bấm nút Chèn ảnh/logo để chọn file ảnh từ máy."
          >
            <RichTextEditor minHeight={160} />
          </Form.Item>
        </Form>
        <Button type="link" size="small" onClick={() => emailTemplateForm.setFieldsValue(resolveEmailTemplates(DEFAULT_EMAIL_TEMPLATES, lockType))}>
          Khôi phục mặc định
        </Button>
      </Modal>
    </div>
  )
}

export default LockProduction
