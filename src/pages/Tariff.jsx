import { useState, useEffect, useMemo, useRef } from 'react'
import XLSX from 'xlsx-js-style'
import {
  Card, Button, Space, Typography, Input, Table, Tag, Select, Modal, Popconfirm,
  message, Alert, Upload, Empty, Spin, Tooltip, Row, Col, Divider, Progress, Switch,
} from 'antd'
import {
  UploadOutlined, FileExcelOutlined, SearchOutlined, TranslationOutlined,
  EditOutlined, DeleteOutlined, DownloadOutlined, ReloadOutlined, PlusOutlined,
  BookOutlined, CheckOutlined, InboxOutlined, CloudUploadOutlined, DisconnectOutlined,
} from '@ant-design/icons'
import api from '../services/api'
import { autoTranslate, dictKey, normalizeText } from '../services/tariffTranslate'
import { cellText, parseExcelFile } from '../services/tariffExcel'

const { Text } = Typography
const { Dragger } = Upload
const VI_HEADER = 'DESCRIPTION OF REPAIRER (TIẾNG VIỆT)'

function normalizeFile(f) {
  if (!f) return f
  const descriptionColumn = Number.isInteger(f.descriptionColumn) ? f.descriptionColumn
    : Number.isInteger(f.description_column) ? f.description_column : -1
  return {
    ...f,
    descriptionColumn,
    sourceFile: f.sourceFile || f.source_file || '',
    headerRow: f.headerRow ?? f.header_row ?? 0,
    headers: Array.isArray(f.headers) ? f.headers : [],
    rows: (f.rows || []).map(r => ({
      ...r,
      cells: Array.isArray(r.cells) ? r.cells : [],
      vi: r.vi || '',
      code: r.code || '',
      manual: Boolean(r.manual),
    })),
  }
}

function buildDictMap(items) {
  const map = {}
  for (const item of items || []) {
    const key = dictKey(item.source)
    if (key) map[key] = String(item.vietnamese ?? '').trim()
  }
  return map
}

function applyDictionary(rows, descriptionColumn, dictMap) {
  return (rows || []).map(row => {
    if (row.manual) return row
    const desc = descriptionColumn >= 0 ? cellText(row.cells?.[descriptionColumn]) : ''
    const { vi } = autoTranslate(desc, dictMap)
    return { ...row, vi, manual: false }
  })
}

function highlightText(value, terms) {
  const text = String(value == null ? '' : value)
  if (!terms.length || !text) return text
  const parts = [text]
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(${escaped})`, 'gi')
    const next = []
    for (const part of parts) {
      if (typeof part !== 'string') { next.push(part); continue }
      let last = 0
      let m
      while ((m = re.exec(part))) {
        if (m.index > last) next.push(part.slice(last, m.index))
        next.push(<mark key={`${term}-${m.index}`} style={{ background: '#ffe58f', padding: 0 }}>{m[0]}</mark>)
        last = m.index + m[0].length
        if (m[0].length === 0) re.lastIndex++
      }
      if (last < part.length) next.push(part.slice(last))
    }
    parts.length = 0
    parts.push(...next)
  }
  return parts
}

function Tariff() {
  const [files, setFiles] = useState([])
  const [dictionary, setDictionary] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [fileSearch, setFileSearch] = useState('')
  const [searchText, setSearchText] = useState('')
  const [searchColumn, setSearchColumn] = useState('all')
  const [groupByCode, setGroupByCode] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadName, setUploadName] = useState('')
  const [nameTouched, setNameTouched] = useState(false)
  const [parsed, setParsed] = useState(null)
  const [parsing, setParsing] = useState(false)
  const [uploadTranslated, setUploadTranslated] = useState(false)
  const [saving, setSaving] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [dictOpen, setDictOpen] = useState(false)
  const [dictSearch, setDictSearch] = useState('')
  const [newEn, setNewEn] = useState('')
  const [newVi, setNewVi] = useState('')
  const [editRow, setEditRow] = useState(null)
  const [editField, setEditField] = useState('vi')
  const [editRowSpecific, setEditRowSpecific] = useState(false)
  const [editValue, setEditValue] = useState('')
  const [translatingOnline, setTranslatingOnline] = useState(false)
  const [onlineProgress, setOnlineProgress] = useState({ done: 0, total: 0 })
  const fileInputRef = useRef(null)
  const dictFileInputRef = useRef(null)
  const commitLockRef = useRef(false)

  const dictMap = useMemo(() => buildDictMap(dictionary), [dictionary])
  const activeFile = files.find(f => f.id === activeId) || null

  const loadAll = async () => {
    setLoading(true)
    try {
      const [filesRes, dictRes] = await Promise.all([
        api.get('/tariff/files'),
        api.get('/tariff/dictionary'),
      ])
      const list = (Array.isArray(filesRes.data) ? filesRes.data : []).map(normalizeFile)
      setFiles(list)
      setDictionary(Array.isArray(dictRes.data) ? dictRes.data : [])
      setActiveId(prev => (prev && list.some(f => f.id === prev) ? prev : (list[0]?.id || null)))
      setLoadError('')
    } catch (err) {
      setLoadError(err?.response?.data?.message || err.message || 'Không tải được dữ liệu TARIFF')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    queueMicrotask(() => { loadAll() })
  }, [])

  const persistFile = async (id, patch) => {
    const res = await api.put(`/tariff/files/${id}`, patch)
    const updated = normalizeFile(res.data)
    setFiles(prev => prev.map(f => (f.id === id ? updated : f)))
    return updated
  }

  const saveDictionaryEntries = async (entries) => {
    const res = await api.put('/tariff/dictionary', { items: entries })
    const next = Array.isArray(res.data?.items) ? res.data.items : dictionary
    setDictionary(next)
    return next
  }

  const refreshTranslations = async (nextDictMap, targetFiles = files) => {
    const updates = []
    for (const f of targetFiles) {
      const nextRows = applyDictionary(f.rows, f.descriptionColumn, nextDictMap)
      if (JSON.stringify(nextRows) !== JSON.stringify(f.rows)) {
        updates.push({ id: f.id, rows: nextRows })
      }
    }
    for (const u of updates) {
      try { await persistFile(u.id, { rows: u.rows }) } catch { /* giữ bản dịch trên giao diện */ }
    }
  }

  const handlePickExcel = async (file) => {
    if (!file) return false
    setParsing(true)
    setUploadTranslated(false)
    try {
      const result = await parseExcelFile(file)
      setParsed(result)
      if (!nameTouched) setUploadName(result.name)
      message.success(`Đã đọc ${result.rows.length} dòng, ${result.headers.length} cột`)
    } catch (err) {
      setParsed(null)
      message.error('Không đọc được file: ' + err.message)
    } finally {
      setParsing(false)
    }
    return false
  }

  const closeUpload = () => {
    setUploadOpen(false)
    setParsed(null)
    setUploadTranslated(false)
    setUploadName('')
    setNameTouched(false)
  }

  const handleUploadSelectColumn = (value) => {
    const col = Number(value)
    setParsed(prev => (prev ? { ...prev, descriptionColumn: col } : prev))
    setUploadTranslated(false)
  }

  const handleUploadTranslate = () => {
    if (!parsed) return
    if (parsed.descriptionColumn < 0) return message.warning('Chọn cột cần dịch trước')
    const rows = applyDictionary(parsed.rows, parsed.descriptionColumn, dictMap)
    const count = rows.filter(r => r.vi).length
    setParsed(prev => (prev ? { ...prev, rows } : prev))
    setUploadTranslated(true)
    message.success(`Đã dịch ${count}/${rows.length} dòng. Bấm "Lưu file" để lưu cột tiếng Việt kề bên cột gốc.`)
  }

  const submitUpload = async () => {
    if (!parsed) return
    const name = uploadName.trim() || parsed.name
    setSaving(true)
    try {
      const rows = applyDictionary(parsed.rows, parsed.descriptionColumn, dictMap)
      const res = await api.post('/tariff/files', {
        name,
        sourceFile: parsed.sourceFile,
        headers: parsed.headers,
        descriptionColumn: parsed.descriptionColumn,
        headerRow: parsed.headerRow,
        rows,
      })
      const created = normalizeFile(res.data)
      setFiles(prev => [created, ...prev])
      setActiveId(created.id)
      setSearchText('')
      setSearchColumn('all')
      setPage(1)
      closeUpload()
      message.success(`Đã thêm file "${name}" (${rows.length} dòng)`)
    } catch (err) {
      message.error(err?.response?.data?.message || err.message || 'Lưu file thất bại')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteFile = async (file) => {
    try {
      await api.delete(`/tariff/files/${file.id}`)
      const next = files.filter(f => f.id !== file.id)
      setFiles(next)
      if (activeId === file.id) setActiveId(next[0]?.id || null)
      message.success(`Đã xóa "${file.name}"`)
    } catch (err) {
      message.error(err?.response?.data?.message || 'Xóa thất bại')
    }
  }

  const handleRename = async () => {
    if (!activeFile) return
    const name = renameValue.trim()
    if (!name) return message.warning('Nhập tên file')
    try {
      await persistFile(activeFile.id, { name })
      setRenameOpen(false)
      message.success('Đã đổi tên')
    } catch (err) {
      message.error(err?.response?.data?.message || 'Đổi tên thất bại')
    }
  }

  const handleChangeDescriptionColumn = async (value) => {
    if (!activeFile) return
    const col = Number(value)
    const rows = col >= 0 ? applyDictionary(activeFile.rows, col, dictMap) : activeFile.rows
    await persistFile(activeFile.id, { descriptionColumn: col, rows })
    message.success(col >= 0 ? 'Đã cập nhật cột cần dịch' : 'Đã ẩn cột Tiếng Việt')
  }

  const startEditCell = (rowIndex, field = 'vi', rowSpecific = false) => {
    if (!activeFile) return
    setEditRow(rowIndex)
    setEditField(field)
    setEditRowSpecific(rowSpecific)
    setEditValue(String((activeFile.rows[rowIndex] || {})[field] || ''))
  }

  const detachCodeFromRow = async (rowIndex) => {
    if (!activeFile) return
    const code = String(activeFile.rows[rowIndex]?.code || '').trim()
    const nextRows = activeFile.rows.map((r, i) => (
      i === rowIndex ? { ...r, code: '' } : r
    ))
    try {
      await persistFile(activeFile.id, { rows: nextRows })
      message.success(code ? `Đã tách 1 dòng khỏi cụm "${code}"` : 'Đã xóa mã của dòng này')
    } catch (err) {
      message.error(err?.response?.data?.message || 'Tách cụm thất bại')
    }
  }

  const commitEditCell = async () => {
    if (!activeFile || editRow === null || commitLockRef.current) return
    commitLockRef.current = true
    const idx = editRow
    const field = editField
    const value = editValue.trim()
    try {
      if (field === 'code') {
        const nextRows = activeFile.rows.map((r, i) => (
          i === idx ? { ...r, code: value } : r
        ))
        await persistFile(activeFile.id, { rows: nextRows })
      } else {
        const source = activeFile.descriptionColumn >= 0
          ? cellText(activeFile.rows[idx]?.cells?.[activeFile.descriptionColumn])
          : ''
        const nextRows = activeFile.rows.map((r, i) => (
          i === idx ? { ...r, vi: value, manual: Boolean(value) } : r
        ))
        if (source) {
          const nextDict = dictionary.filter(d => dictKey(d.source) !== dictKey(source))
          nextDict.push({ source, vietnamese: value })
          await saveDictionaryEntries(nextDict.map(d => ({ source: d.source, vietnamese: d.vietnamese })))
          const nextMap = buildDictMap(nextDict)
          // Đồng bộ bản dịch cho các dòng cùng mô tả (chưa sửa tay) trong tất cả file
          for (const f of files) {
            const updated = applyDictionary(f.id === activeFile.id ? nextRows : f.rows, f.descriptionColumn, nextMap)
            if (JSON.stringify(updated) !== JSON.stringify(f.rows)) {
              if (f.id === activeFile.id) setFiles(prev => prev.map(x => (x.id === f.id ? { ...x, rows: updated } : x)))
              persistFile(f.id, { rows: updated }).catch(() => {})
            }
          }
        } else {
          await persistFile(activeFile.id, { rows: nextRows })
        }
      }
      setEditRow(null)
      setEditRowSpecific(false)
      message.success(field === 'code' ? 'Đã lưu mã' : 'Đã lưu bản dịch')
    } catch (err) {
      message.error(err?.response?.data?.message || 'Lưu thất bại')
    } finally {
      commitLockRef.current = false
    }
  }

  const handleRetranslate = async () => {
    if (!activeFile) return
    if (activeFile.descriptionColumn < 0) return message.warning('Chưa chọn cột cần dịch')
    const rows = applyDictionary(activeFile.rows, activeFile.descriptionColumn, dictMap)
    await persistFile(activeFile.id, { rows })
    message.success('Đã áp dụng lại từ điển cho các dòng chưa sửa tay')
  }

  const handleOnlineTranslate = async () => {
    if (!activeFile) return
    if (activeFile.descriptionColumn < 0) {
      return message.warning('Chọn cột DESCRIPTION OF REPAIRER trước khi dịch')
    }
    const descCol = activeFile.descriptionColumn
    const unique = [...new Set(
      activeFile.rows.map(r => cellText(r.cells?.[descCol])).filter(d => d && !autoTranslate(d, dictMap).vi)
    )].slice(0, 300)
    if (!unique.length) return message.info('Tất cả mô tả đã có bản dịch')

    setTranslatingOnline(true)
    setOnlineProgress({ done: 0, total: unique.length })
    const entries = []
    let consecutiveFail = 0
    for (const src of unique) {
      try {
        const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(src.slice(0, 480))}&langpair=en|vi`, {
          signal: AbortSignal.timeout(8000),
        })
        const json = res.ok ? await res.json() : null
        const vi = String(json?.responseData?.translatedText || '').trim()
        if (vi && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(vi)) {
          entries.push({ source: src, vietnamese: vi })
          consecutiveFail = 0
        } else {
          consecutiveFail++
        }
      } catch {
        consecutiveFail++
      }
      setOnlineProgress({ done: entries.length + consecutiveFail, total: unique.length })
      if (consecutiveFail >= 3 && entries.length === 0) break
    }
    setTranslatingOnline(false)
    if (entries.length) {
      const next = [...dictionary.filter(d => !entries.some(e => dictKey(e.source) === dictKey(d.source))), ...entries]
      const saved = await saveDictionaryEntries(next.map(d => ({ source: d.source, vietnamese: d.vietnamese })))
      await refreshTranslations(buildDictMap(saved))
      message.success(`Đã dịch online ${entries.length} mô tả và lưu vào từ điển`)
    } else {
      message.warning('Không dịch online được. Kiểm tra kết nối mạng hoặc nhập bản dịch thủ công / thêm vào từ điển.')
    }
  }

  const terms = useMemo(() => normalizeText(searchText).split(/\s+/).filter(Boolean), [searchText])

  const displayRows = useMemo(() => {
    if (!activeFile) return []
    let rows = (activeFile.rows || []).map((r, i) => ({ ...r, _index: i }))
    if (terms.length) {
      rows = rows.filter(r => {
        let haystack
        if (searchColumn === 'all') haystack = [r.code || '', ...(r.cells || []), r.vi || ''].join(' ')
        else if (searchColumn === '__vi') haystack = r.vi || ''
        else if (searchColumn === '__code') haystack = r.code || ''
        else haystack = cellText(r.cells?.[Number(searchColumn)])
        const n = normalizeText(haystack)
        return terms.every(t => n.includes(t))
      })
    }

    if (groupByCode) {
      rows = [...rows].sort((a, b) => {
        const ca = String(a.code || '').trim()
        const cb = String(b.code || '').trim()
        if (!ca && !cb) return a._index - b._index
        if (!ca) return 1
        if (!cb) return -1
        return ca.localeCompare(cb, 'vi', { numeric: true, sensitivity: 'base' }) || a._index - b._index
      })
    }
    return rows
  }, [activeFile, terms, searchColumn, groupByCode])

  const codeCounts = useMemo(() => {
    const map = new Map()
    if (!groupByCode) return map
    for (const r of displayRows) {
      const c = String(r.code || '').trim()
      if (c) map.set(c, (map.get(c) || 0) + 1)
    }
    return map
  }, [displayRows, groupByCode])

  const safePage = Math.min(page, Math.max(1, Math.ceil(displayRows.length / pageSize)))

  // Tính rowspan trên từng trang để cụm mã không bị vỡ khi sang trang
  const pageRows = useMemo(() => {
    const slice = displayRows.slice((safePage - 1) * pageSize, safePage * pageSize)
    return slice.map((r, idx) => {
      const c = String(r.code || '').trim()
      const isGrouped = groupByCode && Boolean(c)
      const isFirstInGroup = isGrouped && (idx === 0 || String(slice[idx - 1].code || '').trim() !== c)
      let _codeSpan = 0
      if (isFirstInGroup) {
        let n = 1
        while (idx + n < slice.length && String(slice[idx + n].code || '').trim() === c) n++
        _codeSpan = n
      } else if (!isGrouped) {
        _codeSpan = 1
      }
      return {
        ...r,
        _codeSpan,
        _groupStart: isFirstInGroup && idx > 0,
        _groupCount: isGrouped ? (codeCounts.get(c) || 1) : 0,
      }
    })
  }, [displayRows, safePage, pageSize, groupByCode, codeCounts])

  const columns = (() => {
    if (!activeFile) return []
    const descCol = activeFile.descriptionColumn
    const headers = activeFile.headers || []
    const viCol = {
      title: (
        <Space size={4}>
          <TranslationOutlined style={{ color: '#389e0d' }} />
          <Text strong>Tiếng Việt</Text>
          <Tag color="green">Dịch</Tag>
        </Space>
      ),
      key: '__vi',
      width: 360,
      render: (_, r) => {
        if (editRow === r._index && editField === 'vi') {
          return (
            <Input.TextArea
              autoSize={{ minRows: 1, maxRows: 4 }}
              value={editValue}
              autoFocus
              onChange={e => setEditValue(e.target.value)}
              onBlur={commitEditCell}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitEditCell() }
                if (e.key === 'Escape') { setEditRow(null); setEditRowSpecific(false) }
              }}
            />
          )
        }
        return (
          <div
            className="cursor-pointer rounded px-1 py-0.5 hover:bg-green-50"
            title="Bấm để sửa bản dịch tiếng Việt"
            onClick={() => startEditCell(r._index, 'vi')}
          >
            {r.vi ? (
              <Text>{highlightText(r.vi, terms)}</Text>
            ) : (
              <Text type="secondary" italic>Chưa dịch — bấm để nhập</Text>
            )}
            {r.manual && <Tag color="purple" className="ml-1">Sửa tay</Tag>}
          </div>
        )
      },
    }

    const cols = [
      {
        title: 'STT',
        key: '__stt',
        width: 62,
        fixed: 'left',
        align: 'center',
        render: (_, r) => <Text type="secondary">{r._index + 1}</Text>,
      },
      {
        title: (
          <Space size={4}>
            <Text strong>MÃ</Text>
            <Tag color="gold">Tự điền</Tag>
            <Tooltip title="Các dòng trùng mã sẽ tự động gộp thành một cụm">
              <Text type="secondary" className="text-xs font-normal">Gộp cụm</Text>
            </Tooltip>
          </Space>
        ),
        key: '__code',
        width: 150,
        fixed: 'left',
        onCell: r => ({ rowSpan: r._codeSpan ?? 1 }),
        render: (_, r) => {
          if (!r._codeSpan) return null
          if (editRow === r._index && editField === 'code' && !editRowSpecific) {
            return (
              <Input
                size="small"
                value={editValue}
                autoFocus
                placeholder="Nhập mã..."
                onChange={e => setEditValue(e.target.value)}
                onBlur={commitEditCell}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); commitEditCell() }
                  if (e.key === 'Escape') { setEditRow(null); setEditRowSpecific(false) }
                }}
              />
            )
          }
          return (
            <div
              className="cursor-pointer rounded px-1 py-0.5 hover:bg-amber-50 min-h-[22px]"
              title={r._groupCount > 1
                ? `Cụm ${r._groupCount} dòng cùng mã — bấm để đổi mã cho dòng đầu cụm; dùng nút Tách để bỏ 1 dòng ra khỏi cụm`
                : 'Bấm để nhập / sửa mã'}
              onClick={() => startEditCell(r._index, 'code')}
            >
              {r.code ? (
                <Space size={4} wrap>
                  <Text strong>{highlightText(r.code, terms)}</Text>
                  {r._groupCount > 1 && <Tag color="gold" className="m-0">{r._groupCount} dòng</Tag>}
                </Space>
              ) : (
                <Text type="secondary" className="text-xs">Nhập mã</Text>
              )}
            </div>
          )
        },
      },
      {
        title: <Tooltip title="Đổi mã riêng hoặc bỏ 1 dòng ra khỏi cụm"><Text type="secondary" className="text-xs font-normal">Tách</Text></Tooltip>,
        key: '__codeAction',
        width: 82,
        fixed: 'left',
        align: 'center',
        render: (_, r) => {
          if (editRow === r._index && editField === 'code' && editRowSpecific) {
            return (
              <Input
                size="small"
                value={editValue}
                autoFocus
                placeholder="Mã mới..."
                onChange={e => setEditValue(e.target.value)}
                onBlur={commitEditCell}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); commitEditCell() }
                  if (e.key === 'Escape') { setEditRow(null); setEditRowSpecific(false) }
                }}
              />
            )
          }
          if (!r.code) return null
          return (
            <Space size={0}>
              <Tooltip title="Đổi mã riêng cho dòng này">
                <Button type="text" size="small" icon={<EditOutlined />} onClick={() => startEditCell(r._index, 'code', true)} />
              </Tooltip>
              <Tooltip title="Bỏ dòng này ra khỏi cụm (xóa mã)">
                <Button type="text" size="small" danger icon={<DisconnectOutlined />} onClick={() => detachCodeFromRow(r._index)} />
              </Tooltip>
            </Space>
          )
        },
      },
    ]
    headers.forEach((h, i) => {
      cols.push({
        title: (
          <Space size={4}>
            <span>{h || `Cột ${i + 1}`}</span>
            {i === descCol && <Tag color="blue">EN</Tag>}
          </Space>
        ),
        key: `c_${i}`,
        ...(i === descCol ? { width: 360 } : {}),
        ellipsis: true,
        render: (_, r) => {
          const val = cellText(r.cells?.[i])
          return (
            <Tooltip title={val || ''}>
              <span className={i === descCol ? 'font-medium' : ''}>{highlightText(val, terms)}</span>
            </Tooltip>
          )
        },
      })
      if (i === descCol) cols.push(viCol)
    })
    return cols
  })()

  const exportExcel = () => {
    if (!activeFile) return
    const descCol = activeFile.descriptionColumn
    const headers = activeFile.headers || []
    const outHeaders = ['MÃ']
    const viIndex = []
    headers.forEach((h, i) => {
      outHeaders.push(h || `Cột ${i + 1}`)
      if (i === descCol) { outHeaders.push(VI_HEADER); viIndex.push(outHeaders.length - 1) }
    })
    const aoa = displayRows.map(r => {
      const out = [r.code || '']
      ;(r.cells || []).forEach((c, i) => {
        out.push(c || '')
        if (i === descCol) out.push(r.vi || '')
      })
      return out
    })
    const ws = XLSX.utils.aoa_to_sheet([outHeaders, ...aoa])
    ws['!cols'] = outHeaders.map((_, i) => ({ wch: viIndex.includes(i) ? 65 : 32 }))
    for (let c = 0; c < outHeaders.length; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: 0, c })]
      if (cell) cell.s = { font: { bold: true, color: { rgb: viIndex.includes(c) ? 'FF137333' : 'FF1F2937' } }, fill: { fgColor: { rgb: viIndex.includes(c) ? 'FFE6F4EA' : 'FFF3F4F6' } } }
    }
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
    XLSX.writeFile(wb, `${activeFile.name.replace(/[\\/:*?"<>|]/g, '_')}.xlsx`)
    message.success(`Đã xuất ${displayRows.length} dòng`)
  }

  // --- Từ điển dịch ---
  const filteredDict = useMemo(() => {
    const q = normalizeText(dictSearch)
    return dictionary.filter(d => !q || normalizeText(d.source).includes(q) || normalizeText(d.vietnamese).includes(q))
  }, [dictionary, dictSearch])

  const addDictEntry = async () => {
    const source = newEn.trim()
    if (!source) return message.warning('Nhập mô tả tiếng Anh')
    await saveDictionaryEntries([{ source, vietnamese: newVi.trim() }])
    await refreshTranslations(buildDictMap([...dictionary.filter(d => dictKey(d.source) !== dictKey(source)), { source, vietnamese: newVi.trim() }]))
    setNewEn('')
    setNewVi('')
    message.success('Đã thêm vào từ điển')
  }

  const updateDictEntry = async (entry, field, value) => {
    const next = dictionary.map(d => (d.source === entry.source ? { ...d, [field]: value } : d))
    await saveDictionaryEntries(next.map(d => ({ source: d.source, vietnamese: d.vietnamese })))
    await refreshTranslations(buildDictMap(next))
  }

  const renameDictSource = async (entry, newSource) => {
    const target = newSource.trim()
    if (!target || target === entry.source) return
    if (dictionary.some(d => dictKey(d.source) === dictKey(target))) {
      return message.warning('Mô tả tiếng Anh này đã có trong từ điển')
    }
    const next = dictionary
      .filter(d => d.source !== entry.source)
      .concat([{ source: target, vietnamese: entry.vietnamese }])
    await api.post('/tariff/dictionary/delete', { sources: [entry.source] })
    const saved = await saveDictionaryEntries(next.map(d => ({ source: d.source, vietnamese: d.vietnamese })))
    await refreshTranslations(buildDictMap(saved))
    message.success('Đã cập nhật từ điển')
  }

  const deleteDictEntry = async (entry) => {
    await api.post('/tariff/dictionary/delete', { sources: [entry.source] })
    const next = dictionary.filter(d => d.source !== entry.source)
    setDictionary(next)
    await refreshTranslations(buildDictMap(next))
    message.success('Đã xóa khỏi từ điển')
  }

  const importDictionary = async (file) => {
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const matrix = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' })
      const items = matrix
        .map(r => ({ source: cellText(r[0]), vietnamese: cellText(r[1]) }))
        .filter(x => x.source)
      if (!items.length) return message.warning('Không tìm thấy dữ liệu (2 cột: Tiếng Anh, Tiếng Việt)')
      const next = [...dictionary.filter(d => !items.some(i => dictKey(i.source) === dictKey(d.source))), ...items]
      const saved = await saveDictionaryEntries(next.map(d => ({ source: d.source, vietnamese: d.vietnamese })))
      await refreshTranslations(buildDictMap(saved))
      message.success(`Đã nhập ${items.length} quy tắc từ điển`)
    } catch (err) {
      message.error('Không đọc được file từ điển: ' + err.message)
    }
    return false
  }

  const visibleFiles = files.filter(f => !fileSearch || normalizeText(f.name).includes(normalizeText(fileSearch)))

  const uploadPreviewRows = useMemo(
    () => (parsed?.rows || []).map((r, i) => ({ ...r, _index: i })),
    [parsed]
  )

  const uploadPreviewColumns = (() => {
    if (!parsed) return []
    const descCol = parsed.descriptionColumn
    const cols = [
      {
        title: 'STT', key: '__stt', width: 58, fixed: 'left', align: 'center',
        render: (_, r) => <Text type="secondary">{r._index + 1}</Text>,
      },
      {
        title: (
          <Space size={4}>
            <Text strong>MÃ</Text>
            <Tag color={parsed.codeColumnName ? 'gold' : 'default'} className="m-0">
              {parsed.codeColumnName ? 'Từ file' : 'Tự điền'}
            </Tag>
          </Space>
        ),
        key: '__code', width: 120, fixed: 'left',
        render: (_, r) => (r.code
          ? <Text strong>{r.code}</Text>
          : <Text type="secondary" className="text-xs">Nhập mã</Text>),
      },
    ]
    parsed.headers.forEach((h, i) => {
      cols.push({
        title: (
          <Space size={4}>
            <span>{h || `Cột ${i + 1}`}</span>
            {i === descCol && <Tag color="blue">Cần dịch</Tag>}
          </Space>
        ),
        key: `c_${i}`,
        width: i === descCol ? 340 : 130,
        ellipsis: true,
        render: (_, r) => {
          const val = cellText(r.cells?.[i])
          return <Tooltip title={val || ''}><span>{val}</span></Tooltip>
        },
      })
      if (i === descCol) {
        cols.push({
          title: (
            <Space size={4}>
              <TranslationOutlined style={{ color: '#389e0d' }} />
              <Text strong>Tiếng Việt</Text>
            </Space>
          ),
          key: '__vi',
          width: 340,
          render: (_, r) => (
            uploadTranslated
              ? (r.vi ? <Text>{r.vi}</Text> : <Text type="secondary" italic>(bỏ qua)</Text>)
              : <Text type="secondary" italic>Bấm "Dịch" để xem</Text>
          ),
        })
      }
    })
    return cols
  })()

  return (
    <Space direction="vertical" size="middle" className="w-full">
      {loadError && (
        <Alert
          type="error"
          showIcon
          message={loadError}
          description="Nếu đây là lần đầu dùng TARIFF, hãy chạy file supabase/tariff.sql trong Supabase SQL Editor để tạo bảng dữ liệu, sau đó bấm Tải lại."
          action={<Button size="small" onClick={loadAll}>Tải lại</Button>}
        />
      )}

      {/* Các file đã lưu nằm ngang trên cùng dạng tab */}
      <Card
        size="small"
        title={<Space><FileExcelOutlined style={{ color: '#389e0d' }} /><Text strong>File Tariff đã lưu</Text><Tag color="green">{files.length} file</Tag></Space>}
        extra={
          <Space wrap>
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Tìm tên file..."
              value={fileSearch}
              onChange={e => setFileSearch(e.target.value)}
              size="small"
              style={{ width: 220 }}
            />
            <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => setUploadOpen(true)}>
              Thêm file Excel
            </Button>
          </Space>
        }
      >
        <div className="flex items-stretch gap-2 overflow-x-auto pb-1" style={{ minHeight: 44 }}>
          {visibleFiles.map(f => (
            <div
              key={f.id}
              onClick={() => { setActiveId(f.id); setEditRow(null); setSearchText(''); setPage(1) }}
              className={`shrink-0 flex items-center gap-1.5 rounded-lg border px-3 py-1.5 cursor-pointer transition select-none ${
                f.id === activeId ? 'border-green-500 bg-green-50 shadow-sm' : 'border-gray-200 bg-white hover:bg-gray-50'
              }`}
              style={{ maxWidth: 340 }}
            >
              <FileExcelOutlined style={{ color: f.id === activeId ? '#389e0d' : '#8c8c8c' }} />
              <Tooltip title={f.name}>
                <Text strong ellipsis className="text-sm">{f.name}</Text>
              </Tooltip>
              <Tag className="m-0 text-xs">{f.rows?.length || 0} dòng</Tag>
              <Tooltip title="Đổi tên">
                <Button
                  type="text"
                  size="small"
                  icon={<EditOutlined />}
                  onClick={e => {
                    e.stopPropagation()
                    setRenameValue(f.name)
                    setRenameOpen(true)
                    setActiveId(f.id)
                  }}
                />
              </Tooltip>
              <Popconfirm
                title={`Xóa "${f.name}"?`}
                description="Dữ liệu file này sẽ bị xóa vĩnh viễn."
                okText="Xóa"
                cancelText="Hủy"
                onConfirm={e => { e?.stopPropagation?.(); handleDeleteFile(f) }}
              >
                <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={e => e.stopPropagation()} />
              </Popconfirm>
            </div>
          ))}
          {!visibleFiles.length && (
            <div className="flex items-center py-1">
              <Text type="secondary" className="text-sm">
                {files.length ? 'Không tìm thấy tên file' : 'Chưa có file Tariff — bấm "Thêm file Excel" để bắt đầu'}
              </Text>
            </div>
          )}
        </div>
      </Card>

      {!activeFile ? (
        <Card className="min-h-[360px] flex items-center justify-center">
          <Empty description="Chọn hoặc thêm file Excel Tariff để xem và dịch dữ liệu" />
        </Card>
      ) : (
        <Card
          size="small"
          title={
            <Space wrap>
              <Text strong className="text-base">{activeFile.name}</Text>
              <Tag color="green">{activeFile.rows?.length || 0} dòng</Tag>
              <Tag color="blue">{activeFile.headers?.length || 0} cột</Tag>
            </Space>
          }
          extra={
            <Space wrap>
              <Button size="small" icon={<BookOutlined />} onClick={() => setDictOpen(true)}>Từ điển ({dictionary.length})</Button>
              <Button size="small" icon={<CloudUploadOutlined />} loading={translatingOnline} onClick={handleOnlineTranslate}>
                Dịch online
              </Button>
              <Button size="small" icon={<ReloadOutlined />} onClick={handleRetranslate}>Dịch lại</Button>
              <Button size="small" icon={<DownloadOutlined />} type="primary" onClick={exportExcel}>
                Xuất Excel
              </Button>
            </Space>
          }
        >
          {translatingOnline && (
            <Alert
              type="info"
              showIcon
              className="mb-3"
              message={`Đang dịch online... ${onlineProgress.done}/${onlineProgress.total}`}
              action={<Progress percent={Math.round((onlineProgress.done / Math.max(1, onlineProgress.total)) * 100)} style={{ width: 160 }} />}
            />
          )}

          <Row gutter={[12, 12]} align="middle" className="mb-3">
            <Col span={24} md={14}>
              <Input
                allowClear
                size="large"
                prefix={<SearchOutlined />}
                placeholder="Tìm kiếm dữ liệu các cột (gõ nhiều từ cách nhau bằng dấu cách)..."
                value={searchText}
                onChange={e => { setSearchText(e.target.value); setPage(1) }}
              />
            </Col>
            <Col span={12} md={6}>
              <Select
                className="w-full"
                value={searchColumn}
                onChange={v => { setSearchColumn(v); setPage(1) }}
                options={[
                  { value: 'all', label: 'Tất cả các cột' },
                  { value: '__code', label: 'Cột MÃ' },
                  { value: '__vi', label: 'Cột Tiếng Việt' },
                  ...(activeFile.headers || []).map((h, i) => ({ value: String(i), label: h || `Cột ${i + 1}` })),
                ]}
              />
            </Col>
            <Col span={12} md={4} className="md:text-right">
              <Text type="secondary" className="block">
                {terms.length ? `Tìm thấy ${displayRows.length}/${activeFile.rows?.length || 0} dòng` : `Tổng ${activeFile.rows?.length || 0} dòng`}
              </Text>
              <div className="flex items-center justify-end gap-1.5 mt-1">
                <Switch size="small" checked={groupByCode} onChange={v => { setGroupByCode(v); setPage(1) }} />
                <Text type="secondary" className="text-xs">Gộp cùng MÃ</Text>
              </div>
            </Col>
          </Row>

          <Alert
            type="info"
            showIcon
            className="mb-3"
            message={
              <Space wrap>
                <span>Cột gốc dịch:</span>
                <Select
                  size="small"
                  style={{ minWidth: 260 }}
                  value={activeFile.descriptionColumn}
                  onChange={handleChangeDescriptionColumn}
                  options={[
                    { value: -1, label: '— Không dịch (ẩn cột Tiếng Việt) —' },
                    ...(activeFile.headers || []).map((h, i) => ({ value: i, label: h || `Cột ${i + 1}` })),
                  ]}
                />
                <Text type="secondary" className="text-xs">
                  {activeFile.descriptionColumn >= 0
                    ? 'Cột Tiếng Việt nằm ngay bên phải cột đã chọn · bấm để sửa bản dịch · bấm cột MÃ (sau STT) để tự điền mã'
                    : 'Chưa chọn cột dịch nên bảng không hiển thị cột Tiếng Việt'}
                </Text>
              </Space>
            }
          />

          <Divider className="my-2" />
          <Table
            size="small"
            rowKey="_index"
            dataSource={pageRows}
            columns={columns}
            loading={loading}
            pagination={{
              current: safePage,
              pageSize,
              total: displayRows.length,
              showSizeChanger: true,
              pageSizeOptions: [20, 50, 100],
              showTotal: total => `${total} dòng`,
              onChange: (p, ps) => { setPage(p); setPageSize(ps) },
            }}
            scroll={{ x: 1400 }}
            rowClassName={r => (r._groupStart ? 'tariff-group-start' : '')}
            locale={{ emptyText: 'Không có dữ liệu phù hợp' }}
          />
        </Card>
      )}

      {/* Modal thêm file Excel: đọc trước, chọn cột dịch, xem bảng, lưu */}
      <Modal
        open={uploadOpen}
        title={<Space><UploadOutlined /><Text strong>Thêm file Tariff Excel</Text></Space>}
        onCancel={closeUpload}
        width={1200}
        style={{ top: 24 }}
        okText="Lưu file"
        cancelText="Hủy"
        confirmLoading={saving}
        okButtonProps={{ disabled: !parsed }}
        onOk={submitUpload}
      >
        <Space direction="vertical" size="middle" className="w-full">
          <Dragger
            accept=".xls,.xlsx,.csv"
            beforeUpload={handlePickExcel}
            showUploadList={false}
            maxCount={1}
          >
            {parsing ? (
              <Spin tip="Đang đọc Excel..." />
            ) : (
              <div className="py-2">
                <p className="ant-upload-drag-icon" style={{ marginBottom: 8 }}><InboxOutlined /></p>
                <p className="ant-upload-text">{parsed ? `Đã chọn: ${parsed.sourceFile} — bấm hoặc kéo thả để đổi file` : 'Nhấn hoặc kéo thả file Excel vào đây'}</p>
                <p className="ant-upload-hint">.xls, .xlsx, .csv — đọc xong sẽ hiển thị bảng dữ liệu để bạn chọn cột cần dịch</p>
              </div>
            )}
          </Dragger>
          <input ref={fileInputRef} type="file" accept=".xls,.xlsx,.csv" hidden onChange={e => handlePickExcel(e.target.files?.[0])} />

          {parsed && (
            <>
              <Row gutter={[12, 12]} align="middle">
                <Col span={24} md={7}>
                  <Text strong className="block mb-1">Tên file / Tên bảng Tariff</Text>
                  <Input
                    placeholder="VD: 2027 REPAIR TARIFF (SIT-Dry)"
                    value={uploadName}
                    onChange={e => { setUploadName(e.target.value); setNameTouched(true) }}
                  />
                </Col>
                <Col span={24} md={10}>
                  <Text strong className="block mb-1">Cột cần dịch (cột tiếng Việt sẽ lưu kề bên cột này)</Text>
                  <Select
                    className="w-full"
                    value={parsed.descriptionColumn}
                    onChange={handleUploadSelectColumn}
                    options={[
                      { value: -1, label: '— Không dịch cột nào —' },
                      ...parsed.headers.map((h, i) => ({ value: i, label: h || `Cột ${i + 1}` })),
                    ]}
                  />
                </Col>
                <Col span={24} md={7} className="flex items-end">
                  <Button
                    type="primary"
                    ghost
                    icon={<TranslationOutlined />}
                    block
                    disabled={parsed.descriptionColumn < 0}
                    onClick={handleUploadTranslate}
                  >
                    {uploadTranslated ? 'Dịch lại cột này' : 'Dịch cột đã chọn'}
                  </Button>
                </Col>
              </Row>

              <Alert
                type={uploadTranslated ? 'success' : 'info'}
                showIcon
                message={`Đã đọc "${parsed.sourceFile}" — ${parsed.rows.length} dòng, ${parsed.headers.length} cột`}
                description={
                  <Space wrap size={4}>
                    <span>Cột cần dịch:</span>
                    <Tag color="blue">{parsed.descriptionColumn >= 0 ? parsed.headers[parsed.descriptionColumn] : 'Không dịch'}</Tag>
                    <Text type="secondary" className="text-xs">
                      {parsed.codeColumnName
                        ? `Đã gộp cột "${parsed.codeColumnName}" vào cột MÃ (sau STT) · `
                        : 'Có sẵn cột MÃ sau STT để tự điền · '}
                      {uploadTranslated
                        ? `đã dịch ${parsed.rows.filter(r => r.vi).length}/${parsed.rows.length} dòng, cột Tiếng Việt lưu ngay bên phải cột gốc`
                        : 'chọn cột cần dịch → bấm "Dịch cột đã chọn" → bấm "Lưu file"'}
                    </Text>
                  </Space>
                }
              />

              <div className="border rounded-lg overflow-hidden">
                <Table
                  size="small"
                  rowKey="_index"
                  dataSource={uploadPreviewRows}
                  columns={uploadPreviewColumns}
                  pagination={{ pageSize: 8, showSizeChanger: true, pageSizeOptions: [8, 20, 50], showTotal: total => `${total} dòng` }}
                  scroll={{ x: 'max-content', y: 360 }}
                  locale={{ emptyText: 'Không có dữ liệu' }}
                />
              </div>
            </>
          )}
        </Space>
      </Modal>

      {/* Modal đổi tên */}
      <Modal
        open={renameOpen}
        title="Đổi tên file Tariff"
        onCancel={() => setRenameOpen(false)}
        onOk={handleRename}
        okText="Lưu"
        cancelText="Hủy"
      >
        <Input
          value={renameValue}
          onChange={e => setRenameValue(e.target.value)}
          onPressEnter={handleRename}
          placeholder="Nhập tên mới"
        />
      </Modal>

      {/* Modal từ điển dịch */}
      <Modal
        open={dictOpen}
        title={<Space><BookOutlined /><Text strong>Từ điển dịch DESCRIPTION OF REPAIRER</Text><Tag color="green">{dictionary.length} quy tắc</Tag></Space>}
        onCancel={() => setDictOpen(false)}
        width={820}
        footer={[<Button key="ok" type="primary" onClick={() => setDictOpen(false)}>Xong</Button>]}
      >
        <Alert
          type="info"
          showIcon
          className="mb-3"
          message="Ưu tiên đối chiếu đúng cụm tiếng Anh trong từ điển này, nếu chưa có sẽ dịch bằng thuật ngữ sửa chữa container. Sửa ở đây sẽ cập nhật tất cả file."
        />
        <div className="rounded-lg bg-[#fafafa] p-3 mb-3">
          <Row gutter={8}>
            <Col span={11}>
              <Input placeholder="Mô tả tiếng Anh (DESCRIPTION OF REPAIRER)" value={newEn} onChange={e => setNewEn(e.target.value)} />
            </Col>
            <Col span={11}>
              <Input placeholder="Bản dịch tiếng Việt" value={newVi} onChange={e => setNewVi(e.target.value)} onPressEnter={addDictEntry} />
            </Col>
            <Col span={2}>
              <Button type="primary" icon={<PlusOutlined />} block onClick={addDictEntry} />
            </Col>
          </Row>
          <div className="mt-2 flex items-center justify-between">
            <input ref={dictFileInputRef} type="file" accept=".xls,.xlsx,.csv" hidden onChange={e => importDictionary(e.target.files?.[0])} />
            <Button size="small" icon={<UploadOutlined />} onClick={() => dictFileInputRef.current?.click()}>
              Nhập từ điển từ Excel (2 cột)
            </Button>
            <Text type="secondary" className="text-xs">Áp dụng ngay cho tất cả file</Text>
          </div>
        </div>
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Tìm mô tả hoặc bản dịch..."
          value={dictSearch}
          onChange={e => setDictSearch(e.target.value)}
          className="mb-3"
        />
        <Table
          size="small"
          rowKey="source"
          dataSource={filteredDict}
          pagination={{ pageSize: 8, showTotal: total => `${total} quy tắc` }}
          columns={[
            {
              title: 'DESCRIPTION OF REPAIRER (EN)', dataIndex: 'source', width: '48%',
              render: (_, r) => <Input key={`en-${r.source}`} defaultValue={r.source} onBlur={e => renameDictSource(r, e.target.value)} />,
            },
            {
              title: 'Tiếng Việt', dataIndex: 'vietnamese',
              render: (_, r) => <Input key={`vi-${r.source}-${r.vietnamese}`} defaultValue={r.vietnamese} onBlur={e => { if (e.target.value !== r.vietnamese) updateDictEntry(r, 'vietnamese', e.target.value) }} />,
            },
            {
              title: '', key: 'action', width: 50, align: 'center',
              render: (_, r) => (
                <Popconfirm title="Xóa quy tắc này?" okText="Xóa" cancelText="Hủy" onConfirm={() => deleteDictEntry(r)}>
                  <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                </Popconfirm>
              ),
            },
          ]}
        />
        <div className="mt-2">
          <Button size="small" icon={<CheckOutlined />} onClick={() => setDictOpen(false)}>Đóng</Button>
        </div>
      </Modal>
    </Space>
  )
}

export default Tariff
