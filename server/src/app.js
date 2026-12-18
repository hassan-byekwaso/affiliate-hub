import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import mongoose from 'mongoose';
import User from './models/User.js';
import Product from './models/Product.js';
import Guide from './models/Guide.js';
import ClickEvent from './models/ClickEvent.js';
import Subscriber from './models/Subscriber.js';

export function createApp() {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction) app.set('trust proxy', 1);
  const configuredOrigins = [process.env.FRONTEND_URL, process.env.ALLOWED_ORIGINS]
    .filter(Boolean)
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const productionFrontendOrigin = 'https://client-opal-nine-36.vercel.app';
  const allowedOrigins = new Set([productionFrontendOrigin, ...configuredOrigins, 'http://localhost:5173', 'http://127.0.0.1:5173']);
  const isAllowedOrigin = (origin) => !origin || allowedOrigins.has(origin);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token']
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && !isAllowedOrigin(origin)) return res.status(403).json({ message: 'Origin not allowed' });
    next();
  });

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
  const publicLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: true, legacyHeaders: false });
  const validAffiliateUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);
  const validImageUrl = (value) => typeof value === 'string' && (!value || /^https:\/\//i.test(value) || /^\/images\//i.test(value));
  const configuredJwtSecret = process.env.JWT_SECRET?.trim();
  if (!configuredJwtSecret) throw new Error('Configuration error: JWT_SECRET is required.');
  const jwtSecret = configuredJwtSecret;
  const signToken = (id) => jwt.sign({ id, role: 'admin' }, jwtSecret, { expiresIn: '8h' });
  const authCookieOptions = {
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/'
  };
  const csrfCookieName = 'affiliate_csrf';
  const csrfCookieOptions = {
    httpOnly: false,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/'
  };

  app.use((req, res, next) => {
    const mutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    const requiresCsrf = req.path === '/api/auth/login' || req.path === '/api/auth/logout' || Boolean(req.cookies?.affiliate_admin);
    if (!mutation || !requiresCsrf) return next();
    const cookieToken = req.cookies[csrfCookieName];
    const headerToken = req.get('x-csrf-token');
    if (!cookieToken || !headerToken || cookieToken.length !== headerToken.length) return res.status(403).json({ message: 'CSRF validation failed' });
    if (!crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))) return res.status(403).json({ message: 'CSRF validation failed' });
    next();
  });

  async function requireAdmin(req, res, next) {
    try {
      const token = req.cookies?.affiliate_admin;
      if (!token) return res.status(401).json({ message: 'Authentication required' });
      let payload;
      try {
        payload = jwt.verify(token, jwtSecret);
      } catch {
        return res.status(401).json({ message: 'Invalid or expired session' });
      }
      const user = await User.findById(payload.id);
      if (!user || user.role !== 'admin') return res.status(401).json({ message: 'Admin access required' });
      req.user = user;
      next();
    } catch {
      return res.status(401).json({ message: 'Invalid or expired session' });
    }
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' }));

  app.get('/api/auth/csrf', publicLimiter, (_req, res) => {
    const csrfToken = crypto.randomBytes(32).toString('hex');
    res.cookie(csrfCookieName, csrfToken, { ...csrfCookieOptions, maxAge: 8 * 60 * 60 * 1000 });
    res.json({ csrfToken });
  });

  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password are required' });
    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ message: 'Invalid email or password' });
    const token = signToken(user._id);
    const csrfToken = req.cookies?.[csrfCookieName];
    res.cookie('affiliate_admin', token, { ...authCookieOptions, maxAge: 8 * 60 * 60 * 1000 });
    res.json({ user: { email: user.email, role: user.role }, csrfToken });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.clearCookie('affiliate_admin', authCookieOptions);
    res.clearCookie(csrfCookieName, csrfCookieOptions);
    res.json({ message: 'Logged out' });
  });
  app.get('/api/auth/me', requireAdmin, (req, res) => res.json({ user: { email: req.user.email, role: req.user.role } }));

  app.get('/api/products', publicLimiter, async (req, res) => {
    const query = { isPublished: true };
    if (req.query.category) query.category = req.query.category;
    if (req.query.featured === 'true') query.isFeatured = true;
    if (req.query.search) query.$or = [{ name: new RegExp(req.query.search, 'i') }, { tagline: new RegExp(req.query.search, 'i') }, { category: new RegExp(req.query.search, 'i') }];
    let sort = { createdAt: -1 };
    if (req.query.sort === 'rating') sort = { rating: -1 };
    if (req.query.sort === 'clicks') sort = { clickCount: -1 };
    const products = await Product.find(query).sort(sort);
    res.json(products);
  });

  app.get('/api/products/:slug', async (req, res) => {
    const product = await Product.findOne({ slug: req.params.slug, isPublished: true });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json(product);
  });

  app.get('/api/guides', async (req, res) => {
    const query = { isPublished: true };
    if (req.query.category) query.category = req.query.category;
    if (req.query.search) query.$or = [{ title: new RegExp(req.query.search, 'i') }, { summary: new RegExp(req.query.search, 'i') }];
    const guides = await Guide.find(query).populate('featuredProductIds').sort({ createdAt: -1 });
    res.json(guides);
  });

  app.get('/api/guides/:slug', async (req, res) => {
    const guide = await Guide.findOne({ slug: req.params.slug, isPublished: true }).populate('featuredProductIds');
    if (!guide) return res.status(404).json({ message: 'Guide not found' });
    res.json(guide);
  });

  app.post('/api/subscribers', publicLimiter, async (req, res) => {
    const email = String(req.body.email || '').toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid email address' });
    try { await Subscriber.create({ email }); res.status(201).json({ message: 'You are subscribed. Watch your inbox for deals.' }); }
    catch (error) { if (error?.code === 11000) return res.status(200).json({ message: 'You are already subscribed.' }); throw error; }
  });

  app.get('/go/:slug', publicLimiter, async (req, res) => {
    const product = await Product.findOne({ slug: req.params.slug, isPublished: true });
    if (!product) return res.status(404).type('text/plain').send('The requested tool could not be found.');
    if (!validAffiliateUrl(product.affiliateUrl)) return res.status(500).type('text/plain').send('This affiliate link is temporarily unavailable.');
    await Product.updateOne({ _id: product._id }, { $inc: { clickCount: 1 } });
    const source = String(req.query.src || 'direct').slice(0, 80);
    const uaHash = crypto.createHash('sha256').update(req.get('user-agent') || '').digest('hex');
    ClickEvent.create({ productId: product._id, slug: product.slug, sourcePage: source, referrer: String(req.get('referrer') || '').slice(0, 500), userAgentHash: uaHash }).catch(() => {});
    res.set('Cache-Control', 'no-store');
    res.redirect(302, product.affiliateUrl);
  });

  app.get('/sitemap.xml', async (_req, res) => {
    const base = (process.env.PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, '');
    const [products, guides] = await Promise.all([Product.find({ isPublished: true }).select('slug'), Guide.find({ isPublished: true }).select('slug')]);
    const urls = ['', '/tools', '/guides', '/compare', '/disclosure', '/privacy', '/terms', ...products.map((p) => `/tools/${p.slug}`), ...guides.map((g) => `/guides/${g.slug}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((path) => `<url><loc>${base}${path}</loc></url>`).join('')}</urlset>`;
    res.type('application/xml').send(xml);
  });

  app.get('/api/admin/products', requireAdmin, async (_req, res) => res.json(await Product.find().sort({ createdAt: -1 })));
  app.post('/api/admin/products', requireAdmin, async (req, res) => {
    if (!validAffiliateUrl(req.body.affiliateUrl)) return res.status(400).json({ message: 'affiliateUrl must start with http:// or https://' });
    if (!validImageUrl(req.body.imageUrl)) return res.status(400).json({ message: 'imageUrl must use https:// or /images/' });
    res.status(201).json(await Product.create(req.body));
  });
  app.put('/api/admin/products/:id', requireAdmin, async (req, res) => {
    if (req.body.affiliateUrl && !validAffiliateUrl(req.body.affiliateUrl)) return res.status(400).json({ message: 'affiliateUrl must start with http:// or https://' });
    if (req.body.imageUrl !== undefined && !validImageUrl(req.body.imageUrl)) return res.status(400).json({ message: 'imageUrl must use https:// or /images/' });
    const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json(product);
  });
  app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });
    res.json({ message: 'Product deleted' });
  });

  app.get('/api/admin/guides', requireAdmin, async (_req, res) => res.json(await Guide.find().populate('featuredProductIds').sort({ createdAt: -1 })));
  app.post('/api/admin/guides', requireAdmin, async (req, res) => res.status(201).json(await Guide.create(req.body)));
  app.put('/api/admin/guides/:id', requireAdmin, async (req, res) => {
    const guide = await Guide.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!guide) return res.status(404).json({ message: 'Guide not found' });
    res.json(guide);
  });
  app.delete('/api/admin/guides/:id', requireAdmin, async (req, res) => {
    const guide = await Guide.findByIdAndDelete(req.params.id);
    if (!guide) return res.status(404).json({ message: 'Guide not found' });
    res.json({ message: 'Guide deleted' });
  });

  app.get('/api/admin/analytics', requireAdmin, async (_req, res) => {
    const now = new Date();
    const seven = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const thirty = new Date(now - 30 * 24 * 60 * 60 * 1000);
    const [totalClicks, clicks7, clicks30, subscriberCount, products, categoryEvents] = await Promise.all([
      ClickEvent.countDocuments(), ClickEvent.countDocuments({ createdAt: { $gte: seven } }), ClickEvent.countDocuments({ createdAt: { $gte: thirty } }), Subscriber.countDocuments(),
      Product.find().sort({ clickCount: -1 }).limit(10),
      ClickEvent.aggregate([{ $lookup: { from: 'products', localField: 'productId', foreignField: '_id', as: 'product' } }, { $unwind: '$product' }, { $group: { _id: '$product.category', clicks: { $sum: 1 } } }])
    ]);
    const topProducts = products.map((p) => ({ name: p.name, slug: p.slug, category: p.category, clicks: p.clickCount })).filter((p) => p.clicks > 0);
    res.json({ totalClicks, clicksInLast7Days: clicks7, clicksInLast30Days: clicks30, subscriberCount, topProducts, categoryBreakdown: categoryEvents.map((v) => ({ category: v._id, clicks: v.clicks })) });
  });

  app.get('/api/admin/subscribers', requireAdmin, async (req, res) => {
    const subscribers = await Subscriber.find().sort({ createdAt: -1 });
    if (req.query.export === 'csv') {
      const csv = 'email,createdAt\n' + subscribers.map((s) => `"${s.email}","${s.createdAt.toISOString()}"`).join('\n');
      res.set('Content-Disposition', 'attachment; filename="affiliatehub-subscribers.csv"').type('text/csv').send(csv);
    } else res.json(subscribers);
  });

  app.use((error, _req, res, _next) => { console.error(error); res.status(error.status || 500).json({ message: error.message || 'Server error' }); });
  return app;
}
