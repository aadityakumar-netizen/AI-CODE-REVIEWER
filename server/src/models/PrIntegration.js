const mongoose = require('mongoose');

// One revocable integration per account. The raw token is never persisted.
const schema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.ObjectId, required: true },
  repository: { type: String, required: true },
  tokenHash: { type: String, required: true, select: false, unique: true },
  createdAt: { type: Date, required: true },
  lastUsedAt: { type: Date, default: null },
}, { versionKey: false });

module.exports = mongoose.model('PrIntegration', schema);
