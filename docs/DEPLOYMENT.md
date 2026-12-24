# Deploying Projectify (free tier)

Frontend → **Vercel**, API → **Render**, database → **MongoDB Atlas**.

## 1. MongoDB Atlas
- Network Access → allow `0.0.0.0/0` (Render's IPs change on the free tier).
- Connection string **must include the database name**:
  `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/projectify?retryWrites=true&w=majority`

## 2. API on Render
1. Push the repo to your GitHub.
2. Render → **New + → Blueprint** → select the repo (it reads `render.yaml`).
3. Fill the two prompted values:
   - `MONGODB_URI`: the string above
   - `CLIENT_URL`: put a placeholder now (`https://example.com`), fix it in step 4
4. Wait for the deploy, then open `https://<your-api>.onrender.com/health` → `{"status":"ok"}`.

The free instance sleeps after ~15 min idle; the first request then takes ~30 s.

## 3. Frontend on Vercel
1. Vercel → **Add New → Project** → import the repo.
2. **Root Directory:** `client` · Framework: Vite (auto-detected).
3. Environment variable: `VITE_API_URL` = `https://<your-api>.onrender.com` (no trailing slash).
4. Deploy and copy the resulting URL.

## 4. Connect them
Back in Render → the service → **Environment** → set `CLIENT_URL` to the exact Vercel URL (no trailing slash) → it redeploys.

## 5. Demo data (optional)
From your machine, with `server/.env` pointing at the Atlas database:
`npm run seed:clear`

## Known limits
- **Safari / "block third-party cookies":** Vercel and Render are different sites, so those browsers may refuse the auth cookies. Chrome, Edge and Firefox work. Fix: use a custom domain for both (`app.you.com` + `api.you.com`) and set `COOKIE_SAMESITE=lax`.
- One API instance only: Socket.io and the in-memory rate limiter are per-process. To scale out, add Redis (`REDIS_URL`) and the Socket.io Redis adapter.
- Password-reset e-mails need `SMTP_URL`; without it the link is not delivered in production.
