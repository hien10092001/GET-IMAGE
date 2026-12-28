import { useState, useEffect, useRef } from 'react'
import { Table, Button, Input, Space, Tag, Modal, Form, Row, Col, Card, DatePicker, Select, Popconfirm, message, Tooltip, Image, Alert } from 'antd'
import { PlusOutlined, SearchOutlined, DeleteOutlined, EditOutlined, EyeOutlined, LockOutlined, UnlockOutlined, UploadOutlined, DownloadOutlined, ReloadOutlined, FileImageOutlined, CalendarOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import api from '../services/api'

const ACCEPT_IMAGE = 'image/jpeg,image/png,image/webp,image/gif,image/bmp'
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp'])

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
      if (file.size <= 1200 * 1024) {
        return resolve({ fileName: file.name, mimeType: file.type, data: dataUrl })
      }
      const img = new Image()
      img.onerror = () => reject(new Error(`Không xử lý được ${file.name}`))
      img.onload = () => {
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
        const out = canvas.toDataURL('image/jpeg', 0.82)
        const baseName = file.name.replace(/\.[^.]+$/, '') + '.jpg'
        resolve({ fileName: baseName, mimeType: 'image/jpeg', data: out.slice(out.indexOf(',') + 1) })
      }
      img.src = src
    }
    reader.readAsDataURL(file)
  })
}

function HinhDanNoc() {
  const [items, setItems] = useState([])
  const [periods, setPeriods] = useState([])
  const [loading, setLoading] = useState(false)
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
  const [galleryId, setGalleryId] = useState(null)
  const [downloadingZip, setDownloadingZip] = useState(false)
  const [downloadingExcel, setDownloadingExcel] = useState(false)
  const [form] = Form.useForm()
  const fileInputRef = useRef(null)
  const uploadTargetRef = useRef(null)

  const loadAll = async () => {
    setLoading(true)
    try {
      const [itemsRes, periodsRes] = await Promise.all([
        api.get('/hinh-dan-noc'),
        api.get('/hinh-dan-noc/periods'),
      ])
      setItems(Array.isArray(itemsRes.data) ? itemsRes.data : [])
      setPeriods(Array.isArray(periodsRes.data) ? periodsRes.data : [])
    } catch (err) {
      message.error(err.response?.data?.message || 'Lỗi tải dữ liệu Hình dán nóc')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    queueMicrotask(() => { loadAll() })
  }, [])

  const galleryItem = items.find(i => i.id === galleryId) || null
  const periodNameMap = new Map(periods.map(p => [p.id, p.name]))
  const activePeriod = periods.find(p => p.id === periodFilter) || null

  const openAddModal = () => {
    setEditingItem(null)
    form.resetFields()
    form.setFieldsValue({ date: dayjs() })
    setFormOpen(true)
  }

  const openEditModal = (record) => {
    setEditingItem(record)
    form.setFieldsValue({
      containerNo: record.containerNo,
      date: record.date ? dayjs(record.date) : null,
      note: record.note || '',
    })
    setFormOpen(true)
  }

  const handleSaveItem = async () => {
    try {
      const values = await form.validateFields()
      setSaving(true)
      const payload = {
        containerNo: String(values.containerNo || '').toUpperCase().trim(),
        date: values.date ? values.date.format('YYYY-MM-DD') : '',
        note: values.note || '',
      }
      if (editingItem) await api.put(`/hinh-dan-noc/${editingItem.id}`, payload)
      else await api.post('/hinh-dan-noc', payload)
      message.success(editingItem ? 'Đã cập nhật' : 'Đã thêm container')
      setFormOpen(false)
      await loadAll()
    } catch (err) {
      message.error(err.response?.data?.message || err.message || 'Lỗi lưu dữ liệu')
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
      message.error(err.response?.data?.message || 'Lỗi xóa')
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
      message.error(err.response?.data?.message || 'Lỗi chốt dữ liệu')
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
      message.error(err.response?.data?.message || 'Lỗi mở chốt')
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
      message.error(err.response?.data?.message || 'Lỗi xóa kì')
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
    const hide = message.loading(`Đang upload ${files.length} hình...`, 0)
    let ok = 0
    try {
      for (const file of files) {
        const payload = await compressImageFile(file)
        await api.post(`/hinh-dan-noc/${targetId}/images`, payload)
        ok++
      }
      message.success(`Đã upload ${ok}/${files.length} hình`)
      await loadAll()
    } catch (err) {
      if (ok) message.warning(`Đã upload ${ok}/${files.length} hình, có lỗi: ${err.response?.data?.message || err.message}`)
      else message.error(err.response?.data?.message || err.message || 'Upload hình thất bại')
    } finally {
      hide()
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
      message.error(err.response?.data?.message || 'Lỗi xóa hình')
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
      await downloadBlob('/hinh-dan-noc/download/zip', { ids }, `HINH_DAN_NOC_${stamp}.zip`)
      await new Promise(resolve => setTimeout(resolve, 300))
      setDownloadingExcel(true)
      await downloadBlob('/hinh-dan-noc/download/excel', { ids }, `DANH_SACH_HINH_DAN_NOC_${stamp}.xlsx`)
      message.success(`Đã tải ZIP hình và Excel (${label}: ${ids.length} cont)`)
    } catch (err) {
      message.error(await readBlobError(err, 'Lỗi tải file'))
    } finally {
      setDownloadingZip(false)
      setDownloadingExcel(false)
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
      render: (v) => v || '-',
    },
    {
      title: 'HÌNH DÁN NÓC', dataIndex: 'images', key: 'images', width: 180, align: 'center',
      render: (images, record) => (
        <Space size={6}>
          {images?.length ? (
            <Image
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
          <Button
            size="small"
            icon={<DownloadOutlined />}
            loading={downloadingZip || downloadingExcel}
            onClick={() => handleDownloadPeriod(record)}
          >
            Tải kì
          </Button>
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
            <Button
              type="primary"
              icon={<DownloadOutlined />}
              style={{ background: '#52c41a', borderColor: '#52c41a' }}
              loading={downloadingZip || downloadingExcel}
              onClick={handleDownloadSelected}
              block
            >
              Tải file theo list chọn
            </Button>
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
        title={editingItem ? `Sửa ${editingItem.containerNo}` : 'Thêm số Cont + Ngày'}
        open={formOpen}
        onOk={handleSaveItem}
        onCancel={() => setFormOpen(false)}
        confirmLoading={saving}
        okText="Lưu"
        cancelText="Hủy"
        destroyOnHidden
      >
        <Form form={form} layout="vertical" requiredMark={false}>
          <Form.Item name="containerNo" label="Số Container" rules={[{ required: true, message: 'Nhập số container' }]}>
            <Input placeholder="VD: MSKU1234567" onBlur={e => e.target.value = e.target.value.toUpperCase().trim()} style={{ textTransform: 'uppercase' }} />
          </Form.Item>
          <Form.Item name="date" label="Ngày" rules={[{ required: true, message: 'Chọn ngày' }]}>
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" allowClear={false} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú">
            <Input.TextArea rows={2} placeholder="Ghi chú (nếu có)" />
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
                    <Image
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
