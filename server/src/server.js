import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 5000;
const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/affiliatehub';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET?.trim()) {
  console.error('Configuration error: JWT_SECRET is required in production.');
  process.exit(1);
}

mongoose.connect(mongoUri).then(() => {
  createApp().listen(port, () => console.log(`AffiliateHub API listening on http://localhost:${port}`));
}).catch((error) => { console.error('MongoDB connection failed:', error.message); process.exit(1); });
