# AffiliateHub

AffiliateHub is a production-ready React and Express application for affiliate software reviews, side-by-side comparisons, buying guides, newsletter captures, click tracking, and admin management.

## Stack

- React 19, Vite, Tailwind CSS, React Router, Lucide
- Node.js, Express, Mongoose, MongoDB
- JWT HTTP-only cookie authentication
- Vitest and Supertest with MongoDB Memory Server

## Local setup

1. Install dependencies:

   ```bash
   npm install
   npm install --prefix server
   npm install --prefix client
   ```

2. Start MongoDB locally, or set `MONGODB_URI` to a MongoDB Atlas connection string. The included `server/.env` is ready for local MongoDB:

   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/affiliatehub
   JWT_SECRET=local-development-only-change-in-production
   FRONTEND_URL=http://localhost:5173
   PUBLIC_URL=http://localhost:5173
   ```

3. Seed the application:

   ```bash
   npm run seed
   ```

   This creates the default admin, 8 products, and 3 guides. To seed or reset only the admin account, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` and run `npm run seed:admin`.

4. Start both applications:

   ```bash
   npm run dev
   ```

   Client: `http://localhost:5173`  
   API: `http://localhost:5000`

## Verification

```bash
npm test
npm run build
```

The test suite uses MongoDB Memory Server and does not require an external MongoDB process.

## Default admin

- Email: `admin@affiliatehub.local`
- Password: `ChangeMe123!`

Change these through `ADMIN_EMAIL` and `ADMIN_PASSWORD` before seeding production.

## Render deployment

1. Create a MongoDB Atlas cluster and database user.
2. Import `render.yaml` or create a new Render Web Service with:
   - Root directory: `server`
   - Build command: `npm install`
   - Start command: `npm start`
3. Set `MONGODB_URI`, `JWT_SECRET`, `FRONTEND_URL`, and `PUBLIC_URL`.
4. Set `FRONTEND_URL` to the deployed Vercel origin, for example `https://affiliatehub.vercel.app`.
5. Run `npm run seed` once with production `MONGODB_URI` and production admin credentials.

## Vercel deployment

1. Import the repository in Vercel and set the project root to `client`.
2. Set `VITE_API_URL` to the public Render API URL, including the protocol and without a trailing slash.
3. Deploy. `client/vercel.json` rewrites client-side routes to `index.html`.

## Required launch steps

1. Replace every `https://example.com/ref/...` seed URL in the admin product editor.
2. Set production secrets and database variables.
3. Seed production once.
4. Deploy the API and client.

AffiliateHub does not store raw IP addresses or raw public-user user-agent strings. Click analytics retain a SHA-256 user-agent hash only.
