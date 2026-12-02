import { useState, useEffect, useRef } from 'react'
import { Table, Button, Input, Select, Space, Tag, Modal, Form, Row, Col, Card, Divider, Popconfirm, message, Tooltip, Upload, DatePicker, Radio, AutoComplete, Spin, Image, Checkbox, Popover } from 'antd'
import { PlusOutlined, SearchOutlined, DeleteOutlined, EditOutlined, ExportOutlined, EyeOutlined, UploadOutlined, LockOutlined, CopyOutlined, FolderOpenOutlined, FilterOutlined } from '@ant-design/icons'
const XLSX = window.XLSX
import dayjs from 'dayjs'
const ensureBayPrefix = v => { const s = (v || '').toUpperCase().trim(); return s ? (s.startsWith('BAY ') ? s : 'BAY ' + s) : s }
import api from '../services/api'
import useSharedReference from '../hooks/useSharedReference'

const { Option } = Select

const getRefRowKey = (r, i) => `${i}|${r.containerNo || ''}|${r.shippingLine || ''}|${r.size || ''}|${r.year || ''}|${r.bay || ''}`

function ContainerManagement() {
  const [data, setData] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [searchText, setSearchText] = useState('')
  const searchTimerRef = useRef(null)
  const [filters, setFilters] = useState({ shippingLine: '', size: '', year: '', location: '', remark: '', locked: '' })
  const [dateRange, setDateRange] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [viewOpen, setViewOpen] = useState(false)
  const [viewItem, setViewItem] = useState(null)
  const [viewRefOpen, setViewRefOpen] = useState(false)
  const [referenceData, setReferenceData] = useSharedReference('container', 'ref', 'containerRef')
  const [selectedExportFields, setSelectedExportFields] = useState({
    containerNo: true,
    shippingLine: false,
    size: false,
    year: false,
    location: true,
    remark: true,
    bay: false,
    createdAt: false,
    listTau: false,
  })
  const [exportFieldOpen, setExportFieldOpen] = useState(false)

  const exportFieldLabels = {
    containerNo: 'Container No',
    shippingLine: 'Hãng tàu',
    size: 'Size',
    year: 'Năm',
    location: 'Phân Loại',
    remark: 'Ghi chú',
    bay: 'Bay',
    createdAt: 'Ngày tạo',
    listTau: 'List tàu',
  }

  const getActiveExportFields = () =>
    Object.entries(selectedExportFields).filter(([, v]) => v).map(([k]) => exportFieldLabels[k])
  const [addContainerNo, setAddContainerNo] = useState('')
  const [addShippingLine, setAddShippingLine] = useState('')
  const [addSize, setAddSize] = useState('')
  const [addYear, setAddYear] = useState('')
  const [addBay, setAddBay] = useState('')
  const [addLocation, setAddLocation] = useState('')
  const [addRemark, setAddRemark] = useState('')
  const [addFolderIn, setAddFolderIn] = useState('')
  const [addFolderSC, setAddFolderSC] = useState('')
  const [addHinhIn, setAddHinhIn] = useState(false)
  const [addHinhSC, setAddHinhSC] = useState(false)
  const [lockModalOpen, setLockModalOpen] = useState(false)
  const [lockDate, setLockDate] = useState(dayjs().format('YYYY-MM-DD'))
  const [lockShift, setLockShift] = useState('sáng')
  const [frequencies, setFrequencies] = useState({})
  const [locationHistory, setLocationHistory] = useState({})
  const [locationOptions, setLocationOptions] = useState([])
  const [modalLocationOptions, setModalLocationOptions] = useState([])
  const [locationList, setLocationList] = useSharedReference('global', 'location', 'locationList')
  const [remarkList, setRemarkList] = useSharedReference('global', 'remark', 'remarkList')
  const [locationListOpen, setLocationListOpen] = useState(false)
  const [remarkListOpen, setRemarkListOpen] = useState(false)
  const [editingListItem, setEditingListItem] = useState(null)
  const [listInputValue, setListInputValue] = useState('')
  const [refSearch, setRefSearch] = useState('')
  const [refOnlyDuplicates, setRefOnlyDuplicates] = useState(false)
  const [selectedRefKeys, setSelectedRefKeys] = useState([])
  const refDuplicateCounts = referenceData.reduce((acc, r) => {
    const no = String(r.containerNo || '').toUpperCase().trim()
    if (no) acc[no] = (acc[no] || 0) + 1
    return acc
  }, {})
  const referenceRows = referenceData.map((r, i) => ({
    ...r,
    _refKey: getRefRowKey(r, i),
    _dupCount: refDuplicateCounts[String(r.containerNo || '').toUpperCase().trim()] || 1,
  }))
  const filteredRefRows = referenceRows.filter(r => {
    if (refOnlyDuplicates && r._dupCount < 2) return false
    if (!refSearch) return true
    const q = refSearch.toUpperCase()
    return String(r.containerNo || '').toUpperCase().includes(q)
      || String(r.shippingLine || '').toUpperCase().includes(q)
      || String(r.size || '').toUpperCase().includes(q)
      || String(r.year || '').toUpperCase().includes(q)
      || String(r.bay || '').toUpperCase().includes(q)
  })
  const deleteSelectedRefs = () => {
    const keys = new Set(selectedRefKeys)
    setReferenceData(p => p.filter((r, i) => !keys.has(getRefRowKey(r, i))))
    setSelectedRefKeys([])
    message.success(`Đã xóa ${keys.size} container khỏi danh sách tồn`)
  }
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewData, setPreviewData] = useState([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewRowColors, setPreviewRowColors] = useState([])
  const [selectedRowKeys, setSelectedRowKeys] = useState([])
  const [imgPreviewOpen, setImgPreviewOpen] = useState(false)
  const [imgPreviewList, setImgPreviewList] = useState([])
  const [imgPreviewTitle, setImgPreviewTitle] = useState('')
  const [imgPreviewLoading, setImgPreviewLoading] = useState(false)
  const [addContainerOptions, setAddContainerOptions] = useState([])
  const suggestionTimerRef = useRef(null)
  const suggestionQueryRef = useRef('')
  const modalSuggestionTimerRef = useRef(null)
  const modalSuggestionQueryRef = useRef('')
  const [form] = Form.useForm()
  const searchRef = useRef(null)
  const addNoRef = useRef(null)
  const folderInHandlesRef = useRef([])
  const folderSCHandlesRef = useRef([])
  const [lockEditOpen, setLockEditOpen] = useState(false)
  const [lockEditing, setLockEditing] = useState(null)
  const [lockEditSubmitting, setLockEditSubmitting] = useState(false)
  const [lockEditForm] = Form.useForm()

  useEffect(() => {
    return () => {
      clearTimeout(searchTimerRef.current)
      clearTimeout(suggestionTimerRef.current)
      clearTimeout(modalSuggestionTimerRef.current)
    }
  }, [])

  const fetchData = (p, ps) => {
    queueMicrotask(() => setLoading(true))
    const params = { page: p || page, limit: ps || pageSize, sort: 'createdAt' }
    if (search) params.search = search
    if (filters.shippingLine) params.shippingLine = filters.shippingLine
    if (filters.size) params.size = filters.size
    if (filters.year) params.year = filters.year
    if (filters.location) params.location = filters.location
    if (filters.remark) params.remark = filters.remark
    if (filters.locked) params.locked = filters.locked
    if (dateRange && dateRange[0] && dateRange[1]) {
      params.dateFrom = dateRange[0].format('YYYY-MM-DD')
      params.dateTo = dateRange[1].format('YYYY-MM-DD')
    }
    api.get('/containers', { params }).then((res) => {
      setData(res.data.data)
      setTotal(res.data.total)
    }).catch(() => {
      message.error('Lỗi tải dữ liệu')
    }).finally(() => {
      setLoading(false)
    })
  }

  const fetchFrequencies = () => {
    const params = {}
    if (search) params.search = search
    if (filters.shippingLine) params.shippingLine = filters.shippingLine
    if (filters.size) params.size = filters.size
    if (filters.year) params.year = filters.year
    if (filters.location) params.location = filters.location
    if (filters.remark) params.remark = filters.remark
    if (filters.locked) params.locked = filters.locked
    if (dateRange && dateRange[0] && dateRange[1]) {
      params.dateFrom = dateRange[0].format('YYYY-MM-DD')
      params.dateTo = dateRange[1].format('YYYY-MM-DD')
    }
    api.get('/containers/frequencies', { params }).then(res => {
      setFrequencies(res.data)
    }).catch(() => {})
  }

  const fetchLocationHistory = () => {
    api.get('/containers/locations').then(res => setLocationHistory(res.data)).catch(() => {})
  }

  useEffect(() => {
    fetchData()
    fetchFrequencies()
    fetchLocationHistory()
  }, [page, pageSize, search, filters, dateRange])

  const openEdit = (record) => {
    setEditing(record)
    form.setFieldsValue({
      ...record,
      createdAt: record.createdAt ? dayjs(record.createdAt) : null,
    })
    setModalOpen(true)
  }

  const openView = (record) => {
    setViewItem(record)
    setViewOpen(true)
  }

  const handleAdd = async () => {
    if (!addContainerNo || !addShippingLine || !addSize) {
      message.warning('Nhập Container No, Hãng tàu và Size')
      return
    }
    try {
      const payload = {
        containerNo: addContainerNo,
        shippingLine: addShippingLine,
        size: addSize,
        year: addYear,
        bay: addBay,
        location: addLocation,
        remark: addRemark,
        folderIn: addFolderIn.split('; ')[0] || '',
        folderSC: addFolderSC.split('; ')[0] || '',
        folderSC2: addFolderSC.split('; ')[1] || '',
        hinhIn: addHinhIn,
        hinhSC: addHinhSC,
      }
      const res = await api.post('/containers', payload)
      message.success('Đã thêm container')
      setAddContainerNo('')
      setAddShippingLine('')
      setAddSize('')
      setAddYear('')
      setAddBay('')
      setAddLocation('')
      setAddRemark('')
      setAddHinhIn(false)
      setAddHinhSC(false)
      addNoRef.current?.focus()
      const lastPage = Math.ceil((total + 1) / pageSize)
      setPage(lastPage)
      fetchData(lastPage)
      fetchFrequencies()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi thêm container')
    }
  }

  const handleEditSubmit = async () => {
    try {
      const values = await form.validateFields()
      setSubmitting(true)
      const payload = {
        ...values,
        createdAt: values.createdAt ? values.createdAt.toISOString() : undefined,
      }
      await api.put(`/containers/${editing._id}`, payload)
      message.success('Cập nhật thành công')
      setModalOpen(false)
      fetchData()
      fetchFrequencies()
    } catch (e) {
      if (e.response) message.error(e.response.data?.message || 'Lỗi')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    try {
      await api.delete(`/containers/${id}`)
      message.success('Đã xóa container')
      fetchData()
      fetchFrequencies()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi xóa')
    }
  }

  const handleDeleteAll = async () => {
    try {
      const res = await api.delete('/containers/all')
      message.success(res.data.message)
      setData([])
      setTotal(0)
      setPage(1)
      fetchFrequencies()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi xóa tất cả')
    }
  }

  const checkFolderForContainer = async (handle, containerNo) => {
    if (!handle || !containerNo) return false
    try {
      const entries = []
      for await (const entry of handle.values()) {
        entries.push(entry)
      }
      return entries.some(e => e.kind === 'directory' && e.name.includes(containerNo))
    } catch {}
    return false
  }

  const autoCheckHinh = async (containerNo) => {
    const inResults = await Promise.all(folderInHandlesRef.current.map(h => checkFolderForContainer(h, containerNo)))
    const scResults = await Promise.all(folderSCHandlesRef.current.map(h => checkFolderForContainer(h, containerNo)))
    setAddHinhIn(inResults.some(Boolean))
    setAddHinhSC(scResults.some(Boolean))
  }

  const handlePickFolderIn = async () => {
    try {
      if (!window.showDirectoryPicker) return
      const dirHandle = await window.showDirectoryPicker()
      folderInHandlesRef.current = [...folderInHandlesRef.current, dirHandle]
      setAddFolderIn(prev => prev ? prev + '; ' + dirHandle.name : dirHandle.name)
      if (addContainerNo) autoCheckHinh(addContainerNo)
      if (data.length) scanFolders()
    } catch (err) {
      if (err.name !== 'AbortError') message.error('Không thể chọn folder')
    }
  }

  const handlePickFolderSC = async () => {
    try {
      if (!window.showDirectoryPicker) return
      const dirHandle = await window.showDirectoryPicker()
      folderSCHandlesRef.current = [...folderSCHandlesRef.current, dirHandle]
      setAddFolderSC(prev => prev ? prev + '; ' + dirHandle.name : dirHandle.name)
      if (addContainerNo) autoCheckHinh(addContainerNo)
      if (data.length) scanFolders()
    } catch (err) {
      if (err.name !== 'AbortError') message.error('Không thể chọn folder')
    }
  }

  const SCAN_CONCURRENCY = 10

  const scanFolders = async () => {
    if (!folderInHandlesRef.current.length && !folderSCHandlesRef.current.length) {
      message.warning('Chưa chọn folder để quét')
      return
    }
    const hide = message.loading('Đang quét folder...', 0)
    let updated = 0
    const checkOne = async (item) => {
      const inMatch = folderInHandlesRef.current.length ? (await Promise.all(folderInHandlesRef.current.map(h => checkFolderForContainer(h, item.containerNo)))).some(Boolean) : false
      const scMatch = folderSCHandlesRef.current.length ? (await Promise.all(folderSCHandlesRef.current.map(h => checkFolderForContainer(h, item.containerNo)))).some(Boolean) : false
      const updates = {}
      if (inMatch !== !!item.hinhIn) updates.hinhIn = inMatch
      if (scMatch !== !!item.hinhSC) updates.hinhSC = scMatch
      if (Object.keys(updates).length) {
        try {
          await api.put(`/containers/${item._id}`, updates)
          return 1
        } catch {}
      }
      return 0
    }
    for (let i = 0; i < data.length; i += SCAN_CONCURRENCY) {
      const batch = data.slice(i, i + SCAN_CONCURRENCY)
      const results = await Promise.all(batch.map(checkOne))
      updated += results.reduce((s, v) => s + v, 0)
    }
    hide()
    if (updated) fetchData()
    message.success(`Đã cập nhật ${updated} container`)
  }

  const readImagesFromFolder = async (handles, containerNo) => {
    const exts = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp']
    const readTasks = []
    for (const handle of handles) {
      try {
        const entries = []
        for await (const entry of handle.values()) {
          entries.push(entry)
        }
        for (const entry of entries) {
          if (entry.kind === 'directory' && entry.name.includes(containerNo)) {
            const fileEntries = []
            for await (const fileEntry of entry.values()) {
              fileEntries.push(fileEntry)
            }
            for (const fe of fileEntries) {
              if (fe.kind === 'file') {
                const name = fe.name.toLowerCase()
                if (exts.some(ext => name.endsWith(ext))) {
                  readTasks.push((async () => {
                    const file = await fe.getFile()
                    return URL.createObjectURL(file)
                  })())
                }
              }
            }
          }
        }
      } catch {}
    }
    const results = await Promise.all(readTasks)
    return results
  }

  const handleOpenImages = async (record, type) => {
    const label = type === 'in' ? 'Hình In' : 'Hình SC'
    const handles = type === 'in' ? folderInHandlesRef.current : folderSCHandlesRef.current
    if (!handles.length) {
      message.warning(`Chưa chọn folder ${label.toLowerCase()}`)
      return
    }
    setImgPreviewTitle(`${record.containerNo} - ${label}`)
    setImgPreviewLoading(true)
    setImgPreviewOpen(true)
    const urls = await readImagesFromFolder(handles, record.containerNo)
    setImgPreviewList(urls)
    setImgPreviewLoading(false)
  }

  const handleAddFormOpenImages = async (type) => {
    const containerNo = addContainerNo
    if (!containerNo) { message.warning('Nhập Container No trước'); return }
    const label = type === 'in' ? 'Hình In' : 'Hình SC'
    const handles = type === 'in' ? folderInHandlesRef.current : folderSCHandlesRef.current
    if (!handles.length) { message.warning(`Chưa chọn folder ${label.toLowerCase()}`); return }
    setImgPreviewTitle(`${containerNo} - ${label}`)
    setImgPreviewLoading(true)
    setImgPreviewOpen(true)
    const urls = await readImagesFromFolder(handles, containerNo)
    setImgPreviewList(urls)
    setImgPreviewLoading(false)
  }

  const handleCloseImgPreview = () => {
    setImgPreviewOpen(false)
    imgPreviewList.forEach(url => URL.revokeObjectURL(url))
    setImgPreviewList([])
  }

  const importExcel = (file) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result)
        const wb = XLSX.read(data, { type: 'array' })
        const ws = wb.Sheets[wb.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
        if (rows.length < 2) { message.warning('File không có dữ liệu'); return }
        const headerRow = rows[0]
        if (!headerRow || headerRow.length === 0) { message.error('File không có header'); return }
        const header = headerRow.map(h => String(h).toLowerCase().trim())
        const ci = header.findIndex(h => /s.?[o0].*cont|cont|soc/i.test(h))
        const si = header.findIndex(h => /hang|shipping|line|hãng|tàu/i.test(h))
        const zi = header.findIndex(h => /size|loại/i.test(h))
        const yi = header.findIndex(h => /^(năm|nam|year)( .*)?$/i.test(h))
        const bi = header.findIndex(h => /bay/i.test(h))
        if (ci === -1) { message.error('Không tìm thấy cột Container No. Cột hiện có: ' + header.join(', ')); return }
        const refs = rows.slice(1).filter(r => r[ci]).map(r => ({
          containerNo: String(r[ci]).toUpperCase().trim(),
          shippingLine: si >= 0 && r[si] ? String(r[si]).trim() : '',
          size: zi >= 0 && r[zi] ? String(r[zi]).toUpperCase().trim() : '',
          year: yi >= 0 && r[yi] ? String(r[yi]).trim() : '',
          bay: bi >= 0 && r[bi] ? String(r[bi]).toUpperCase().trim() : '',
        }))
        const merged = [...referenceData, ...refs]
        const seen = new Set()
        const deduped = merged.filter(r => {
          const key = r.containerNo + '|' + r.shippingLine
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        const added = deduped.length - referenceData.length
        const dupCount = merged.length - deduped.length
        setReferenceData(deduped)
        message.success(`Đã thêm ${added} reference${dupCount ? ` (loại ${dupCount} trùng)` : ''}. Tổng: ${deduped.length}`)
      } catch (err) {
        message.error('Lỗi đọc file Excel: ' + (err.message || ''))
      }
    }
    reader.readAsArrayBuffer(file)
    return false
  }

  const fetchLocationSources = async (containerNo) => {
    const locations = new Set()
    try {
      const results = await Promise.allSettled([
        api.get(`/locks/container-data/${containerNo}`),
        api.get(`/containers/by-number/${containerNo}`),
      ])
      results[0].status === 'fulfilled' && results[0].value.data?.forEach(item => { if (item.location) locations.add(item.location) })
      results[1].status === 'fulfilled' && results[1].value.data?.forEach(item => { if (item.location) locations.add(item.location) })
    } catch {}
    return [...locations]
  }

  const handleContainerNoChange = (e) => {
    const val = e.target.value.toUpperCase().trim()
    const match = referenceData.find(r => r.containerNo === val)
    if (match) {
      if (match.shippingLine) form.setFieldValue('shippingLine', match.shippingLine)
      if (match.size) form.setFieldValue('size', match.size)
      if (match.year) form.setFieldValue('year', match.year)
      if (match.bay) form.setFieldValue('bay', ensureBayPrefix(match.bay))
    }
    clearTimeout(modalSuggestionTimerRef.current)
    if (val.length >= 3) {
      modalSuggestionQueryRef.current = val
      modalSuggestionTimerRef.current = setTimeout(async () => {
        const q = modalSuggestionQueryRef.current
        const curSL = form.getFieldValue('shippingLine')
        const curSize = form.getFieldValue('size')
        const curYear = form.getFieldValue('year')
        if (!curSL || !curSize || !curYear) {
          try {
            const results = await Promise.allSettled([
              api.get(`/locks/container-data/${val}`),
              api.get(`/containers/by-number/${val}`),
            ])
            if (modalSuggestionQueryRef.current !== q) return
            if (!curSL) {
              const slFromLock = results[0].status === 'fulfilled' && results[0].value.data?.find(d => d.shippingLine)?.shippingLine
              const slFromCont = results[1].status === 'fulfilled' && results[1].value.data?.find(d => d.shippingLine)?.shippingLine
              if (slFromLock) form.setFieldValue('shippingLine', slFromLock)
              else if (slFromCont) form.setFieldValue('shippingLine', slFromCont)
            }
            if (!curSize) {
              const szFromLock = results[0].status === 'fulfilled' && results[0].value.data?.find(d => d.size)?.size
              const szFromCont = results[1].status === 'fulfilled' && results[1].value.data?.find(d => d.size)?.size
              if (szFromLock) form.setFieldValue('size', szFromLock)
              else if (szFromCont) form.setFieldValue('size', szFromCont)
            }
            if (!curYear) {
              const yrFromLock = results[0].status === 'fulfilled' && results[0].value.data?.find(d => d.year)?.year
              const yrFromCont = results[1].status === 'fulfilled' && results[1].value.data?.find(d => d.year)?.year
              if (yrFromLock) form.setFieldValue('year', yrFromLock)
              else if (yrFromCont) form.setFieldValue('year', yrFromCont)
            }
          } catch {}
        }
        const locs = await fetchLocationSources(val)
        if (modalSuggestionQueryRef.current !== q) return
        setModalLocationOptions(locs)
        if (locs.length === 1) {
          form.setFieldValue('location', locs[0])
        } else if (locs.length > 1) {
          form.setFieldValue('location', '')
        }
      }, 200)
    }
  }

  const handleAddNoChange = (v) => {
    v = v.toUpperCase()
    setAddContainerNo(v)
    setLocationOptions([])
    if (!v) {
      setAddShippingLine('')
      setAddSize('')
      setAddYear('')
      setAddBay('')
      setAddLocation('')
      setAddRemark('')
      setAddContainerOptions([])
      autoCheckHinh('')
      setAddHinhIn(false)
      setAddHinhSC(false)
      return
    }
    const refMatch = referenceData.find(r => r.containerNo === v)
    if (refMatch) {
      if (refMatch.shippingLine) setAddShippingLine(refMatch.shippingLine)
      if (refMatch.size) setAddSize(refMatch.size)
      if (refMatch.year) setAddYear(refMatch.year)
      if (refMatch.bay) setAddBay(ensureBayPrefix(refMatch.bay))
    }
    clearTimeout(suggestionTimerRef.current)
    if (v.length >= 3) {
      suggestionQueryRef.current = v
      suggestionTimerRef.current = setTimeout(() => fetchSuggestions(v), 200)
    }
    autoCheckHinh(v)
  }

  const fetchSuggestions = async (containerNo) => {
    try {
      if (suggestionQueryRef.current !== containerNo) return
      const results = await Promise.allSettled([
        api.get(`/locks/container-data/${containerNo}`),
        api.get(`/containers/by-number/${containerNo}`),
      ])
      const lockRes = results[0].status === 'fulfilled' ? results[0].value : null
      const containerRes = results[1].status === 'fulfilled' ? results[1].value : null
      if (suggestionQueryRef.current !== containerNo) return
      const allLocations = new Set()
      if (lockRes?.data?.length > 0) {
        const groupBy = {}
        lockRes.data.forEach(item => {
          const key = item.containerNo
          if (!groupBy[key]) {
            groupBy[key] = { containerNo: key, shippingLine: '', size: '', year: '', bay: '', locations: new Set() }
          }
          if (item.shippingLine) groupBy[key].shippingLine = item.shippingLine
          if (item.size) groupBy[key].size = item.size
          if (item.year) groupBy[key].year = item.year
          if (item.bay) groupBy[key].bay = item.bay
          if (item.location) {
            groupBy[key].locations.add(item.location)
            allLocations.add(item.location)
          }
        })
        const groups = Object.values(groupBy)
        setAddContainerOptions(groups.map(g => ({
          value: g.containerNo,
          label: g.containerNo,
          data: g,
        })))
        if (groups.length === 1) {
          fillFieldsFromGroup(groups[0])
        }
      }
      containerRes?.data?.forEach(item => {
        if (item.location) allLocations.add(item.location)
      })
      if (allLocations.size > 0) {
        setLocationOptions(prev => {
          const merged = new Set([...prev, ...allLocations])
          return [...merged]
        })
      }
      if (!lockRes || !lockRes.data || lockRes.data.length === 0) {
        const refMatches = referenceData.filter(r => r.containerNo.startsWith(containerNo))
        if (refMatches.length > 0) {
          const groupBy = {}
          refMatches.forEach(item => {
            const key = item.containerNo
            if (!groupBy[key]) {
              groupBy[key] = { containerNo: key, shippingLine: '', size: '', year: '', bay: '', locations: new Set() }
            }
            if (item.shippingLine) groupBy[key].shippingLine = item.shippingLine
            if (item.size) groupBy[key].size = item.size
            if (item.year) groupBy[key].year = item.year
            if (item.bay) groupBy[key].bay = item.bay
          })
          const groups = Object.values(groupBy)
          setAddContainerOptions(groups.map(g => ({
            value: g.containerNo,
            label: g.containerNo,
            data: g,
          })))
          if (groups.length === 1) {
            fillFieldsFromGroup(groups[0])
          }
          return
        }
        setAddContainerOptions([])
      }
    } catch {}
  }

  const fillFieldsFromGroup = (g) => {
    setAddShippingLine(g.shippingLine)
    setAddSize(g.size)
    setAddYear(g.year || '')
    setAddBay(ensureBayPrefix(g.bay))
    const locs = [...g.locations].filter(Boolean)
    if (locs.length === 1) {
      setAddLocation(locs[0])
    } else if (locs.length > 1) {
      setAddLocation('')
      setLocationOptions(locs)
    }
  }

  const handleSelectContainerOption = (value, option) => {
    fillFieldsFromGroup(option.data)
  }

  const exportExcel = async () => {
    setPreviewLoading(true)
    setPreviewOpen(true)
    try {
      const params = {}
      if (search) params.search = search
      if (filters.shippingLine) params.shippingLine = filters.shippingLine
      if (filters.size) params.size = filters.size
      if (filters.year) params.year = filters.year
      if (filters.location) params.location = filters.location
      if (filters.remark) params.remark = filters.remark
      if (filters.locked) params.locked = filters.locked
      if (dateRange && dateRange[0] && dateRange[1]) {
        params.dateFrom = dateRange[0].format('YYYY-MM-DD')
        params.dateTo = dateRange[1].format('YYYY-MM-DD')
      }
      const res = await api.get('/containers/all', { params })
      const data = res.data.map((c, i) => ({
        STT: i + 1,
        'Container No': c.containerNo,
        'Hãng tàu': c.shippingLine,
        Size: c.size,
        Năm: c.year || '',
        'Ngày tạo': dayjs(c.createdAt).format('DD/MM/YYYY'),
        'Phân Loại': c.location || '',
        'Ghi chú': c.remark || '',
        Bay: String(c.bay ?? '').trim(),
        'List tàu': (c.shippingLists || []).map(l => l.name).join(', '),
      }))
      setPreviewData(data)
      const colors = ['#f0f5ff', '#fff7e6', '#f6ffed', '#fff0f6', '#e6fffb', '#f9f0ff', '#fffbe6']
      const rowColors = []
      let colorIdx = -1
      let prevBay = null
      for (const r of data) {
        if (r.Bay !== prevBay) colorIdx++
        rowColors.push(colors[colorIdx % colors.length])
        prevBay = r.Bay
      }
      setPreviewRowColors(rowColors)
    } catch {
      message.error('Lỗi tải dữ liệu')
    } finally {
      setPreviewLoading(false)
    }
  }

  const downloadExcel = () => {
    const activeFields = getActiveExportFields()
    const data = previewData.map(r => {
      const obj = { STT: r.STT }
      activeFields.forEach(f => { obj[f] = r[f] })
      return obj
    })
    if (activeFields.length === 0) { message.warning('Chọn ít nhất một cột'); return }
    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Containers')
    ws['!cols'] = [
      { wch: 5 }, ...activeFields.map(() => ({ wch: 18 })),
    ]
    XLSX.writeFile(wb, `containers_${dayjs().format('YYYYMMDD_HHmmss')}.xlsx`)
    message.success('Đã tải Excel')
  }

  const handleCreateLock = async () => {
    try {
      const params = {}
      if (search) params.search = search
      if (filters.shippingLine) params.shippingLine = filters.shippingLine
      if (filters.size) params.size = filters.size
      if (filters.year) params.year = filters.year
      if (filters.location) params.location = filters.location
      if (filters.remark) params.remark = filters.remark
      if (filters.locked) params.locked = filters.locked
      params.limit = total
      const res = await api.get('/containers', { params })
      const rows = res.data.data.filter(c => c._source !== 'lock')
      const items = rows.map(c => ({
        containerNo: c.containerNo,
        shippingLine: c.shippingLine,
        size: c.size,
        year: c.year || '',
        bay: c.bay || '',
        location: c.location || '',
        remark: c.remark || '',
        source: 'container',
      }))
      const containerIds = rows.map(c => c._id)
      if (!items.length) { message.warning('Không có dữ liệu để chốt'); return }
      await api.post('/locks', { date: lockDate, shift: lockShift, items, containerIds, type: 'container' })
      message.success(`Đã chốt ${items.length} container vào ca ${lockShift} ngày ${dayjs(lockDate).format('DD/MM/YYYY')}`)
      setLockModalOpen(false)
      fetchData()
      fetchFrequencies()
    } catch (e) {
      message.error(e.response?.data?.message || 'Lỗi chốt sản lượng')
    }
  }

  const openLockEdit = (record) => {
    setLockEditing(record)
    lockEditForm.setFieldsValue({
      containerNo: record.containerNo,
      shippingLine: record.shippingLine,
      size: record.size,
      year: record.year || '',
      bay: record.bay || '',
      location: record.location || '',
      remark: record.remark || '',
    })
    setLockEditOpen(true)
  }

  const handleLockEditSubmit = async () => {
    try {
      const values = await lockEditForm.validateFields()
      setLockEditSubmitting(true)
      await api.put(`/locks/${lockEditing.lockId}/items/${lockEditing._id}`, {
        containerNo: values.containerNo,
        shippingLine: values.shippingLine,
        size: values.size,
        year: values.year || '',
        bay: values.bay || '',
        location: values.location || '',
        remark: values.remark || '',
      })
      message.success('Cập nhật sản lượng thành công')
      setLockEditOpen(false)
      fetchData()
    } catch (e) {
      if (e.response) message.error(e.response.data?.message || 'Lỗi cập nhật sản lượng')
    } finally {
      setLockEditSubmitting(false)
    }
  }

  const containerFreq = frequencies

  const columns = [
    { title: 'STT', key: 'stt', width: 60, render: (_, __, i) => (page - 1) * pageSize + i + 1 },
    { title: 'SL', key: 'count', width: 60, align: 'center', render: (_, r) => containerFreq[r.containerNo] > 1 ? <Tag color="red">{containerFreq[r.containerNo]}</Tag> : containerFreq[r.containerNo] },
    { title: 'Container No', dataIndex: 'containerNo', key: 'containerNo',width: 120, sorter: true,
      render: (v, r) => (
        <Space size={4}>
          {r._source === 'lock' && <Tag color="orange" style={{ margin: 0, fontSize: 10, lineHeight: '16px', padding: '0 4px' }}>SL</Tag>}
          <span>{v}</span>
        </Space>
      ),
    },
    { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine', width: 80, sorter: true },
    { title: 'Size', dataIndex: 'size', key: 'size', width: 60, sorter: true },
    { title: 'Năm', dataIndex: 'year', key: 'year', width: 60, sorter: true },
    { title: 'GRADE', dataIndex: 'location', key: 'location', width: 100 },
    { title: 'Ghi chú', dataIndex: 'remark', key: 'remark', width: 150, ellipsis: true },
    { title: 'Bay', dataIndex: 'bay', key: 'bay', width: 60 },
    { title: 'List tàu', key: 'shippingLists', width: 180,
      render: (_, r) => {
        const lists = r.shippingLists || []
        if (!lists.length) return <span className="text-gray-400">--</span>
        return (
          <Space wrap size={2}>
            {lists.map((l, i) => (
              <Tag key={i} color="blue" style={{ margin: 0, cursor: 'pointer' }}>{l.name}</Tag>
            ))}
          </Space>
        )
      },
    },
    {
      title: 'Ngày tạo', dataIndex: 'createdAt', key: 'createdAt', width: 120, sorter: true,
      render: (v) => dayjs(v).format('DD/MM/YYYY'),
    },
    { title: 'Hình IN', key: 'hinhIn', width: 90, align: 'center',
      render: (_, r) => (
        <Tag color={r.hinhIn ? 'green' : 'red'} style={{ cursor: 'pointer' }} onClick={() => handleOpenImages(r, 'in')}>
          {r.hinhIn ? 'Có' : 'Không'}
        </Tag>
      ),
    },
    { title: 'Hình SC', key: 'hinhSC', width: 90, align: 'center',
      render: (_, r) => (
        <Tag color={r.hinhSC ? 'green' : 'red'} style={{ cursor: 'pointer' }} onClick={() => handleOpenImages(r, 'sc')}>
          {r.hinhSC ? 'Có' : 'Không'}
        </Tag>
      ),
    },
    {
      title: 'Hành động', key: 'action', width: 130, fixed: 'right',
      render: (_, record) => {
        if (record._source === 'lock') {
          return (
            <Space>
              <Tooltip title={`Sản lượng: ${record.lockDate} ${record.lockShift || ''}`}>
                <Tag color="orange" style={{ cursor: 'pointer' }}>SL</Tag>
              </Tooltip>
              <Tooltip title="Sửa sản lượng"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => openLockEdit(record)} /></Tooltip>
            </Space>
          )
        }
        return (
          <Space>
            <Tooltip title="Xem"><Button type="text" size="small" icon={<EyeOutlined />} onClick={() => openView(record)} /></Tooltip>
            <Tooltip title="Sửa"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)} /></Tooltip>
            <Popconfirm title="Xóa container này?" onConfirm={() => handleDelete(record._id)} okText="Xóa" cancelText="Hủy">
              <Tooltip title="Xóa"><Button type="text" danger size="small" icon={<DeleteOutlined />} /></Tooltip>
            </Popconfirm>
          </Space>
        )
      },
    },
  ]

  return (
    <div>
      <Card className="mb-4">
        <Row gutter={[8, 8]} align="middle">
          <Col xs={12} md={2}>
            <Button type="primary" icon={<ExportOutlined />} style={{ background: '#1890ff', borderColor: '#1890ff' }} onClick={exportExcel} block>Xem Excel</Button>
          </Col>
          <Col xs={12} md={2}>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={importExcel} className="w-full">
              <Button type="primary" icon={<UploadOutlined />} style={{ background: '#fa8c16', borderColor: '#fa8c16' }} block>Import Ton</Button>
            </Upload>
          </Col>
          <Col xs={12} md={2}>
            <Button icon={<EyeOutlined />} onClick={() => setViewRefOpen(true)} block>Xem Ton</Button>
          </Col>
          <Col xs={12} md={2}>
            <Upload accept=".xlsx,.xls" showUploadList={false} beforeUpload={(file) => {
              const reader = new FileReader()
              reader.onload = async (e) => {
                try {
                  const data = new Uint8Array(e.target.result)
                  const wb = XLSX.read(data, { type: 'array' })
                  const ws = wb.Sheets[wb.SheetNames[0]]
                  const rows = XLSX.utils.sheet_to_json(ws, { header: 1 })
                  if (rows.length < 2) { message.warning('File không có dữ liệu'); return }
                  const header = rows[0].map(h => String(h).toLowerCase().trim())
                  const ci = header.findIndex(h => /cont|soc/i.test(h))
                  const si = header.findIndex(h => /hang|shipping|hãng|tàu/i.test(h))
                  const zi = header.findIndex(h => /size/i.test(h))
                  const yi = header.findIndex(h => /^(năm|nam|year)( .*)?$/i.test(h))
                  const li = header.findIndex(h => /phân|loại|location/i.test(h))
                  const bi = header.findIndex(h => /bay/i.test(h))
                  const ri = header.findIndex(h => /ghi|chú|remark/i.test(h))
                  const di = header.findIndex(h => /ngày.*tạo|ngay.*tao|date.*create|created.*(at|date)|create.*date/i.test(h))
                  if (ci === -1) { message.error('Không tìm thấy cột Container No'); return }
                  const parseDate = (v) => {
                    if (!v) return undefined
                    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400 * 1000)).toISOString()
                    const s = String(v).trim()
                    const m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/)
                    if (m) return new Date(+m[3], +m[2] - 1, +m[1]).toISOString()
                    const d = new Date(s)
                    if (!isNaN(d.getTime())) return d.toISOString()
                    return undefined
                  }
                  const items = rows.slice(1).filter(r => r[ci]).map(r => {
                    const cNo = String(r[ci]).toUpperCase().trim()
                    let sLine = si >= 0 && r[si] ? String(r[si]).trim() : ''
                    let sz = zi >= 0 && r[zi] ? String(r[zi]).toUpperCase().trim() : ''
                    let yr = yi >= 0 && r[yi] ? String(r[yi]).trim() : ''
                    if (!sLine || !sz || !yr) {
                      const ref = referenceData.find(ref => ref.containerNo === cNo)
                      if (ref) {
                        if (!sLine && ref.shippingLine) sLine = ref.shippingLine
                        if (!sz && ref.size) sz = ref.size
                        if (!yr && ref.year) yr = ref.year
                      }
                    }
                    return {
                      containerNo: cNo,
                      shippingLine: sLine,
                      size: sz,
                      year: yr,
                      location: li >= 0 && r[li] ? String(r[li]).trim() : '',
                      bay: bi >= 0 && r[bi] ? ensureBayPrefix(String(r[bi])) : '',
                      remark: ri >= 0 && r[ri] ? String(r[ri]).trim() : '',
                      createdAt: di >= 0 && r[di] ? parseDate(r[di]) : undefined,
                    }
                  }).filter(i => i.containerNo)
                  if (!items.length) { message.warning('Không có dữ liệu hợp lệ'); return }
                  const results = await Promise.allSettled(items.map(i => api.post('/containers', i)))
                  const added = results.filter(r => r.status === 'fulfilled').length
                  const skipped = items.length - added
                  if (added) {
                    message.success(`Đã thêm ${added} container${skipped ? `, ${skipped} bỏ qua (đã tồn tại)` : ''} từ Excel`)
                    const countRes = await api.get('/containers', { params: { limit: 1, sort: 'createdAt' } })
                    const lastPage = Math.ceil(countRes.data.total / pageSize)
                    setPage(lastPage)
                    fetchData(lastPage)
                    fetchFrequencies()
                  } else {
                    message.warning(`Không có container mới (${skipped} container đã tồn tại)`)
                  }
                } catch (err) { message.error('Lỗi đọc file: ' + err.message) }
              }
              reader.readAsArrayBuffer(file)
              return false
            }} className="w-full">
              <Button type="primary" icon={<UploadOutlined />} style={{ background: '#52c41a', borderColor: '#52c41a' }} block>Import Data</Button>
            </Upload>
          </Col>
          <Col xs={12} md={2}>
            <Button
              type="primary"
              icon={<LockOutlined />}
              onClick={() => setLockModalOpen(true)}
              style={{ background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', border: 'none', fontWeight: 600, boxShadow: '0 2px 8px rgba(102,126,234,0.4)' }}
              block
            >
              Tạo sản lượng
            </Button>
          </Col>
          <Col xs={12} md={2}>
            <Button icon={<SearchOutlined />} onClick={scanFolders} block>Quét folder</Button>
          </Col>
          <Col xs={12} md={2}>
            <Popconfirm title="Xóa tất cả dữ liệu?" description="Hành động này không thể hoàn tác!" onConfirm={handleDeleteAll} okText="Xóa hết" cancelText="Hủy" okButtonProps={{ danger: true }}>
              <Button danger icon={<DeleteOutlined />} block>Xóa hết</Button>
            </Popconfirm>
          </Col>
        </Row>
        <Divider className="my-3" />
        <Row gutter={[8, 8]} align="middle">
          <Col xs={24} md={6}>
            <Input
              ref={searchRef}
              placeholder="Tìm kiếm container..."
              prefix={<SearchOutlined />}
              value={searchText}
              onChange={(e) => {
                const val = e.target.value
                setSearchText(val)
                clearTimeout(searchTimerRef.current)
                searchTimerRef.current = setTimeout(() => {
                  setSearch(val)
                  setPage(1)
                }, 300)
              }}
              allowClear
              onClear={() => {
                setSearchText('')
                setSearch('')
                setPage(1)
              }}
            />
          </Col>
          <Col xs={24} md={5}>
            <DatePicker.RangePicker
              value={dateRange}
              onChange={(dates) => { setDateRange(dates); setPage(1) }}
              format="DD/MM/YYYY"
              placeholder={['Từ ngày', 'Đến ngày']}
              style={{ width: '100%' }}
            />
          </Col>
          <Col xs={12} md={3}>
            <Input
              placeholder="Năm"
              value={filters.year}
              onChange={e => { setFilters(p => ({ ...p, year: e.target.value.trim() })); setPage(1) }}
              allowClear
              onClear={() => { setFilters(p => ({ ...p, year: '' })); setPage(1) }}
            />
          </Col>
          <Col xs={12} md={3}>
            <AutoComplete
              placeholder="Phân Loại"
              value={filters.location}
              options={[...new Set([...locationList, ...(filters.location ? [filters.location] : [])])].map(o => ({ value: o }))}
              onChange={(v) => { setFilters(p => ({ ...p, location: v })); setPage(1) }}
              style={{ width: '100%' }}
              filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
              allowClear
              onClear={() => { setFilters(p => ({ ...p, location: '' })); setPage(1) }}
            />
          </Col>
          <Col xs={12} md={4}>
            <AutoComplete
              placeholder="Ghi chú"
              value={filters.remark}
              options={[...new Set([...remarkList, ...(filters.remark ? [filters.remark] : [])])].map(o => ({ value: o }))}
              onChange={(v) => { setFilters(p => ({ ...p, remark: v ? v.toUpperCase() : '' })); setPage(1) }}
              style={{ width: '100%' }}
              filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
              allowClear
              onClear={() => { setFilters(p => ({ ...p, remark: '' })); setPage(1) }}
            />
          </Col>
          <Col xs={12} md={2}>
            <Select
              placeholder="Đã chốt"
              allowClear
              className="w-full"
              value={filters.locked || undefined}
              onChange={(v) => { setFilters(p => ({ ...p, locked: v || '' })); setPage(1) }}
            >
              <Option value="true">Đã chốt</Option>
              <Option value="false">Chưa chốt</Option>
            </Select>
          </Col>
        </Row>
        <Divider className="my-3" />
        <Row gutter={[8, 8]} align="middle">
          <Col xs={24} sm={8} md={3}>
            <AutoComplete
              ref={addNoRef}
              value={addContainerNo}
              options={addContainerOptions}
              onChange={handleAddNoChange}
              onSelect={handleSelectContainerOption}
              placeholder="Container No"
              style={{ width: '100%' }}
              onKeyDown={e => e.key === 'Enter' && handleAdd()}
            />
          </Col>
          <Col xs={12} sm={8} md={2}>
            <AutoComplete placeholder="Hãng tàu" className="w-full" value={addShippingLine || undefined} onChange={setAddShippingLine}
              options={[
                { value: 'MSC' },
                { value: 'MAERSK' },
                { value: 'CMA' },
                { value: 'COSCO' },
                { value: 'HAPAG-LLOYD' },
                { value: 'ONE' },
                { value: 'EVERGREEN' },
                { value: 'YANG MING' },
                { value: 'ZIM' },
                { value: 'WHL' },
                { value: 'SIT' },
              ]}
              filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
            />
          </Col>
          <Col xs={8} sm={6} md={1}>
            <Input placeholder="Size" value={addSize} onChange={e => setAddSize(e.target.value.toUpperCase())} onKeyDown={e => e.key === 'Enter' && handleAdd()} />
          </Col>
          <Col xs={8} sm={6} md={1}>
            <Input placeholder="Năm" value={addYear} onChange={e => setAddYear(e.target.value.trim())} onKeyDown={e => e.key === 'Enter' && handleAdd()} />
          </Col>
          <Col xs={12} sm={8} md={2}>
            <div style={{ display: 'flex' }}>
              <AutoComplete placeholder="Phân Loại" value={addLocation} options={[...new Set([...locationList, ...locationOptions, ...(addLocation ? [addLocation] : [])])].map(o => ({ value: o }))} onChange={setAddLocation} onSelect={v => setAddLocation(v)} style={{ flex: 1 }} filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())} />
              <Tooltip title="DS Phân Loại"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => setLocationListOpen(true)} style={{ border: '1px solid #d9d9d9', borderLeft: 'none', borderRadius: '0 6px 6px 0', height: 32, flexShrink: 0 }} /></Tooltip>
            </div>
          </Col>
          <Col xs={12} sm={7} md={3}>
            <div style={{ display: 'flex' }}>
              <AutoComplete placeholder="Ghi chú" value={addRemark} options={[...new Set([...remarkList, ...(addRemark ? [addRemark] : [])])].map(o => ({ value: o }))} onChange={v => setAddRemark(v ? v.toUpperCase() : '')} onSelect={v => setAddRemark(v ? v.toUpperCase() : '')} onKeyDown={e => e.key === 'Enter' && handleAdd()} style={{ flex: 1 }} filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())} />
              <Tooltip title="DS Ghi chú"><Button type="text" size="small" icon={<EditOutlined />} onClick={() => setRemarkListOpen(true)} style={{ border: '1px solid #d9d9d9', borderLeft: 'none', borderRadius: '0 6px 6px 0', height: 32, flexShrink: 0 }} /></Tooltip>
            </div>
          </Col>
          <Col xs={8} sm={6} md={1}>
            <Input placeholder="Bay" value={addBay} onChange={e => setAddBay(e.target.value.toUpperCase())} onBlur={e => { const v = e.target.value.toUpperCase().trim(); if (v && !v.startsWith('BAY ')) setAddBay('BAY ' + v) }} />
          </Col>
          <Col>
            <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>Thêm</Button>
          </Col>
        </Row>
        <Row gutter={[8, 8]} align="middle" style={{ marginTop: 8 }}>
          <Col xs={12} sm={8} md={5}>
            <Space.Compact style={{ width: '100%' }}>
              <Input placeholder="Folder Hình In" value={addFolderIn} readOnly />
              <Button size="small" type="text" icon={<FolderOpenOutlined />} onClick={handlePickFolderIn} />
            </Space.Compact>
          </Col>
          <Col xs={12} sm={8} md={5}>
            <Space.Compact style={{ width: '100%' }}>
              <Input placeholder="Folder Hình SC" value={addFolderSC} readOnly />
              <Button size="small" type="text" icon={<FolderOpenOutlined />} onClick={handlePickFolderSC} />
            </Space.Compact>
          </Col>
          <Col xs={12} sm={8} md={2}>
            <Space>
              {addHinhIn && <Tag color="green" style={{ cursor: 'pointer' }} onClick={() => handleAddFormOpenImages('in')}>In</Tag>}
              {addHinhSC && <Tag color="blue" style={{ cursor: 'pointer' }} onClick={() => handleAddFormOpenImages('sc')}>SC</Tag>}
            </Space>
          </Col>
        </Row>
      </Card>

      <Card>
        <Table
          columns={columns}
          dataSource={data}
          rowKey="_id"
          loading={{ spinning: loading, delay: 300 }}
          scroll={{ x: 1400 }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `Tổng ${t} container`,
            onChange: (p, ps) => { setPage(p); setPageSize(ps) },
          }}
        />
      </Card>

      <Modal
        title={editing ? 'Sửa Container' : 'Thêm Container'}
        open={modalOpen}
        onOk={handleEditSubmit}
        onCancel={() => setModalOpen(false)}
        confirmLoading={submitting}
        okText={editing ? 'Cập nhật' : 'Thêm'}
        cancelText="Hủy"
        width={600}
      >
        <Form form={form} layout="vertical">
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="containerNo" label="Container No" rules={[{ required: true, message: 'Nhập số container' }]}>
                <Input placeholder="VD: TEMU5750298" onChange={handleContainerNoChange} />
              </Form.Item>
            </Col>
            <Col span={12}>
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
            </Col>
          </Row>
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
                <AutoComplete placeholder="VD: Hư hỏng nặng / Nhẹ / ..."
                  options={[...new Set([...locationList, ...modalLocationOptions, ...(form.getFieldValue('location') ? [form.getFieldValue('location')] : [])])].filter(Boolean).map(o => ({ value: o }))}
                  filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="bay" label="Bay">
                <Input placeholder="VD: A01" onInput={e => e.target.value = e.target.value.toUpperCase()} onBlur={e => { const v = e.target.value.toUpperCase().trim(); if (v && !v.startsWith('BAY ')) { const f = 'BAY ' + v; e.target.value = f; form.setFieldValue('bay', f) } }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="remark" label="Ghi chú">
            <Input.TextArea rows={2} onInput={e => e.target.value = e.target.value.toUpperCase()} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="folderIn" label="Folder Hình In">
                <Space.Compact style={{ width: '100%' }}>
                  <Input placeholder="Chọn folder In..." readOnly />
                  <Button size="small" type="text" icon={<FolderOpenOutlined />}
                    onClick={async () => {
                      try {
                        const dir = await window.showDirectoryPicker()
                        form.setFieldValue('folderIn', dir.name)
                      } catch {}
                    }}
                  />
                </Space.Compact>
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="folderSC" label="Folder Hình SC">
                <Space.Compact style={{ width: '100%' }}>
                  <Input placeholder="Chọn folder SC..." readOnly />
                  <Button size="small" type="text" icon={<FolderOpenOutlined />}
                    onClick={async () => {
                      try {
                        const dir = await window.showDirectoryPicker()
                        form.setFieldValue('folderSC', dir.name)
                      } catch {}
                    }}
                  />
                </Space.Compact>
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="folderSC2" label="Folder Hình SC 2">
                <Space.Compact style={{ width: '100%' }}>
                  <Input placeholder="Chọn folder SC 2..." readOnly />
                  <Button size="small" type="text" icon={<FolderOpenOutlined />}
                    onClick={async () => {
                      try {
                        const dir = await window.showDirectoryPicker()
                        form.setFieldValue('folderSC2', dir.name)
                      } catch {}
                    }}
                  />
                </Space.Compact>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      <Modal title="Danh sách Tồn (Reference)" open={viewRefOpen} onCancel={() => { setViewRefOpen(false); setSelectedRefKeys([]) }} footer={
        referenceData.length > 0 ? (
          <Popconfirm title="Xóa tất cả dữ liệu tồn?" onConfirm={() => { setReferenceData([]); setSelectedRefKeys([]); message.success('Đã xóa tất cả dữ liệu tồn') }} okText="Xóa hết" cancelText="Hủy" okButtonProps={{ danger: true }}>
            <Button danger icon={<DeleteOutlined />}>Xóa hết</Button>
          </Popconfirm>
        ) : null
      } width={800}>
        <div className="mb-2 flex items-center gap-4">
          <Input className="flex-1" placeholder="Tìm kiếm trong danh sách tồn..." prefix={<SearchOutlined />} value={refSearch} onChange={e => setRefSearch(e.target.value)} allowClear />
          <Checkbox checked={refOnlyDuplicates} onChange={e => setRefOnlyDuplicates(e.target.checked)}>Chỉ cont trùng</Checkbox>
        </div>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-xs text-gray-500">Đã chọn {selectedRefKeys.length} / {filteredRefRows.length}</span>
          <Button size="small" disabled={!filteredRefRows.length} onClick={() => setSelectedRefKeys(filteredRefRows.map(r => r._refKey))}>Chọn tất cả</Button>
          <Button size="small" disabled={!selectedRefKeys.length} onClick={() => setSelectedRefKeys([])}>Bỏ chọn</Button>
          <Popconfirm title={`Xóa ${selectedRefKeys.length} container đã chọn?`} onConfirm={deleteSelectedRefs} okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}>
            <Button danger size="small" icon={<DeleteOutlined />} disabled={!selectedRefKeys.length}>Xóa đã chọn</Button>
          </Popconfirm>
        </div>
        <Table
          dataSource={filteredRefRows}
          rowKey="_refKey"
          rowSelection={{ selectedRowKeys: selectedRefKeys, onChange: setSelectedRefKeys, preserveSelectedRowKeys: true }}
          pagination={{ pageSize: 50, showTotal: t => `Tổng ${t} container` }}
          size="small"
          columns={[
            { title: 'Container No', dataIndex: 'containerNo', key: 'containerNo', sorter: (a, b) => String(a.containerNo || '').localeCompare(String(b.containerNo || '')) },
            { title: 'Hãng tàu', dataIndex: 'shippingLine', key: 'shippingLine' },
            { title: 'Size', dataIndex: 'size', key: 'size' },
            { title: 'Năm', dataIndex: 'year', key: 'year' },
            { title: 'Bay', dataIndex: 'bay', key: 'bay' },
            {
              title: 'SL trùng', key: 'dupCount', width: 90, align: 'center',
              render: (_, r) => r._dupCount > 1 ? <Tag color="red">{r._dupCount}</Tag> : <span className="text-gray-400">--</span>,
            },
            {
              title: 'Xóa', key: 'action', width: 60, align: 'center',
              render: (_, record) => (
                <Popconfirm title="Xóa container này khỏi danh sách tồn?" onConfirm={() => { setReferenceData(p => p.filter((r, i) => getRefRowKey(r, i) !== record._refKey)); setSelectedRefKeys(keys => keys.filter(k => k !== record._refKey)); message.success('Đã xóa') }} okText="Xóa" cancelText="Hủy">
                  <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                </Popconfirm>
              ),
            },
          ]}
        />
      </Modal>

      <Modal title="Chi tiết Container" open={viewOpen} onCancel={() => setViewOpen(false)} footer={null} width={500}>
        {viewItem && (
          <div className="space-y-2">
            <Row><Col span={8}><strong>Container No:</strong></Col><Col span={16}>{viewItem.containerNo}</Col></Row>
            <Row><Col span={8}><strong>Hãng tàu:</strong></Col><Col span={16}>{viewItem.shippingLine}</Col></Row>
            <Row><Col span={8}><strong>Size:</strong></Col><Col span={16}>{viewItem.size}</Col></Row>
            <Row><Col span={8}><strong>Năm:</strong></Col><Col span={16}>{viewItem.year || '-'}</Col></Row>
            <Row><Col span={8}><strong>Phân Loại:</strong></Col><Col span={16}>{viewItem.location || '-'}</Col></Row>
            <Row><Col span={8}><strong>Bay:</strong></Col><Col span={16}>{viewItem.bay || '-'}</Col></Row>
            <Row><Col span={8}><strong>Ghi chú:</strong></Col><Col span={16}>{viewItem.remark || '-'}</Col></Row>
            <Row><Col span={8}><strong>Folder In:</strong></Col><Col span={16}>{viewItem.folderIn || '-'}</Col></Row>
            <Row><Col span={8}><strong>Folder SC:</strong></Col><Col span={16}>{viewItem.folderSC || '-'}{viewItem.folderSC2 ? '; ' + viewItem.folderSC2 : ''}</Col></Row>
            <Row><Col span={8}><strong>Người tạo:</strong></Col><Col span={16}>{viewItem.createdBy}</Col></Row>
            <Row><Col span={8}><strong>Ngày tạo:</strong></Col><Col span={16}>{dayjs(viewItem.createdAt).format('DD/MM/YYYY HH:mm')}</Col></Row>
          </div>
        )}
      </Modal>

      <Modal
        title="Tạo sản lượng"
        open={lockModalOpen}
        onOk={handleCreateLock}
        onCancel={() => setLockModalOpen(false)}
        okText="Chốt sản lượng"
        cancelText="Hủy"
      >
        <Space direction="vertical" size="middle" className="w-full">
          <div>
            <label className="block mb-1 font-medium">Ngày:</label>
            <DatePicker
              value={dayjs(lockDate)}
              onChange={d => setLockDate(d.format('YYYY-MM-DD'))}
              format="DD/MM/YYYY"
              allowClear={false}
              className="w-full"
            />
          </div>
          <div>
            <label className="block mb-1 font-medium">Ca:</label>
            <Radio.Group value={lockShift} onChange={e => setLockShift(e.target.value)}>
              <Radio.Button value="sáng">Sáng</Radio.Button>
              <Radio.Button value="tối">Tối</Radio.Button>
            </Radio.Group>
          </div>
        </Space>
      </Modal>

      <Modal
        title="Xem trước dữ liệu"
        open={previewOpen}
        onCancel={() => { setPreviewOpen(false); setSelectedRowKeys([]) }}
        footer={<Space>
          <Popover
            open={exportFieldOpen}
            onOpenChange={setExportFieldOpen}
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
          <Button icon={<CopyOutlined />} onClick={() => {
            const activeFields = getActiveExportFields()
            if (activeFields.length === 0) { message.warning('Chọn ít nhất một cột'); return }
            const rows = selectedRowKeys.length ? previewData.filter(r => selectedRowKeys.includes(r.STT)) : previewData
            const tsv = rows.map(r => activeFields.map(h => String(r[h] ?? '')).join('\t')).join('\n')
            navigator.clipboard.writeText(tsv)
            message.success(`Đã copy ${rows.length} dòng`)
          }}>Copy {selectedRowKeys.length ? `(${selectedRowKeys.length})` : '(tất cả)'}</Button>
          <Button type="primary" icon={<ExportOutlined />} style={{ background: '#52c41a', borderColor: '#52c41a' }} onClick={downloadExcel}>Tải Excel</Button>
        </Space>}
        width={1000}
      >
        <Table
          rowSelection={{
            selectedRowKeys,
            onChange: setSelectedRowKeys,
          }}
          columns={[
            { title: 'STT', key: 'stt', width: 40, render: (_, __, i) => i + 1 },
            { title: 'Container No', dataIndex: 'Container No', key: 'Container No',width: 120 },
            { title: 'Hãng tàu', dataIndex: 'Hãng tàu', key: 'Hãng tàu' },
            { title: 'Size', dataIndex: 'Size', key: 'Size',width: 60 },
            { title: 'Năm', dataIndex: 'Năm', key: 'Năm', width: 60 },
            { title: 'Ngày tạo', dataIndex: 'Ngày tạo', key: 'Ngày tạo', width: 100 },
            { title: 'Phân Loại', dataIndex: 'Phân Loại', key: 'Phân Loại', width: 120 },
            { title: 'Ghi chú', dataIndex: 'Ghi chú', key: 'Ghi chú', width: 150, ellipsis: true },
            { title: 'Bay', dataIndex: 'Bay', key: 'Bay', width: 80 },
            { title: 'List tàu', dataIndex: 'List tàu', key: 'List tàu', width: 150, ellipsis: true },
          ]}
          dataSource={previewData}
          rowKey="STT"
          loading={previewLoading}
          scroll={{ x: 900 }}
          pagination={{ pageSize: 50, showTotal: t => `Tổng ${t} container` }}
          size="small"
          onRow={(record) => ({
            style: { backgroundColor: previewRowColors[record.STT - 1] },
          })}
        />
      </Modal>

      <Modal
        title={imgPreviewTitle}
        open={imgPreviewOpen}
        onCancel={handleCloseImgPreview}
        footer={null}
        width={800}
      >
        <Spin spinning={imgPreviewLoading}>
          <Image.PreviewGroup>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minHeight: 100 }}>
              {imgPreviewList.map((url, i) => (
                <Image key={i} src={url} alt={`img-${i}`} width={150} height={150} style={{ objectFit: 'cover', borderRadius: 4, border: '1px solid #d9d9d9' }} />
              ))}
              {!imgPreviewLoading && imgPreviewList.length === 0 && <p>Không có hình ảnh</p>}
            </div>
          </Image.PreviewGroup>
        </Spin>
      </Modal>

      <Modal title="Danh sách Phân Loại" open={locationListOpen} onCancel={() => setLocationListOpen(false)} footer={null} width={400}>
        <Space direction="vertical" className="w-full">
          <Row gutter={8}>
            <Col flex="auto">
              <Input placeholder="Thêm phân loại..." value={editingListItem?.type === 'location' ? editingListItem.value : ''} onChange={e => setEditingListItem({ type: 'location', value: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { if (editingListItem?.value?.trim()) { setLocationList(p => [...new Set([...p, editingListItem.value.trim()])]); setEditingListItem(null) } } }} />
            </Col>
            <Col>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { if (editingListItem?.value?.trim()) { setLocationList(p => [...new Set([...p, editingListItem.value.trim()])]); setEditingListItem(null) } }} />
            </Col>
          </Row>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {locationList.map(item => (
              <Row key={item} gutter={8} align="middle" style={{ marginBottom: 4 }}>
                <Col flex="auto"><span>{item}</span></Col>
                <Col>
                  <Popconfirm title="Xóa?" onConfirm={() => setLocationList(p => p.filter(x => x !== item))} okText="Xóa" cancelText="Hủy">
                    <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Col>
              </Row>
            ))}
            {locationList.length === 0 && <p className="text-gray-400 text-center">Chưa có dữ liệu</p>}
          </div>
        </Space>
      </Modal>

      <Modal title="Danh sách Ghi chú" open={remarkListOpen} onCancel={() => setRemarkListOpen(false)} footer={null} width={400}>
        <Space direction="vertical" className="w-full">
          <Row gutter={8}>
            <Col flex="auto">
              <Input placeholder="Thêm ghi chú..." value={editingListItem?.type === 'remark' ? editingListItem.value : ''} onChange={e => setEditingListItem({ type: 'remark', value: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { if (editingListItem?.value?.trim()) { setRemarkList(p => [...new Set([...p, editingListItem.value.trim()])]); setEditingListItem(null) } } }} />
            </Col>
            <Col>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => { if (editingListItem?.value?.trim()) { setRemarkList(p => [...new Set([...p, editingListItem.value.trim()])]); setEditingListItem(null) } }} />
            </Col>
          </Row>
          <div style={{ maxHeight: 300, overflow: 'auto' }}>
            {remarkList.map(item => (
              <Row key={item} gutter={8} align="middle" style={{ marginBottom: 4 }}>
                <Col flex="auto"><span>{item}</span></Col>
                <Col>
                  <Popconfirm title="Xóa?" onConfirm={() => setRemarkList(p => p.filter(x => x !== item))} okText="Xóa" cancelText="Hủy">
                    <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                  </Popconfirm>
                </Col>
              </Row>
            ))}
            {remarkList.length === 0 && <p className="text-gray-400 text-center">Chưa có dữ liệu</p>}
          </div>
        </Space>
      </Modal>

      <Modal
        title="Sửa sản lượng"
        open={lockEditOpen}
        onOk={handleLockEditSubmit}
        onCancel={() => setLockEditOpen(false)}
        confirmLoading={lockEditSubmitting}
        okText="Cập nhật"
        cancelText="Hủy"
        width={500}
      >
        <Form form={lockEditForm} layout="vertical">
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="containerNo" label="Container No" rules={[{ required: true, message: 'Nhập số container' }]}>
                <Input placeholder="VD: TEMU5750298" />
              </Form.Item>
            </Col>
            <Col span={12}>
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
            </Col>
          </Row>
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
                <AutoComplete placeholder="VD: Hư hỏng nặng / Nhẹ / ..."
                  options={[...new Set([...locationList, ...(lockEditForm.getFieldValue('location') ? [lockEditForm.getFieldValue('location')] : [])])].filter(Boolean).map(o => ({ value: o }))}
                  filterOption={(input, option) => option.value.toUpperCase().includes(input.toUpperCase())}
                />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="bay" label="Bay">
                <Input placeholder="VD: A01" onInput={e => e.target.value = e.target.value.toUpperCase()} onBlur={e => { const v = e.target.value.toUpperCase().trim(); if (v && !v.startsWith('BAY ')) { const f = 'BAY ' + v; e.target.value = f; lockEditForm.setFieldValue('bay', f) } }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="remark" label="Ghi chú">
            <Input.TextArea rows={2} onInput={e => e.target.value = e.target.value.toUpperCase()} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}

export default ContainerManagement