import { useState, useEffect, useRef } from 'react'
import { Table, Button, Input, Space, Tag, Modal, Form, Row, Col, Card, DatePicker, Select, Popconfirm, message, Tooltip, Image as AntImage, Alert } from 'antd'
import { PlusOutlined, SearchOutlined, DeleteOutlined, EditOutlined, EyeOutlined, LockOutlined, UnlockOutlined, UploadOutlined, DownloadOutlined, ReloadOutlined, FileImageOutlined, CalendarOutlined, CopyOutlined, InboxOutlined, CloseOutlined, CheckCircleOutlined, CloseCircleOutlined, WarningOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import api from '../services/api'
import migrationSql from '../../supabase/hinh_dan_noc.sql?raw'

const ACCEPT_IMAGE = 'image/jpeg,image/png,image/webp,image/gif,image/bmp'
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp'])
const CONTAINER_LETTER_VALUES = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19,
  J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29,
  S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
}

// Kiểm tra số container theo chuẩn ISO 6346 (kèm chữ số kiểm tra)
function validateContainerNo(raw) {
  const v = String(raw || '').toUpperCase().replace(/\s+/g, '')
  if (!v) return { ok: false, value: v, message: 'Nhập số container' }
  if (v.length !== 11) return { ok: false, value: v, message: `Số container phải đúng 11 ký tự (hiện tại ${v.length})` }
  if (!/^[A-Z]{4}/.test(v)) return { ok: false, value: v, message: '4 ký tự đầu phải là chữ cái' }
  if (!/[UJZ]/.test(v[3])) return { ok: false, value: v, message: 'Ký tự thứ 4 phải là U, J hoặc Z (mã loại thiết bị)' }
  if (!/^[A-Z]{4}\d{7}$/.test(v)) return { ok: false, value: v, message: '7 ký tự cuối phải là chữ số (6 số séri + 1 số kiểm tra)' }
  let sum = 0
  for (let i = 0; i < 10; i++) {
    const ch = v[i]
    sum += (CONTAINER_LETTER_VALUES[ch] !== undefined ? CONTAINER_LETTER_VALUES[ch] : Number(ch)) * (2 ** i)
  }
  const expected = (sum % 11) % 10
  if (Number(v[10]) !== expected) {
    const suggestion = `${v.slice(0, 10)}${expected}`
    return { ok: false, value: v, expected, suggestion, message: `Sai chữ số kiểm tra: chữ số cuối phải là ${expected} → ${suggestion}` }
  }
  return { ok: true, value: v, message: 'Số container đúng chuẩn ISO 6346', owner: v.slice(0, 3), category: v[3], serial: v.slice(4, 10), checkDigit: Number(v[10]) }
}
const SUPABASE_SQL_EDITOR_URL = (() => {
  const m = /https:\/\/([a-z0-9]+)\.supabase\.co/i.exec(import.meta.env.VITE_SUPABASE_URL || '')
  const ref = m?.[1] || 'qxmotakknndbvnvjwllf'
  return `https://supabase.com/dashboard/project/${ref}/sql/new`
})()

function getErrorMessage(err, fallback) {
  const status = err?.response?.status
  const data = err?.response?.data
  if (data?.code === 'MISSING_TABLE') return data.message
  if (typeof data?.message === 'string' && data.message) return data.message
  if (status === 404) return 'Không tìm thấy API Hình dán nóc (404). Hãy khởi động lại server backend (npm run dev) rồi thử lại.'
  if (!err?.response) return 'Không kết nối được server backend. Hãy kiểm tra server đang chạy (npm run dev).'
  return fallback
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  document.execCommand('copy')
  ta.remove()
}

function buildPendingFiles(fileList, fromPaste = false) {
  const valid = []
  const invalid = []
  Array.from(fileList || []).forEach((f, idx) => {
    if (f && ALLOWED_MIMES.has(f.type)) {
      let file = f
      if (fromPaste || !f.name || f.name === 'image.png') {
        const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')
        file = new File([f], `dan-noc-${dayjs().format('HHmmss')}-${Date.now() % 100000}-${idx + 1}.${ext}`, { type: f.type })
      }
      valid.push({ uid: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`, file, previewUrl: URL.createObjectURL(file) })
    } else {
      invalid.push(f?.name || 'file')
    }
  })
  return { valid, invalid }
}

function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_MIMES.has(file.type)) {
      return reject(new Error(`Định dạng không hỗ trợ: ${file.name}`))
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error(`Không đọc được ${file.name}`))
    reader.onload = () => {
      const src = String(reader.result || '')
      const dataUrl = src.includes(',') ? src.slice(src.indexOf(',') + 1) : src
      const needCompress = file.type !== 'image/gif' && (file.size > 250 * 1024 || file.type !== 'image/jpeg')
      if (!needCompress) {
        return resolve({ fileName: file.name, mimeType: file.type, data: dataUrl })
      }
      const img = new window.Image()
      img.onerror = () => resolve({ fileName: file.name, mimeType: file.type, data: dataUrl })
      img.onload = () => {
        try {
          const MAX = 1600
          let width = img.width
          let height = img.height
          if (width > MAX || height > MAX) {
            const ratio = Math.min(MAX / width, MAX / height)
            width = Math.round(width * ratio)
            height = Math.round(height * ratio)
          }
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          canvas.getContext('2d').drawImage(img, 0, 0, width, height)
          const out = canvas.toDataURL('image/jpeg', 0.78)
          const baseName = file.name.replace(/\.[^.]+$/, '') + '.jpg'
          resolve({ fileName: baseName, mimeType: 'image/jpeg', data: out.slice(out.indexOf(',') + 1) })
        } catch {
          resolve({ fileName: file.name, mimeType: file.type, data: dataUrl })
        }
      }
      img.src = src
    }
    reader.readAsDataURL(file)
  })
}

const SAVING_MESSAGE_KEY = 'hinh-dan-noc-saving'
const showSavingProgress = (content) => message.open({ key: SAVING_MESSAGE_KEY, type: 'loading', content, duration: 0 })
const clearSavingProgress = () => message.destroy(SAVING_MESSAGE_KEY)

function HinhDanNoc() {
  const [items, setItems] = useState([])
  const [periods, setPeriods] = useState([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [selectedRowKeys, setSelectedRowKeys] = useState([])
  const [periodFilter, setPeriodFilter] = useState(null)
  const [search, setSearch] = useState('')
  const [dateFilter, setDateFilter] = useState(null)
  const [lockedFilter, setLockedFilter] = useState('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadingId, setUploadingId] = useState(null)
  const [pendingImages, setPendingImages] = useState([])
  const [dragOver, setDragOver] = useState(false)
  const [galleryId, setGalleryId] = useState(null)
  const [downloadingZip, setDownloadingZip] = useState(false)
  const [form] = Form.useForm()
  const fileInputRef = useRef(null)
  const modalFileInputRef = useRef(null)
  const uploadTargetRef = useRef(null)
  const pendingRef = useRef([])

  useEffect(() => {
    pendingRef.current = pendingImages
  }, [pendingImages])

  const loadAll = async () => {
    setLoading(true)
    try {
      const [itemsRes, periodsRes] = await Promise.all([
        api.get('/hinh-dan-noc'),
        api.get('/hinh-dan-noc/periods'),
      ])
      setItems(Array.isArray(itemsRes.data) ? itemsRes.data : [])
      setPeriods(Array.isArray(periodsRes.data) ? periodsRes.data : [])
      setLoadError(null)
    } catch (err) {
      const code = err?.response?.data?.code || ''
      setLoadError({ code, message: getErrorMessage(err, 'Lỗi tải dữ liệu Hình dán nóc') })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    queueMicrotask(() => { loadAll() })
    return () => {
      pendingRef.current.forEach(p => URL.revokeObjectURL(p.previewUrl))
    }
  }, [])

  useEffect(() => {
    if (!formOpen) return undefined
    const onPaste = (e) => {
      const files = Array.from(e.clipboardData?.items || [])
        .filter(it => it.kind === 'file')
        .map(it => it.getAsFile())
        .filter(Boolean)
      if (files.length) {
        e.preventDefault()
        const { valid, invalid } = buildPendingFiles(files, true)
        if (invalid.length) message.warning('Chỉ nhận file hình ảnh (jpg, png, webp, gif, bmp)')
        if (valid.length) setPendingImages(prev => [...prev, ...valid])
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [formOpen])

  const addPendingFiles = (fileList) => {
    const { valid, invalid } = buildPendingFiles(fileList)
    if (invalid.length) message.warning(`Bỏ qua file không hỗ trợ: ${invalid.join(', ')}`)
    if (valid.length) setPendingImages(prev => [...prev, ...valid])
  }

  const removePendingImage = (uid) => {
    setPendingImages(prev => {
      const target = prev.find(p => p.uid === uid)
      if (target) URL.revokeObjectURL(target.previewUrl)
      return prev.filter(p => p.uid !== uid)
    })
  }

  const clearPendingImages = () => {
    setPendingImages(prev => {
      prev.forEach(p => URL.revokeObjectURL(p.previewUrl))
      return []
    })
  }

  const handleCopySql = async () => {
    try {
      await copyTextToClipboard(migrationSql)
      message.success('Đã sao chép SQL tạo bảng! Hãy dán vào Supabase SQL Editor rồi bấm Run.')
    } catch {
      message.error('Không sao chép được tự động. Vui lòng mở file supabase/hinh_dan_noc.sql và copy thủ công.')
    }
  }

  const galleryItem = items.find(i => i.id === galleryId) || null
  const periodNameMap = new Map(periods.map(p => [p.id, p.name]))
  const activePeriod = periods.find(p => p.id === periodFilter) || null
  const watchedContainerNo = Form.useWatch('containerNo', form)
  const containerCheck = validateContainerNo(watchedContainerNo)
  const existingSameContainers = watchedContainerNo
    ? items.filter(i => i.containerNo === containerCheck.value && (!editingItem || i.id !== editingItem.id))
    : []

  const closeFormModal = () => {
    if (saving) return
    clearPendingImages()
    setFormOpen(false)
  }

  const openAddModal = () => {
    clearPendingImages()
    setEditingItem(null)
    form.resetFields()
    form.setFieldsValue({ date: dayjs() })
    setFormOpen(true)
  }

  const openEditModal = (record) => {
    clearPendingImages()
    setEditingItem(record)
    form.setFieldsValue({
      containerNo: record.containerNo,
      date: record.date ? dayjs(record.date) : null,
      note: record.note || '',
    })
    setFormOpen(true)
  }

  const handleSaveItem = async () => {
    let values
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    const check = validateContainerNo(values.containerNo)
    if (!check.ok) {
      message.error(check.message)
      return
    }
    setSaving(true)
    try {
      const payload = {
        containerNo: check.value,
        date: values.date ? values.date.format('YYYY-MM-DD') : '',
        note: values.note || '',
      }
      if (editingItem) {
        await api.put(`/hinh-dan-noc/${editingItem.id}`, payload)
        let okImages = 0
        for (let i = 0; i < pendingImages.length; i++) {
          showSavingProgress(`Đang nén & upload hình ${i + 1}/${pendingImages.length}...`)
          try {
            const imgPayload = await compressImageFile(pendingImages[i].file)
            await api.post(`/hinh-dan-noc/${editingItem.id}/images`, imgPayload)
            okImages++
          } catch { /* đếm bên dưới */ }
        }
        clearSavingProgress()
        if (okImages < pendingImages.length) {
          message.warning(`Đã cập nhật cont, upload được ${okImages}/${pendingImages.length} hình`)
        } else {
          message.success(okImages ? `Đã cập nhật cont và thêm ${okImages} hình` : 'Đã cập nhật')
        }
      } else {
        const imagesPayload = []
        for (let i = 0; i < pendingImages.length; i++) {
          showSavingProgress(`Đang nén hình ${i + 1}/${pendingImages.length}...`)
          imagesPayload.push(await compressImageFile(pendingImages[i].file))
        }
        if (imagesPayload.length) showSavingProgress('Đang lưu cont + hình lên Supabase...')
        const res = await api.post('/hinh-dan-noc', { ...payload, images: imagesPayload })
        let savedImages = res.data?.imageCount || 0
        if (imagesPayload.length && savedImages < imagesPayload.length && res.data?.id) {
          for (const img of imagesPayload.slice(savedImages)) {
            try {
              await api.post(`/hinh-dan-noc/${res.data.id}/images`, img)
              savedImages++
            } catch { /* báo số hình đã lưu bên dưới */ }
          }
        }
        clearSavingProgress()
        if (imagesPayload.length && savedImages < imagesPayload.length) {
          message.warning(`Đã thêm container nhưng chỉ lưu được ${savedImages}/${imagesPayload.length} hình. Bấm "Up hình" để tải thêm.`)
        } else {
          message.success(savedImages ? `Đã thêm container cùng ${savedImages} hình` : 'Đã thêm container')
        }
      }
      clearPendingImages()
      setFormOpen(false)
      await loadAll()
    } catch (err) {
      clearSavingProgress()
      const msg = getErrorMessage(err, 'Lỗi lưu dữ liệu')
      message.error(msg)
      if (err?.response?.data?.code === 'MISSING_TABLE') {
        setLoadError({ code: 'MISSING_TABLE', message: msg })
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteItem = async (record) => {
    try {
      await api.delete(`/hinh-dan-noc/${record.id}`)
      message.success('Đã xóa container')
      setSelectedRowKeys(prev => prev.filter(k => k !== record.id))
      if (galleryId === record.id) setGalleryId(null)
      await loadAll()
    } catch (err) {
      message.error(getErrorMessage(err, 'Lỗi xóa'))
    }
  }

  const handleCreatePeriod = async (ids) => {
    if (!ids?.length) {
      message.warning('Vui lòng chọn ít nhất 1 cont để chốt')
      return
    }
    try {
      const res = await api.post('/hinh-dan-noc/periods', { ids })
      message.success(`Đã chốt ${res.data?.updated ?? ids.length} cont thành kì: ${res.data?.period?.name || ''}`)
      setSelectedRowKeys([])
      await loadAll()
    } catch (err) {
      message.error(getErrorMessage(err, 'Lỗi chốt dữ liệu'))
    }
  }

  const handleUnlock = async (ids) => {
    if (!ids?.length) {
      message.warning('Vui lòng chọn ít nhất 1 cont')
      return
    }
    try {
      const res = await api.post('/hinh-dan-noc/lock', { ids, locked: false })
      message.success(`Đã mở chốt ${res.data?.updated ?? ids.length} cont`)
      await loadAll()
    } catch (err) {
      message.error(getErrorMessage(err, 'Lỗi mở chốt'))
    }
  }

  const handleDeletePeriod = async (period) => {
    try {
      const res = await api.delete(`/hinh-dan-noc/periods/${period.id}`)
      const deletedIds = items.filter(i => i.periodId === period.id).map(i => i.id)
      setSelectedRowKeys(prev => prev.filter(k => !deletedIds.includes(k)))
      if (periodFilter === period.id) setPeriodFilter(null)
      if (galleryId && deletedIds.includes(galleryId)) setGalleryId(null)
      message.success(`Đã xóa kì "${period.name}" cùng ${res.data?.deletedItems ?? 0} cont và ${res.data?.deletedImages ?? 0} hình`)
      await loadAll()
    } catch (err) {
      message.error(getErrorMessage(err, 'Lỗi xóa kì'))
    }
  }

  const triggerUpload = (item) => {
    if (item.locked) {
      message.warning('Cont đã chốt, vui lòng mở chốt trước khi upload hình')
      return
    }
    uploadTargetRef.current = item.id
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
      fileInputRef.current.click()
    }
  }

  const handleUploadFiles = async (e) => {
    const files = Array.from(e.target.files || [])
    const targetId = uploadTargetRef.current
    e.target.value = ''
    if (!files.length || !targetId) return
    setUploading(true)
    setUploadingId(targetId)
    let ok = 0
    try {
      for (let i = 0; i < files.length; i++) {
        showSavingProgress(`Đang nén & upload hình ${i + 1}/${files.length}...`)
        const payload = await compressImageFile(files[i])
        await api.post(`/hinh-dan-noc/${targetId}/images`, payload)
        ok++
      }
      clearSavingProgress()
      message.success(`Đã upload ${ok}/${files.length} hình`)
      await loadAll()
    } catch (err) {
      clearSavingProgress()
      if (ok) message.warning(`Đã upload ${ok}/${files.length} hình, có lỗi: ${getErrorMessage(err, err.message)}`)
      else message.error(getErrorMessage(err, 'Upload hình thất bại'))
    } finally {
      setUploading(false)
      setUploadingId(null)
      uploadTargetRef.current = null
    }
  }

  const handleDeleteImage = async (image) => {
    try {
      await api.delete(`/hinh-dan-noc/images/${image.id}`)
      message.success('Đã xóa hình')
      await loadAll()
    } catch (err) {
      message.error(getErrorMessage(err, 'Lỗi xóa hình'))
    }
  }

  const downloadBlob = async (endpoint, body, defaultName) => {
    const res = await api.post(endpoint, body, { responseType: 'blob' })
    const cd = res.headers?.['content-disposition'] || res.headers?.get?.('content-disposition') || ''
    const match = /filename="?([^";]+)"?/i.exec(cd)
    const filename = match?.[1] || defaultName
    const url = window.URL.createObjectURL(new Blob([res.data]))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.URL.revokeObjectURL(url)
  }

  const readBlobError = async (err, fallback) => {
    const blob = err?.response?.data
    if (blob instanceof Blob) {
      try {
        const json = JSON.parse(await blob.text())
        if (json?.message) return json.message
      } catch { /* ignore */ }
    }
    return err?.response?.data?.message || fallback
  }

  const downloadFilesForIds = async (ids, label) => {
    if (!ids?.length) {
      message.warning('Không có cont nào để tải')
      return
    }
    const stamp = dayjs().format('YYYY-MM-DD')
    try {
      setDownloadingZip(true)
      await downloadBlob('/hinh-dan-noc/download/zip', { ids, includeExcel: true }, `HINH_DAN_NOC_FULL_${stamp}.zip`)
      message.success(`Đã tải 1 file ZIP chứa Excel + hình (${label}: ${ids.length} cont)`)
    } catch (err) {
      message.error(await readBlobError(err, 'Lỗi tải file'))
    } finally {
      setDownloadingZip(false)
    }
  }

  const handleDownloadSelected = () => downloadFilesForIds(selectedRowKeys, 'list chọn')

  const handleDownloadPeriod = (period) => {
    const ids = items.filter(i => i.periodId === period.id).map(i => i.id)
    return downloadFilesForIds(ids, period.name)
  }

  const handleDownloadAllImages = async () => {
    const stamp = dayjs().format('YYYY-MM-DD')
    try {
      setDownloadingZip(true)
      await downloadBlob('/hinh-dan-noc/download/zip', {}, `HINH_DAN_NOC_ALL_${stamp}.zip`)
      message.success('Đã tải tất cả hình xuống')
    } catch (err) {
      message.error(await readBlobError(err, 'Lỗi tải tất cả hình'))
    } finally {
      setDownloadingZip(false)
    }
  }

  const handleDownloadOneContainer = async (item) => {
    const stamp = dayjs().format('YYYY-MM-DD')
    try {
      await downloadBlob('/hinh-dan-noc/download/zip', { ids: [item.id] }, `${item.containerNo}_${item.date}_${stamp}.zip`)
      message.success(`Đã tải hình của ${item.containerNo}`)
    } catch (err) {
      message.error(await readBlobError(err, 'Lỗi tải hình'))
    }
  }

  const filteredItems = items.filter(item => {
    if (periodFilter && item.periodId !== periodFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!String(item.containerNo || '').toLowerCase().includes(q) && !String(item.note || '').toLowerCase().includes(q)) return false
    }
    if (dateFilter && item.date !== dateFilter.format('YYYY-MM-DD')) return false
    if (lockedFilter === 'locked' && !item.locked) return false
    if (lockedFilter === 'unlocked' && item.locked) return false
    return true
  })

  const columns = [
    {
      title: 'STT', key: 'stt', width: 60, align: 'center',
      render: (_, __, index) => index + 1,
    },
    {
      title: 'SỐ CONT', dataIndex: 'containerNo', key: 'containerNo', width: 150,
      render: (v) => <strong>{v}</strong>,
    },
    {
      title: 'NGÀY', dataIndex: 'date', key: 'date', width: 130, align: 'center',
      render: (v) => v ? dayjs(v).format('DD/MM/YYYY') : '-',
    },
    {
      title: 'HÌNH DÁN NÓC', dataIndex: 'images', key: 'images', width: 180, align: 'center',
      render: (images, record) => (
        <Space size={6}>
          {images?.length ? (
            <AntImage
              src={images[0].url}
              width={42}
              height={32}
              style={{ objectFit: 'cover', borderRadius: 4, cursor: 'pointer' }}
              preview={false}
              onClick={() => setGalleryId(record.id)}
            />
          ) : null}
          <Button size="small" type="link" style={{ padding: 0 }} onClick={() => setGalleryId(record.id)}>
            {images?.length || 0} hình
          </Button>
        </Space>
      ),
    },
    {
      title: 'CHỐT', dataIndex: 'locked', key: 'locked', width: 110, align: 'center',
      render: (locked, record) => (
        <Tooltip title={record.lockedAt ? `Chốt lúc ${dayjs(record.lockedAt).format('DD/MM/YYYY HH:mm')}` : ''}>
          <Tag color={locked ? 'green' : 'default'}>{locked ? 'Đã chốt' : 'Chưa chốt'}</Tag>
        </Tooltip>
      ),
    },
    {
      title: 'KỲ CHỐT', dataIndex: 'periodId', key: 'periodId', width: 230, ellipsis: true,
      render: (periodId) => periodId ? (
        <Tooltip title={periodNameMap.get(periodId) || ''}>
          <Tag color="purple">{periodNameMap.get(periodId) || 'Kì đã xóa'}</Tag>
        </Tooltip>
      ) : '-',
    },
    {
      title: 'NGÀY CHỐT', dataIndex: 'lockedAt', key: 'lockedAt', width: 150, align: 'center',
      render: (v) => v ? dayjs(v).format('DD/MM/YYYY HH:mm') : '-',
    },
    {
      title: 'GHI CHÚ', dataIndex: 'note', key: 'note', ellipsis: true,
      render: (v) => v || '-',
    },
    {
      title: 'THAO TÁC', key: 'action', width: 280, align: 'center',
      render: (_, record) => (
        <Space size={4} wrap>
          <Button
            size="small"
            type="primary"
            icon={<UploadOutlined />}
            loading={uploading && uploadingId === record.id}
            disabled={record.locked}
            onClick={() => triggerUpload(record)}
          >
            Up hình
          </Button>
          <Button size="small" icon={<EyeOutlined />} onClick={() => setGalleryId(record.id)}>Xem</Button>
          <Button
            size="small"
            icon={record.locked ? <UnlockOutlined /> : <LockOutlined />}
            onClick={() => record.locked ? handleUnlock([record.id]) : handleCreatePeriod([record.id])}
          >
            {record.locked ? 'Mở chốt' : 'Chốt'}
          </Button>
          <Tooltip title="Sửa">
            <Button size="small" icon={<EditOutlined />} disabled={record.locked} onClick={() => openEditModal(record)} />
          </Tooltip>
          <Popconfirm
            title={`Xóa ${record.containerNo} (${record.date})?`}
            description="Toàn bộ hình của cont này cũng sẽ bị xóa."
            okText="Xóa"
            cancelText="Hủy"
            disabled={record.locked}
            onConfirm={() => handleDeleteItem(record)}
          >
            <Tooltip title={record.locked ? 'Mở chốt trước khi xóa' : 'Xóa'}>
              <Button size="small" danger icon={<DeleteOutlined />} disabled={record.locked} />
            </Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  const periodColumns = [
    {
      title: 'STT', key: 'stt', width: 60, align: 'center',
      render: (_, __, index) => index + 1,
    },
    {
      title: 'TÊN KÌ', dataIndex: 'name', key: 'name',
      render: (name, record) => (
        <Space size={6}>
          <CalendarOutlined style={{ color: '#722ed1' }} />
          <strong>{name}</strong>
          {periodFilter === record.id ? <Tag color="blue">Đang xem</Tag> : null}
        </Space>
      ),
    },
    {
      title: 'NGÀY GIỜ CHỐT', dataIndex: 'lockedAt', key: 'lockedAt', width: 160, align: 'center',
      render: (v) => v ? dayjs(v).format('DD/MM/YYYY HH:mm') : '-',
    },
    {
      title: 'SỐ CONT', dataIndex: 'itemCount', key: 'itemCount', width: 100, align: 'center',
      render: (v) => <Tag color="blue">{v ?? 0}</Tag>,
    },
    {
      title: 'SỐ HÌNH', dataIndex: 'imageCount', key: 'imageCount', width: 100, align: 'center',
      render: (v) => <Tag color="green">{v ?? 0}</Tag>,
    },
    {
      title: 'NGƯỜI CHỐT', dataIndex: 'createdBy', key: 'createdBy', width: 120,
      render: (v) => v || '-',
    },
    {
      title: 'THAO TÁC', key: 'action', width: 260, align: 'center',
      render: (_, record) => (
        <Space size={4} wrap>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setPeriodFilter(prev => prev === record.id ? null : record.id)}
          >
            {periodFilter === record.id ? 'Bỏ lọc' : 'Xem cont'}
          </Button>
          <Tooltip title="Tải 1 file ZIP chứa file Excel + toàn bộ hình của kì này">
            <Button
              size="small"
              icon={<DownloadOutlined />}
              loading={downloadingZip}
              onClick={() => handleDownloadPeriod(record)}
            >
              Tải kì
            </Button>
          </Tooltip>
          <Popconfirm
            title={`Xóa kì "${record.name}"?`}
            description={`Sẽ xóa vĩnh viễn ${record.itemCount ?? 0} cont và ${record.imageCount ?? 0} hình trong kì này.`}
            okText="Xóa kì"
            okButtonProps={{ danger: true }}
            cancelText="Hủy"
            onConfirm={() => handleDeletePeriod(record)}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>Xóa kì</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div>
      {loadError && (
        <Alert
          className="mb-4"
          type={loadError.code === 'MISSING_TABLE' ? 'warning' : 'error'}
          showIcon
          message={loadError.code === 'MISSING_TABLE' ? 'Chưa tạo bảng HÌNH DÁN NÓC trên Supabase nên chưa thể tạo cont / lưu hình' : 'Không tải được dữ liệu HÌNH DÁN NÓC'}
          description={(
            <div>
              {loadError.code === 'MISSING_TABLE' ? (
                <>
                  <ol style={{ paddingLeft: 18, margin: '4px 0 8px' }}>
                    <li>Bấm nút <b>Mở Supabase SQL Editor</b> bên dưới (đăng nhập tài khoản Supabase của bạn nếu được hỏi).</li>
                    <li>Bấm <b>Sao chép SQL tạo bảng</b>, dán vào khung soạn thảo của Supabase rồi bấm nút <b>Run</b> (hoặc Ctrl+Enter).</li>
                    <li>Chạy xong quay lại trang này, bấm <b>Tải lại dữ liệu</b> là tạo cont và thêm hình được ngay.</li>
                  </ol>
                  <div className="text-xs text-gray-500 mb-2">{loadError.message}</div>
                </>
              ) : (
                <div style={{ marginBottom: 8 }}>{loadError.message}</div>
              )}
              <Space wrap>
                {loadError.code === 'MISSING_TABLE' && (
                  <>
                    <Button size="small" icon={<CopyOutlined />} onClick={handleCopySql}>Sao chép SQL tạo bảng</Button>
                    <Button size="small" href={SUPABASE_SQL_EDITOR_URL} target="_blank" rel="noreferrer">Mở Supabase SQL Editor</Button>
                  </>
                )}
                <Button size="small" type="primary" icon={<ReloadOutlined />} onClick={loadAll} loading={loading}>Tải lại dữ liệu</Button>
              </Space>
            </div>
          )}
        />
      )}
      <Card className="mb-4" size="small">
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} md={6}>
            <Button type="primary" icon={<PlusOutlined />} onClick={openAddModal} block>Thêm số Cont + Ngày</Button>
          </Col>
          <Col xs={24} md={6}>
            <Button
              icon={<LockOutlined />}
              style={{ background: '#722ed1', borderColor: '#722ed1', color: '#fff' }}
              onClick={() => handleCreatePeriod(selectedRowKeys)}
              block
            >
              Chốt thành 1 kì ({selectedRowKeys.length})
            </Button>
          </Col>
          <Col xs={24} md={6}>
            <Button icon={<UnlockOutlined />} onClick={() => handleUnlock(selectedRowKeys)} block>
              Mở chốt ({selectedRowKeys.length})
            </Button>
          </Col>
          <Col xs={24} md={6}>
            <Tooltip title="Tải 1 file ZIP chứa file Excel + toàn bộ hình của các cont đã chọn">
              <Button
                type="primary"
                icon={<DownloadOutlined />}
                style={{ background: '#52c41a', borderColor: '#52c41a' }}
                loading={downloadingZip}
                onClick={handleDownloadSelected}
                block
              >
                Tải file theo list chọn
              </Button>
            </Tooltip>
          </Col>
        </Row>
        <Row gutter={[12, 12]} align="middle" className="mt-3">
          <Col xs={24} md={8}>
            <Input
              placeholder="Tìm số cont / ghi chú..."
              prefix={<SearchOutlined />}
              value={search}
              onChange={e => setSearch(e.target.value)}
              allowClear
            />
          </Col>
          <Col xs={12} md={5}>
            <DatePicker
              placeholder="Lọc theo ngày"
              style={{ width: '100%' }}
              value={dateFilter}
              onChange={setDateFilter}
              format="DD/MM/YYYY"
              allowClear
            />
          </Col>
          <Col xs={12} md={5}>
            <Select
              style={{ width: '100%' }}
              value={lockedFilter}
              onChange={setLockedFilter}
              options={[
                { value: 'all', label: 'Tất cả trạng thái' },
                { value: 'locked', label: 'Đã chốt' },
                { value: 'unlocked', label: 'Chưa chốt' },
              ]}
            />
          </Col>
          <Col xs={24} md={6}>
            <Space style={{ width: '100%' }}>
              <Button icon={<ReloadOutlined />} onClick={loadAll}>Làm mới</Button>
              <Button
                icon={<FileImageOutlined />}
                loading={downloadingZip}
                onClick={handleDownloadAllImages}
              >
                Tải tất cả hình
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      <Card
        className="mb-4"
        size="small"
        title={<span><CalendarOutlined style={{ color: '#722ed1', marginRight: 8 }} />DANH SÁCH KÌ ĐÃ CHỐT</span>}
        extra={<span className="text-gray-500 text-sm">Tổng <b>{periods.length}</b> kì · Xóa kì sẽ xóa hẳn toàn bộ cont + hình trong kì đó</span>}
      >
        <Table
          rowKey="id"
          columns={periodColumns}
          dataSource={periods}
          loading={loading}
          size="small"
          bordered
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 10, showTotal: (total) => `Tổng ${total} kì` }}
        />
      </Card>

      <Card size="small">
        {activePeriod && (
          <Alert
            className="mb-3"
            type="info"
            showIcon
            message={`Đang xem kì: ${activePeriod.name} (${activePeriod.itemCount ?? 0} cont)`}
            action={<Button size="small" type="link" onClick={() => setPeriodFilter(null)}>Xem tất cả</Button>}
          />
        )}
        <div className="text-gray-500 text-sm mb-2">
          Tổng: <b>{items.length}</b> cont · Đã chốt: <b>{items.filter(i => i.locked).length}</b> · Tổng số hình: <b>{items.reduce((s, i) => s + (i.imageCount || 0), 0)}</b>
        </div>
        <Table
          rowKey="id"
          columns={columns}
          dataSource={filteredItems}
          loading={loading}
          size="small"
          bordered
          scroll={{ x: 'max-content' }}
          rowSelection={{
            selectedRowKeys,
            onChange: setSelectedRowKeys,
            preserveSelectedRowKeys: false,
          }}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (total) => `Tổng ${total} cont` }}
        />
      </Card>

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_IMAGE}
        multiple
        className="hidden"
        onChange={handleUploadFiles}
      />

      <Modal
        title={editingItem ? `Sửa ${editingItem.containerNo}` : 'Thêm số Cont + Ngày + Hình'}
        open={formOpen}
        onOk={handleSaveItem}
        onCancel={closeFormModal}
        confirmLoading={saving}
        okText={editingItem ? 'Lưu' : 'Lưu cont'}
        cancelText="Hủy"
        width={640}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Row gutter={12}>
            <Col xs={24} sm={14}>
              <Form.Item
                name="containerNo"
                label="Số Container (tự kiểm tra ISO 6346)"
                hasFeedback
                validateFirst
                validateTrigger={['onChange', 'onBlur']}
                normalize={v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11)}
                rules={[{
                  validator: (_, value) => {
                    const r = validateContainerNo(value)
                    return r.ok ? Promise.resolve() : Promise.reject(new Error(r.message))
                  },
                }]}
                extra={containerCheck.value ? (
                  <div className="mt-1 text-xs leading-relaxed">
                    {containerCheck.ok ? (
                      <span className="text-green-600">
                        <CheckCircleOutlined className="mr-1" />
                        Đúng chuẩn ISO 6346 · {containerCheck.owner} / {containerCheck.category} / {containerCheck.serial} / check {containerCheck.checkDigit}
                      </span>
                    ) : (
                      <span className="text-red-600">
                        <CloseCircleOutlined className="mr-1" />
                        {containerCheck.message}
                        {containerCheck.suggestion && (
                          <Button
                            size="small"
                            type="link"
                            style={{ padding: '0 4px', height: 'auto' }}
                            onClick={() => form.setFieldsValue({ containerNo: containerCheck.suggestion })}
                          >
                            Dùng {containerCheck.suggestion}
                          </Button>
                        )}
                      </span>
                    )}
                    {existingSameContainers.length > 0 && (
                      <div className="text-orange-600 mt-0.5">
                        <WarningOutlined className="mr-1" />
                        Số cont này đã có ngày {existingSameContainers.map(i => dayjs(i.date).format('DD/MM/YYYY')).join(', ')} (vẫn được nhập ngày khác)
                      </div>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-gray-500">
                    3 chữ cái chủ + U/J/Z + 6 số + 1 số kiểm tra · VD: TIIU5549678
                  </span>
                )}
              >
                <Input placeholder="VD: TIIU5549678" maxLength={11} style={{ textTransform: 'uppercase', letterSpacing: 1 }} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={10}>
              <Form.Item name="date" label="Ngày" rules={[{ required: true, message: 'Chọn ngày' }]}>
                <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" allowClear={false} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} placeholder="Ghi chú (nếu có)" />
          </Form.Item>
          <Form.Item
            label={`Hình dán nóc (có thể chọn ngay khi tạo) — đã chọn ${pendingImages.length} hình`}
          >
            <div
              onClick={() => modalFileInputRef.current?.click()}
              onDragOver={e => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => {
                e.preventDefault()
                setDragOver(false)
                addPendingFiles(e.dataTransfer?.files)
              }}
              style={{
                border: `1.5px dashed ${dragOver ? '#fa541c' : '#d9d9d9'}`,
                background: dragOver ? '#fff2e8' : '#fafafa',
                borderRadius: 8,
                padding: '14px 12px',
                textAlign: 'center',
                cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              <InboxOutlined style={{ fontSize: 28, color: '#fa541c' }} />
              <div style={{ fontWeight: 500, marginTop: 4 }}>Bấm để chọn hình, kéo thả vào đây hoặc bấm Ctrl+V để dán ảnh</div>
              <div className="text-xs text-gray-500">JPG, PNG, WEBP, GIF, BMP · Chọn nhiều hình cùng lúc · Ảnh lớn tự động nén</div>
              <input
                ref={modalFileInputRef}
                type="file"
                accept={ACCEPT_IMAGE}
                multiple
                style={{ display: 'none' }}
                onClick={e => { e.stopPropagation(); e.target.value = '' }}
                onChange={e => {
                  addPendingFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>
            {pendingImages.length > 0 && (
              <div className="mt-3">
                <AntImage.PreviewGroup>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {pendingImages.map(p => (
                      <div key={p.uid} className="border rounded p-1 relative bg-white">
                        <AntImage
                          src={p.previewUrl}
                          alt={p.file.name}
                          style={{ width: '100%', height: 84, objectFit: 'cover', borderRadius: 4 }}
                        />
                        <div className="text-[11px] text-gray-600 truncate mt-1" title={p.file.name}>{p.file.name}</div>
                        <Button
                          size="small"
                          danger
                          type="text"
                          icon={<CloseOutlined />}
                          title="Bỏ hình này"
                          style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(255,255,255,0.9)' }}
                          onClick={e => { e.stopPropagation(); removePendingImage(p.uid) }}
                        />
                      </div>
                    ))}
                  </div>
                </AntImage.PreviewGroup>
                <div className="mt-2">
                  <Button size="small" type="link" danger onClick={clearPendingImages} style={{ padding: 0 }}>Xóa hết hình đã chọn</Button>
                </div>
              </div>
            )}
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={galleryItem ? `Hình dán nóc — ${galleryItem.containerNo} (${galleryItem.date})` : 'Hình dán nóc'}
        open={Boolean(galleryItem)}
        onCancel={() => setGalleryId(null)}
        width={960}
        footer={null}
        destroyOnHidden={false}
      >
        {galleryItem && (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <Space>
                <Tag color={galleryItem.locked ? 'green' : 'default'}>{galleryItem.locked ? 'Đã chốt' : 'Chưa chốt'}</Tag>
                <span className="text-gray-500">{galleryItem.images?.length || 0} hình</span>
                {galleryItem.note ? <span className="text-gray-500">· {galleryItem.note}</span> : null}
              </Space>
              <Space>
                <Button
                  type="primary"
                  icon={<UploadOutlined />}
                  disabled={galleryItem.locked}
                  loading={uploading}
                  onClick={() => triggerUpload(galleryItem)}
                >
                  Upload thêm hình
                </Button>
                <Button icon={<DownloadOutlined />} onClick={() => handleDownloadOneContainer(galleryItem)}>
                  Tải hình cont này
                </Button>
              </Space>
            </div>
            {galleryItem.images?.length ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {galleryItem.images.map(img => (
                  <div key={img.id} className="border rounded p-2 flex flex-col gap-2">
                    <AntImage
                      src={img.url}
                      alt={img.fileName}
                      style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 4 }}
                      preview={{ mask: 'Xem ảnh' }}
                    />
                    <div className="text-xs text-gray-600 truncate" title={img.fileName}>{img.fileName}</div>
                    <Space size={4}>
                      <a href={img.url} download={img.fileName} target="_blank" rel="noreferrer">
                        <Button size="small" icon={<DownloadOutlined />}>Tải</Button>
                      </a>
                      <Popconfirm
                        title="Xóa hình này?"
                        okText="Xóa"
                        cancelText="Hủy"
                        disabled={galleryItem.locked}
                        onConfirm={() => handleDeleteImage(img)}
                      >
                        <Button size="small" danger icon={<DeleteOutlined />} disabled={galleryItem.locked} />
                      </Popconfirm>
                    </Space>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-10 text-gray-400">Chưa có hình. Bấm "Upload thêm hình" để tải lên.</div>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

export default HinhDanNoc
