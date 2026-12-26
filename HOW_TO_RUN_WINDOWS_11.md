# How to run on Windows 11

> **วิธีเดิม ไม่ใช่ระบบจริงในปัจจุบัน** ระบบจริงใช้ Fly.io (API) และ Cloudflare Pages (เว็บ)
> ถ้าจะรันในเครื่องเพื่อพัฒนา ให้ทำตาม [README.md](README.md) เพราะโหมด dev ไม่อ่าน `.env` ที่ root

คู่มือรัน **Steam Achievement Tracker** บน Windows 11 (Docker Desktop + Cloudflare Tunnel)

---

## สิ่งที่ต้องมี

1. **Docker Desktop** สำหรับ Windows (เปิดอยู่ และ WSL2 / engine พร้อมใช้)
2. **Git** (clone โปรเจกต์)
3. **Steam Web API Key** จาก [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey)
4. (ถ้าเข้าจากนอกเครื่อง) **โดเมนบน Cloudflare** + Cloudflare Tunnel
5. หน้าเว็บ production → **Cloudflare Pages** (ดู [apps/web/CLOUDFLARE_PAGES.md](apps/web/CLOUDFLARE_PAGES.md))

พอร์ตที่ใช้ (ไม่ชน Emby `8096`):

| บริการ | พอร์ตบนเครื่อง |
|--------|----------------|
| API | `3001` |
| Web (เฉพาะ `bun run dev`) | `3000` |
| Database | Neon (`DATABASE_URL`) |

---

## โหมด Production (แนะนำ — เปิดทิ้งไว้ใช้จริง)

### 1) เปิด Docker Desktop

รอจนสถานะเป็น **Running**

### 2) เปิดโฟลเดอร์โปรเจกต์ใน Terminal

PowerShell หรือ Windows Terminal:

```powershell
cd path\to\st-achievement
```

### 3) สร้างไฟล์ `.env`

```powershell
copy .env.docker.example .env
notepad .env
```

ใส่ค่าอย่างน้อยดังนี้:

```env
DATABASE_URL=postgresql://USER:PASS@ep-xxx-pooler.region.aws.neon.tech/neondb?sslmode=require
STEAM_API_KEY=YOUR_STEAM_API_KEY
JWT_SECRET=ใส่ข้อความยาวๆสุ่มเอง
```

Auth เป็น username/password — ไม่ต้องตั้ง `FRONTEND_URL` / OpenID อีกแล้ว  
DB ใช้ Neon — ไม่มี Postgres container ใน Docker แล้ว  
Web SPA อยู่ Cloudflare Pages — ไม่มี Docker `web` แล้ว

### 4) Build และรัน

```powershell
docker compose up -d --build
```

ครั้งแรกจะใช้เวลาโหลด image / build

### 5) ตรวจว่าขึ้นครบ

```powershell
docker compose ps
```

ควรเห็น `steam-tracker-api` สถานะ **running**

เปิดเบราว์เซอร์:

- API / Swagger: [http://localhost:3001/swagger](http://localhost:3001/swagger)
- แอป production: Cloudflare Pages (โดเมน Pages ของคุณ)

### 6) Cloudflare Tunnel — `st-achievement.ctk-playground.cc`

ชี้โดเมนไปที่ **API โดยตรง** — SPA อยู่ Pages คนละ origin  
ตั้ง `VITE_API_ORIGIN=https://st-achievement.ctk-playground.cc` (ไม่มี `/api`) ตอน build Pages

#### วิธี A (แนะนำ): รัน tunnel ใน Docker

1. Cloudflare Zero Trust → **Networks → Tunnels** → สร้าง / เลือก tunnel  
2. เพิ่ม **Public Hostname**:

| Public hostname | Service |
|-----------------|---------|
| `st-achievement.ctk-playground.cc` | `http://api:3001` |

สำคัญ: ใช้ `http://api:3001` (ชื่อ service ใน compose) **ไม่ใช่** `localhost:3001`

3. คัดลอก **tunnel token** ใส่ใน `.env`:

```env
TUNNEL_TOKEN=eyJ...วางtokenตรงนี้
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
| `st-achievement.ctk-playground.cc` | `http://localhost:3001` |

```powershell
cloudflared tunnel run --token วางTOKENตรงนี้
```

จากนั้น rebuild API ถ้าจำเป็น:

```powershell
docker compose up -d --build api
```

เปิดทดสอบ API: [https://st-achievement.ctk-playground.cc/health](https://st-achievement.ctk-playground.cc/health)

### คำสั่งที่ใช้บ่อย

```powershell
# ดู log
docker compose logs -f api

# รีสตาร์ท
docker compose restart

# หยุด (ข้อมูล upload volume ยังอยู่)
docker compose down

# หยุดและลบ volume uploads
docker compose down -v
```

---

## Steam profile

หลัง login ครั้งแรก ไปหน้า **Link Steam** แล้วใส่ SteamID64 หรือ profile URL  
API จะดึงชื่อ + รูปโปรไฟล์จาก Steam

---

## โหมด Development (hot reload)

ต้องการ Bun บนเครื่อง:

```powershell
copy .env.docker.example .env
# ใส่ DATABASE_URL + STEAM_API_KEY + JWT_SECRET
# หรือใช้ไฟล์แยก:
# - apps/api/.env (คัดลอกจาก apps/api/.env.example) — ใส่ Neon `DATABASE_URL`
# - apps/web/.env (คัดลอกจาก apps/web/.env.example)

bun install
cd apps/api; bun run db:migrate; cd ../..
bun run dev
```

- Web Vite: [http://localhost:3000](http://localhost:3000) — proxy `/api` → API
- API: [http://localhost:3001](http://localhost:3001)
- Swagger: [http://localhost:3001/swagger](http://localhost:3001/swagger)

ถ้าทดสอบโดเมนกับ Vite dev:
ใน `apps/web/vite.config.ts` ต้องมีโดเมนใน `server.allowedHosts` แล้วรีสตาร์ท Vite

---

## แก้ปัญหา

### พอร์ตชน

เปลี่ยนใน `.env`:

```env
API_PORT=3001
```

แล้ว `docker compose up -d`

### `relation "achievements" already exists` (API restart loop)

เกิดเมื่อ DB มีตารางอยู่แล้ว แต่ Drizzle ยังไม่มีประวัติ migration (เช่นเคย `db:push` มาก่อน)

แก้แบบไม่ลบข้อมูล: rebuild API ให้ใช้โค้ด baseline ล่าสุด

```powershell
docker compose up -d --build api
```

### ดูว่า container พังเพราะอะไร

```powershell
docker compose logs api
```

---

## สรุปสั้นๆ

| เป้าหมาย | คำสั่ง |
|----------|--------|
| ใช้จริงบน Windows | `copy .env.docker.example .env` → ใส่ Neon `DATABASE_URL` → `docker compose up -d --build` |
| เข้าจากเน็ต (API) | Cloudflare Tunnel → `api:3001` / `localhost:3001` |
| หน้าเว็บ | Cloudflare Pages |
| เขียนโค้ด | ใส่ Neon ใน `.env` + `bun run dev` |
