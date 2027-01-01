# Steam Achievement Tracker

Monorepo สำหรับติดตาม Steam Achievement ส่วนตัว

- `apps/api` — Elysia + Bun + PostgreSQL + Drizzle
- `apps/web` — Vue 3 + Vite + Tailwind
- แอป Android อยู่คนละ repo: **[ctk-apps-rust](https://github.com/JackCTK/ctk-apps-rust)** (Rust + Slint, เป็น private ต้องได้รับสิทธิ์ก่อนจึงเปิดได้)

ระบบจริง: API อยู่บน Fly.io, เว็บอยู่บน Cloudflare Pages, ฐานข้อมูลอยู่ที่ Neon ดู [Production](#production)

---

## รันในเครื่อง (hot reload)

ต้องมี:

- [Bun](https://bun.sh) 1.3.3 (รุ่นเดียวกับที่ CI ใช้)
- Docker สำหรับเปิด PostgreSQL ในเครื่อง หรือใช้ PostgreSQL 16 ที่ติดตั้งไว้เอง
- [Steam Web API Key](https://steamcommunity.com/dev/apikey) เฉพาะตอนผูกบัญชี Steam และ sync เกม

> ใช้ฐานข้อมูลในเครื่องเท่านั้น อย่าใส่ `DATABASE_URL` ของระบบจริง เพราะ `db:migrate` แก้โครงสร้างฐานข้อมูลที่ชี้ไป

คำสั่งด้านล่างเริ่มจากโฟลเดอร์ root ของ repo ใช้ได้ทั้ง macOS, Linux และ PowerShell

**1) เปิดฐานข้อมูลในเครื่อง**

```bash
docker run -d --name st-achievement-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=steam_tracker -p 127.0.0.1:5433:5432 postgres:16-alpine
```

**2) สร้างไฟล์ตั้งค่าของ API**

```bash
cp apps/api/.env.example apps/api/.env
```

แก้ใน `apps/api/.env`:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/steam_tracker
STEAM_API_KEY=
```

ต้องเป็น `apps/api/.env` เพราะโหมดนี้ไม่อ่าน `.env` ที่ root (ไฟล์นั้นใช้กับ Docker Compose)
ฝั่งเว็บไม่ต้องตั้งค่า Vite ส่ง `/api` ไปที่ API ในเครื่องให้เอง

**3) ติดตั้ง สร้างตาราง และรัน**

```bash
bun install
bun run db:migrate
bun run dev
```

`bun install` อาจแก้ `bun.lockb` ที่ root ถ้าไม่ได้เปลี่ยนแพ็กเกจ ไม่ต้องใส่ไฟล์นี้ใน PR

| Service | URL |
|---------|-----|
| Web (Vite) | `http://localhost:3000` |
| API | `http://localhost:3001` (ตรวจสถานะที่ `/health`) |
| Swagger | `http://localhost:3001/swagger` |

**4) สมัครบัญชีแรก แล้วตั้งเป็นแอดมิน**

สมัครที่ `http://localhost:3000/login` บัญชีใหม่ยังเปิดแอปย่อยไม่ได้จนกว่าแอดมินจะให้สิทธิ์ ในเครื่องตั้งตัวเองเป็นแอดมินได้:

```bash
cd apps/api
bun run admin:set <username>
```

รอประมาณ 30 วินาที (API จำสิทธิ์เดิมไว้ชั่วครู่) แล้วรีเฟรชหน้าเว็บ

ฟีเจอร์ที่ต้องมีเพิ่ม: แยก PDF ใช้ `qpdf` และ `zip`, ภาพปก PDF ใช้ `poppler`, ค้นหาหนังและซีรีส์ใช้ `TMDB_API_KEY`

### ตรวจก่อนเปิด PR

```bash
cd apps/api
bun run typecheck
bun run test
```

```bash
cd apps/web
bun run typecheck
bun run test
bun run build
```

ชุดทดสอบของ API เขียนข้อมูลลงฐานข้อมูลใน `apps/api/.env` จึงต้องเป็นฐานข้อมูลในเครื่อง

---

## Production

| ส่วน | อยู่ที่ | ปล่อยเมื่อ | รายละเอียด |
|------|--------|-----------|------------|
| API | Fly.io (`st-achievement-api`, สิงคโปร์) | สั่งรันเองเท่านั้น (Actions ถูกปิดแล้ว เพราะ repo หยุดพัฒนา) | [DEPLOY_FLY.md](apps/api/DEPLOY_FLY.md), [deploy-api.yml](.github/workflows/deploy-api.yml) |
| Web | Cloudflare Pages | สั่งรันเองเท่านั้น | [CLOUDFLARE_PAGES.md](apps/web/CLOUDFLARE_PAGES.md), [cloudflare-pages.yml](.github/workflows/cloudflare-pages.yml) |
| Database | Neon | migration รันเองตอน API เริ่มทำงาน | `apps/api/drizzle/` |
| ไฟล์อัปโหลด | Cloudflare R2 | ไม่ต้องปล่อย | [DEPLOY_FLY.md](apps/api/DEPLOY_FLY.md) |

- API ที่ใช้งานจริง: `https://api.ctk-playground.cc` (ตรวจสถานะที่ `/health`)
- `main` ล็อกไว้ ต้องเปิด PR และให้การตรวจ **Web** กับ **API** ผ่านก่อนรวม (repo หยุดพัฒนาแล้ว จึงไม่มี CI ตรวจ PR ใหม่)
- **repo นี้หยุดพัฒนาแล้ว ไม่มีการปล่อยอัตโนมัติ** การรวม PR ไม่ปล่อยอะไร `.github/workflows/deploy-api.yml` ถูก disable ไว้ (แก้เป็น `workflow_dispatch:` อย่างเดียวใน PR #99 แล้ว)
- API ที่ใช้งานจริงตอนนี้คือ `ctk-apps-api` (Rust) ปล่อยและย้อนด้วย repo `JackCTK/ctk-apps-api` ([DEPLOY.md](https://github.com/JackCTK/ctk-apps-api/blob/main/docs/DEPLOY.md), [ROLLBACK.md](https://github.com/JackCTK/ctk-apps-api/blob/main/docs/ROLLBACK.md)) หรือใช้ `fly` ตาม [API_ROLLBACK.md](docs/API_ROLLBACK.md)
- การรวม PR ที่แตะ `apps/web` **ไม่ปล่อยเว็บ** เว็บใหม่อยู่ที่ repo `JackCTK/ctk-apps-web` และใช้ที่อยู่เดียวกันแล้ว
- ย้อนกลับมาเว็บเก่า: workflow **Deploy Web to Cloudflare Pages** ถูก disable ไว้ ต้องเปิดใช้งานก่อนแล้วจึง Run workflow ใส่เลขเวอร์ชัน เช่น `1.15.1` **หลังสลับเว็บแล้ว การรันนี้จะทับเว็บใหม่** จึงต้องให้เจ้าของอนุมัติก่อน
- ห้าม Re-run รอบเก่าของ workflow นี้ รอบเก่าใช้ไฟล์ workflow เดิมและจะปล่อยเว็บเก่าทับทันที
- ย้อน API: ทำเองด้วย `fly` ตาม [API_ROLLBACK.md](docs/API_ROLLBACK.md)

`docker-compose.yml` และ [HOW_TO_RUN_WINDOWS_11.md](HOW_TO_RUN_WINDOWS_11.md) เป็นวิธีเดิมที่รัน API บนเครื่อง Windows ผ่าน Cloudflare Tunnel ไม่ใช่ระบบจริงในปัจจุบัน

---

## Auth flow

1. Register / Login ด้วย username + password → ได้ JWT
2. เปิดหน้า Games ครั้งแรกโดยยังไม่มี Steam ID → หน้า `/link-steam` ให้กรอก SteamID64 / profile URL
3. API ดึง Steam profile (ชื่อ + รูป) แล้วเข้าหน้า Games

## API (MVP)

เส้นทางหลักบางส่วน รายการเต็มอยู่ใน Swagger ของเครื่องที่รันเอง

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
