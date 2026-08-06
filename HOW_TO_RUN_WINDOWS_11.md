# How to run on Windows 11

คู่มือรัน **Steam Achievement Tracker** บน Windows 11 (Docker Desktop + Cloudflare Tunnel)

---

## สิ่งที่ต้องมี

1. **Docker Desktop** สำหรับ Windows (เปิดอยู่ และ WSL2 / engine พร้อมใช้)
2. **Git** (clone โปรเจกต์)
3. **Steam Web API Key** จาก [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)
4. (ถ้าเข้าจากนอกเครื่อง) **โดเมนบน Cloudflare** + Cloudflare Tunnel

พอร์ตที่ใช้ (ไม่ชน Emby `8096`):

| บริการ | พอร์ตบนเครื่อง |
|--------|----------------|
| Web | `3000` |
| API | `3001` |
| Postgres | `5433` |

---

## โหมด Production (แนะนำ — เปิดทิ้งไว้ใช้จริง)

### 1) เปิด Docker Desktop

รอจนสถานะเป็น **Running**

### 2) เปิดโฟลเดอร์โปรเจกต์ใน Terminal

PowerShell หรือ Windows Terminal:

```powershell
cd path\to\Untitled
```

### 3) สร้างไฟล์ `.env`

```powershell
copy .env.docker.example .env
notepad .env
```

ใส่ค่าอย่างน้อยดังนี้:

```env
STEAM_API_KEY=YOUR_STEAM_API_KEY
JWT_SECRET=ใส่ข้อความยาวๆสุ่มเอง

# ถ้าใช้ Cloudflare Tunnel (โดเมนจริงของโปรเจกต์นี้)
FRONTEND_URL=https://st-achievement.ctk-playground.cc/auth/callback
API_PUBLIC_URL=https://st-achievement.ctk-playground.cc/api

# ว่าง = login ผ่าน /api บนโดเมนเดียวกัน (ถูกสำหรับ Docker)
VITE_API_ORIGIN=

AUTH_SUCCESS_MODE=redirect
```

ถ้าทดสอบแค่ในเครื่อง (ยังไม่มีโดเมน):

```env
FRONTEND_URL=http://localhost:3000/auth/callback
API_PUBLIC_URL=http://localhost:3000/api
VITE_API_ORIGIN=
```

### 4) Build และรัน

```powershell
docker compose up -d --build
```

ครั้งแรกจะใช้เวลาโหลด image / build

### 5) ตรวจว่าขึ้นครบ

```powershell
docker compose ps
```

ควรเห็น `steam-tracker-web`, `steam-tracker-api`, `steam-tracker-db` สถานะ **running / healthy**

เปิดเบราว์เซอร์:

- แอป: [http://localhost:3000](http://localhost:3000)
- Swagger (optional): [http://localhost:3001/swagger](http://localhost:3001/swagger)

### 6) Cloudflare Tunnel — `st-achievement.ctk-playground.cc`

ชี้ **เฉพาะ web** ไม่ต้องเปิด API ออกเน็ต — nginx ใน web จะ proxy `/api` ให้

#### วิธี A (แนะนำ): รัน tunnel ใน Docker

1. Cloudflare Zero Trust → **Networks → Tunnels** → สร้าง / เลือก tunnel  
2. เพิ่ม **Public Hostname**:

| Public hostname | Service |
|-----------------|---------|
| `st-achievement.ctk-playground.cc` | `http://web:80` |

สำคัญ: ใช้ `http://web:80` (ชื่อ service ใน compose) **ไม่ใช่** `localhost:3000`

3. คัดลอก **tunnel token** ใส่ใน `.env`:

```env
TUNNEL_TOKEN=eyJ...วางtokenตรงนี้
FRONTEND_URL=https://st-achievement.ctk-playground.cc/auth/callback
API_PUBLIC_URL=https://st-achievement.ctk-playground.cc/api
VITE_API_ORIGIN=
```

4. รันพร้อม profile `tunnel`:

```powershell
docker compose --profile tunnel up -d --build
```

ดู log tunnel:

```powershell
docker compose logs -f cloudflared
```

#### วิธี B: รัน `cloudflared` บน Windows (นอก Docker)

| Public hostname | Service |
|-----------------|---------|
| `st-achievement.ctk-playground.cc` | `http://localhost:3000` |

```powershell
cloudflared tunnel run --token วางTOKENตรงนี้
```

จากนั้นใส่ค่าโดเมนใน `.env` แล้ว rebuild API/web:

```powershell
docker compose up -d --build web api
```

เปิดทดสอบ: [https://st-achievement.ctk-playground.cc](https://st-achievement.ctk-playground.cc)

Login Steam จะใช้ return URL:
`https://st-achievement.ctk-playground.cc/api/auth/steam/callback`

### คำสั่งที่ใช้บ่อย

```powershell
# ดู log
docker compose logs -f web api

# รีสตาร์ท
docker compose restart

# หยุด (ข้อมูล DB ยังอยู่)
docker compose down

# หยุดและลบ volume DB (ล้างข้อมูล)
docker compose down -v
```

---

## Steam profile

เพื่อให้ค้นหาเกมใน library ได้:

Steam → Profile → Privacy → **Game details = Public**

ถ้าค้นหาไม่เจอเกม ใช้ช่อง **Add by App ID** ใส่เลขจาก URL ร้าน เช่น  
`https://store.steampowered.com/app/1245620/` → App ID = `1245620`

---

## โหมด Development (เขียนโค้ด / hot reload)

ต้องมี [Bun](https://bun.sh) ติดตั้งบน Windows

```powershell
# เปิดเฉพาะ database
docker compose up -d postgres

# ติดตั้ง dependency
bun install

# sync schema
cd apps\api
bun run db:push
cd ..\..

# รัน API + Web พร้อมกัน
bun run dev
```

ไฟล์ env สำหรับ dev:

- `apps/api/.env` (คัดลอกจาก `apps/api/.env.example`)
- `apps/web/.env` ควรมี `VITE_API_ORIGIN=http://localhost:3001`  
  (อย่าใช้ Vite proxy สำหรับ Steam OpenID โดยตรง)

---

## แก้ปัญหาเบื้องต้น

### `Blocked request. This host is not allowed` (ตอน `bun run dev`)

ใน `apps/web/vite.config.ts` ต้องมีโดเมนใน `server.allowedHosts` แล้วรีสตาร์ท Vite

### Login Steam แล้วพัง / หน้าว่าง

1. ตรวจ `FRONTEND_URL` และ `API_PUBLIC_URL` ใน `.env` ให้ตรงโดเมนที่เปิดจริง  
2. อย่าเปิดลิงก์ `/auth/steam/callback?...` เก่าซ้ำ (Steam ใช้ได้ครั้งเดียว)  
3. ลอง login ใหม่จากปุ่มในแอป

### พอร์ตถูกใช้แล้ว

เปลี่ยนใน `.env`:

```env
WEB_PORT=3000
API_PORT=3001
POSTGRES_PORT=5433
```

แล้ว `docker compose up -d`

### `relation "achievements" already exists` (API restart loop)

เกิดเมื่อ Postgres มีตารางอยู่แล้ว แต่ Drizzle ยังไม่มีประวัติ migration (เช่นเคย `db:push` มาก่อน)

แก้แบบไม่ลบข้อมูล: rebuild API ให้ใช้โค้ด baseline ล่าสุด

```powershell
docker compose up -d --build api
```

ถ้าอยากล้าง DB เริ่มใหม่ทั้งหมด:

```powershell
docker compose down -v
docker compose up -d --build
```

### ดูว่า container พังเพราะอะไร

```powershell
docker compose logs api
docker compose logs web
docker compose logs postgres
```

---

## สรุปสั้นๆ

| เป้าหมาย | คำสั่ง |
|----------|--------|
| ใช้จริงบน Windows | `copy .env.docker.example .env` → แก้ env → `docker compose up -d --build` |
| เข้าจากเน็ต | Cloudflare Tunnel → `localhost:3000` |
| เขียนโค้ด | `docker compose up -d postgres` + `bun run dev` |
