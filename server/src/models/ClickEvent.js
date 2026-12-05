import mongoose from 'mongoose';

const clickEventSchema = new mongoose.Schema({
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  slug: { type: String, required: true, index: true },
  sourcePage: { type: String, default: 'direct' },
  referrer: { type: String, default: '' },
  userAgentHash: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now, index: true }
});

export default mongoose.model('ClickEvent', clickEventSchema);
