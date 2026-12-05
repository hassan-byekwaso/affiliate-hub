import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import bcrypt from 'bcryptjs';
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
  it('allows configured and Vercel origins during CORS preflight', async () => {
    for (const origin of ['http://localhost:5173', 'https://client-opal-nine-36.vercel.app', 'https://preview-team.vercel.app']) {
      const res = await request(app).options('/api/auth/login').set('Origin', origin).set('Access-Control-Request-Method', 'POST');
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    }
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

  it('logs in and permits authenticated CRUD access', async () => {
    const login = await agent.post('/api/auth/login').send({email:'admin@example.com',password:'secret123'});
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toContain('SameSite=Lax');
    expect(login.headers['set-cookie'][0]).toContain('Path=/');
    expect(login.headers['set-cookie'][0]).not.toContain('Secure');
    const products = await agent.get('/api/admin/products');
    expect(products.status).toBe(200);
    expect(products.body).toHaveLength(2);
    const create = await agent.post('/api/admin/products').send({name:'Gamma',slug:'gamma',category:'Marketing',tagline:'Marketing tools',description:'Marketing platform',pricingText:'$10/mo',rating:4.4,pros:['Good'],cons:['Cost'],specs:[],affiliateUrl:'https://example.com/gamma',isPublished:true});
    expect(create.status).toBe(201);
  });

  it('sets secure cross-site cookies and trusts the production proxy', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const productionApp = createApp();
    process.env.NODE_ENV = originalNodeEnv;

    expect(productionApp.get('trust proxy')).toBe(1);
    const login = await request(productionApp).post('/api/auth/login').send({email:'admin@example.com',password:'secret123'});
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(login.headers['set-cookie'][0]).toContain('Secure');
    expect(login.headers['set-cookie'][0]).toContain('SameSite=None');
    expect(login.headers['set-cookie'][0]).toContain('Path=/');
  });

  it('authenticates protected admin requests with a bearer token', async () => {
    const login = await request(app).post('/api/auth/login').send({email:'admin@example.com',password:'secret123'});
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();

    const products = await request(app).get('/api/admin/products').set('Authorization', `Bearer ${login.body.token}`);
    expect(products.status).toBe(200);
    expect(products.body).toHaveLength(2);
  });
});
