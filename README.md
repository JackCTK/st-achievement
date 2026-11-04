# Steam Achievement Tracker

Monorepo สำหรับติดตาม Steam Achievement ส่วนตัว

- `apps/api` — Elysia + Bun + PostgreSQL + Drizzle
- `apps/web` — Vue 3 + Vite + Tailwind
- `apps/android` — Kotlin + Jetpack Compose (APK sideload)

คู่มือ Android: **[apps/android/README.md](apps/android/README.md)**  
Deploy web → Cloudflare Pages (GitHub Actions auto): **[apps/web/CLOUDFLARE_PAGES.md](apps/web/CLOUDFLARE_PAGES.md)**

## Prerequisites

- [Bun](https://bun.sh) (สำหรับโหมด dev)
- Docker Desktop (Windows 11 — ใช้คู่กับ Emby ได้)
- [Steam Web API Key](https://steamcommunity.com/dev/apikey)

คู่มือละเอียดสำหรับ Windows 11: **[HOW_TO_RUN_WINDOWS_11.md](HOW_TO_RUN_WINDOWS_11.md)**

---

## Production on Windows (Docker Compose)

รัน **api** เป็น prod (DB ใช้ Neon) — หน้าเว็บอยู่ Cloudflare Pages  
Tunnel ชี้โดเมน API → `api:3001`

```bash
# 1) สร้างไฟล์ env ที่ root
copy .env.docker.example .env
# แก้ค่าอย่างน้อย:
#   DATABASE_URL=...   (Neon pooled connection string)
#   STEAM_API_KEY=...
#   JWT_SECRET=... (ยาวๆ)
# 2) build + start
docker compose up -d --build
```

| Service | URL / Port |
|---------|------------|
| API | `http://localhost:3001` — Tunnel ชี้ตรงนี้ (Swagger ที่ `/swagger`) |
| Web SPA | Cloudflare Pages |
| Database | Neon (ตั้งใน `DATABASE_URL`) |

Cloudflare Tunnel: map `https://YOUR_DOMAIN` → `http://api:3001` (ใน Docker)  
หรือ `http://localhost:3001` ถ้า `cloudflared` รันบน Windows

ตรวจสถานะ:
```bash
docker compose ps
docker compose logs -f api
```

หยุด:
```bash
docker compose down
```

---

## Development (hot reload)

```bash
copy .env.docker.example .env
# ใส่ DATABASE_URL (Neon) + STEAM_API_KEY + JWT_SECRET
# หรือใช้ apps/api/.env + apps/web/.env

bun install
cd apps/api && bun run db:migrate && cd ../..
bun run dev
```

- Web Vite: `http://localhost:3000`
- API: `http://localhost:3001`
- Swagger: `http://localhost:3001/swagger`

---

## Auth flow

1. Register / Login ด้วย username + password → ได้ JWT
2. ถ้ายังไม่มี Steam ID → หน้า `/link-steam` ให้กรอก SteamID64 / profile URL
3. API ดึง Steam profile (ชื่อ + รูป) แล้วเข้าหน้า Games

## API (MVP)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth/register` | สมัคร `{ username, password }` |
| POST | `/auth/login` | เข้าสู่ระบบ |
| POST | `/auth/steam-id` | ผูก Steam ID + โหลดโปรไฟล์ |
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
| Web (Vite dev) | 3000 |
| API | 3001 |

## Android APK (native)

```bash
cd apps/android
cp local.properties.example local.properties
# sdk.dir = path to Android SDK
# api.base.url = http://10.0.2.2:3001/  (emulator) หรือ http://<LAN-IP>:3001/ (มือถือจริง)

./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

รัน API ให้ emulator/เครื่องเข้าถึงได้ก่อนติดตั้งแอป

### GitHub Release (อัตโนมัติ)

```bash
git tag android-v0.1.0
git push origin android-v0.1.0
```

GitHub Actions จะ build APK แล้วแนบใน Release  
รายละเอียด: [apps/android/README.md](apps/android/README.md#github-release-actions)
