# Steam Achievement Tracker

Monorepo สำหรับติดตาม Steam Achievement ส่วนตัว

- `apps/api` — Elysia + Bun + PostgreSQL + Drizzle
- `apps/web` — Vue 3 + Vite + Tailwind

## Prerequisites

- [Bun](https://bun.sh) (สำหรับโหมด dev)
- Docker Desktop (Windows 11 — ใช้คู่กับ Emby ได้)
- [Steam Web API Key](https://steamcommunity.com/dev/apikey)

คู่มือละเอียดสำหรับ Windows 11: **[HOW_TO_RUN_WINDOWS_11.md](HOW_TO_RUN_WINDOWS_11.md)**

---

## Production on Windows (Docker Compose)

รัน **web + api + postgres** เป็น prod stack — เหมาะเปิดทิ้งไว้ + Cloudflare Tunnel ชี้พอร์ต web

```bash
# 1) สร้างไฟล์ env ที่ root
copy .env.docker.example .env
# แก้ค่าอย่างน้อย:
#   STEAM_API_KEY=...
#   JWT_SECRET=... (ยาวๆ)
#   FRONTEND_URL=https://YOUR_DOMAIN/auth/callback
#   API_PUBLIC_URL=https://YOUR_DOMAIN/api

# 2) build + start
docker compose up -d --build
```

| Service | URL / Port |
|---------|------------|
| Web (nginx) | `http://localhost:3000` — Tunnel ชี้ตรงนี้ |
| API (debug/Swagger) | `http://localhost:3001` |
| Postgres | `localhost:5433` |

Cloudflare Tunnel: map `https://YOUR_DOMAIN` → `http://localhost:3000`  
nginx จะ proxy `/api/*` → API ภายใน Docker

ตรวจสถานะ:
```bash
docker compose ps
docker compose logs -f web api
```

หยุด:
```bash
docker compose down
```

---

## Development (hot reload)

```bash
docker compose up -d postgres
copy .env.docker.example .env
# หรือใช้ apps/api/.env + apps/web/.env

bun install
cd apps/api && bun run db:push && cd ../..
bun run dev
```

- Web Vite: `http://localhost:3000` (`VITE_API_ORIGIN=http://localhost:3001`)
- API: `http://localhost:3001`
- Swagger: `http://localhost:3001/swagger`

---

## Auth flow (prod)

1. กด Login → `/api/auth/steam` (ผ่าน nginx)
2. Steam callback → `API_PUBLIC_URL/auth/steam/callback`
3. Redirect → `FRONTEND_URL?token=...`
4. FE เก็บ JWT แล้วเรียก `/api/...`

## API (MVP)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/auth/steam` | เริ่ม Steam OpenID |
| GET | `/auth/steam/callback` | Steam callback |
| GET | `/auth/me` | user ปัจจุบัน |
| GET | `/dashboard` | สรุป dashboard |
| GET | `/games/search?q=` | ค้นหาเกมจาก owned games |
| GET | `/games` | รายการเกมที่ติดตาม |
| POST | `/games` | `{ "appId": 123 }` เพิ่มเกม + sync |
| DELETE | `/games/:appId` | ลบเกม |
| GET | `/games/:appId` | รายละเอียดเกม |
| GET | `/games/:appId/achievements` | list + filter `q,status,rare,hidden` |
| POST | `/games/:appId/sync` | sync เกมเดียว |
| POST | `/games/sync` | sync ทุกเกม |

## Ports vs Emby

| Service | Port |
|---------|------|
| Emby (ของคุณ) | 8096 |
| Web (prod/dev) | 3000 |
| API | 3001 |
| Postgres (host) | 5433 |
