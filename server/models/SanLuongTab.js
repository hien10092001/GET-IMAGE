import mongoose from 'mongoose'

const sanLuongTabSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
  },
  kind: {
    type: String,
    enum: ['dry', 'reefer'],
    default: 'dry',
  },
  enableSitCang: {
    type: Boolean,
    default: false,
  },
  order: {
    type: Number,
    default: 0,
  },
  isDefault: {
    type: Boolean,
    default: false,
    index: true,
  },
}, { timestamps: true })

sanLuongTabSchema.index({ order: 1 })

export default mongoose.model('SanLuongTab', sanLuongTabSchema)
