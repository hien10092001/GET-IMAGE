import { Router } from 'express'
import SanLuongHT from '../models/SanLuongHT.js'
import SanLuongTab from '../models/SanLuongTab.js'
import EorHistory from '../models/EorHistory.js'
import { authMiddleware, roleMiddleware } from '../middleware/auth.js'

const router = Router()

router.use(authMiddleware, roleMiddleware('Admin'))

const normalizeKind = (v) => (String(v || '').trim().toLowerCase() === 'reefer' ? 'reefer' : 'dry')

const normalizeBool = (v) => v === true || v === 'true' || v === 1 || v === '1'

const normalizeTabId = (v) => String(v || '').trim()

const normalizeEorRows = (rows) => (Array.isArray(rows) ? rows : []).map((r, i) => ({
  _key: String(r?._key || `eor-${Date.now()}-${i}`),
  estimateNo: String(r?.estimateNo || '').trim(),
  estimateDate: String(r?.estimateDate || '').trim(),
  container: String(r?.container || '').trim().toUpperCase(),
  size: String(r?.size || '').trim(),
  labor: String(r?.labor ?? '').trim(),
  component: String(r?.component || '').trim(),
  location: String(r?.location || '').trim(),
  damage: String(r?.damage || '').trim(),
  repair: String(r?.repair || '').trim(),
  length: String(r?.length ?? '').trim(),
  width: String(r?.width ?? '').trim(),
  qty: String(r?.qty ?? '').trim(),
  hour: String(r?.hour || '1').trim() || '1',
  material: String(r?.material ?? '').trim(),
}))

const normalizeEorHistory = (body) => {
  const rows = normalizeEorRows(body.rows)
  return {
    tabId: normalizeTabId(body.tabId),
    name: String(body.name || '').trim(),
    sourceFile: String(body.sourceFile || '').trim(),
    estimateDate: String(body.estimateDate || '').trim(),
    rows,
    rowCount: rows.length,
  }
}

const defaultTabId = async () => {
  const tab = await SanLuongTab.findOne().sort({ order: 1, createdAt: 1 }).select('_id').lean()
  return tab ? String(tab._id) : ''
}

const normalizeItem = (item) => ({
  tabId: normalizeTabId(item.tabId),
  kind: normalizeKind(item.kind),
  containerNo: String(item.containerNo || '').trim().toUpperCase(),
  nBg: String(item.nBg || '').trim(),
  nApr: String(item.nApr || '').trim(),
  sztp: String(item.sztp || '').trim(),
  nComplete: String(item.nComplete || '').trim(),
  nSc: String(item.nSc || '').trim(),
  nVs: String(item.nVs || '').trim(),
  nPti: String(item.nPti || '').trim(),
  nGuiHinh: String(item.nGuiHinh || '').trim(),
  remark: String(item.remark || '').trim(),
  tienApr: String(item.tienApr || '').trim(),
  tienHt: String(item.tienHt || '').trim(),
  chiTietSc: String(item.chiTietSc || '').trim(),
  chiTietBg: String(item.chiTietBg || '').trim(),
  chiTietApp: String(item.chiTietApp || '').trim(),
})

router.get('/tabs', authMiddleware, async (req, res) => {
  try {
    const tabs = await SanLuongTab.find().sort({ order: 1, createdAt: 1 }).lean()
    res.json(tabs)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/tabs', authMiddleware, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim()
    const kind = normalizeKind(req.body.kind)
    const enableSitCang = normalizeBool(req.body.enableSitCang)
    if (!name) return res.status(400).json({ message: 'Nhập tên tab' })
    const maxOrderDoc = await SanLuongTab.findOne().sort({ order: -1 }).select('order').lean()
    const created = await SanLuongTab.create({
      name,
      kind,
      enableSitCang,
      order: (maxOrderDoc?.order || 0) + 1,
    })
    res.status(201).json(created)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.put('/tabs/:id', authMiddleware, async (req, res) => {
  try {
    const hasName = req.body.name !== undefined
    const name = String(req.body.name || '').trim()
    if (hasName && !name) return res.status(400).json({ message: 'Nhập tên tab' })
    const tab = await SanLuongTab.findById(req.params.id)
    if (!tab) return res.status(404).json({ message: 'Không tìm thấy tab' })
    if (tab.isDefault && hasName && name !== tab.name) {
      return res.status(400).json({ message: 'Tab SL KHÔ mặc định không thể đổi tên' })
    }
    if (hasName && !tab.isDefault) tab.name = name
    if (req.body.enableSitCang !== undefined) {
      tab.enableSitCang = normalizeBool(req.body.enableSitCang)
    }
    await tab.save()
    res.json(tab)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.delete('/tabs/:id', authMiddleware, async (req, res) => {
  try {
    const tab = await SanLuongTab.findById(req.params.id)
    if (!tab) return res.status(404).json({ message: 'Không tìm thấy tab' })
    if (tab.isDefault) {
      return res.status(400).json({ message: 'Không thể xóa tab SL KHÔ mặc định' })
    }
    const removedItems = await SanLuongHT.countDocuments({ tabId: String(tab._id) })
    await SanLuongHT.deleteMany({ tabId: String(tab._id) })
    await EorHistory.deleteMany({ tabId: String(tab._id) })
    await SanLuongTab.findByIdAndDelete(tab._id)
    res.json({ deleted: true, removedItems })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.get('/eor-history', authMiddleware, async (req, res) => {
  try {
    const tabId = normalizeTabId(req.query.tabId)
    const filter = tabId ? { tabId } : {}
    const records = await EorHistory.find(filter).sort({ createdAt: -1 }).select('-rows').lean()
    res.json(records)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.get('/eor-history/:id', authMiddleware, async (req, res) => {
  try {
    const record = await EorHistory.findById(req.params.id).lean()
    if (!record) return res.status(404).json({ message: 'Không tìm thấy lịch sử EOR' })
    res.json(record)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/eor-history', authMiddleware, async (req, res) => {
  try {
    const data = normalizeEorHistory(req.body)
    if (!data.name) return res.status(400).json({ message: 'Nhập tên EOR' })
    const created = await EorHistory.create(data)
    res.status(201).json(created)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.put('/eor-history/:id', authMiddleware, async (req, res) => {
  try {
    const record = await EorHistory.findById(req.params.id)
    if (!record) return res.status(404).json({ message: 'Không tìm thấy lịch sử EOR' })
    if (req.body.name !== undefined) {
      const name = String(req.body.name || '').trim()
      if (!name) return res.status(400).json({ message: 'Nhập tên EOR' })
      record.name = name
    }
    if (req.body.sourceFile !== undefined) record.sourceFile = String(req.body.sourceFile || '').trim()
    if (req.body.estimateDate !== undefined) record.estimateDate = String(req.body.estimateDate || '').trim()
    if (req.body.rows !== undefined) {
      record.rows = normalizeEorRows(req.body.rows)
      record.rowCount = record.rows.length
    }
    await record.save()
    res.json(record)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.delete('/eor-history/:id', authMiddleware, async (req, res) => {
  try {
    const removed = await EorHistory.findByIdAndDelete(req.params.id)
    if (!removed) return res.status(404).json({ message: 'Không tìm thấy lịch sử EOR' })
    res.json({ deleted: true })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.get('/', authMiddleware, async (req, res) => {
  try {
    const tabId = normalizeTabId(req.query.tabId)
    const filter = tabId ? { tabId } : {}
    const items = await SanLuongHT.find(filter).sort({ order: 1, createdAt: 1 }).lean()
    res.json(items)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/import', authMiddleware, async (req, res) => {
  try {
    const { items } = req.body
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Không có dữ liệu để nhập' })
    }

    const uniqueMap = new Map()
    for (const raw of items) {
      const item = normalizeItem(raw)
      if (item.containerNo) uniqueMap.set(`${item.tabId}:${item.containerNo}`, item)
    }
    const normalized = [...uniqueMap.values()]
    if (!normalized.length) {
      return res.status(400).json({ message: 'Không có dòng dữ liệu hợp lệ' })
    }

    if (normalized.some(i => !i.tabId)) {
      const fallback = await defaultTabId()
      if (!fallback) return res.status(400).json({ message: 'Chưa có tab để nhập dữ liệu' })
      normalized.forEach(i => { if (!i.tabId) i.tabId = fallback })
    }

    const existingDocs = await SanLuongHT.find(
      { $or: normalized.map(i => ({ tabId: i.tabId, containerNo: i.containerNo })) }
    ).select('tabId containerNo').lean()
    const existingSet = new Set(existingDocs.map(d => `${d.tabId || ''}:${d.containerNo}`))

    const maxOrderDoc = await SanLuongHT.findOne().sort({ order: -1 }).select('order').lean()
    let nextOrder = (maxOrderDoc?.order || 0) + 1

    const ops = normalized.map(item => {
      const fields = {
        kind: item.kind,
        nBg: item.nBg,
        nApr: item.nApr,
        sztp: item.sztp,
        nComplete: item.nComplete,
        nSc: item.nSc,
        nVs: item.nVs,
        nPti: item.nPti,
        nGuiHinh: item.nGuiHinh,
        remark: item.remark,
        tienHt: item.tienHt,
        chiTietSc: item.chiTietSc,
        chiTietBg: item.chiTietBg,
        chiTietApp: item.chiTietApp,
      }
      if (existingSet.has(`${item.tabId}:${item.containerNo}`)) {
        return { updateOne: { filter: { tabId: item.tabId, containerNo: item.containerNo }, update: { $set: fields } } }
      }
      return { insertOne: { document: { ...item, order: nextOrder++ } } }
    })
    await SanLuongHT.bulkWrite(ops)

    const all = await SanLuongHT.find().sort({ order: 1, createdAt: 1 }).lean()
    res.json({ imported: normalized.length, items: all })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/', authMiddleware, async (req, res) => {
  try {
    const item = normalizeItem(req.body)
    if (!item.containerNo) {
      return res.status(400).json({ message: 'Thiếu số container' })
    }
    if (!item.tabId) {
      const fallback = await defaultTabId()
      if (!fallback) return res.status(400).json({ message: 'Chưa có tab để thêm dữ liệu' })
      item.tabId = fallback
    }
    const maxOrderDoc = await SanLuongHT.findOne().sort({ order: -1 }).select('order').lean()
    const created = await SanLuongHT.create({ ...item, order: (maxOrderDoc?.order || 0) + 1 })
    res.status(201).json(created)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/delete-many', authMiddleware, async (req, res) => {
  try {
    const { ids } = req.body
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Chưa chọn dòng để xóa' })
    }
    const result = await SanLuongHT.deleteMany({ _id: { $in: ids } })
    res.json({ deleted: result.deletedCount })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/insert-many', authMiddleware, async (req, res) => {
  try {
    const { items } = req.body
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Không có dữ liệu để thêm' })
    }
    const normalized = items.map(normalizeItem).filter(i => i.containerNo)
    if (!normalized.length) {
      return res.status(400).json({ message: 'Không có dòng dữ liệu hợp lệ' })
    }
    if (normalized.some(i => !i.tabId)) {
      const fallback = await defaultTabId()
      if (!fallback) return res.status(400).json({ message: 'Chưa có tab để thêm dữ liệu' })
      normalized.forEach(i => { if (!i.tabId) i.tabId = fallback })
    }
    const maxOrderDoc = await SanLuongHT.findOne().sort({ order: -1 }).select('order').lean()
    let nextOrder = (maxOrderDoc?.order || 0) + 1
    const docs = normalized.map(item => ({ ...item, order: nextOrder++ }))
    await SanLuongHT.insertMany(docs)
    const all = await SanLuongHT.find().sort({ order: 1, createdAt: 1 }).lean()
    res.json({ inserted: docs.length, items: all })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.post('/update-many', authMiddleware, async (req, res) => {
  try {
    const { ids, nApr, nComplete, nSc, nVs, nPti, nGuiHinh, tienApr } = req.body
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'Chưa chọn dòng để cập nhật' })
    }
    const fields = {}
    if (nApr !== undefined) fields.nApr = String(nApr || '').trim()
    if (nComplete !== undefined) fields.nComplete = String(nComplete || '').trim()
    if (nSc !== undefined) fields.nSc = String(nSc || '').trim()
    if (nVs !== undefined) fields.nVs = String(nVs || '').trim()
    if (nPti !== undefined) fields.nPti = String(nPti || '').trim()
    if (nGuiHinh !== undefined) fields.nGuiHinh = String(nGuiHinh || '').trim()
    if (tienApr !== undefined) fields.tienApr = String(tienApr || '').trim()
    if (Object.keys(fields).length === 0) {
      return res.status(400).json({ message: 'Không có dữ liệu cập nhật' })
    }
    const result = await SanLuongHT.updateMany(
      { _id: { $in: ids } },
      { $set: fields }
    )
    const all = await SanLuongHT.find().sort({ order: 1, createdAt: 1 }).lean()
    res.json({ updated: result.modifiedCount, items: all })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.put('/:id', authMiddleware, async (req, res) => {
  try {
    const item = normalizeItem(req.body)
    if (!item.containerNo) {
      return res.status(400).json({ message: 'Thiếu số container' })
    }
    const update = { ...item }
    if (!update.tabId) delete update.tabId
    const updated = await SanLuongHT.findByIdAndUpdate(req.params.id, { $set: update }, { returnDocument: 'after' })
    if (!updated) return res.status(404).json({ message: 'Không tìm thấy dòng dữ liệu' })
    res.json(updated)
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const deleted = await SanLuongHT.findByIdAndDelete(req.params.id)
    if (!deleted) return res.status(404).json({ message: 'Không tìm thấy dòng dữ liệu' })
    res.json({ message: 'Đã xóa' })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

export default router
