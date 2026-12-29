const mongoose = require('mongoose');

// MongoDB's built-in unique _id index makes reservations atomic across
// instances. TTL is only for cleanup; the UTC date in _id controls resets.
const schema = new mongoose.Schema({
  _id: String,
  count: { type: Number, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });

module.exports = mongoose.model('GuestQuota', schema);
