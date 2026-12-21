import mongoose from 'mongoose'

const eorHistorySchema = new mongoose.Schema({
  tabId: {
    type: String,
    default: '',
    index: true,
  },
  name: {
    type: String,
    default: '',
    trim: true,
  },
  sourceFile: {
    type: String,
    default: '',
    trim: true,
  },
  estimateDate: {
    type: String,
    default: '',
    trim: true,
  },
  rowCount: {
    type: Number,
    default: 0,
  },
  rows: {
    type: [mongoose.Schema.Types.Mixed],
    default: [],
  },
}, { timestamps: true })

eorHistorySchema.index({ tabId: 1, createdAt: -1 })

export default mongoose.model('EorHistory', eorHistorySchema)
