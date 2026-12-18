import mongoose from 'mongoose';

const categories = ['Web Hosting', 'AI Tools', 'E-Commerce', 'VPN & Security', 'Marketing', 'Productivity', 'Smartphones', 'Electronics'];

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  category: { type: String, required: true, enum: categories },
  tagline: { type: String, required: true },
  description: { type: String, required: true },
  logoUrl: { type: String, default: '' },
  imageUrl: { type: String, default: '', validate: { validator: (value) => !value || /^https:\/\//i.test(value) || /^\/images\//i.test(value), message: 'imageUrl must use https:// or /images/' } },
  pricingText: { type: String, required: true },
  billingCycle: { type: String, default: 'Monthly / Annual' },
  freeTrialText: { type: String, default: '30-day money-back guarantee' },
  commissionNote: { type: String, default: '' },
  rating: { type: Number, required: true, min: 1, max: 5 },
  pros: { type: [String], required: true },
  cons: { type: [String], required: true },
  specs: [{ label: { type: String, default: '' }, value: { type: String, default: '' } }],
  affiliateUrl: { type: String, required: true, validate: { validator: (value) => /^https?:\/\//i.test(value), message: 'affiliateUrl must use http or https' } },
  badgeText: { type: String, default: '' },
  isFeatured: { type: Boolean, default: false },
  isPublished: { type: Boolean, default: true },
  clickCount: { type: Number, default: 0 }
}, { timestamps: true });

export default mongoose.model('Product', productSchema);
