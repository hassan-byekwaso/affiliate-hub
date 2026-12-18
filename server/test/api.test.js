import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/app.js';
import User from '../src/models/User.js';
import Product from '../src/models/Product.js';
import Guide from '../src/models/Guide.js';
import ClickEvent from '../src/models/ClickEvent.js';

let mongo;
let app;
let agent;

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'test';
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  app = createApp();
  agent = request.agent(app);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Product.deleteMany({}), Guide.deleteMany({}), ClickEvent.deleteMany({})]);
  await User.create({ email:'admin@example.com', passwordHash:await bcrypt.hash('secret123',4), role:'admin' });
  await Product.create([
    {name:'Alpha Host',slug:'alpha-host',category:'Web Hosting',tagline:'Fast hosting',description:'Reliable hosting.',logoUrl:'',pricingText:'From $2/mo',rating:4.8,pros:['Fast'],cons:['Renewal'],specs:[{label:'Storage',value:'50 GB'}],affiliateUrl:'https://example.com/alpha',badgeText:'Top',isFeatured:true,isPublished:true},
    {name:'Beta AI',slug:'beta-ai',category:'AI Tools',tagline:'AI writing',description:'Writing tools.',pricingText:'Free plan',rating:4.2,pros:['Easy'],cons:['Limited'],specs:[],affiliateUrl:'https://example.com/beta',isPublished:true}
  ]);
  await Product.collection.updateOne({slug:'beta-ai'},{$set:{affiliateUrl:'javascript:alert(1)'}});
  await Guide.create({title:'Hosting Guide',slug:'hosting-guide',category:'Web Hosting',summary:'Choose hosting.',contentMarkdown:'# Hosting',isPublished:true});
});

describe('public API', () => {
  it('allows exact production and local origins during CORS preflight', async () => {
    for (const origin of ['http://localhost:5173', 'https://client-opal-nine-36.vercel.app']) {
      const res = await request(app).options('/api/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-allow-methods']).toContain('POST');
      expect(res.headers['access-control-allow-headers'].toLowerCase()).toContain('content-type');
      expect(res.headers['access-control-allow-headers'].toLowerCase()).toContain('x-csrf-token');
    }
  });

  it('allows the exact production origin without deployment environment variables', async () => {
    const originalFrontendUrl = process.env.FRONTEND_URL;
    const originalAllowedOrigins = process.env.ALLOWED_ORIGINS;
    delete process.env.FRONTEND_URL;
    delete process.env.ALLOWED_ORIGINS;
    const productionOriginApp = createApp();
    if (originalFrontendUrl) process.env.FRONTEND_URL = originalFrontendUrl;
    else delete process.env.FRONTEND_URL;
    if (originalAllowedOrigins) process.env.ALLOWED_ORIGINS = originalAllowedOrigins;
    else delete process.env.ALLOWED_ORIGINS;

    const res = await request(productionOriginApp).options('/api/auth/login')
      .set('Origin', 'https://client-opal-nine-36.vercel.app')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://client-opal-nine-36.vercel.app');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('initializes a CSRF token with matching readable and response values', async () => {
    const res = await request(app).get('/api/auth/csrf')
      .set('Origin', 'http://localhost:5173');
    expect(res.status).toBe(200);
    expect(res.body.csrfToken).toMatch(/^[a-f0-9]{64}$/);
    const csrfCookie = res.headers['set-cookie'].find((value) => value.startsWith('affiliate_csrf='));
    expect(csrfCookie).toContain(`affiliate_csrf=${res.body.csrfToken}`);
    expect(csrfCookie).not.toContain('HttpOnly');
  });

  it('rejects an untrusted origin', async () => {
    const res = await request(app).post('/api/subscribers').set('Origin', 'https://untrusted.example').send({ email: 'test@example.com' });
    expect(res.status).toBe(403);
  });

  it('contains no insecure default admin credential bootstrap', () => {
    const seedSource = readFileSync(new URL('../src/seed.js', import.meta.url), 'utf8');
    expect(seedSource).not.toContain('ChangeMe123');
    expect(seedSource).not.toContain('admin@affiliatehub.local');
  });

  it('normalizes a trailing slash on the configured frontend origin', async () => {
    const originalFrontendUrl = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://affiliatehub.example/';
    const configuredApp = createApp();
    process.env.FRONTEND_URL = originalFrontendUrl;

    const res = await request(configuredApp).options('/api/auth/login')
      .set('Origin', 'https://affiliatehub.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('https://affiliatehub.example');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('returns health status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('filters and searches published products', async () => {
    const res = await request(app).get('/api/products').query({category:'Web Hosting',search:'Alpha',sort:'rating'});
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].slug).toBe('alpha-host');
  });

  it('lists and retrieves published guides', async () => {
    const list = await request(app).get('/api/guides').query({search:'hosting'});
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    const detail = await request(app).get('/api/guides/hosting-guide');
    expect(detail.status).toBe(200);
  });

  it('increments click count, logs event, and redirects safely', async () => {
    const res = await request(app).get('/go/alpha-host?src=review').set('User-Agent','Test Browser');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/alpha');
    expect(res.headers['cache-control']).toContain('no-store');
    const product = await Product.findOne({slug:'alpha-host'});
    expect(product.clickCount).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const event = await ClickEvent.findOne({slug:'alpha-host'});
    expect(event.sourcePage).toBe('review');
    expect(event.userAgentHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('redirects clean Jumia affiliate URLs with 302', async () => {
    await Product.updateOne({ slug: 'alpha-host' }, { $set: { affiliateUrl: 'https://jmia.io/Uh5WYib' } });
    const res = await request(app).get('/go/alpha-host?src=card');
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://jmia.io/Uh5WYib');
  });

  it('blocks unsafe affiliate URLs and returns missing slug cleanly', async () => {
    const unsafe = await request(app).get('/go/beta-ai');
    expect(unsafe.status).toBe(500);
    expect(unsafe.text).toContain('temporarily unavailable');
    const missing = await request(app).get('/go/not-here');
    expect(missing.status).toBe(404);
  });
});

describe('admin API', () => {
  it('rejects unauthenticated admin access', async () => {
    const res = await request(app).get('/api/admin/products');
    expect(res.status).toBe(401);
  });

  it('rejects login without a CSRF token', async () => {
    const res = await request(app).post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({email:'admin@example.com',password:'secret123'});
    expect(res.status).toBe(403);
  });

  it('rejects login with an incorrect CSRF token', async () => {
    await agent.get('/api/auth/csrf').set('Origin', 'http://localhost:5173');
    const res = await agent.post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', 'incorrect')
      .send({email:'admin@example.com',password:'secret123'});
    expect(res.status).toBe(403);
  });

  it('rejects invalid credentials after valid CSRF initialization', async () => {
    const init = await agent.get('/api/auth/csrf').set('Origin', 'http://localhost:5173');
    const res = await agent.post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', init.body.csrfToken)
      .send({email:'admin@example.com',password:'incorrect'});
    expect(res.status).toBe(401);
  });

  it('logs in and permits authenticated CSRF-protected CRUD access', async () => {
    const init = await agent.get('/api/auth/csrf').set('Origin', 'http://localhost:5173');
    const login = await agent.post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', init.body.csrfToken)
      .send({email:'admin@example.com',password:'secret123'});
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(login.headers['set-cookie'][0]).toContain('SameSite=Lax');
    expect(login.headers['set-cookie'][0]).toContain('Path=/');
    expect(login.headers['set-cookie'][0]).not.toContain('Secure');
    expect(login.body.csrfToken).toBe(init.body.csrfToken);
    const products = await agent.get('/api/admin/products').set('Origin', 'http://localhost:5173');
    expect(products.status).toBe(200);
    expect(products.body).toHaveLength(2);
    const csrfToken = init.body.csrfToken;
    const missingCsrf = await agent.post('/api/admin/products').set('Origin', 'http://localhost:5173').send({name:'Blocked',slug:'blocked',category:'Marketing',tagline:'Blocked',description:'Blocked',pricingText:'$10/mo',rating:4.4,pros:['Good'],cons:['Cost'],specs:[],affiliateUrl:'https://example.com/blocked',isPublished:true});
    expect(missingCsrf.status).toBe(403);
    const create = await agent.post('/api/admin/products').set('Origin', 'http://localhost:5173').set('X-CSRF-Token', csrfToken).send({name:'Samsung Galaxy A06',slug:'samsung-galaxy-a06',category:'Smartphones',tagline:'Affordable smartphone',description:'An entry-level smartphone.',imageUrl:'https://images.example.com/a06.jpg',pricingText:'$120',rating:4.2,pros:['Large display'],cons:['Entry-level processor'],specs:[{label:'Storage',value:'64 GB'}],affiliateUrl:'https://jmia.io/Uh5WYib',isPublished:true});
    expect(create.status).toBe(201);
    expect(create.body.category).toBe('Smartphones');
    expect(create.body.imageUrl).toBe('https://images.example.com/a06.jpg');

    const relativeImage = await agent.post('/api/admin/products').set('Origin', 'http://localhost:5173').set('X-CSRF-Token', csrfToken).send({name:'Local Image Product',slug:'local-image-product',category:'Electronics',tagline:'Hardware',description:'Hardware product.',imageUrl:'/images/product.jpg',pricingText:'$50',rating:4.0,pros:['Good'],cons:['Basic'],specs:[],affiliateUrl:'https://example.com/local',isPublished:true});
    expect(relativeImage.status).toBe(201);

    const unsafeImage = await agent.post('/api/admin/products').set('Origin', 'http://localhost:5173').set('X-CSRF-Token', csrfToken).send({name:'Unsafe Image',slug:'unsafe-image',category:'Electronics',tagline:'Hardware',description:'Hardware product.',imageUrl:'javascript:alert(1)',pricingText:'$50',rating:4.0,pros:['Good'],cons:['Basic'],specs:[],affiliateUrl:'https://example.com/unsafe',isPublished:true});
    expect(unsafeImage.status).toBe(400);
  });

  it('sets secure cross-site cookies and trusts the production proxy', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalJwtSecret = process.env.JWT_SECRET;
    const originalFrontendUrl = process.env.FRONTEND_URL;
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'test-production-secret';
    process.env.FRONTEND_URL = 'https://affiliatehub.example';
    const productionApp = createApp();

    expect(productionApp.get('trust proxy')).toBe(1);
    const init = await request(productionApp).get('/api/auth/csrf').set('Origin', 'https://affiliatehub.example');
    const login = await request(productionApp).post('/api/auth/login')
      .set('Origin', 'https://affiliatehub.example')
      .set('Cookie', `affiliate_csrf=${init.body.csrfToken}`)
      .set('X-CSRF-Token', init.body.csrfToken)
      .send({email:'admin@example.com',password:'secret123'});
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(login.headers['set-cookie'][0]).toContain('Secure');
    expect(login.headers['set-cookie'][0]).toContain('SameSite=None');
    expect(login.headers['set-cookie'][0]).toContain('Path=/');
    process.env.NODE_ENV = originalNodeEnv;
    process.env.JWT_SECRET = originalJwtSecret;
    process.env.FRONTEND_URL = originalFrontendUrl;
  });

  it('fails safely when production JWT secret is missing', () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalJwtSecret = process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    expect(() => createApp()).toThrow(/JWT_SECRET is required/i);
    process.env.NODE_ENV = originalNodeEnv;
    process.env.JWT_SECRET = originalJwtSecret;
  });

  it('rejects expired and invalid JWT cookies', async () => {
    const expired = jwt.sign({id:'missing',role:'admin'}, process.env.JWT_SECRET || 'test-secret', {expiresIn:'-1s'});
    const expiredRes = await request(app).get('/api/admin/products').set('Cookie', `affiliate_admin=${expired}`);
    expect(expiredRes.status).toBe(401);
    const invalidRes = await request(app).get('/api/admin/products').set('Cookie', 'affiliate_admin=invalid');
    expect(invalidRes.status).toBe(401);
  });

  it('does not expose JWTs in login responses or accept bearer-only sessions', async () => {
    const bearerAgent = request.agent(app);
    const init = await bearerAgent.get('/api/auth/csrf').set('Origin', 'http://localhost:5173');
    const login = await bearerAgent.post('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('X-CSRF-Token', init.body.csrfToken)
      .send({email:'admin@example.com',password:'secret123'});
    expect(login.status).toBe(200);
    expect(login.body.token).toBeUndefined();

    const products = await request(app).get('/api/admin/products').set('Authorization', 'Bearer invalid-token');
    expect(products.status).toBe(401);
  });
});
