import mongoose from 'mongoose'

const sanLuongHTSchema = new mongoose.Schema({
  kind: {
    type: String,
    enum: ['dry', 'reefer'],
    default: 'dry',
    index: true,
  },
  tabId: {
    type: String,
    default: '',
    index: true,
  },
  containerNo: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
  },
  nBg: {
    type: String,
    default: '',
    trim: true,
  },
  nApr: {
    type: String,
    default: '',
    trim: true,
  },
  sztp: {
    type: String,
    default: '',
    trim: true,
  },
  nComplete: {
    type: String,
    default: '',
    trim: true,
  },
  nSc: {
    type: String,
    default: '',
    trim: true,
  },
  nVs: {
    type: String,
    default: '',
    trim: true,
  },
  nPti: {
    type: String,
    default: '',
    trim: true,
  },
  nGuiHinh: {
    type: String,
    default: '',
    trim: true,
  },
  remark: {
    type: String,
    default: '',
    trim: true,
  },
  tienApr: {
    type: String,
    default: '',
    trim: true,
  },
  tienHt: {
    type: String,
    default: '',
    trim: true,
  },
  chiTietSc: {
    type: String,
    default: '',
    trim: true,
  },
  chiTietBg: {
    type: String,
    default: '',
    trim: true,
  },
  chiTietApp: {
    type: String,
    default: '',
    trim: true,
  },
  order: {
    type: Number,
    default: 0,
  },
}, { timestamps: true })

sanLuongHTSchema.index({ containerNo: 1 })
sanLuongHTSchema.index({ order: 1 })

export default mongoose.model('SanLuongHT', sanLuongHTSchema)
