import { useEffect, useMemo, useState } from 'react'
import { Table, Button, Input, Space, Tag, Modal, Form, Row, Col, Card, Upload, Popconfirm, message, Tooltip, Alert, DatePicker, Select, Tabs, Switch, Checkbox, Segmented, Dropdown } from 'antd'
import {
  PlusOutlined, DeleteOutlined, EditOutlined, ExportOutlined,
  UploadOutlined, SearchOutlined, FileExcelOutlined, SaveOutlined, CopyOutlined,
  TranslationOutlined, CalendarOutlined, DollarOutlined, CheckSquareOutlined,
  EyeOutlined, DownOutlined, HistoryOutlined, InfoCircleOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import * as XLSXStyle from 'xlsx-js-style'
import api from '../services/api'
import { aggregateEstResults, convertEstFile, loadEstSettings } from '../services/estConvert'
import { copyTable } from '../services/clipboard'

const XLSX = window.XLSX

const REMARK_OPTIONS = ['VS PAD', 'SC PAD', 'VS PAP', 'SC PAP']
const DEFAULT_REMARK = REMARK_OPTIONS[0]

const normalizeMoneyText = (v) => {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'number' && Number.isFinite(v)) return String(parseFloat(v.toFixed(10)))
  const s = String(v).trim()
  if (!s) return ''
  if (/^-?\d+\.\d{6,}$/.test(s)) {
    const n = Number(s)
    if (Number.isFinite(n)) return String(parseFloat(n.toFixed(10)))
  }
  return s
}

const VS_SAN_PREFIX = 'VS Sàn (BXXX) | '
const withVeSinhPrefix = (text, enabled) => {
  const clean = String(text || '').replace(/^VS\s*Sàn\s*\(BXXX\)\s*\|\s*/i, '').trim()
  return enabled ? (clean ? `${VS_SAN_PREFIX}${clean}` : VS_SAN_PREFIX) : clean
}

const estRowLines = (row) => {
  const subs = row?.subs?.length ? row.subs : [{ it: row?.it, line: row?.line }]
  const kept = []
  const dropped = []
  subs.forEach((s, i) => {
    const line = String(s?.line ?? '').trim()
    if (!line) return
    if (row?.itChecks?.[i] === false) dropped.push(line)
    else kept.push(line)
  })
  return { kept, dropped }
}

const estRowLineText = (row) => {
  const { kept, dropped } = estRowLines(row)
  const main = kept.join(' | ')
  if (!dropped.length) return main
  return `${main ? `${main} | ` : ''}KO APP:(${dropped.join(' | ')})`
}

const parseChiTietBgItems = (value) => {
  const raw = String(value ?? '').trim()
  if (!raw) return []
  const koMatch = raw.match(/KO APP:\((.*)\)\s*$/i)
  const mainRaw = koMatch ? raw.slice(0, koMatch.index).trim() : raw
  const droppedRaw = koMatch ? koMatch[1] : ''
  const splitParts = (s) => String(s || '')
    .split('|')
    .map(x => x.trim())
    .filter(Boolean)
  const kept = splitParts(mainRaw).map(line => ({ line, checked: true }))
  const dropped = splitParts(droppedRaw).map(line => ({ line, checked: false }))
  const items = [...kept, ...dropped]
  // dedupe by line keeping first
  const seen = new Set()
  return items.filter(it => {
    const key = it.line.toUpperCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const buildChiTietTextFromItems = (items, checks) => {
  const kept = []
  const dropped = []
  items.forEach((it, i) => {
    const line = String(it?.line ?? '').trim()
    if (!line) return
    if (checks?.[i] === false) dropped.push(line)
    else kept.push(line)
  })
  const main = kept.join(' | ')
  if (!dropped.length) return main
  return `${main ? `${main} | ` : ''}KO APP:(${dropped.join(' | ')})`
}

const renderChiTietSc = (v) => {
  const s = String(v ?? '')
  const idx = s.indexOf('KO APP:(')
  if (idx < 0) return s
  return (
    <>
      {s.slice(0, idx)}
      <span style={{ color: 'red', fontWeight: 'bold' }}>{s.slice(idx)}</span>
    </>
  )
}

const BULK_DATE_FIELDS_DRY = [
  { key: 'nApr', label: 'N - APR' },
  { key: 'nComplete', label: 'N - COMPLETE' },
  { key: 'nSc', label: 'N - SC' },
]

const BULK_DATE_FIELDS_REEFER = [
  { key: 'nApr', label: 'N - APR' },
  { key: 'nSc', label: 'N - SC' },
  { key: 'nVs', label: 'N - VS' },
  { key: 'nPti', label: 'N - PTI' },
]

const getBulkDateFields = (kind) => (kind === 'reefer' ? BULK_DATE_FIELDS_REEFER : BULK_DATE_FIELDS_DRY)

const EXPORT_COLUMNS_DRY = [
  { key: 'containerNo', title: 'CONT', file: 'CONT' },
  { key: 'nBg', title: 'N - BG', file: 'N -BG' },
  { key: 'nApr', title: 'N - APR', file: 'N - APR' },
  { key: 'sztp', title: 'SZTP', file: 'SZTP' },
  { key: 'nComplete', title: 'N - COMPLETE', file: 'N - COMPLETE' },
  { key: 'nSc', title: 'N - SC', file: 'N - SC' },
  { key: 'remark', title: 'LOẠI', file: 'LOẠI' },
  { key: 'tienApr', title: 'TIEN - APR', file: 'TIEN - APR' },
  { key: 'tienHt', title: 'TIEN - HT', file: 'TIEN - HT' },
  { key: 'chiTietSc', title: 'CHI TIẾT SC', file: 'CHI TIẾT SC' },
  { key: 'chiTietBg', title: 'CHI TIẾT BG', file: 'CHI TIẾT BG' },
]

// Theo file "THEO DÕI PAP RF T12.26 - GUI HIEN.xlsx" (sheet TONG)
const EXPORT_COLUMNS_REEFER = [
  { key: 'containerNo', title: 'CONT', file: 'CONT' },
  { key: 'sztp', title: 'SZTP', file: 'SZTP' },
  { key: 'nBg', title: 'N - BG', file: 'N - BG' },
  { key: 'nApr', title: 'N - APR', file: 'N - APR' },
  { key: 'nSc', title: 'N - SC', file: 'N - SC' },
  { key: 'nVs', title: 'N - VS', file: 'N - VS' },
  { key: 'nPti', title: 'N - PTI', file: 'N - PTI' },
  { key: 'tienApr', title: 'TIEN - APR', file: 'TIEN - APR' },
  { key: 'tienHt', title: 'TIEN - HT', file: 'TIEN - HT' },
  { key: 'nGuiHinh', title: 'N - GỬI HÌNH', file: 'N - GỬI HÌNH' },
  { key: 'chiTietApp', title: 'CHI TIẾT APP', file: 'CHI TIẾT APP' },
  { key: 'chiTietBg', title: 'CHI TIẾT BG', file: 'CHI TIẾT BG' },
]

const getExportColumns = (kind) => (kind === 'reefer' ? EXPORT_COLUMNS_REEFER : EXPORT_COLUMNS_DRY)

const TAB_PREVIEW_COLUMNS = [
  { key: 'containerNo', title: 'CONT', width: 150 },
  { key: 'nBg', title: 'N - BG', width: 100 },
  { key: 'nApr', title: 'N - APR', width: 100 },
  { key: 'sztp', title: 'SZTP', width: 75 },
  { key: 'nComplete', title: 'N - COMPLETE', width: 115 },
  { key: 'nSc', title: 'N - SC', width: 105 },
  { key: 'remark', title: 'LOẠI', width: 100 },
  { key: 'tienApr', title: 'TIEN - APR', width: 115 },
  { key: 'tienHt', title: 'TIEN - HT', width: 115 },
  { key: 'chiTietSc', title: 'CHI TIẾT SC', width: 260 },
  { key: 'chiTietBg', title: 'CHI TIẾT BG', width: 260 },
]

const TAB_PREVIEW_SAMPLES = {
  dry: [
    {
      _key: 'dry-1', containerNo: 'WHSU2013282', nBg: '01/12/2026', nApr: '05/12/2026',
      sztp: '2200', nComplete: '10/12/2026', nSc: '12/12/2026', remark: 'VS PAD',
      tienApr: '1.250.000', chiTietSc: 'SC tàu / nâng hạ / vệ sinh',
    },
    {
      _key: 'dry-2', containerNo: 'TEMU7854120', nBg: '03/12/2026', nApr: '07/12/2026',
      sztp: '2400', nComplete: '11/12/2026', nSc: '13/12/2026', remark: 'CHUYỂN BÃI',
      tienApr: '980.000', chiTietSc: 'SC chuyển bãi / hạ container',
    },
  ],
  reefer: [
    {
      _key: 'reefer-1', containerNo: 'MAGU5521487', nBg: '02/12/2026', nApr: '06/12/2026',
      sztp: '2200', nComplete: '09/12/2026', nSc: '14/12/2026', remark: 'PTI',
      tienApr: '1.850.000', chiTietSc: 'PTI / vệ sinh lạnh / cắm điện',
    },
    {
      _key: 'reefer-2', containerNo: 'SUDU9012475', nBg: '04/12/2026', nApr: '08/12/2026',
      sztp: '2400', nComplete: '10/12/2026', nSc: '15/12/2026', remark: 'VS PAD',
      tienApr: '2.100.000', chiTietSc: 'VS PAD / kiểm tra nhiệt độ / PTI',
    },
  ],
}

const pad = (n) => String(n).padStart(2, '0')

const formatDateValue = (v) => {
  if (v === null || v === undefined || v === '') return ''
  if (v instanceof Date) {
    return `${pad(v.getDate())}/${pad(v.getMonth() + 1)}/${v.getFullYear()}`
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v)
    if (d) return `${pad(d.d)}/${pad(d.m)}/${d.y}`
  }
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = dayjs(s)
    if (d.isValid()) return d.format('DD/MM/YYYY')
  }
  return s
}

const toDayjsValue = (v) => {
  if (v === null || v === undefined || v === '') return null
  if (dayjs.isDayjs(v)) return v.isValid() ? v : null
  if (v instanceof Date) {
    const d = dayjs(v)
    return d.isValid() ? d : null
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = XLSX.SSF.parse_date_code(v)
    if (d) return dayjs(new Date(d.y, d.m - 1, d.d))
  }
  const s = String(v).trim()
  if (!s) return null
  // dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy (also 2-digit year)
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/)
  if (m) {
    let y = Number(m[3])
    if (y < 100) y += 2000
    const d = dayjs(new Date(y, Number(m[2]) - 1, Number(m[1])))
    return d.isValid() ? d : null
  }
  // yyyy-mm-dd or yyyy/mm/dd
  const iso = s.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})/)
  if (iso) {
    const d = dayjs(new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])))
    return d.isValid() ? d : null
  }
  const d = dayjs(s)
  return d.isValid() ? d : null
}

const dateValueToText = (v) => {
  if (dayjs.isDayjs(v)) return v.format('DD/MM/YYYY')
  return String(v ?? '').trim()
}

const normalizeHeader = (v) => String(v ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd')
  .replace(/Đ/g, 'D')
  .replace(/[\s.]/g, '')
  .toUpperCase()

const normalizeRemark = (value) => {
  const raw = String(value ?? '').trim()
  if (!raw) return DEFAULT_REMARK
  const h = normalizeHeader(raw)
  const hit = REMARK_OPTIONS.find(o => normalizeHeader(o) === h)
  if (hit) return hit
  if (h.startsWith('VS')) return h.includes('PAP') ? 'VS PAP' : 'VS PAD'
  if (h.startsWith('SC')) return h.includes('PAP') ? 'SC PAP' : 'SC PAD'
  return DEFAULT_REMARK
}

const REMARK_SELECT_OPTIONS = REMARK_OPTIONS.map(v => ({ value: v, label: v }))

const exportRowValues = (r, cols) => (cols || EXPORT_COLUMNS_DRY).map(c => {
  const v = r[c.key] ?? ''
  if (c.key === 'remark') return normalizeRemark(v)
  if (['nBg', 'nApr', 'nSc', 'nComplete', 'nVs', 'nPti'].includes(c.key)) return formatDateValue(v)
  return v
})

const isContHeader = (v) => {
  const h = normalizeHeader(v)
  if (!h) return false
  return h === 'CONT' || h === 'CONTNO' || h === 'CONTAINER' || h === 'CONTAINERNO' ||
    h === 'SOCONT' || h === 'SOCONTAINER' || h === 'CNTR' || h === 'CNTRNO' ||
    h === 'UNITNO' || h === 'CONTAINERID' ||
    (h.startsWith('CONTAINER') && h.length <= 20) ||
    (h.startsWith('CONT') && h.length <= 15)
}

const WHL_HEADER_NAMES = [
  'N-BG', 'NBG', 'NGAYBG', 'NGBG',
  'N-COMPLETE', 'NCOMPLETE', 'COMPLETE', 'NGAYCOMPLETE', 'NGAYHOANTAT',
  'N-SC', 'NSC', 'NGAYSC',
]

const isContainerNoValue = (v) => /^[A-Z]{4}\d{6,7}$/.test(String(v ?? '').trim().toUpperCase())

const detectContColByValues = (aoa, startIdx) => {
  const counts = new Map()
  const maxRows = Math.min(aoa.length, startIdx + 120)
  for (let r = startIdx; r < maxRows; r++) {
    const row = aoa[r]
    if (!Array.isArray(row)) continue
    for (let c = 0; c < row.length; c++) {
      if (isContainerNoValue(row[c])) counts.set(c, (counts.get(c) || 0) + 1)
    }
  }
  let bestCol = -1
  let bestCount = 0
  counts.forEach((count, col) => {
    if (count > bestCount) { bestCount = count; bestCol = col }
  })
  return bestCount >= 2 ? bestCol : -1
}

const parseRows = (aoa) => {
  let headerIdx = aoa.findIndex(r => r && r.some(c => isContHeader(c)))
  let contCol = -1
  let header = []

  if (headerIdx >= 0) {
    header = aoa[headerIdx].map(normalizeHeader)
    contCol = header.findIndex(h => isContHeader(h))
  } else {
    contCol = detectContColByValues(aoa, 0)
    if (contCol < 0) {
      const sample = aoa
        .flatMap(r => (Array.isArray(r) ? r : []))
        .map(v => String(v ?? '').trim())
        .filter(Boolean)
        .slice(0, 8)
        .join(' | ')
      throw new Error(`Không tìm thấy cột CONT trong file${sample ? `. Dữ liệu đọc được: ${sample}` : ''}`)
    }
    const firstDataIdx = aoa.findIndex(r => Array.isArray(r) && isContainerNoValue(r[contCol]))
    headerIdx = firstDataIdx > 0 ? firstDataIdx - 1 : 0
    header = Array.isArray(aoa[headerIdx]) ? aoa[headerIdx].map(normalizeHeader) : []
  }

  const startIdx = (() => {
    if (contCol < 0) return headerIdx + 1
    if (headerIdx >= 0 && aoa[headerIdx]?.some(c => isContHeader(c))) return headerIdx + 1
    const firstDataIdx = aoa.findIndex(r => Array.isArray(r) && isContainerNoValue(r[contCol]))
    return firstDataIdx >= 0 ? firstDataIdx : headerIdx + 1
  })()

  const pickCol = (names, prefix = false) => {
    for (const name of names) {
      const index = header.indexOf(name)
      if (index >= 0) return index
    }
    if (prefix) {
      for (let i = 0; i < header.length; i++) {
        if (names.some(name => header[i].startsWith(name))) return i
      }
    }
    return -1
  }

  const nAprCol = pickCol(['N-APR', 'NAPR', 'NGAYAPR'])
  const idx = {
    containerNo: contCol,
    nBg: pickCol(['N-BG', 'NBG', 'NGAYBG', 'NGBG', 'NGB', 'NGAYVAO', 'DATEIN'], true),
    nApr: nAprCol >= 0 ? nAprCol : (header[3] === '' ? 3 : -1),
    sztp: pickCol(['SZTP', 'SIZE', 'SZ', 'LOAI', 'ISO'], true),
    nComplete: pickCol(['N-COMPLETE', 'NCOMPLETE', 'COMPLETE', 'NGAYCOMPLETE', 'NGAYHOANTAT', 'HOANTAT'], true),
    nSc: pickCol(['N-SC', 'NSC', 'NGAYSC', 'NGAYSUACHUA'], true),
    nVs: pickCol(['N-VS', 'NVS', 'NGAYVS', 'NGAYVESINH'], true),
    nPti: pickCol(['N-PTI', 'NPTI', 'NGAYPTI'], true),
    nGuiHinh: pickCol(['N-GUIHINH', 'NGUIHINH', 'GUIHINH'], true),
    remark: pickCol(['REMARK', 'GHICHU', 'NOTE', 'TINHTRANG'], true),
    tienApr: pickCol(['TIEN-APR', 'TIENAPR', 'TIENAPPR'], true),
    tienHt: pickCol(['TIEN-HT', 'TIENHT'], true),
    chiTietSc: pickCol(['CHITIETSC', 'CHITIET', 'SCDETAIL', 'NOIDUNGSC'], true),
    chiTietBg: pickCol(['CHITIETBG', 'CHITIETBAOGIA', 'NOIDUNGBG'], true),
    chiTietApp: pickCol(['CHITIETAPP', 'CHITIETAP', 'NOIDUNGAPP'], true),
  }
  if (idx.containerNo < 0) throw new Error('Không tìm thấy cột CONT trong file')

  const get = (row, i) => (i >= 0 ? row[i] : '')
  const totalLabels = /^(TONG|TOTAL|CONG)$/

  return aoa.slice(startIdx)
    .filter(r => {
      if (!r) return false
      const value = String(get(r, idx.containerNo) ?? '').trim()
      if (!value) return false
      if (totalLabels.test(normalizeHeader(value))) return false
      return true
    })
    .map(r => ({
      containerNo: String(get(r, idx.containerNo) ?? '').trim().toUpperCase(),
      nBg: formatDateValue(get(r, idx.nBg)),
      nApr: formatDateValue(get(r, idx.nApr)),
      sztp: String(get(r, idx.sztp) ?? '').trim(),
      nComplete: formatDateValue(get(r, idx.nComplete)),
      nSc: formatDateValue(get(r, idx.nSc)),
      nVs: formatDateValue(get(r, idx.nVs)),
      nPti: formatDateValue(get(r, idx.nPti)),
      nGuiHinh: String(get(r, idx.nGuiHinh) ?? '').trim(),
      remark: String(get(r, idx.remark) ?? '').trim(),
      tienApr: normalizeMoneyText(get(r, idx.tienApr) ?? ''),
      tienHt: normalizeMoneyText(get(r, idx.tienHt) ?? ''),
      chiTietSc: String(get(r, idx.chiTietSc) ?? '').trim(),
      chiTietBg: String(get(r, idx.chiTietBg) ?? '').trim(),
      chiTietApp: String(get(r, idx.chiTietApp) ?? '').trim(),
    }))
}

const isEmptyDateValue = (v) => {
  const s = String(v ?? '').trim()
  if (!s) return true
  if (s === '-' || s === '--' || s === '0') return true
  return false
}

const renderNAprCell = (record) => {
  const aprRaw = record?.nApr
  const aprText = String(aprRaw ?? '').trim()
  if (!isEmptyDateValue(aprRaw)) return aprText
  const bg = toDayjsValue(record?.nBg)
  if (!bg) return <Tag color="default">Chờ Báo Giá</Tag>
  const days = Math.max(0, dayjs().startOf('day').diff(bg.startOf('day'), 'day'))
  return <Tag color={days < 3 ? 'green' : 'red'}>{days} ngày</Tag>
}

const tableColumns = (onEdit, onDelete, opts = {}) => {
  const kind = opts.kind === 'reefer' ? 'reefer' : 'dry'
  const commonStart = [
    { title: 'STT', key: 'stt', width: 55, fixed: 'left', render: (_, __, i) => i + 1 },
    { title: 'CONT', dataIndex: 'containerNo', key: 'containerNo', width: 165, fixed: 'left', ellipsis: true, onCell: () => ({ style: { whiteSpace: 'nowrap' } }) },
    { title: 'SZTP', dataIndex: 'sztp', key: 'sztp', width: 80, align: 'center' },
    { title: 'N - BG', dataIndex: 'nBg', key: 'nBg', width: 110, align: 'center' },
    { title: 'N - APR', dataIndex: 'nApr', key: 'nApr', width: 130, align: 'center', render: (v, record) => (opts.showAgeChip ? renderNAprCell(record) : v) },
  ]
  const actionCol = {
    title: 'Hành động', key: 'action', width: 90, fixed: 'right',
    render: (_, record) => (
      <Space size={0}>
        <Tooltip title="Sửa">
          <Button type="text" size="small" icon={<EditOutlined />} onClick={() => onEdit(record)} />
        </Tooltip>
        <Popconfirm title="Xóa dòng này?" onConfirm={() => onDelete(record._id)} okText="Xóa" cancelText="Hủy">
          <Tooltip title="Xóa">
            <Button type="text" danger size="small" icon={<DeleteOutlined />} />
          </Tooltip>
        </Popconfirm>
      </Space>
    ),
  }

  if (kind === 'reefer') {
    return [
      ...commonStart,
      { title: 'N - SC', dataIndex: 'nSc', key: 'nSc', width: 110, align: 'center' },
      { title: 'N - VS', dataIndex: 'nVs', key: 'nVs', width: 110, align: 'center' },
      { title: 'N - PTI', dataIndex: 'nPti', key: 'nPti', width: 110, align: 'center' },
      { title: 'TIEN - APR', dataIndex: 'tienApr', key: 'tienApr', width: 120, align: 'right', render: v => normalizeMoneyText(v) || '-' },
      { title: 'TIEN - HT', dataIndex: 'tienHt', key: 'tienHt', width: 120, align: 'right', render: v => normalizeMoneyText(v) || '-' },
      { title: 'N - GỬI HÌNH', dataIndex: 'nGuiHinh', key: 'nGuiHinh', width: 115, align: 'center', render: v => v || '-' },
      { title: 'CHI TIẾT APP', dataIndex: 'chiTietApp', key: 'chiTietApp', width: 420, render: renderChiTietSc },
      { title: 'CHI TIẾT BG', dataIndex: 'chiTietBg', key: 'chiTietBg', width: 320, ellipsis: true, render: v => v || '-' },
      actionCol,
    ]
  }

  return [
    ...commonStart,
    { title: 'N - COMPLETE', dataIndex: 'nComplete', key: 'nComplete', width: 130, align: 'center' },
    { title: 'N - SC', dataIndex: 'nSc', key: 'nSc', width: 115, align: 'center' },
    { title: 'LOẠI', dataIndex: 'remark', key: 'remark', width: 110, ellipsis: true, render: v => (v ? normalizeRemark(v) : '-') },
    { title: 'TIEN - APR', dataIndex: 'tienApr', key: 'tienApr', width: 120, align: 'right', render: v => normalizeMoneyText(v) || '-' },
    { title: 'TIEN - HT', dataIndex: 'tienHt', key: 'tienHt', width: 120, align: 'right', render: v => normalizeMoneyText(v) || '-' },
    { title: 'CHI TIẾT SC', dataIndex: 'chiTietSc', key: 'chiTietSc', width: 560, render: renderChiTietSc },
    { title: 'CHI TIẾT BG', dataIndex: 'chiTietBg', key: 'chiTietBg', width: 320, ellipsis: true, render: v => v || '-' },
    actionCol,
  ]
}

function SanLuongHT() {
  const [items, setItems] = useState([])
  const [tabs, setTabs] = useState([])
  const [activeTabId, setActiveTabId] = useState(() => localStorage.getItem('sanluonght.activeTab') || '')
  const [tabModalOpen, setTabModalOpen] = useState(false)
  const [tabSaving, setTabSaving] = useState(false)
  const [tabStep, setTabStep] = useState(0)
  const [tabPreviewKind, setTabPreviewKind] = useState('dry')
  const [editingTab, setEditingTab] = useState(null)
  const [sitOpen, setSitOpen] = useState(false)
  const [sitRows, setSitRows] = useState([])
  const [sitFileName, setSitFileName] = useState('')
  const [sitUploading, setSitUploading] = useState(false)
  const [sitSearch, setSitSearch] = useState('')
  const [sitPane, setSitPane] = useState('create')
  const [sitHistory, setSitHistory] = useState([])
  const [sitHistoryLoading, setSitHistoryLoading] = useState(false)
  const [sitViewOpen, setSitViewOpen] = useState(false)
  const [sitViewHistory, setSitViewHistory] = useState(null)
  const [sitEditOpen, setSitEditOpen] = useState(false)
  const [sitEditingHistory, setSitEditingHistory] = useState(null)
  const [sitEditingRows, setSitEditingRows] = useState([])
  const [sitHistorySaving, setSitHistorySaving] = useState(false)
  const [search, setSearch] = useState('')
  const [completeRange, setCompleteRange] = useState(null)
  const [remarkFilter, setRemarkFilter] = useState([])
  const [fileNames, setFileNames] = useState({})
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [selectedRowKeys, setSelectedRowKeys] = useState([])
  const [activeView, setActiveView] = useState('all')
  const [bulkAction, setBulkAction] = useState(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [tienBulkOpen, setTienBulkOpen] = useState(false)
  const [tienBulkValue, setTienBulkValue] = useState('')
  const [tienBulkSaving, setTienBulkSaving] = useState(false)
  const [bulkInfo, setBulkInfo] = useState({})
  const [bulkSwitches, setBulkSwitches] = useState({})
  const [estOpen, setEstOpen] = useState(false)
  const [estSearch, setEstSearch] = useState('')
  const [estRows, setEstRows] = useState([])
  const [estSelected, setEstSelected] = useState([])
  const [estSaving, setEstSaving] = useState(false)
  const [estUploading, setEstUploading] = useState(false)
  const [estFileName, setEstFileName] = useState('')
  const [estItContainer, setEstItContainer] = useState(null)
  const [estItChecks, setEstItChecks] = useState({})
  const [estMoneyTarget, setEstMoneyTarget] = useState('tienApr') // tienApr | tienHt
  const [estDetailTarget, setEstDetailTarget] = useState('chiTietBg') // chiTietBg | chiTietSc
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewRows, setPreviewRows] = useState([])
  const [previewSelectedKeys, setPreviewSelectedKeys] = useState([])
  const [previewSearch, setPreviewSearch] = useState('')
  const [previewBulkRemark, setPreviewBulkRemark] = useState('')
  const [previewFileName, setPreviewFileName] = useState('')
  const [previewSaving, setPreviewSaving] = useState(false)
  const [previewItKey, setPreviewItKey] = useState(null)
  const [previewItField, setPreviewItField] = useState('chiTietSc')
  const [previewItChecks, setPreviewItChecks] = useState({})
  const [previewItVeSinh, setPreviewItVeSinh] = useState(false)
  const [previewBulkNApr, setPreviewBulkNApr] = useState(null)
  const [previewMoneyTarget, setPreviewMoneyTarget] = useState('tienApr') // tienApr | tienHt | none
  const [previewDetailTarget, setPreviewDetailTarget] = useState('chiTietBg') // chiTietBg | chiTietSc | none
  const [importMode, setImportMode] = useState('bg') // bg | apr
  const [form] = Form.useForm()
  const [bulkForm] = Form.useForm()
  const [tabForm] = Form.useForm()
  const [sitHistoryForm] = Form.useForm()
  const [editItOpen, setEditItOpen] = useState(false)
  const [editItItems, setEditItItems] = useState([])
  const [editItChecks, setEditItChecks] = useState({})
  const [editItVeSinh, setEditItVeSinh] = useState(false)

  const filteredSitRows = useMemo(() => {
    const keyword = sitSearch.trim().toUpperCase()
    if (!keyword) return sitRows
    return sitRows.filter(r => (
      String(r.container || '').toUpperCase().includes(keyword) ||
      String(r.estimateNo || '').toUpperCase().includes(keyword)
    ))
  }, [sitRows, sitSearch])

  const activeTab = useMemo(
    () => tabs.find(t => String(t._id) === String(activeTabId)) || tabs[0] || null,
    [tabs, activeTabId]
  )

  const activeKind = activeTab?.kind === 'reefer' ? 'reefer' : 'dry'
  const activeExportColumns = useMemo(() => getExportColumns(activeKind), [activeKind])
  const activeBulkDateFields = useMemo(() => getBulkDateFields(activeKind), [activeKind])

  const tabItems = useMemo(
    () => items.filter(i => String(i.tabId || '') === String(activeTab?._id || '')),
    [items, activeTab]
  )

  const tabCounts = useMemo(() => {
    const counts = {}
    items.forEach(i => {
      const key = String(i.tabId || '')
      counts[key] = (counts[key] || 0) + 1
    })
    return counts
  }, [items])

  const selectTab = (key) => {
    setActiveTabId(key)
    try { localStorage.setItem('sanluonght.activeTab', key) } catch { /* ignore */ }
    setSelectedRowKeys([])
    setActiveView('all')
  }

  const fetchTabs = () => api.get('/sanluong-ht/tabs')
    .then(res => {
      const list = Array.isArray(res.data) ? res.data : []
      if (!list.length) {
        setTabs([{ _id: '', name: 'SL KHÔ', kind: 'dry', order: 0, isDefault: true }])
        setActiveTabId(prev => prev || '')
        return
      }
      setTabs(list)
      setActiveTabId(prev => (
        prev && list.some(t => String(t._id) === String(prev))
          ? prev
          : (list[0] ? String(list[0]._id) : '')
      ))
    })
    .catch(e => {
      // Tương thích khi server chưa khởi động lại (chưa có API /tabs)
      setTabs(prev => prev.length ? prev : [{ _id: '', name: 'SL KHÔ', kind: 'dry', order: 0, isDefault: true }])
      setActiveTabId(prev => prev || '')
      const status = e?.response?.status
      if (status === 404) {
        message.warning('Server chưa có API tab mới. Vui lòng khởi động lại server để dùng đầy đủ tính năng tab.')
      } else {
        message.error(e.response?.data?.message || 'Lỗi tải danh sách tab')
      }
    })

  const fetchItems = () => {
    queueMicrotask(() => setLoading(true))
    return api.get('/sanluong-ht')
      .then(res => setItems(res.data || []))
      .catch(e => message.error(e.response?.data?.message || 'Lỗi tải dữ liệu'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchTabs(); fetchItems() }, [])

  const handleUpload = async (file) => {
    setUploading(true)
    const mode = importMode === 'apr'
      ? { money: 'tienHt', detail: 'chiTietSc' }
      : { money: 'tienApr', detail: 'chiTietBg' }
    setPreviewMoneyTarget(mode.money)
    setPreviewDetailTarget(mode.detail)
    try {
      const buffer = await file.arrayBuffer()
      const wb = XLSX.read(buffer, { type: 'array' })
      const isEstFile = wb.SheetNames.some(name => {
        const ws = wb.Sheets[name]
        if (!ws) return false
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
        return aoa.some(r => {
          if (!Array.isArray(r)) return false
          const header = r.map(normalizeHeader)
          const hasContainer = header.includes('CONTAINER') || header.includes('CONTAINERNO')
          const estMarkers = ['COMCODE', 'COMPONENTSDETAILS', 'COMPLOCDETAILS', 'REPAIRMODE', 'HOUR', 'MANHOUR']
            .filter(k => header.includes(k)).length
          // EST cần CONTAINER + ít nhất 2 dấu hiệu EST (tránh nhận nhầm file TONG WHL)
          return hasContainer && estMarkers >= 2
        })
      })

      const parseWhlRows = () => {
        const candidates = []
        const sheetErrors = []
        for (const name of wb.SheetNames) {
          const ws = wb.Sheets[name]
          if (!ws) continue
          const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
          try {
            const parsed = parseRows(aoa)
            if (!parsed.length) {
              sheetErrors.push(`${name}: không có dòng dữ liệu`)
              continue
            }
            const headerIdx = aoa.findIndex(r => r && r.some(c => isContHeader(c)))
            const header = headerIdx >= 0 ? aoa[headerIdx].map(normalizeHeader) : []
            const score = header.filter(h => WHL_HEADER_NAMES.includes(h)).length
            candidates.push({ name, parsed, score })
          } catch (err) {
            sheetErrors.push(`${name}: ${err.message}`)
          }
        }
        if (!candidates.length) {
          throw new Error(`Không đọc được dữ liệu CONT. ${sheetErrors.join('; ') || 'File không có sheet dữ liệu'}`)
        }
        candidates.sort((a, b) => (b.score - a.score) || (b.parsed.length - a.parsed.length))
        const bestScore = candidates[0].score
        const chosenSheets = bestScore > 0
          ? candidates.filter(c => c.score === bestScore)
          : [candidates[0]]
        const rowMap = new Map()
        for (const sheet of chosenSheets) {
          for (const row of sheet.parsed) {
            const key = row.containerNo
            const prev = rowMap.get(key)
            if (!prev) {
              rowMap.set(key, row)
              continue
            }
            const merged = { ...prev }
            for (const [field, value] of Object.entries(row)) {
              if (field === 'containerNo') continue
              if (String(value ?? '').trim()) merged[field] = value
            }
            rowMap.set(key, merged)
          }
        }
        return [...rowMap.values()]
      }

      let rows = []
      if (isEstFile) {
        try {
          const { converted, subtotals } = await convertEstFile(file, loadEstSettings())
          rows = aggregateEstResults(converted, subtotals)
            .map(r => {
              const detail = estRowLineText(r)
              const money = normalizeMoneyText(r.subTotal ?? '')
              return ({
                containerNo: String(r.container || '').trim().toUpperCase(),
                nBg: formatDateValue(r.dateInYard),
                nApr: '',
                sztp: String(r.size ?? '').trim(),
                nComplete: '',
                nSc: '',
                remark: DEFAULT_REMARK,
                subTotal: money,
                estDetail: detail,
                tienApr: mode.money === 'tienApr' ? money : '',
                tienHt: mode.money === 'tienHt' ? money : '',
                chiTietSc: mode.detail === 'chiTietSc' ? detail : '',
                chiTietBg: mode.detail === 'chiTietBg' ? detail : '',
                subs: r.subs || [],
                itChecks: {},
              })
            })
            .filter(r => r.containerNo)
        } catch (estErr) {
          // Nếu nhận nhầm file EST, thử đọc theo format TONG WHL
          try {
            rows = parseWhlRows()
          } catch {
            throw estErr
          }
        }
      } else {
        rows = parseWhlRows()
      }
      if (!rows.length) throw new Error('File không có dòng dữ liệu nào')
      const estMap = new Map(estRows.map(r => [r.container, r]))
      const existingMap = new Map(tabItems.map(i => [String(i.containerNo || '').toUpperCase(), i]))
      const stamp = Date.now()
      const previewData = rows.map((r, index) => {
        const estRow = estMap.get(r.containerNo)
        const subs = r.subs?.length ? r.subs : (estRow?.subs || [])
        const itChecks = r.itChecks || estRow?.itChecks || {}
        const line = estRowLineText({ subs, itChecks })
        const existing = existingMap.get(r.containerNo) || {}
        const estDetail = r.estDetail || line || r.chiTietBg || estRowLineText(estRow || {})
        const subTotal = normalizeMoneyText(r.subTotal || r.tienApr || estRow?.subTotal || '')
        return {
          ...r,
          _key: `${stamp}-${index}`,
          updateExisting: true,
          nBg: r.nBg || existing.nBg || '',
          nApr: r.nApr || existing.nApr || '',
          sztp: r.sztp || existing.sztp || '',
          nComplete: r.nComplete || existing.nComplete || '',
          nSc: r.nSc || existing.nSc || '',
          remark: normalizeRemark(r.remark || existing.remark),
          subTotal,
          estDetail,
          tienApr: mode.money === 'tienApr' ? (r.tienApr || subTotal) : (existing.tienApr || ''),
          tienHt: mode.money === 'tienHt' ? (r.tienHt || subTotal) : (existing.tienHt || ''),
          chiTietSc: mode.detail === 'chiTietSc' ? (r.chiTietSc || estDetail) : (existing.chiTietSc || ''),
          chiTietBg: mode.detail === 'chiTietBg' ? (r.chiTietBg || estDetail) : (existing.chiTietBg || ''),
          subs,
          itChecks,
        }
      })
      setPreviewRows(previewData)
      setPreviewSelectedKeys(previewData.map(r => r._key))
      setPreviewSearch('')
      setPreviewFileName(file.name)
      setPreviewBulkNApr(dayjs())
      setPreviewOpen(true)
      message.success(`Đã đọc ${previewData.length} container. Kiểm tra bảng xem trước rồi bấm Lưu.`)
    } catch (err) {
      message.error(err.response?.data?.message || err.message || 'Lỗi đọc file Excel')
    } finally {
      setUploading(false)
    }
    return false
  }

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase()
    const [from, to] = completeRange || []
    return tabItems.filter(i => {
      if (from && to) {
        const d = toDayjsValue(i.nComplete)
        if (!d || d.isBefore(from, 'day') || d.isAfter(to, 'day')) return false
      }
      if (remarkFilter.length && !remarkFilter.includes(normalizeRemark(i.remark))) return false
      if (!q) return true
      return String(i.containerNo || '').toUpperCase().includes(q) ||
        String(i.remark || '').toUpperCase().includes(q) ||
        String(i.chiTietSc || '').toUpperCase().includes(q)
    })
  }, [tabItems, search, completeRange, remarkFilter])

  const remarkOptions = useMemo(() => {
    const set = new Set(REMARK_OPTIONS)
    tabItems.forEach(i => {
      const r = normalizeRemark(i.remark)
      if (r) set.add(r)
    })
    return [...set].sort().map(v => ({ value: v, label: v }))
  }, [tabItems])

  const incompleteItems = useMemo(
    () => tabItems.filter(i => !String(i.nComplete || '').trim() && !String(i.nSc || '').trim()),
    [tabItems]
  )

  const filteredIncomplete = useMemo(
    () => filtered.filter(i => !String(i.nComplete || '').trim() && !String(i.nSc || '').trim()),
    [filtered]
  )

  const visibleItems = activeView === 'incomplete' ? filteredIncomplete : filtered

  const allVisibleSelected = useMemo(
    () => visibleItems.length > 0 && visibleItems.every(i => selectedRowKeys.includes(i._id)),
    [visibleItems, selectedRowKeys]
  )

  const selectedItems = useMemo(
    () => tabItems.filter(i => selectedRowKeys.includes(i._id)),
    [tabItems, selectedRowKeys]
  )

  const existingConts = useMemo(
    () => new Set(tabItems.map(i => String(i.containerNo || '').toUpperCase())),
    [tabItems]
  )

  const contIsExisting = (value) => existingConts.has(String(value || '').trim().toUpperCase())

  const previewFiltered = useMemo(() => {
    const q = previewSearch.trim().toUpperCase()
    if (!q) return previewRows
    return previewRows.filter(r =>
      String(r.containerNo || '').toUpperCase().includes(q) ||
      String(r.remark || '').toUpperCase().includes(q) ||
      String(r.chiTietSc || '').toUpperCase().includes(q)
    )
  }, [previewRows, previewSearch])

  const previewStats = useMemo(() => {
    let existing = 0
    let fresh = 0
    let selected = 0
    let saveCount = 0
    const selectedSet = new Set(previewSelectedKeys)
    for (const row of previewRows) {
      const isExisting = existingConts.has(String(row.containerNo || '').toUpperCase())
      if (isExisting) existing++
      else fresh++
      if (selectedSet.has(row._key)) {
        selected++
        if (!isExisting || row.updateExisting !== false) saveCount++
      }
    }
    return { total: previewRows.length, existing, fresh, selected, saveCount }
  }, [previewRows, previewSelectedKeys, existingConts])

  const updatePreviewRow = (key, patch) => {
    setPreviewRows(prev => prev.map(row => (row._key === key ? { ...row, ...patch } : row)))
  }

  const removePreviewRow = (key) => {
    setPreviewRows(prev => prev.filter(row => row._key !== key))
    setPreviewSelectedKeys(prev => prev.filter(item => item !== key))
  }

  const closePreview = () => {
    setPreviewOpen(false)
    setPreviewRows([])
    setPreviewSelectedKeys([])
    setPreviewSearch('')
    setPreviewFileName('')
    setPreviewItKey(null)
    setPreviewBulkNApr(null)
  }

  const previewItRow = previewRows.find(r => r._key === previewItKey)
  const previewItSubs = previewItRow?.subs?.length ? previewItRow.subs : []

  const openPreviewIt = (row, field = 'chiTietSc') => {
    if (!row?.subs?.length) return
    setPreviewItKey(row._key)
    setPreviewItField(field)
    setPreviewItChecks(row.itChecks || {})
    const currentText = field === 'chiTietBg' ? row.chiTietBg : row.chiTietSc
    setPreviewItVeSinh(String(currentText || '').trim().toUpperCase().startsWith('VS SÀN (BXXX)'))
  }

  const applyPreviewIt = () => {
    if (previewItRow?.subs?.length) {
      const baseLine = estRowLineText({ subs: previewItRow.subs, itChecks: previewItChecks })
      const field = previewItField === 'chiTietBg' ? 'chiTietBg' : 'chiTietSc'
      const line = field === 'chiTietSc' ? withVeSinhPrefix(baseLine, previewItVeSinh) : baseLine
      updatePreviewRow(previewItKey, {
        itChecks: previewItChecks,
        [field]: line,
        ...(field === 'chiTietSc' ? { estDetail: baseLine } : {}),
      })
    }
    setPreviewItKey(null)
  }

  const openEditItFromBg = () => {
    const bg = form.getFieldValue('chiTietBg')
    const items = parseChiTietBgItems(bg)
    if (!items.length) {
      message.warning('CHI TIẾT BG chưa có dữ liệu để tách IT')
      return
    }
    const scRaw = String(form.getFieldValue('chiTietSc') || '').trim()
    const sc = scRaw.toUpperCase()
    const checks = {}
    items.forEach((it, i) => {
      if (sc) {
        checks[i] = sc.includes(String(it.line || '').trim().toUpperCase())
      } else {
        checks[i] = it.checked !== false
      }
    })
    setEditItItems(items)
    setEditItChecks(checks)
    setEditItVeSinh(sc.startsWith('VS SÀN (BXXX)'))
    setEditItOpen(true)
  }

  const applyEditIt = async () => {
    const text = withVeSinhPrefix(buildChiTietTextFromItems(editItItems, editItChecks), editItVeSinh)
    form.setFieldsValue({ chiTietSc: text })
    setEditItOpen(false)
    // persist immediately so "Cập nhật CHI TIẾT SC" actually saves to the container
    await handleSave()
  }

  const savePreviewImport = async () => {
    if (!previewRows.length) return
    const selectedSet = new Set(previewSelectedKeys)
    const rowsToSave = previewRows
      .filter(row => selectedSet.has(row._key))
      .filter(row => !existingConts.has(String(row.containerNo || '').toUpperCase()) || row.updateExisting !== false)
    if (!rowsToSave.length) {
      message.warning('Không có dòng nào cần lưu')
      return
    }
    setPreviewSaving(true)
    try {
      const res = await api.post('/sanluong-ht/import', {
        items: rowsToSave.map(row => ({
          tabId: String(activeTab?._id || ''),
          kind: activeKind,
          containerNo: row.containerNo,
          nBg: row.nBg,
          nApr: row.nApr,
          sztp: row.sztp,
          nComplete: row.nComplete,
          nSc: row.nSc,
          remark: normalizeRemark(row.remark),
          tienApr: row.tienApr || '',
          tienHt: row.tienHt || '',
          chiTietSc: row.chiTietSc,
          chiTietBg: row.chiTietBg || '',
        })),
      })
      setItems(res.data.items || [])
      setSelectedRowKeys([])
      setFileNames(prev => ({ ...prev, [String(activeTab?._id || '')]: previewFileName }))
      message.success(`Đã lưu ${res.data.imported} container từ ${previewFileName}`)
      closePreview()
    } catch (e) {
      message.error(e.response?.data?.message || e.message || 'Lỗi lưu dữ liệu')
    } finally {
      setPreviewSaving(false)
    }
  }

  const renderPreviewDateInput = (field, placeholder = 'DD/MM/YYYY') => (
    (v, row) => (
      <Input
        size="small"
        value={v}
        placeholder={placeholder}
        style={{ textAlign: 'center' }}
        onChange={e => updatePreviewRow(row._key, { [field]: e.target.value })}
      />
    )
  )

  const renderPreviewDetailInput = (field, fieldLabel) => (
    (v, row) => (
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <Input
          size="small"
          value={v}
          placeholder={`Nhập ${fieldLabel}`}
          onChange={e => updatePreviewRow(row._key, { [field]: e.target.value })}
          style={{ flex: 1, minWidth: 0 }}
        />
        {row.subs?.length ? (
          <Tooltip title={`Chọn IT (${row.subs.length} dòng IT trong EST)`}>
            <Button
              size="small"
              icon={<TranslationOutlined />}
              onClick={() => openPreviewIt(row, field)}
              style={{ flexShrink: 0, paddingInline: 6 }}
            >
              {`IT (${row.subs.length})`}
            </Button>
          </Tooltip>
        ) : null}
      </div>
    )
  )

  const previewColumns = [
    {
      title: 'CONT', dataIndex: 'containerNo', key: 'containerNo', width: 152, fixed: 'left',
      onCell: (row) => (contIsExisting(row.containerNo) ? { style: { background: '#fff1f0' } } : {}),
      render: (v, row) => {
        const dup = contIsExisting(v)
        return (
          <Input
            size="small"
            value={v}
            status={dup ? 'error' : undefined}
            style={dup ? { background: '#fff1f0', color: '#cf1322', fontWeight: 600 } : { fontWeight: 500 }}
            onChange={e => updatePreviewRow(row._key, { containerNo: e.target.value.toUpperCase() })}
          />
        )
      },
    },
    { title: 'N - BG', dataIndex: 'nBg', key: 'nBg', width: 120, render: renderPreviewDateInput('nBg') },
    { title: 'N - APR', dataIndex: 'nApr', key: 'nApr', width: 120, render: renderPreviewDateInput('nApr') },
    {
      title: 'SZTP', dataIndex: 'sztp', key: 'sztp', width: 82, align: 'center',
      render: (v, row) => (
        <Input size="small" value={v} style={{ textAlign: 'center' }} onChange={e => updatePreviewRow(row._key, { sztp: e.target.value })} />
      ),
    },
    { title: 'N - COMPLETE', dataIndex: 'nComplete', key: 'nComplete', width: 130, render: renderPreviewDateInput('nComplete') },
    { title: 'N - SC', dataIndex: 'nSc', key: 'nSc', width: 120, render: renderPreviewDateInput('nSc') },
    {
      title: 'LOẠI', dataIndex: 'remark', key: 'remark', width: 130,
      render: (v, row) => (
        <Select
          size="small"
          value={normalizeRemark(v)}
          options={REMARK_SELECT_OPTIONS}
          onChange={val => updatePreviewRow(row._key, { remark: val })}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'TIEN - APR', dataIndex: 'tienApr', key: 'tienApr', width: 125, align: 'right',
      render: (v, row) => (
        <Input size="small" value={v} style={{ textAlign: 'right' }} onChange={e => updatePreviewRow(row._key, { tienApr: e.target.value })} />
      ),
    },
    {
      title: 'TIEN - HT', dataIndex: 'tienHt', key: 'tienHt', width: 125, align: 'right',
      render: (v, row) => (
        <Input size="small" value={v} style={{ textAlign: 'right' }} onChange={e => updatePreviewRow(row._key, { tienHt: e.target.value })} />
      ),
    },
    { title: 'CHI TIẾT SC', dataIndex: 'chiTietSc', key: 'chiTietSc', width: 410, render: renderPreviewDetailInput('chiTietSc', 'CHI TIẾT SC') },
    { title: 'CHI TIẾT BG', dataIndex: 'chiTietBg', key: 'chiTietBg', width: 410, render: renderPreviewDetailInput('chiTietBg', 'CHI TIẾT BG') },
    {
      title: 'TRẠNG THÁI', key: 'status', width: 135, align: 'center', fixed: 'right',
      render: (_, row) => (existingConts.has(String(row.containerNo || '').toUpperCase())
        ? (
          <Space size={6}>
            <Switch
              size="small"
              checked={row.updateExisting !== false}
              onChange={checked => updatePreviewRow(row._key, { updateExisting: checked })}
            />
            <span style={{ fontSize: 12, color: row.updateExisting !== false ? '#1677ff' : '#8c8c8c' }}>
              {row.updateExisting !== false ? 'Cập nhật' : 'Bỏ qua'}
            </span>
          </Space>
        )
        : <Tag color="green" style={{ marginInlineEnd: 0 }}>Mới</Tag>),
    },
    {
      title: '', key: 'action', width: 46, align: 'center', fixed: 'right',
      render: (_, row) => (
        <Tooltip title="Xóa khỏi xem trước">
          <Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => removePreviewRow(row._key)} />
        </Tooltip>
      ),
    },
  ]

  const estFiltered = useMemo(() => {
    const q = estSearch.trim().toUpperCase()
    if (!q) return estRows
    return estRows.filter(r =>
      String(r.container || '').includes(q) ||
      String(r.line || '').toUpperCase().includes(q)
    )
  }, [estRows, estSearch])

  const updateEstRow = (container, patch) => {
    setEstRows(prev => prev.map(r => (r.container === container ? { ...r, ...patch } : r)))
  }

  const estItRow = estRows.find(r => r.container === estItContainer)
  const estItSubs = estItRow?.subs?.length
    ? estItRow.subs
    : (estItRow ? [{ it: estItRow.it, line: estItRow.line }] : [])

  const openEstIt = (r) => {
    setEstItContainer(r.container)
    setEstItChecks(r.itChecks || {})
  }

  const applyEstIt = () => {
    if (estItContainer) updateEstRow(estItContainer, { itChecks: estItChecks })
    setEstItContainer(null)
  }

  const estColumns = [
    {
      title: 'CONT', dataIndex: 'container', key: 'container', width: 150, fixed: 'left',
      onCell: (r) => (contIsExisting(r.container) ? { style: { background: '#fff1f0' } } : {}),
      render: (v) => (contIsExisting(v)
        ? <span style={{ color: '#cf1322', fontWeight: 700 }}>{v}</span>
        : v),
    },
    { title: 'SIZE', dataIndex: 'size', key: 'size', width: 80, align: 'center' },
    {
      title: 'NGÀY VÀO', dataIndex: 'dateInYard', key: 'dateInYard', width: 150, align: 'center',
      render: (v, r) => (
        <DatePicker
          size="small"
          format="DD/MM/YYYY"
          value={toDayjsValue(v)}
          onChange={d => updateEstRow(r.container, { dateInYard: d ? d.format('DD/MM/YYYY') : '' })}
          style={{ width: '100%' }}
          allowClear
        />
      ),
    },
    {
      title: 'LOẠI', dataIndex: 'remark', key: 'remark', width: 130,
      render: (v, r) => (
        <Select
          size="small"
          value={v || DEFAULT_REMARK}
          options={REMARK_SELECT_OPTIONS}
          onChange={val => updateEstRow(r.container, { remark: val })}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'TIEN - APR (SUB TOTAL)', dataIndex: 'subTotal', key: 'subTotal', width: 140, align: 'right',
      render: (v) => v || '-',
    },
    {
      title: 'CHI TIẾT BG', dataIndex: 'line', key: 'line', width: 420,
      render: (_, r) => {
        const { kept, dropped } = estRowLines(r)
        return (
          <div style={{ cursor: 'pointer' }} title="Bấm để chọn IT" onClick={() => openEstIt(r)}>
            <span>{kept.join(' | ')}</span>
            {dropped.length > 0 && (
              <span style={{ color: 'red', fontWeight: 'bold' }}>
                {kept.length ? ' | ' : ''}KO APP:({dropped.join(' | ')})
              </span>
            )}
            <Tag color="blue" style={{ marginLeft: 4 }}>{(r.subs?.length || 1)} IT</Tag>
          </div>
        )
      },
    },
    {
      title: 'TT', key: 'status', width: 150, align: 'center',
      render: (_, r) => (existingConts.has(r.container)
        ? (
          <Space size={4}>
            <Switch
              size="small"
              checked={r.updateExisting !== false}
              onChange={checked => updateEstRow(r.container, { updateExisting: checked })}
            />
            <span style={{ fontSize: 12 }}>
              {r.updateExisting !== false ? 'Cập nhật' : 'Thêm mới'}
            </span>
          </Space>
        )
        : <Tag color="green">Mới</Tag>),
    },
  ]

  const openEstLookup = () => {
    setEstSearch('')
    setEstSelected([])
    setEstOpen(true)
  }

  const handleEstUpload = async (file) => {
    setEstUploading(true)
    try {
      const { converted, subtotals } = await convertEstFile(file, loadEstSettings())
      const rows = aggregateEstResults(converted, subtotals)
        .map(r => {
          const money = normalizeMoneyText(r.subTotal ?? '')
          const detail = estRowLineText(r)
          return {
            ...r,
            remark: DEFAULT_REMARK,
            updateExisting: true,
            tienApr: estMoneyTarget === 'tienApr' ? money : '',
            tienHt: estMoneyTarget === 'tienHt' ? money : '',
            chiTietBg: estDetailTarget === 'chiTietBg' ? detail : '',
            chiTietSc: estDetailTarget === 'chiTietSc' ? detail : '',
          }
        })
      setEstRows(rows)
      setEstSelected([])
      setEstSearch('')
      setEstFileName(file.name)
      message.success(`Đã chuyển đổi ${rows.length} container từ ${file.name}`)
    } catch (e) {
      message.error(e.message || 'Lỗi chuyển đổi file EST')
    } finally {
      setEstUploading(false)
    }
    return false
  }

  const handleAddFromEst = async () => {
    if (!estSelected.length) return
    const byCont = new Map(tabItems.map(i => [String(i.containerNo || '').toUpperCase(), i]))
    const updates = []
    const inserts = []
    estRows
      .filter(r => estSelected.includes(r.container))
      .forEach(r => {
        const existing = byCont.get(r.container)
        const nBg = formatDateValue(r.dateInYard)
        const money = normalizeMoneyText(r.subTotal ?? '')
        const detail = estRowLineText(r)
        const base = {
          tabId: String(activeTab?._id || ''),
          kind: activeKind,
          containerNo: r.container,
          nBg,
          sztp: String(r.size ?? '').trim(),
          remark: normalizeRemark(r.remark),
          tienApr: estMoneyTarget === 'tienApr' ? money : '',
          tienHt: estMoneyTarget === 'tienHt' ? money : '',
          chiTietSc: estDetailTarget === 'chiTietSc' ? detail : '',
          chiTietBg: estDetailTarget === 'chiTietBg' ? detail : '',
        }
        if (existing && r.updateExisting !== false) {
          updates.push({
            ...base,
            nBg: base.nBg || existing.nBg || '',
            sztp: base.sztp || existing.sztp || '',
            remark: normalizeRemark(base.remark || existing.remark),
            tienApr: estMoneyTarget === 'tienApr' ? (money || existing.tienApr || '') : (existing.tienApr || ''),
            tienHt: estMoneyTarget === 'tienHt' ? (money || existing.tienHt || '') : (existing.tienHt || ''),
            chiTietSc: estDetailTarget === 'chiTietSc' ? (detail || existing.chiTietSc || '') : (existing.chiTietSc || ''),
            chiTietBg: estDetailTarget === 'chiTietBg' ? (detail || existing.chiTietBg || '') : (existing.chiTietBg || ''),
            nApr: existing.nApr || '',
            nComplete: existing.nComplete || '',
            nSc: existing.nSc || '',
          })
        } else {
          inserts.push({
            ...base,
            nApr: '',
            nComplete: '',
            nSc: '',
          })
        }
      })
    setEstSaving(true)
    try {
      let allItems = items
      let updated = 0
      let inserted = 0
      if (updates.length) {
        const res = await api.post('/sanluong-ht/import', { items: updates })
        allItems = res.data.items || allItems
        updated = res.data.imported || 0
      }
      if (inserts.length) {
        const res = await api.post('/sanluong-ht/insert-many', { items: inserts })
        allItems = res.data.items || allItems
        inserted = res.data.inserted || 0
      }
      setItems(allItems)
      setSelectedRowKeys([])
      setEstOpen(false)
      setEstSelected([])
      setEstRows([])
      setEstSearch('')
      setEstFileName('')
      const parts = []
      if (updated) parts.push(`cập nhật ${updated}`)
      if (inserted) parts.push(`thêm mới ${inserted}`)
      message.success(`Đã ${parts.join(', ')} container từ kết quả EST`)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi thêm từ EST')
    } finally {
      setEstSaving(false)
    }
  }

  const openCreateTab = () => {
    setEditingTab(null)
    setTabStep(0)
    tabForm.resetFields()
    tabForm.setFieldsValue({ name: 'SL KHÔ', kind: 'dry', enableSitCang: false })
    setTabModalOpen(true)
  }

  const openRenameTab = (tab) => {
    if (!tab) return
    setEditingTab(tab)
    setTabStep(0)
    tabForm.setFieldsValue({
      name: tab.name,
      kind: tab.kind,
      enableSitCang: !!tab.enableSitCang,
    })
    setTabModalOpen(true)
  }

  const closeTabModal = () => {
    setTabModalOpen(false)
    setEditingTab(null)
    setTabStep(0)
    setTabPreviewKind('dry')
  }

  const goTabPreview = async () => {
    try {
      await tabForm.validateFields(['name'])
      setTabPreviewKind(tabForm.getFieldValue('kind') === 'reefer' ? 'reefer' : 'dry')
      setTabStep(1)
    } catch {
      /* antd đã hiển thị lỗi */
    }
  }

  const handleTabKindChange = (kind) => {
    const current = String(tabForm.getFieldValue('name') || '').trim()
    if (!current || current === 'SL KHÔ' || current === 'SL LẠNH') {
      tabForm.setFieldsValue({ name: kind === 'reefer' ? 'SL LẠNH' : 'SL KHÔ' })
    }
  }

  const handleSaveTab = async () => {
    try {
      const values = await tabForm.validateFields()
      setTabSaving(true)
      if (editingTab) {
        const res = await api.put(`/sanluong-ht/tabs/${editingTab._id}`, {
          name: values.name,
          enableSitCang: !!values.enableSitCang,
        })
        setTabs(prev => prev.map(t => (
          String(t._id) === String(editingTab._id) ? { ...t, ...res.data } : t
        )))
        message.success('Đã đổi tên tab')
      } else {
        const res = await api.post('/sanluong-ht/tabs', {
          name: values.name,
          kind: values.kind,
          enableSitCang: !!values.enableSitCang,
        })
        setTabs(prev => [...prev, res.data])
        selectTab(String(res.data._id))
        message.success('Đã tạo tab')
      }
      setTabModalOpen(false)
      setEditingTab(null)
      setTabStep(0)
    } catch (e) {
      if (e?.response) message.error(e.response.data?.message || 'Lỗi lưu tab')
    } finally {
      setTabSaving(false)
    }
  }

  const handleDeleteTab = (tab) => {
    if (!tab) return
    if (tab.isDefault) {
      message.warning('Tab SL KHÔ mặc định được giữ lại, không thể xóa')
      return
    }
    const count = tabCounts[String(tab._id)] || 0
    Modal.confirm({
      title: `Xóa tab "${tab.name}"?`,
      content: `Toàn bộ ${count} dòng dữ liệu trong tab này cũng sẽ bị xóa và không khôi phục được.`,
      okText: 'Xóa tab',
      cancelText: 'Hủy',
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          const res = await api.delete(`/sanluong-ht/tabs/${tab._id}`)
          const nextTabs = tabs.filter(t => String(t._id) !== String(tab._id))
          setTabs(nextTabs)
          setItems(prev => prev.filter(i => String(i.tabId || '') !== String(tab._id)))
          if (String(activeTab?._id) === String(tab._id)) {
            selectTab(nextTabs[0] ? String(nextTabs[0]._id) : '')
          }
          message.success(`Đã xóa tab (${res.data.removedItems} dòng)`)
        } catch (e) {
          message.error(e.response?.data?.message || 'Lỗi xóa tab')
        }
      },
    })
  }

  const handleTabEdit = (targetKey, action) => {
    if (action === 'add') {
      openCreateTab()
      return
    }
    if (action === 'remove') {
      handleDeleteTab(tabs.find(t => String(t._id) === String(targetKey)))
    }
  }

  const openAdd = () => {
    setEditing(null)
    form.resetFields()
    setModalOpen(true)
  }

  const openEdit = (record) => {
    setEditing(record)
    form.resetFields()
    form.setFieldsValue({
      ...record,
      nBg: toDayjsValue(record.nBg),
      nApr: toDayjsValue(record.nApr),
      nComplete: toDayjsValue(record.nComplete),
      nSc: toDayjsValue(record.nSc),
      nVs: toDayjsValue(record.nVs),
      nPti: toDayjsValue(record.nPti),
      remark: normalizeRemark(record.remark),
    })
    setModalOpen(true)
  }

  const handleSave = async () => {
    try {
      const values = await form.validateFields()
      const payload = {
        tabId: editing ? String(editing.tabId || activeTab?._id || '') : String(activeTab?._id || ''),
        kind: editing ? (editing.kind === 'reefer' ? 'reefer' : 'dry') : activeKind,
        containerNo: String(values.containerNo || '').trim().toUpperCase(),
        nBg: dateValueToText(values.nBg),
        nApr: dateValueToText(values.nApr),
        sztp: String(values.sztp || '').trim(),
        nComplete: dateValueToText(values.nComplete),
        nSc: dateValueToText(values.nSc),
        nVs: dateValueToText(values.nVs),
        nPti: dateValueToText(values.nPti),
        nGuiHinh: String(values.nGuiHinh ?? '').trim(),
        remark: normalizeRemark(values.remark),
        tienApr: normalizeMoneyText(values.tienApr),
        tienHt: normalizeMoneyText(values.tienHt),
        chiTietSc: String(values.chiTietSc || '').trim(),
        chiTietBg: String(values.chiTietBg || '').trim(),
        chiTietApp: String(values.chiTietApp || '').trim(),
      }
      setSaving(true)
      if (editing) {
        const res = await api.put(`/sanluong-ht/${editing._id}`, payload)
        setItems(prev => prev.map(i => (i._id === editing._id ? res.data : i)))
        message.success('Đã cập nhật container')
      } else {
        const res = await api.post('/sanluong-ht', payload)
        setItems(prev => [...prev, res.data])
        message.success('Đã thêm container')
      }
      setModalOpen(false)
      setEditing(null)
    } catch (e) {
      if (e.response) message.error(e.response.data?.message || 'Lỗi lưu dữ liệu')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.delete(`/sanluong-ht/${id}`)
      setItems(prev => prev.filter(i => i._id !== id))
      setSelectedRowKeys(prev => prev.filter(k => k !== id))
      message.success('Đã xóa')
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi xóa')
    }
  }

  const handleDeleteMany = async () => {
    if (!selectedRowKeys.length) return
    try {
      const res = await api.post('/sanluong-ht/delete-many', { ids: selectedRowKeys })
      const removed = new Set(selectedRowKeys)
      setItems(prev => prev.filter(i => !removed.has(i._id)))
      setSelectedRowKeys([])
      message.success(`Đã xóa ${res.data.deleted} dòng`)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi xóa')
    }
  }

  const openBulkDates = () => {
    const rows = tabItems.filter(i => selectedRowKeys.includes(i._id))
    const info = {}
    const switches = {}
    for (const f of activeBulkDateFields) {
      const vals = rows
        .map(r => String(formatDateValue(r[f.key]) || '').trim())
        .filter(Boolean)
      const unique = [...new Set(vals)]
      const hasData = unique.length > 0
      info[f.key] = {
        hasData,
        mixed: unique.length > 1,
        value: unique.length === 1 ? toDayjsValue(unique[0]) : null,
      }
      switches[f.key] = !hasData
    }
    setBulkInfo(info)
    setBulkSwitches(switches)
    bulkForm.resetFields()
    bulkForm.setFieldsValue(Object.fromEntries(
      activeBulkDateFields.map(f => [f.key, info[f.key].value])
    ))
    setBulkOpen(true)
  }

  const handleBulkDates = async () => {
    if (!selectedRowKeys.length) return
    const fields = activeBulkDateFields.filter(f => {
      const info = bulkInfo[f.key] || {}
      return !info.hasData || bulkSwitches[f.key]
    })
    if (!fields.length) {
      message.warning('Bật ít nhất một trường để cập nhật')
      return
    }
    try {
      const values = await bulkForm.validateFields()
      setBulkSaving(true)
      const payload = { ids: selectedRowKeys }
      fields.forEach(f => { payload[f.key] = dateValueToText(values[f.key]) })
      const res = await api.post('/sanluong-ht/update-many', payload)
      setItems(res.data.items || [])
      setSelectedRowKeys([])
      setBulkOpen(false)
      message.success(`Đã cập nhật ${res.data.updated} dòng`)
    } catch (e) {
      if (e.response) message.error(e.response.data?.message || 'Lỗi cập nhật')
    } finally {
      setBulkSaving(false)
    }
  }

  const openBulkTienApr = () => {
    setTienBulkValue('')
    setTienBulkOpen(true)
  }

  const handleBulkTienApr = async () => {
    if (!selectedRowKeys.length) return
    try {
      setTienBulkSaving(true)
      const res = await api.post('/sanluong-ht/update-many', {
        ids: selectedRowKeys,
        tienApr: tienBulkValue,
      })
      setItems(res.data.items || [])
      setSelectedRowKeys([])
      setTienBulkOpen(false)
      message.success(`Đã cập nhật TIEN - APR cho ${res.data.updated} dòng`)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi cập nhật TIEN - APR')
    } finally {
      setTienBulkSaving(false)
    }
  }

  const handleSelectAllVisible = () => {
    setSelectedRowKeys(visibleItems.map(i => i._id))
  }

  const copySelected = async () => {
    if (!selectedItems.length) return
    const cols = activeExportColumns
    const header = ['STT', ...cols.map(c => c.title)]
    const rows = selectedItems.map((r, i) => [i + 1, ...exportRowValues(r, cols)])
    try {
      await copyTable(rows, header)
      message.success(`Đã copy ${selectedItems.length} dòng`)
    } catch {
      message.error('Lỗi copy')
    }
  }
  const copyBaoGiaSelected = async () => {
    if (!selectedItems.length) return
    const header = ['STT', 'CONTAINER', 'SIZE CONT', 'TOTAL', 'EOR DATE']
    const rows = selectedItems.map((r, i) => [
      i + 1,
      r.containerNo || '',
      r.sztp || '',
      r.tienApr || '',
      r.nBg || '',
    ])
    try {
      await copyTable(rows, header)
      message.success(`Đã copy mẫu báo giá ${selectedItems.length} dòng`)
    } catch {
      message.error('Lỗi copy mẫu báo giá')
    }
  }

  const copyHtScSelected = async () => {
    if (!selectedItems.length) return
    const header = ['STT', 'NGÀY SC', 'CONT', 'GRADE', 'SIZE', 'LINE', 'STATUS', 'REMARK', 'Final amount']
    const rows = selectedItems.map((r, i) => [
      i + 1,
      r.nSc || '',
      r.containerNo || '',
      '',
      r.sztp || '',
      '',
      '',
      'REPAIR COMPLETE',
      r.tienHt || '',
    ])
    try {
      await copyTable(rows, header)
      message.success(`Đã copy HT-SC ${selectedItems.length} dòng`)
    } catch {
      message.error('Lỗi copy HT-SC')
    }
  }

// EOR SIT port format (reference: EOR 10102026.xls)
const SIT_EOR_PREFIX = 'RP741'

const SIT_EOR_HEADERS = [
  'ESTIMATE  NO.', 'CONTAINER NO.', 'CONTAINER TYPE', 'REPAIR COMPANY CODE', 'AGENT CODE',
  'CTN STATUS', 'ONHIRE FLAG', 'DPP', 'DPP CURRENCY', 'LABOUR RATE', 'CURRENCY', 'ESTIMATE_DATE',
  'REMARK', 'Component Code', 'LOCATION CODE', 'DAMAGE CODE', 'REPAIR CODE', 'MATERIAL CODE',
  'SPARE PARTS NO.', 'LENGTH(CM)', 'WIDTH(CM)', 'QUANTITY', 'HOUR', 'LAHOUR', 'MATERIAL RATE',
  'MATERIAL', 'LIABLE PART',
]

const sitEorDate = (value) => {
  if (value && typeof value === 'object' && value instanceof Date) return dayjs(value).format('YYMMDD')
  const raw = String(value ?? '').trim()
  const m = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/)
  if (m) {
    let year = Number(m[3])
    if (year < 100) year += 2000
    return dayjs().year(year).month(Number(m[2]) - 1).date(Number(m[1])).format('YYMMDD')
  }
  const d = dayjs(raw)
  return d.isValid() ? d.format('YYMMDD') : ''
}

const sitEorFullDate = (value) => {
  const short = sitEorDate(value)
  return short ? `20${short}` : ''
}

const parseSitEorFile = (wb) => {
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName]
    if (!ws) continue
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true })
    const headerIdx = aoa.findIndex(r => {
      const h = r.map(normalizeHeader)
      return h.includes('CONTAINER') && h.includes('COMCODE') && h.includes('COMPONENTSDETAILS')
    })
    if (headerIdx < 0) continue
    const header = aoa[headerIdx].map(normalizeHeader)
    const col = (name) => header.indexOf(name)
    const idx = {
      seq: col('SEQ'), date: header.findIndex(h => h.startsWith('DATEOFEST')),
      container: col('CONTAINER'), size: col('SIZE'),
      it: col('IT'), com: col('COMCODE'), detail: col('COMPONENTSDETAILS'),
      loc: col('LOC'), damage: header.findIndex(h => h.startsWith('DMCODE')),
      repair: header.findIndex(h => h.startsWith('RPCODE')),
      length: col('LTH'), width: col('WDT'), qty: col('QTY'),
      hour: col('HOURS'), labor: header.findIndex(h => h.startsWith('LABORCOST')),
      material: header.findIndex(h => h.startsWith('MATERIALCOST')),
    }
    const out = []
    let current = null
    let seq = 0
    const seqSeen = new Set()
    for (let i = headerIdx + 1; i < aoa.length; i++) {
      const r = aoa[i] || []
      const cont = String(r[idx.container] ?? '').trim().toUpperCase()
      if (cont && isContainerNoValue(cont)) {
        const seqRaw = String(r[idx.seq] ?? '').trim()
        const seqNum = Number(seqRaw)
        if (Number.isFinite(seqNum) && seqNum > 0 && !seqSeen.has(seqNum)) {
          seqSeen.add(seqNum)
          seq = seqNum
        } else {
          seq += 1
          seqSeen.add(seq)
        }
        const dateRaw = r[idx.date]
        let estDate = sitEorDate(dateRaw)
        if (!estDate) estDate = dayjs().format('YYMMDD')
        current = {
          seq,
          estDate,
          estimateDate: `${sitEorFullDate(dateRaw) || `20${estDate}`}11`,
          container: cont,
          size: String(r[idx.size] ?? '').trim(),
        }
      }
      if (!current) continue
      const com = String(r[idx.com] ?? '').trim()
      if (!com) continue
      const get = (i) => (i >= 0 ? String(r[i] ?? '').trim() : '')
      const labor = get(idx.labor)
      const material = get(idx.material)
      const qty = get(idx.qty) || '1'
      const length = get(idx.length)
      const width = get(idx.width)
      out.push({
        _key: `sit-${sheetName}-${i}`,
        estimateNo: `${SIT_EOR_PREFIX}${current.estDate}${String(current.seq).padStart(3, '0')}`,
        estimateDate: current.estimateDate,
        container: current.container,
        size: current.size,
        labor,
        component: com,
        location: get(idx.loc),
        damage: get(idx.damage),
        repair: get(idx.repair),
        length,
        width,
        qty,
        hour: '1',
        material: material || labor,
      })
    }
    if (out.length) return out
  }
  throw new Error('Khong doc duoc du lieu EOR SIT')
}

const sitNumeric = (v) => {
  if (v === '' || v === null || v === undefined) return ''
  const n = Number(String(v).replace(',', '.'))
  return Number.isFinite(n) ? n : String(v)
}

const exportSitEorRows = (rows) => {
  return rows.map(r => [
    r.estimateNo,
    r.container,
    sitNumeric(r.size),
    'PAP',
    'SITSGN',
    'DE',
    'N',
    '',
    '',
    sitNumeric(r.labor),
    'USD',
    r.estimateDate,
    '',
    r.component,
    r.location,
    r.damage,
    r.repair,
    '',
    '',
    sitNumeric(r.length),
    sitNumeric(r.width),
    sitNumeric(r.qty),
    1,
    1,
    sitNumeric(r.material),
    sitNumeric(r.material),
    'U',
  ])
}

const SIT_PREVIEW_COLUMNS = [
  { title: 'ESTIMATE NO.', dataIndex: 'estimateNo', key: 'estimateNo', width: 160 },
  { title: 'ESTIMATE DATE', dataIndex: 'estimateDate', key: 'estimateDate', width: 130 },
  { title: 'CONT', dataIndex: 'container', key: 'container', width: 130 },
  { title: 'SIZE', dataIndex: 'size', key: 'size', width: 80 },
  { title: 'COMP', dataIndex: 'component', key: 'component', width: 90 },
  { title: 'LOC', dataIndex: 'location', key: 'location', width: 90 },
  { title: 'DM', dataIndex: 'damage', key: 'damage', width: 70 },
  { title: 'RP', dataIndex: 'repair', key: 'repair', width: 70 },
  { title: 'LENGTH', dataIndex: 'length', key: 'length', width: 90 },
  { title: 'WIDTH', dataIndex: 'width', key: 'width', width: 90 },
  { title: 'QTY', dataIndex: 'qty', key: 'qty', width: 70 },
  { title: 'HOUR', dataIndex: 'hour', key: 'hour', width: 70 },
  { title: 'LABOUR RATE', dataIndex: 'labor', key: 'labor', width: 110 },
  { title: 'MATERIAL', dataIndex: 'material', key: 'material', width: 100 },
]

const SIT_THIN_BORDER = {
  top: { style: 'thin', color: { rgb: 'FF000000' } },
  bottom: { style: 'thin', color: { rgb: 'FF000000' } },
  left: { style: 'thin', color: { rgb: 'FF000000' } },
  right: { style: 'thin', color: { rgb: 'FF000000' } },
}

const SIT_FILL_COLORS = {
  9: 'FF99CCFF', // LABOUR RATE
  11: 'FF0066CC', // ESTIMATE_DATE
  14: 'FFFFFFFF', // Component Code
  15: 'FF0066CC', // LOCATION CODE
  16: 'FF0066CC', // DAMAGE CODE
  17: 'FF0066CC', // REPAIR CODE
  19: 'FF99CCFF', // LENGTH
  20: 'FF99CCFF', // WIDTH
  21: 'FFFFFFFF', // QUANTITY
  22: 'FFFFFFFF', // HOUR
  23: 'FFFFFFFF', // LAHOUR
  24: 'FF99CCFF', // MATERIAL RATE
  25: 'FFFFFFFF', // MATERIAL
}

const SIT_WHITE_TEXT_COLUMNS = new Set([11, 15, 16, 17])

const sitCellStyle = (colIdx, isHeader) => ({
  font: {
    bold: true,
    sz: 10,
    color: { rgb: (!isHeader && SIT_WHITE_TEXT_COLUMNS.has(colIdx)) ? 'FFFFFFFF' : 'FF000000' },
  },
  fill: {
    patternType: 'solid',
    fgColor: { rgb: isHeader ? 'FFFFCC00' : (SIT_FILL_COLORS[colIdx] || 'FFFFFFFF') },
  },
  border: SIT_THIN_BORDER,
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  ...(!isHeader && colIdx === 9 ? { numFmt: '0.00' } : {}),
})

const styleSitEorSheet = (ws, rowCount) => {
  for (let r = 0; r <= rowCount; r++) {
    for (let c = 0; c < SIT_EOR_HEADERS.length; c++) {
      const addr = XLSXStyle.utils.encode_cell({ r, c })
      if (!ws[addr]) ws[addr] = { t: 's', v: '' }
      ws[addr].s = sitCellStyle(c, r === 0)
    }
  }
}

const buildSitWorkbook = (rows) => {
  const body = exportSitEorRows(rows)
  const ws = XLSXStyle.utils.aoa_to_sheet([SIT_EOR_HEADERS, ...body])
  ws['!cols'] = SIT_EOR_HEADERS.map(h => ({
    wch: ['ESTIMATE  NO.', 'CONTAINER NO.', 'ESTIMATE_DATE'].includes(h) ? 20 : (h.length > 12 ? 18 : 14),
  }))
  styleSitEorSheet(ws, body.length)
  const wb = XLSXStyle.utils.book_new()
  XLSXStyle.utils.book_append_sheet(wb, ws, 'Sheet1')
  return wb
}

const normalizeSitHistoryRows = (rows) => (Array.isArray(rows) ? rows : []).map((r, i) => ({
  ...r,
  _key: String(r?._key || `eor-history-row-${i}`),
  hour: r?.hour || '1',
}))

  const loadSitHistory = async () => {
    setSitHistoryLoading(true)
    try {
      const res = await api.get('/sanluong-ht/eor-history', {
        params: { tabId: activeTab?._id || '' },
      })
      setSitHistory(res.data || [])
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi tải lịch sử EOR')
    } finally {
      setSitHistoryLoading(false)
    }
  }

  const openSitCang = () => {
    setSitPane('create')
    setSitRows([])
    setSitFileName('')
    setSitSearch('')
    setSitOpen(true)
    loadSitHistory()
  }

  const handleSitUpload = async (file) => {
    setSitUploading(true)
    try {
      const buffer = await file.arrayBuffer()
      const wb = XLSX.read(buffer, { type: 'array' })
      const rows = parseSitEorFile(wb)
      setSitPane('create')
      setSitRows(rows)
      setSitFileName(file.name)
      setSitSearch('')
      message.success(`Đọc được ${rows.length} dòng EOR SIT`)
    } catch (e) {
      message.error(e.response?.data?.message || e.message || 'Lỗi đọc file EOR SIT')
    } finally {
      setSitUploading(false)
    }
    return false
  }

  const getSitHistoryRecord = async (id) => {
    const res = await api.get(`/sanluong-ht/eor-history/${id}`)
    return { ...res.data, rows: normalizeSitHistoryRows(res.data.rows) }
  }

  const exportSitCang = async () => {
    if (!filteredSitRows.length) {
      message.warning(sitRows.length ? 'Không tìm thấy CONT phù hợp' : 'Chưa có dữ liệu EOR SIT')
      return
    }
    try {
      await api.post('/sanluong-ht/eor-history', {
        tabId: activeTab?._id || '',
        name: `EOR ${dayjs().format('DD.MM.YYYY HH.mm')}`,
        sourceFile: sitFileName || '',
        estimateDate: filteredSitRows[0]?.estimateDate || '',
        rows: filteredSitRows,
      })
      XLSXStyle.writeFile(buildSitWorkbook(filteredSitRows), `EOR ${dayjs().format('DD.MM.YYYY')}.xlsx`)
      message.success(`Xuất EOR SIT thành công (${filteredSitRows.length} dòng)`)
      loadSitHistory()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lưu lịch sử EOR thất bại')
    }
  }

  const openSitHistoryView = async (record) => {
    try {
      setSitViewHistory(await getSitHistoryRecord(record._id))
      setSitViewOpen(true)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi mở chi tiết EOR')
    }
  }

  const loadSitHistoryRows = async (record) => {
    try {
      const full = await getSitHistoryRecord(record._id)
      setSitRows(full.rows || [])
      setSitFileName(full.sourceFile || full.name || '')
      setSitSearch('')
      setSitPane('create')
      setSitViewOpen(false)
      message.success(`Đã nạp ${(full.rows || []).length} dòng từ "${full.name}"`)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi nạp dữ liệu EOR')
    }
  }

  const openSitHistoryEdit = async (record) => {
    try {
      const full = await getSitHistoryRecord(record._id)
      setSitEditingHistory(full)
      setSitEditingRows(full.rows || [])
      sitHistoryForm.setFieldsValue({
        name: full.name || '',
        sourceFile: full.sourceFile || '',
        estimateDate: full.estimateDate || '',
      })
      setSitEditOpen(true)
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi mở sửa EOR')
    }
  }

  const updateSitEditingRow = (key, field, value) => {
    setSitEditingRows(prev => prev.map(r => (String(r._key) === String(key) ? { ...r, [field]: value } : r)))
  }

  const saveSitHistoryEdit = async () => {
    if (!sitEditingHistory) return
    try {
      const values = await sitHistoryForm.validateFields()
      setSitHistorySaving(true)
      await api.put(`/sanluong-ht/eor-history/${sitEditingHistory._id}`, {
        ...values,
        rows: sitEditingRows,
      })
      setSitEditOpen(false)
      message.success('Cập nhật lịch sử EOR thành công')
      loadSitHistory()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi cập nhật lịch sử EOR')
    } finally {
      setSitHistorySaving(false)
    }
  }

  const deleteSitHistory = async (record) => {
    try {
      await api.delete(`/sanluong-ht/eor-history/${record._id}`)
      message.success('Đã xóa lịch sử EOR')
      loadSitHistory()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi xóa lịch sử EOR')
    }
  }

  const exportExcel = () => {
    const rows = selectedItems.length > 0 ? selectedItems : visibleItems
    if (!rows.length) {
      message.warning('Chưa có dữ liệu để xuất')
      return
    }
    const cols = activeExportColumns
    const header = ['STT', ...cols.map(c => c.file)]
    const body = rows.map((i, idx) => [idx + 1, ...exportRowValues(i, cols)])
    const aoa = [
      [activeKind === 'reefer' ? 'THEO DÕI PAP RF' : 'BAO CAO WHL 2026', ...Array(Math.max(0, cols.length - 1)).fill('')],
      header,
      ...body,
    ]
    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(1, cols.length - 1) } }]
    ws['!cols'] = header.map((h, idx) => ({ wch: idx === 0 ? 6 : (String(h).length > 12 ? 22 : 14) }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, activeKind === 'reefer' ? 'TONG' : 'Sheet1')
    const name = activeKind === 'reefer' ? 'THEO DOI PAP RF' : 'TONG WHL 2026'
    XLSX.writeFile(wb, `${name} ${dayjs().format('DD.MM.YYYY')}.xlsx`)
    message.success(`Xuất Excel thành công (${rows.length} dòng)`)
  }

  const renderTable = (data, emptyText, opts = {}) => (
    <Table
      rowKey="_id"
      columns={tableColumns(openEdit, handleDelete, { showAgeChip: true, kind: activeKind, ...opts })}
      dataSource={data}
      loading={loading}
      size="small"
      bordered
      scroll={{ x: activeKind === 'reefer' ? 1900 : 1680 }}
      rowSelection={{
        selectedRowKeys,
        onChange: setSelectedRowKeys,
        preserveSelectedRowKeys: true,
      }}
      pagination={{
        pageSize: 20,
        showSizeChanger: true,
        showTotal: t => `Tổng ${t} container`,
        pageSizeOptions: [20, 50, 100, 500],
      }}
      locale={{ emptyText }}
    />
  )

  return (
    <Space direction="vertical" size="middle" className="w-full">
      <Card
        title={<Space><FileExcelOutlined style={{ color: '#08979c' }} /><span>Sản lượng HT</span></Space>}
        extra={fileNames[String(activeTab?._id || '')] ? <Tag color="cyan">{fileNames[String(activeTab?._id || '')]}</Tag> : null}
      >
        <Tabs
          className="sanluong-ht-tabs"
          type="editable-card"
          activeKey={activeTab ? String(activeTab._id) : undefined}
          onChange={selectTab}
          onEdit={handleTabEdit}
          tabBarStyle={{ marginBottom: 0 }}
          style={{ marginBottom: 16 }}
          items={tabs.map(tab => {
            const isActive = String(tab._id) === String(activeTab?._id)
            return ({
            key: String(tab._id),
            closable: !tab.isDefault && tabs.length > 1,
            label: (
              <Space size={6}>
                <span style={{ color: isActive ? '#fff' : undefined, fontWeight: isActive ? 700 : undefined }}>
                  {tab.name}
                </span>
                {!tab.isDefault && (
                  <Tag color={tab.kind === 'reefer' ? 'cyan' : 'blue'} style={{ marginInlineEnd: 0 }}>
                    {tab.kind === 'reefer' ? 'LẠNH' : 'KHÔ'}
                  </Tag>
                )}
                <span style={{ color: isActive ? 'rgba(255,255,255,0.9)' : '#8c8c8c', fontSize: 12, fontWeight: isActive ? 600 : undefined }}>
                  ({tabCounts[String(tab._id)] || 0})
                </span>
                {tab.enableSitCang && (
                  <Tag color="orange" style={{ marginInlineEnd: 0 }}>SIT</Tag>
                )}
                <Tooltip title={tab.isDefault ? 'Cài đặt tab' : 'Đổi tên / cài đặt tab'}>
                  <EditOutlined
                    style={{ fontSize: 12, color: isActive ? '#fff' : '#8c8c8c' }}
                    onClick={e => { e.stopPropagation(); openRenameTab(tab) }}
                  />
                </Tooltip>
              </Space>
            ),
          })})}
        />
        <style>{`
          .sanluong-ht-tabs .ant-tabs-tab.ant-tabs-tab-active {
            background: #fa8c16 !important;
            border-color: #fa8c16 !important;
          }
          .sanluong-ht-tabs .ant-tabs-tab.ant-tabs-tab-active .ant-tabs-tab-btn,
          .sanluong-ht-tabs .ant-tabs-tab.ant-tabs-tab-active .ant-tabs-tab-remove,
          .sanluong-ht-tabs .ant-tabs-tab.ant-tabs-tab-active .anticon-close {
            color: #fff !important;
          }
          .sanluong-ht-tabs .ant-tabs-tab.ant-tabs-tab-active:hover {
            background: #f57a00 !important;
          }
        `}</style>
        {!tabs.length && (
          <Alert
            className="mb-3"
            type="info"
            showIcon
            message="Chưa có tab sản lượng"
            description="Bấm nút + trên thanh tab để tạo tab SL KHÔ hoặc SL LẠNH."
          />
        )}
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} md={9}>
            <Upload.Dragger
              accept=".xlsx,.xls,.xlsm,.csv"
              showUploadList={false}
              beforeUpload={handleUpload}
              disabled={uploading || !activeTab}
            >
              <p className="ant-upload-drag-icon" style={{ marginBottom: 4 }}><UploadOutlined /></p>
              <p className="ant-upload-text" style={{ marginBottom: 0 }}>
                Click hoặc kéo thả file Excel TONG WHL
              </p>
            </Upload.Dragger>
            <div className="mt-2" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600 }}>Chế độ file:</span>
              <Segmented
                size="small"
                value={importMode}
                onChange={v => {
                  setImportMode(v)
                  const m = v === 'apr'
                    ? { money: 'tienHt', detail: 'chiTietSc' }
                    : { money: 'tienApr', detail: 'chiTietBg' }
                  setPreviewMoneyTarget(m.money)
                  setPreviewDetailTarget(m.detail)
                }}
                options={[
                  { value: 'bg', label: 'File BG' },
                  { value: 'apr', label: 'File APR' },
                ]}
              />
              <Tag color="blue">
                {importMode === 'apr'
                  ? 'SUB TOTAL → TIEN - HT, chi tiết → CHI TIẾT SC'
                  : 'SUB TOTAL → TIEN - APR, chi tiết → CHI TIẾT BG'}
              </Tag>
            </div>
          </Col>
          <Col xs={24} md={15}>
            <Space wrap className="w-full">
              <Input
                placeholder="Tìm theo CONT, REMARK hoặc CHI TIẾT SC..."
                prefix={<SearchOutlined />}
                value={search}
                onChange={e => setSearch(e.target.value)}
                allowClear
                style={{ width: 300 }}
              />
              <DatePicker.RangePicker
                format="DD/MM/YYYY"
                placeholder={['N - COMPLETE từ', 'đến']}
                value={completeRange}
                onChange={setCompleteRange}
                allowClear
                style={{ width: 290 }}
              />
              <Select
                mode="multiple"
                allowClear
                placeholder="Lọc LOẠI"
                value={remarkFilter}
                onChange={setRemarkFilter}
                options={remarkOptions}
                maxTagCount="responsive"
                style={{ minWidth: 200, maxWidth: 320 }}
              />
              <Button type="primary" icon={<PlusOutlined />} onClick={openAdd} disabled={!activeTab}>
                Thêm dòng
              </Button>
              <Button
                icon={<TranslationOutlined />}
                onClick={openEstLookup}
                disabled={!activeTab}
                style={{ background: '#722ed1', borderColor: '#722ed1', color: '#fff' }}
              >
                Tra EST
              </Button>
              <Button
                icon={<ExportOutlined />}
                onClick={exportExcel}
                disabled={!tabItems.length}
                style={{ background: '#52c41a', borderColor: '#52c41a', color: '#fff' }}
              >
                Xuất Excel{selectedRowKeys.length > 0 ? ` (${selectedRowKeys.length})` : ''}
              </Button>
              {activeTab?.enableSitCang && (
                <Button
                  icon={<FileExcelOutlined />}
                  onClick={openSitCang}
                  style={{ background: '#fa8c16', borderColor: '#fa8c16', color: '#fff' }}
                >
                  Tạo SL SIT Cảng
                </Button>
              )}
            </Space>
            <div className="mt-2 flex flex-wrap gap-2 items-center">
              <Tag color="cyan">Tổng: {tabItems.length}</Tag>
              <Tag color="blue">Hiển thị: {visibleItems.length}</Tag>
              <Tag color="orange">Chưa hoàn tất: {incompleteItems.length}</Tag>
              <Button
                size="small"
                icon={<CheckSquareOutlined />}
                onClick={handleSelectAllVisible}
                disabled={!visibleItems.length || allVisibleSelected}
              >
                Chọn tất cả ({visibleItems.length})
              </Button>
              {selectedRowKeys.length > 0 && (
                <>
                  <Tag color="orange">Đã chọn: {selectedRowKeys.length}</Tag>
                  {(() => {
                    const actionOptions = [
                      { key: 'updateDates', label: 'Cập nhật ngày', icon: <CalendarOutlined /> },
                      { key: 'updateTienApr', label: 'TIEN - APR', icon: <DollarOutlined /> },
                      { key: 'copyRows', label: `Copy ${selectedRowKeys.length} dòng`, icon: <CopyOutlined /> },
                      { key: 'copyBaoGia', label: 'Copy mẫu báo giá', icon: <CopyOutlined /> },
                      { key: 'copyHtSc', label: 'Copy HT-SC', icon: <CopyOutlined /> },
                      { key: 'deleteRows', label: `Xóa ${selectedRowKeys.length} dòng`, icon: <DeleteOutlined />, danger: true },
                    ]
                    const current = actionOptions.find(o => o.key === bulkAction)
                    const runAction = async () => {
                      if (bulkAction === 'updateDates') openBulkDates()
                      else if (bulkAction === 'updateTienApr') openBulkTienApr()
                      else if (bulkAction === 'copyRows') await copySelected()
                      else if (bulkAction === 'copyBaoGia') await copyBaoGiaSelected()
                      else if (bulkAction === 'copyHtSc') await copyHtScSelected()
                    }
                    const mainButton = (
                      <Button
                        size="small"
                        type="primary"
                        danger={bulkAction === 'deleteRows'}
                        icon={current?.icon}
                        disabled={!bulkAction}
                        onClick={bulkAction === 'deleteRows' ? undefined : runAction}
                        style={{ minWidth: 170, textAlign: 'left' }}
                      >
                        {current?.label || 'Chọn chức năng'}
                      </Button>
                    )
                    return (
                      <Space.Compact size="small">
                        {bulkAction === 'deleteRows' ? (
                          <Popconfirm
                            title={`Xóa ${selectedRowKeys.length} dòng đã chọn?`}
                            onConfirm={async () => { await handleDeleteMany(); setBulkAction(null) }}
                            okText="Xóa"
                            cancelText="Hủy"
                          >
                            {mainButton}
                          </Popconfirm>
                        ) : mainButton}
                        <Dropdown
                          trigger={['click']}
                          menu={{
                            selectedKeys: bulkAction ? [bulkAction] : [],
                            items: actionOptions.map(o => ({
                              key: o.key,
                              label: o.label,
                              icon: o.icon,
                              danger: o.danger,
                            })),
                            onClick: ({ key }) => setBulkAction(key),
                          }}
                        >
                          <Button size="small" icon={<DownOutlined />} />
                        </Dropdown>
                      </Space.Compact>
                    )
                  })()}
                  <Button size="small" onClick={() => { setSelectedRowKeys([]); setBulkAction(null) }}>Bỏ chọn</Button>
                </>
              )}
            </div>
          </Col>
        </Row>
        {uploading && <Alert className="mt-3" type="info" showIcon message="Đang đọc file Excel..." />}
      </Card>

      <Card styles={{ body: { padding: 0 } }}>
        <Tabs
          activeKey={activeView}
          onChange={key => { setActiveView(key); setSelectedRowKeys([]) }}
          tabBarStyle={{ padding: '0 16px', marginBottom: 0 }}
          items={[
            {
              key: 'all',
              label: `TỔNG SẢN LƯỢNG (${tabItems.length})`,
              children: renderTable(filtered, 'Chưa có dữ liệu. Tải file Excel TONG WHL để bắt đầu.'),
            },
            {
              key: 'incomplete',
              label: `CHƯA HOÀN TẤT (${incompleteItems.length})`,
              children: renderTable(filteredIncomplete, 'Không có container chưa hoàn tất.', { showAgeChip: true }),
            },
          ]}
        />
      </Card>

      <Modal
        title={`Cập nhật ngày cho ${selectedRowKeys.length} dòng`}
        open={bulkOpen}
        onOk={handleBulkDates}
        onCancel={() => setBulkOpen(false)}
        okText="Cập nhật"
        cancelText="Hủy"
        confirmLoading={bulkSaving}
        okButtonProps={{ icon: <SaveOutlined /> }}
        destroyOnHidden
        width={520}
      >
        <Form form={bulkForm} layout="vertical">
          <Alert
            type="info"
            showIcon
            className="mb-3"
            message="Switch tắt: giữ nguyên ngày hiện có. Switch bật: cập nhật ngày cho tất cả dòng đã chọn (để trống = xóa ngày)."
          />
          <Row gutter={12}>
            {activeBulkDateFields.map(f => {
              const info = bulkInfo[f.key] || {}
              const enabled = !info.hasData || !!bulkSwitches[f.key]
              return (
                <Col span={activeBulkDateFields.length > 3 ? 6 : 8} key={f.key}>
                  <Form.Item
                    name={f.key}
                    label={
                      <Space size={6}>
                        <span>{f.label}</span>
                        {info.hasData && (
                          <Switch
                            size="small"
                            checked={!!bulkSwitches[f.key]}
                            onChange={v => setBulkSwitches(p => ({ ...p, [f.key]: v }))}
                          />
                        )}
                      </Space>
                    }
                  >
                    <DatePicker
                      format="DD/MM/YYYY"
                      style={{ width: '100%' }}
                      allowClear
                      disabled={!enabled}
                      placeholder={info.mixed ? 'Nhiều giá trị' : 'Chọn ngày'}
                    />
                  </Form.Item>
                </Col>
              )
            })}
          </Row>
        </Form>
      </Modal>

      <Modal
        title={`Cập nhật TIEN - APR cho ${selectedRowKeys.length} dòng`}
        open={tienBulkOpen}
        onOk={handleBulkTienApr}
        onCancel={() => setTienBulkOpen(false)}
        okText="Cập nhật"
        cancelText="Hủy"
        confirmLoading={tienBulkSaving}
        okButtonProps={{ icon: <SaveOutlined /> }}
        destroyOnHidden
        width={420}
      >
        <Alert
          type="info"
          showIcon
          className="mb-3"
          message="Giá trị này sẽ áp dụng cho tất cả dòng đã chọn (để trống = xóa TIEN - APR)."
        />
        <Input
          value={tienBulkValue}
          onChange={e => setTienBulkValue(e.target.value)}
          placeholder="Nhập TIEN - APR"
          allowClear
        />
      </Modal>

      <Modal
        title={<Space><TranslationOutlined style={{ color: '#722ed1' }} /><span>Tra kết quả chuyển EST</span></Space>}
        open={estOpen}
        onCancel={() => { setEstOpen(false); setEstSelected([]) }}
        width="95%"
        destroyOnHidden
        footer={[
          <Button key="cancel" onClick={() => { setEstOpen(false); setEstSelected([]) }}>Hủy</Button>,
          <Button
            key="add"
            type="primary"
            icon={<PlusOutlined />}
            disabled={!estSelected.length}
            loading={estSaving}
            onClick={handleAddFromEst}
          >
            Thêm {estSelected.length || ''} container vào sản lượng
          </Button>,
        ]}
      >
        <Alert
          type="info"
          showIcon
          className="mb-3"
          message="Tải file EST ngay tại đây để chuyển đổi. Kết quả dùng để tra cứu và thêm vào sản lượng, không phụ thuộc tab Chuyển EST."
          description={<span>CONT <span style={{ background: '#fff1f0', color: '#cf1322', fontWeight: 700, padding: '0 4px' }}>tô đỏ</span> là container đã có trong sản lượng HT (sẽ cập nhật khi thêm).</span>}
        />
        <Upload.Dragger
          accept=".xlsx,.xls"
          showUploadList={false}
          beforeUpload={handleEstUpload}
          disabled={estUploading}
          className="mb-3"
        >
          <p className="ant-upload-drag-icon" style={{ marginBottom: 4 }}><UploadOutlined /></p>
          <p className="ant-upload-text" style={{ marginBottom: 0 }}>
            Click hoặc kéo thả file EST để chuyển đổi
          </p>
          <p className="ant-upload-hint" style={{ marginBottom: 0 }}>
            Dùng quy tắc và template đã cấu hình ở tab Chuyển EST
          </p>
        </Upload.Dragger>
        {estUploading && <Alert className="mb-3" type="info" showIcon message="Đang chuyển đổi EST..." />}
        {estFileName && (
          <Tag color="purple" className="mb-3">
            {estFileName} - {estRows.length} container
          </Tag>
        )}
        <div className="flex flex-wrap gap-2 items-center mb-3">
          <Select
            value={estMoneyTarget}
            onChange={v => {
              setEstMoneyTarget(v)
              setPreviewMoneyTarget(v)
              setEstRows(prev => prev.map(r => {
                const money = normalizeMoneyText(r.subTotal ?? '')
                return {
                  ...r,
                  tienApr: v === 'tienApr' ? money : '',
                  tienHt: v === 'tienHt' ? money : '',
                }
              }))
            }}
            style={{ width: 220 }}
            options={[
              { value: 'tienApr', label: 'SUB TOTAL → TIEN - APR' },
              { value: 'tienHt', label: 'SUB TOTAL → TIEN - HT' },
              { value: 'none', label: 'Không đổ SUB TOTAL' },
            ]}
          />
          <Select
            value={estDetailTarget}
            onChange={v => {
              setEstDetailTarget(v)
              setPreviewDetailTarget(v)
              setEstRows(prev => prev.map(r => {
                const detail = estRowLineText(r)
                return {
                  ...r,
                  chiTietBg: v === 'chiTietBg' ? detail : '',
                  chiTietSc: v === 'chiTietSc' ? detail : '',
                }
              }))
            }}
            style={{ width: 240 }}
            options={[
              { value: 'chiTietBg', label: 'Chi tiết EST → CHI TIẾT BG' },
              { value: 'chiTietSc', label: 'Chi tiết EST → CHI TIẾT SC' },
              { value: 'none', label: 'Không đổ chi tiết EST' },
            ]}
          />
          <Tag color="blue">Áp dụng khi bấm "Thêm ... container vào sản lượng"</Tag>
        </div>
        {!estRows.length && (
          <Alert
            type="warning"
            showIcon
            className="mb-3"
            message="Chưa có kết quả EST"
            description="Tải file EST ở trên để chuyển đổi trước khi tra cứu."
          />
        )}
        <Input
          placeholder="Tìm theo CONT hoặc nội dung chuyển ngữ..."
          prefix={<SearchOutlined />}
          value={estSearch}
          onChange={e => setEstSearch(e.target.value)}
          allowClear
          className="mb-3"
        />
        <Table
          rowKey="container"
          size="small"
          bordered
          columns={estColumns}
          dataSource={estFiltered}
          scroll={{ x: 1120, y: 400 }}
          rowSelection={{
            selectedRowKeys: estSelected,
            onChange: setEstSelected,
            preserveSelectedRowKeys: true,
          }}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showTotal: t => `Tổng ${t} container`,
            pageSizeOptions: [10, 20, 50, 100],
          }}
          locale={{ emptyText: 'Không có kết quả EST phù hợp' }}
        />
      </Modal>

      <Modal
        open={estItContainer !== null}
        title={
          <Space>
            <span>Chọn IT — {estItRow?.container}</span>
            <Tag color="blue">{estItSubs.length} IT</Tag>
          </Space>
        }
        width={560}
        onCancel={applyEstIt}
        footer={[
          <Space key="d">
            <Button onClick={() => setEstItChecks(Object.fromEntries(estItSubs.map((_, i) => [i, true])))}>
              Chọn tất cả
            </Button>
            <Button onClick={() => setEstItChecks(Object.fromEntries(estItSubs.map((_, i) => [i, false])))}>
              Bỏ chọn
            </Button>
            <Button type="primary" onClick={applyEstIt}>Xong</Button>
          </Space>,
        ]}
        destroyOnHidden
      >
        <Row gutter={[8, 8]}>
          <Col span={10}>
            <div className="flex flex-col gap-1 max-h-[320px] overflow-auto pr-2">
              {estItSubs.map((s, i) => (
                <Checkbox
                  key={i}
                  checked={estItChecks[i] !== false}
                  onChange={e => setEstItChecks(prev => ({ ...prev, [i]: e.target.checked }))}
                >
                  <span>IT {s.it || i + 1}</span>
                </Checkbox>
              ))}
            </div>
          </Col>
          <Col span={14}>
            <span style={{ fontSize: 12, color: '#888' }}>Xem trước dòng:</span>
            <div
              style={{
                background: '#fafafa', padding: 8, marginTop: 4,
                fontFamily: 'Consolas, monospace', fontSize: 12,
                whiteSpace: 'pre-wrap', wordBreak: 'break-all',
                maxHeight: 320, overflow: 'auto',
              }}
            >
              {(() => {
                const kept = estItSubs.filter((_, i) => estItChecks[i] !== false).map(s => s.line)
                const dropped = estItSubs.filter((_, i) => estItChecks[i] === false).map(s => s.line)
                return (
                  <>
                    {kept.join(' | ')}
                    {dropped.length > 0 && (
                      <>
                        {kept.length > 0 ? ' | ' : ''}
                        <span style={{ color: 'red', fontWeight: 'bold' }}>
                          KO APP:({dropped.join(' | ')})
                        </span>
                      </>
                    )}
                  </>
                )
              })()}
            </div>
          </Col>
        </Row>
      </Modal>

      <Modal
        open={previewItKey !== null}
        title={
          <Space>
            <span>Chọn IT — {previewItRow?.containerNo}</span>
            <Tag color="blue">{previewItSubs.length} IT</Tag>
          </Space>
        }
        width={560}
        onCancel={() => setPreviewItKey(null)}
        footer={[
          <Space key="d">
            <Button onClick={() => setPreviewItChecks(Object.fromEntries(previewItSubs.map((_, i) => [i, true])))}>
              Chọn tất cả
            </Button>
            <Button onClick={() => setPreviewItChecks(Object.fromEntries(previewItSubs.map((_, i) => [i, false])))}>
              Bỏ chọn
            </Button>
            <Button type="primary" onClick={applyPreviewIt}>Xong</Button>
          </Space>,
        ]}
        destroyOnHidden
      >
        <Alert
          type="info"
          showIcon
          className="mb-3"
          message="Bỏ chọn IT sẽ đưa dòng đó vào phần KO APP trong CHI TIẾT SC."
        />
        {previewItField !== 'chiTietBg' && (
          <div className="mb-3 flex items-center justify-between rounded border border-blue-200 bg-blue-50 px-3 py-2">
            <span style={{ fontWeight: 600 }}>Vệ sinh — thêm "{VS_SAN_PREFIX}" trước nội dung</span>
            <Switch checked={previewItVeSinh} onChange={setPreviewItVeSinh} checkedChildren="BẬT" unCheckedChildren="TẮT" />
          </div>
        )}
        <Row gutter={[8, 8]}>
          <Col span={10}>
            <div className="flex flex-col gap-1 max-h-[320px] overflow-auto pr-2">
              {previewItSubs.map((s, i) => (
                <Checkbox
                  key={i}
                  checked={previewItChecks[i] !== false}
                  onChange={e => setPreviewItChecks(prev => ({ ...prev, [i]: e.target.checked }))}
                >
                  <span>IT {s.it || i + 1}</span>
                </Checkbox>
              ))}
            </div>
          </Col>
          <Col span={14}>
            <span style={{ fontSize: 12, color: '#888' }}>Xem trước dòng:</span>
            <div
              style={{
                background: '#fafafa', padding: 8, marginTop: 4,
                fontFamily: 'Consolas, monospace', fontSize: 12,
                whiteSpace: 'pre-wrap', wordBreak: 'break-all',
                maxHeight: 320, overflow: 'auto',
              }}
            >
              {(() => {
                const kept = previewItSubs.filter((_, i) => previewItChecks[i] !== false).map(s => s.line)
                const dropped = previewItSubs.filter((_, i) => previewItChecks[i] === false).map(s => s.line)
                const main = kept.join(' | ')
                const base = dropped.length
                  ? `${main ? `${main} | ` : ''}KO APP:(${dropped.join(' | ')})`
                  : main
                return previewItField !== 'chiTietBg' && previewItVeSinh ? withVeSinhPrefix(base, true) : base
              })()}
            </div>
          </Col>
        </Row>
      </Modal>

      <Modal
        title={
          <div className="flex items-center gap-2 pr-10">
            <FileExcelOutlined style={{ color: '#08979c', fontSize: 18 }} />
            <span>Xem trước import</span>
            <Tag color={previewDetailTarget === 'chiTietSc' ? 'cyan' : 'blue'} style={{ marginInlineEnd: 0 }}>
              {previewDetailTarget === 'chiTietSc' ? 'FILE APR' : 'FILE BG'}
            </Tag>
            {previewFileName && (
              <span className="text-xs font-normal text-gray-500 truncate" style={{ maxWidth: 340 }} title={previewFileName}>
                {previewFileName}
              </span>
            )}
          </div>
        }
        open={previewOpen}
        onCancel={closePreview}
        width="96%"
        style={{ top: 20 }}
        destroyOnHidden
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-gray-500">
              Đã chọn <b>{previewStats.selected}</b> / {previewStats.total} dòng · Sẽ lưu <b style={{ color: '#08979c' }}>{previewStats.saveCount}</b> container
            </span>
            <Space>
              <Button onClick={closePreview}>Hủy</Button>
              <Button
                type="primary"
                icon={<SaveOutlined />}
                loading={previewSaving}
                disabled={!previewStats.saveCount}
                onClick={savePreviewImport}
              >
                Lưu {previewStats.saveCount} container
              </Button>
            </Space>
          </div>
        }
      >
        {/* Hàng 1: Tìm kiếm + Chọn dòng + Thống kê */}
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Tìm CONT / LOẠI / CHI TIẾT SC..."
              prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
              value={previewSearch}
              onChange={e => setPreviewSearch(e.target.value)}
              allowClear
              style={{ width: 260 }}
            />
            <Space.Compact>
              <Button
                icon={<CheckSquareOutlined />}
                onClick={() => setPreviewSelectedKeys(previewFiltered.map(row => row._key))}
              >
                Chọn tất cả
              </Button>
              <Button onClick={() => setPreviewSelectedKeys([])}>Bỏ chọn</Button>
            </Space.Compact>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag color="cyan" style={{ marginInlineEnd: 0 }}>Tổng: {previewStats.total}</Tag>
            <Tag color="green" style={{ marginInlineEnd: 0 }}>Mới: {previewStats.fresh}</Tag>
            <Tag color="orange" style={{ marginInlineEnd: 0 }}>Đã có: {previewStats.existing}</Tag>
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>Đã chọn: {previewStats.selected}</Tag>
          </div>
        </div>

        {/* Hàng 2: Khung áp dụng hàng loạt gọn gàng */}
        <div className="mb-2.5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-gray-600">
              <span>Áp dụng hàng loạt</span>
              <Tag color="blue" style={{ marginInlineEnd: 0, borderRadius: 10 }}>{previewStats.selected} dòng</Tag>
            </div>

            <Space.Compact>
              <Select
                allowClear
                placeholder="Chọn LOẠI"
                options={REMARK_SELECT_OPTIONS}
                value={previewBulkRemark || undefined}
                onChange={v => setPreviewBulkRemark(v || '')}
                style={{ width: 150 }}
              />
              <Button
                onClick={() => {
                  if (!previewBulkRemark) return message.warning('Chọn LOẠI để áp dụng hàng loạt')
                  if (!previewSelectedKeys.length) return message.warning('Chọn ít nhất 1 dòng để đổi LOẠI')
                  const selected = new Set(previewSelectedKeys)
                  setPreviewRows(prev => prev.map(r => selected.has(r._key) ? { ...r, remark: previewBulkRemark } : r))
                  message.success(`Đã đổi LOẠI "${previewBulkRemark}" cho ${previewSelectedKeys.length} dòng`)
                }}
              >
                Áp dụng LOẠI
              </Button>
            </Space.Compact>

            <Space.Compact>
              <DatePicker
                format="DD/MM/YYYY"
                value={previewBulkNApr}
                onChange={setPreviewBulkNApr}
                placeholder="N - APR"
                style={{ width: 132 }}
                allowClear={false}
              />
              <Button
                onClick={() => {
                  if (!previewSelectedKeys.length) return message.warning('Chọn ít nhất 1 dòng để áp dụng N - APR')
                  if (!previewBulkNApr) return message.warning('Chọn ngày N - APR')
                  const text = previewBulkNApr.format('DD/MM/YYYY')
                  const selected = new Set(previewSelectedKeys)
                  setPreviewRows(prev => prev.map(r => selected.has(r._key) ? { ...r, nApr: text } : r))
                  message.success(`Đã áp dụng N - APR ${text} cho ${previewSelectedKeys.length} dòng`)
                }}
              >
                Áp dụng N - APR
              </Button>
            </Space.Compact>

            <Space.Compact>
              <Select
                value={previewMoneyTarget}
                onChange={setPreviewMoneyTarget}
                style={{ width: 196 }}
                options={[
                  { value: 'tienHt', label: 'SUB TOTAL → TIEN - HT' },
                  { value: 'tienApr', label: 'SUB TOTAL → TIEN - APR' },
                  { value: 'none', label: 'Không đổi SUB TOTAL' },
                ]}
              />
              <Select
                value={previewDetailTarget}
                onChange={setPreviewDetailTarget}
                style={{ width: 196 }}
                options={[
                  { value: 'chiTietSc', label: 'Chi tiết → CHI TIẾT SC' },
                  { value: 'chiTietBg', label: 'Chi tiết → CHI TIẾT BG' },
                  { value: 'none', label: 'Không đổi chi tiết' },
                ]}
              />
              <Button
                type="primary"
                ghost
                onClick={() => {
                  if (!previewSelectedKeys.length) return message.warning('Chọn ít nhất 1 dòng để áp dụng')
                  const selected = new Set(previewSelectedKeys)
                  setPreviewRows(prev => prev.map(r => {
                    if (!selected.has(r._key)) return r
                    const money = normalizeMoneyText(r.subTotal ?? r.tienApr ?? r.tienHt ?? '')
                    const detail = String((r.subs?.length ? estRowLineText(r) : (r.estDetail || r.chiTietSc || r.chiTietBg)) || '').trim()
                    return {
                      ...r,
                      tienApr: previewMoneyTarget === 'tienApr' ? money : (previewMoneyTarget === 'none' ? '' : (r.tienApr || '')),
                      tienHt: previewMoneyTarget === 'tienHt' ? money : (previewMoneyTarget === 'none' ? '' : (r.tienHt || '')),
                      chiTietBg: previewDetailTarget === 'chiTietBg' ? detail : (previewDetailTarget === 'none' ? '' : (r.chiTietBg || '')),
                      chiTietSc: previewDetailTarget === 'chiTietSc'
                        ? (String(r.chiTietSc || '').trim().toUpperCase().startsWith('VS SÀN (BXXX)') ? withVeSinhPrefix(detail, true) : detail)
                        : (previewDetailTarget === 'none' ? '' : (r.chiTietSc || '')),
                    }
                  }))
                  message.success(`Đã áp dụng cho ${previewSelectedKeys.length} dòng`)
                }}
              >
                Áp dụng
              </Button>
            </Space.Compact>
          </div>
        </div>

        {/* Ghi chú gọn 1 dòng */}
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500">
          <span>
            <InfoCircleOutlined style={{ color: '#1677ff', marginRight: 4 }} />
            Bấm trực tiếp vào ô để sửa; dòng
            <span style={{ background: '#fff1f0', color: '#cf1322', fontWeight: 600, padding: '0 4px', borderRadius: 3, margin: '0 2px' }}>tô đỏ</span>
            đã có trong sản lượng (tắt switch ở cột Trạng thái để giữ nguyên dữ liệu cũ).
          </span>
          <span>Tiền từ SUB TOTAL ghi vào: <b>{previewMoneyTarget === 'tienApr' ? 'TIEN - APR' : previewMoneyTarget === 'tienHt' ? 'TIEN - HT' : 'không đổi'}</b> (sửa ở ô áp dụng hàng loạt bên trên).</span>
        </div>

        <Table
          rowKey="_key"
          size="small"
          bordered
          columns={previewColumns}
          dataSource={previewFiltered}
          scroll={{ x: 2100, y: 440 }}
          rowSelection={{
            selectedRowKeys: previewSelectedKeys,
            onChange: setPreviewSelectedKeys,
            preserveSelectedRowKeys: true,
            fixed: true,
          }}
          pagination={{
            pageSize: 20,
            showSizeChanger: true,
            showTotal: t => `Tổng ${t} dòng`,
            pageSizeOptions: [20, 50, 100, 500],
          }}
          locale={{ emptyText: 'Không có container nào khớp với bộ lọc' }}
        />
      </Modal>

      <Modal
        title={
          editingTab
            ? `Cài đặt tab "${editingTab.name}"`
            : (tabStep === 1 ? 'Xem trước form sản lượng' : 'Tạo tab sản lượng')
        }
        open={tabModalOpen}
        onOk={tabStep === 1 ? handleSaveTab : (editingTab ? handleSaveTab : goTabPreview)}
        onCancel={tabStep === 1 ? () => setTabStep(0) : closeTabModal}
        okText={tabStep === 1 ? 'Tạo tab' : (editingTab ? 'Lưu' : 'Xem trước')}
        cancelText={tabStep === 1 ? 'Quay lại' : 'Hủy'}
        confirmLoading={tabSaving}
        okButtonProps={{ icon: (tabStep === 1 || editingTab) ? <SaveOutlined /> : <EyeOutlined /> }}
        destroyOnHidden
        width={tabStep === 1 ? 920 : 440}
      >
        <Form form={tabForm} layout="vertical" style={tabStep === 1 ? { display: 'none' } : undefined}>
          {!editingTab && (
            <Alert
              className="mb-3"
              type="info"
              showIcon
              message="Tab mới dùng form SL KHÔ hoặc SL LẠNH. Dữ liệu của tab mới hoàn toàn riêng, không ảnh hưởng tab SL KHÔ ban đầu."
            />
          )}
          <Form.Item
            name="name"
            label="Tên tab"
            rules={[{ required: true, whitespace: true, message: 'Nhập tên tab' }]}
          >
            <Input placeholder="VD: SL KHÔ - CẢNG" maxLength={60} disabled={!!editingTab?.isDefault} />
          </Form.Item>
          <Form.Item name="kind" label="Loại sản lượng" rules={[{ required: true }]}>
            <Select
              disabled={!!editingTab}
              onChange={handleTabKindChange}
              options={[
                { value: 'dry', label: 'SL KHÔ' },
                { value: 'reefer', label: 'SL LẠNH' },
              ]}
            />
          </Form.Item>
          <Form.Item name="enableSitCang" label="Chức năng" valuePropName="checked">
            <Checkbox>Bật tạo SL SIT Cảng</Checkbox>
          </Form.Item>
          {editingTab && (
            <Alert
              type="info"
              showIcon
              message="Có thể bật/tắt tạo SL SIT Cảng. Loại sản lượng được giữ nguyên để không ảnh hưởng dữ liệu."
            />
          )}
        </Form>
        {tabStep === 1 && (() => {
          const previewName = String(tabForm.getFieldValue('name') || '').trim()
          const tabKind = tabForm.getFieldValue('kind') === 'reefer' ? 'reefer' : 'dry'
          const previewKind = tabPreviewKind
          const previewLabel = previewKind === 'reefer' ? 'SL LẠNH' : 'SL KHÔ'
          const tabKindLabel = tabKind === 'reefer' ? 'SL LẠNH' : 'SL KHÔ'
          return (
            <Space direction="vertical" size="middle" className="w-full">
              <Alert
                type="success"
                showIcon
                message={`Tab "${previewName}" sẽ dùng form ${tabKindLabel}`}
                description="Xem trước cả 2 loại sản lượng bên dưới để đối chiếu cột dữ liệu. Sau khi tạo, tab sẽ bắt đầu trống và dữ liệu hoàn toàn tách biệt."
              />
              <Space wrap>
                <span style={{ fontWeight: 600 }}>Xem trước loại:</span>
                <Segmented
                  value={previewKind}
                  onChange={setTabPreviewKind}
                  options={[
                    { value: 'dry', label: 'SL KHÔ' },
                    { value: 'reefer', label: 'SL LẠNH' },
                  ]}
                />
                <Tag color={tabKind === 'reefer' ? 'cyan' : 'blue'}>
                  Loại tab sẽ tạo: {tabKindLabel}
                </Tag>
              </Space>
              <Table
                size="small"
                bordered
                rowKey="_key"
                pagination={false}
                dataSource={TAB_PREVIEW_SAMPLES[previewKind]}
                scroll={{ x: 'max-content' }}
                columns={TAB_PREVIEW_COLUMNS.map(col => ({
                  title: col.title,
                  dataIndex: col.key,
                  key: col.key,
                  width: col.width,
                  ellipsis: true,
                  render: v => (v ? v : '-'),
                }))}
              />
              <div>
                <div style={{ marginBottom: 8, fontWeight: 600 }}>Các trường trong form {previewLabel}</div>
                <Space size={[6, 6]} wrap>
                  {TAB_PREVIEW_COLUMNS.map(col => (
                    <Tag key={col.key} color={previewKind === 'reefer' ? 'cyan' : 'blue'}>
                      {col.title}
                    </Tag>
                  ))}
                </Space>
              </div>
            </Space>
          )
        })()}
      </Modal>

      <Modal
        rootClassName="sit-fullscreen-root"
        className="sit-fullscreen-modal"
        title={<Space><FileExcelOutlined style={{ color: '#fa8c16' }} /><span>Tạo SL SIT Cảng</span><Tag color="orange">Fullscreen</Tag></Space>}
        open={sitOpen}
        onOk={sitPane === 'create' ? exportSitCang : () => setSitPane('create')}
        onCancel={() => setSitOpen(false)}
        okText={sitPane === 'create' ? 'Xuất Excel' : 'Về tạo EOR'}
        cancelText="Đóng"
        okButtonProps={{ icon: <ExportOutlined />, disabled: sitPane === 'create' && !filteredSitRows.length }}
        width="100vw"
        style={{ top: 0 }}
        styles={{ body: { height: 'calc(100vh - 118px)', overflow: 'auto', padding: 16 } }}
        destroyOnHidden
      >
        <style>{`
          .sit-fullscreen-root .ant-modal-wrap {
            padding: 0 !important;
          }
          .sit-fullscreen-root .ant-modal {
            top: 0 !important;
            left: 0 !important;
            width: 100vw !important;
            max-width: 100vw !important;
            height: 100vh !important;
            margin: 0 !important;
            padding-bottom: 0 !important;
          }
          .sit-fullscreen-root .ant-modal-content {
            height: 100vh !important;
            border-radius: 0 !important;
            display: flex;
            flex-direction: column;
          }
          .sit-fullscreen-root .ant-modal-header,
          .sit-fullscreen-root .ant-modal-footer {
            flex: none;
            margin: 0 !important;
          }
          .sit-fullscreen-root .ant-modal-body {
            flex: 1;
          }
          .sit-fullscreen-root .ant-tabs,
          .sit-fullscreen-root .ant-tabs-content,
          .sit-fullscreen-root .ant-tabs-tabpane {
            height: 100%;
          }
        `}</style>
        <Tabs
          activeKey={sitPane}
          onChange={setSitPane}
          tabBarStyle={{ marginBottom: 12 }}
          items={[
            {
              key: 'create',
              label: <Space size={6}><FileExcelOutlined /><span>Tạo EOR</span></Space>,
              children: (
                <Space direction="vertical" size="middle" className="w-full">
                  <Alert
                    type="info"
                    showIcon
                    message="Upload file EOR_15122026 để chuyển sang format EOR 10102026."
                    description="ESTIMATE NO. = RP741 + YYMMDD (DATE OF EST) + SEQ container; ESTIMATE_DATE = DATE OF EST theo format YYYYMMDD + 11. Dùng ô tìm kiếm để lọc CONT; nút Xuất Excel sẽ xuất các dòng đang hiển thị và lưu vào lịch sử."
                  />
                  <Space wrap>
                    <Upload beforeUpload={handleSitUpload} showUploadList={false} accept=".xls,.xlsx">
                      <Button icon={<UploadOutlined />} loading={sitUploading}>Chọn file EOR</Button>
                    </Upload>
                    {sitFileName && <Tag color="cyan">{sitFileName}</Tag>}
                    <Input
                      allowClear
                      prefix={<SearchOutlined />}
                      placeholder="Tìm số CONT / ESTIMATE NO."
                      value={sitSearch}
                      onChange={e => setSitSearch(e.target.value)}
                      style={{ width: 280 }}
                    />
                    <Tag color="cyan">Tìm thấy: {filteredSitRows.length}/{sitRows.length}</Tag>
                    <Tag color="orange">RP741 mặc định</Tag>
                    <Tag color="blue">ESTIMATE_DATE + 11 mặc định</Tag>
                  </Space>
                  <Table
                    rowKey="_key"
                    size="small"
                    bordered
                    pagination={{ pageSize: 20, showSizeChanger: true, pageSizeOptions: [20, 50, 100] }}
                    scroll={{ x: 1500 }}
                    dataSource={filteredSitRows}
                    locale={{ emptyText: sitRows.length ? 'Không tìm thấy CONT phù hợp' : 'Chưa có dữ liệu. Hãy chọn file EOR.' }}
                    columns={SIT_PREVIEW_COLUMNS}
                  />
                </Space>
              ),
            },
            {
              key: 'history',
              label: <Space size={6}><HistoryOutlined /><span>Lịch sử tạo EOR</span><Tag color="blue">{sitHistory.length}</Tag></Space>,
              children: (
                <Space direction="vertical" size="middle" className="w-full">
                  <Alert
                    type="info"
                    showIcon
                    message="Lịch sử lưu lại mỗi lần xuất EOR theo tab sản lượng hiện tại."
                    description="Xem chi tiết, nạp lại dữ liệu, sửa nội dung hoặc xóa bản ghi."
                  />
                  <Space wrap>
                    <Button icon={<HistoryOutlined />} onClick={loadSitHistory} loading={sitHistoryLoading}>
                      Tải lại
                    </Button>
                    <Button type="primary" onClick={() => setSitPane('create')}>
                      Tạo EOR mới
                    </Button>
                  </Space>
                  <Table
                    rowKey="_id"
                    size="small"
                    bordered
                    loading={sitHistoryLoading}
                    pagination={{ pageSize: 20, showSizeChanger: true }}
                    dataSource={sitHistory}
                    scroll={{ x: 1100 }}
                    locale={{ emptyText: 'Chưa có lịch sử tạo EOR' }}
                    columns={[
                      { title: 'TÊN EOR', dataIndex: 'name', key: 'name', width: 220, ellipsis: true },
                      { title: 'FILE NGUỒN', dataIndex: 'sourceFile', key: 'sourceFile', width: 220, ellipsis: true, render: v => v || '-' },
                      { title: 'ESTIMATE_DATE', dataIndex: 'estimateDate', key: 'estimateDate', width: 150 },
                      { title: 'SỐ DÒNG', dataIndex: 'rowCount', key: 'rowCount', width: 100, align: 'center' },
                      { title: 'NGÀY TẠO', dataIndex: 'createdAt', key: 'createdAt', width: 170, render: v => (v ? dayjs(v).format('DD/MM/YYYY HH:mm') : '') },
                      {
                        title: 'HÀNH ĐỘNG',
                        key: 'action',
                        width: 220,
                        fixed: 'right',
                        render: (_, record) => (
                          <Space size={4}>
                            <Tooltip title="Xem chi tiết">
                              <Button size="small" icon={<EyeOutlined />} onClick={() => openSitHistoryView(record)} />
                            </Tooltip>
                            <Tooltip title="Nạp vào phiếu tạo EOR">
                              <Button size="small" icon={<CopyOutlined />} onClick={() => loadSitHistoryRows(record)} />
                            </Tooltip>
                            <Tooltip title="Sửa">
                              <Button size="small" icon={<EditOutlined />} onClick={() => openSitHistoryEdit(record)} />
                            </Tooltip>
                            <Popconfirm
                              title="Xóa bản ghi EOR này?"
                              okText="Xóa"
                              cancelText="Hủy"
                              onConfirm={() => deleteSitHistory(record)}
                            >
                              <Button size="small" danger icon={<DeleteOutlined />} />
                            </Popconfirm>
                          </Space>
                        ),
                      },
                    ]}
                  />
                </Space>
              ),
            },
          ]}
        />
      </Modal>

      <Modal
        title={<Space><EyeOutlined /><span>Chi tiết EOR: {sitViewHistory?.name || ''}</span></Space>}
        open={sitViewOpen}
        onCancel={() => setSitViewOpen(false)}
        onOk={() => {
          if (!sitViewHistory) return
          XLSXStyle.writeFile(
            buildSitWorkbook(sitViewHistory.rows || []),
            `${String(sitViewHistory.name || 'EOR').replace(/[\\/:*?"<>|]/g, '_')}.xlsx`
          )
        }}
        okText="Xuất Excel bản này"
        cancelText="Đóng"
        okButtonProps={{ icon: <ExportOutlined /> }}
        width={1400}
        style={{ top: 20 }}
        destroyOnHidden
      >
        <Alert
          className="mb-3"
          type="info"
          showIcon
          message={`File nguồn: ${sitViewHistory?.sourceFile || '-'} | ESTIMATE_DATE: ${sitViewHistory?.estimateDate || '-'} | ${(sitViewHistory?.rows || []).length} dòng`}
        />
        <Table
          rowKey="_key"
          size="small"
          bordered
          pagination={{ pageSize: 20, showSizeChanger: true }}
          scroll={{ x: 1500, y: 520 }}
          dataSource={sitViewHistory?.rows || []}
          columns={SIT_PREVIEW_COLUMNS}
        />
      </Modal>

      <Modal
        title={<Space><EditOutlined /><span>Sửa lịch sử EOR: {sitEditingHistory?.name || ''}</span></Space>}
        open={sitEditOpen}
        onOk={saveSitHistoryEdit}
        onCancel={() => setSitEditOpen(false)}
        okText="Lưu thay đổi"
        cancelText="Hủy"
        confirmLoading={sitHistorySaving}
        okButtonProps={{ icon: <SaveOutlined /> }}
        width={1400}
        style={{ top: 20 }}
        destroyOnHidden
      >
        <Form form={sitHistoryForm} layout="vertical">
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="name" label="Tên EOR" rules={[{ required: true, message: 'Nhập tên EOR' }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="sourceFile" label="File nguồn">
                <Input />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="estimateDate" label="ESTIMATE_DATE">
                <Input placeholder="VD: 2026121511" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
        <Alert
          className="mb-3"
          type="info"
          showIcon
          message="Có thể sửa trực tiếp từng ô dữ liệu bên dưới. HOUR luôn xuất ra 1 khi xuống Excel."
        />
        <Table
          rowKey="_key"
          size="small"
          bordered
          pagination={false}
          scroll={{ x: 1800, y: 480 }}
          dataSource={sitEditingRows}
          columns={SIT_PREVIEW_COLUMNS.map(col => ({
            ...col,
            render: (_, record) => (
              <Input
                size="small"
                value={record[col.dataIndex] ?? ''}
                onChange={e => updateSitEditingRow(record._key, col.dataIndex, e.target.value)}
              />
            ),
          }))}
        />
      </Modal>

      <Modal
        title={editing ? 'Sửa container' : 'Thêm container'}
        open={modalOpen}
        onOk={handleSave}
        onCancel={() => { form.resetFields(); setModalOpen(false); setEditing(null) }}
        okText={editing ? 'Cập nhật' : 'Thêm'}
        cancelText="Hủy"
        confirmLoading={saving}
        okButtonProps={{ icon: <SaveOutlined /> }}
        width={700}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="containerNo" label="CONT" rules={[{ required: true, message: 'Nhập số container' }]}>
                <Input placeholder="VD: WHSU2013282" onInput={e => { e.target.value = e.target.value.toUpperCase() }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="sztp" label="SZTP">
                <Input placeholder="VD: 2200" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={6}>
              <Form.Item name="nBg" label="N - BG">
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="nApr" label="N - APR">
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item name="nSc" label="N - SC">
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear />
              </Form.Item>
            </Col>
            {(editing ? (editing.kind === 'reefer') : (activeKind === 'reefer')) ? (
              <Col span={6}>
                <Form.Item name="nVs" label="N - VS">
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear />
                </Form.Item>
              </Col>
            ) : (
              <Col span={6}>
                <Form.Item name="nComplete" label="N - COMPLETE">
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear />
                </Form.Item>
              </Col>
            )}
          </Row>
          {(editing ? (editing.kind === 'reefer') : (activeKind === 'reefer')) ? (
            <Row gutter={12}>
              <Col span={6}>
                <Form.Item name="nPti" label="N - PTI">
                  <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} allowClear />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item name="nGuiHinh" label="N - GỬI HÌNH">
                  <Input placeholder="VD: R" />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item name="tienApr" label="TIEN - APR">
                  <Input placeholder="VD: 6.375" />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item name="tienHt" label="TIEN - HT">
                  <Input placeholder="VD: 6.38" />
                </Form.Item>
              </Col>
            </Row>
          ) : (
            <>
              <Form.Item name="remark" label="LOẠI" initialValue={DEFAULT_REMARK}>
                <Select options={REMARK_SELECT_OPTIONS} placeholder="Chọn LOẠI" />
              </Form.Item>
              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item name="tienApr" label="TIEN - APR">
                    <Input placeholder="VD: 1.250.000" />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item name="tienHt" label="TIEN - HT">
                    <Input placeholder="VD: 1.000.000" />
                  </Form.Item>
                </Col>
              </Row>
            </>
          )}
          {(editing ? (editing.kind === 'reefer') : (activeKind === 'reefer')) ? (
            <>
              <Form.Item name="chiTietApp" label="CHI TIẾT APP">
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} placeholder="Chi tiết APP..." />
              </Form.Item>
              <Form.Item name="chiTietBg" label="CHI TIẾT BG">
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} placeholder="Nhập chi tiết báo giá..." />
              </Form.Item>
            </>
          ) : (
            <>
              <Form.Item name="chiTietSc" label="CHI TIẾT SC">
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} placeholder="Chi tiết SC (lấy từ kết quả chuyển EST)" />
              </Form.Item>
              <Form.Item name="chiTietBg" label="CHI TIẾT BG">
                <Input.TextArea autoSize={{ minRows: 2, maxRows: 5 }} placeholder="Nhập chi tiết báo giá..." />
              </Form.Item>
              <Button
                icon={<CheckSquareOutlined />}
                onClick={openEditItFromBg}
                disabled={!editing}
                block
              >
                Chọn IT từ CHI TIẾT BG → cập nhật CHI TIẾT SC
              </Button>
            </>
          )}
        </Form>
      </Modal>

      <Modal
        title={<Space><CheckSquareOutlined /><span>Chọn IT từ CHI TIẾT BG</span></Space>}
        open={editItOpen}
        onCancel={() => setEditItOpen(false)}
        onOk={applyEditIt}
        okText="Cập nhật CHI TIẾT SC"
        cancelText="Hủy"
        width={760}
        destroyOnHidden
      >
        <Alert
          className="mb-3"
          type="info"
          showIcon
          message="Tick vào các IT muốn đưa sang CHI TIẾT SC. Bỏ tick sẽ đưa vào KO APP."
        />
        <div className="mb-3 flex items-center justify-between rounded border border-blue-200 bg-blue-50 px-3 py-2">
          <span style={{ fontWeight: 600 }}>Vệ sinh — thêm "{VS_SAN_PREFIX}" trước nội dung</span>
          <Switch checked={editItVeSinh} onChange={setEditItVeSinh} checkedChildren="BẬT" unCheckedChildren="TẮT" />
        </div>
        <Checkbox.Group
          className="w-full"
          value={editItItems.map((_, i) => i).filter(i => editItChecks[i] !== false)}
          onChange={keys => {
            const next = {}
            editItItems.forEach((_, i) => { next[i] = keys.includes(i) })
            setEditItChecks(next)
          }}
          options={editItItems.map((it, i) => ({
            value: i,
            label: (
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                <b>IT {i + 1}</b>: {it.line}
              </div>
            ),
          }))}
        />
        <div className="mt-3 rounded border bg-gray-50 p-2 text-xs" style={{ whiteSpace: 'pre-wrap' }}>
          <span style={{ color: '#888' }}>Kết quả CHI TIẾT SC: </span>
          {withVeSinhPrefix(buildChiTietTextFromItems(editItItems, editItChecks), editItVeSinh)}
        </div>
      </Modal>
    </Space>
  )
}

export default SanLuongHT
