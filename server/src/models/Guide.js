import mongoose from 'mongoose';

const guideSchema = new mongoose.Schema({
  title: { type: String, required: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  category: { type: String, required: true },
  summary: { type: String, required: true },
  contentMarkdown: { type: String, required: true },
  featuredProductIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
  authorName: { type: String, default: 'Editorial Review Team' },
  readTimeMinutes: { type: Number, default: 5 },
  isPublished: { type: Boolean, default: true }
}, { timestamps: true });

export default mongoose.model('Guide', guideSchema);
