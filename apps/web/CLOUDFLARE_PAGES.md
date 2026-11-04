# Deploy web → Cloudflare Pages

API + ebook storage ยังอยู่เครื่องบ้าน / Tunnel ตามเดิม — หน้าเว็บอย่างเดียวไป Pages

## Prerequisites

- API เปิดอยู่และเข้าถึงได้จากอินเทอร์เน็ต เช่น  
  `https://st-achievement.ctk-playground.cc` (nginx proxy `/api` → API)
- Cloudflare account

## Build settings (Dashboard)

| Setting | Value |
|---------|--------|
| Framework preset | Vite |
| Root directory | `apps/web` |
| Build command | `npm run build` (หรือ `bun install && bun run build`) |
| Build output directory | `dist` |
| Node/Bun | Node 20+ หรือ Bun 1.x |

`npm run build` = `vite build` (เหมาะ CI/Pages)  
Typecheck ในเครื่อง: `bun run typecheck` / `bun run build:check`

### Environment variable (Production)

```text
VITE_API_ORIGIN=https://st-achievement.ctk-playground.cc/api
```

ใช้โดเมน Tunnel / โดเมนที่ชี้ไป nginx ของคุณ (ต้องมี path `/api` ถ้า reverse-proxy แบบ Docker ปัจจุบัน)

ถ้าชี้ตรงพอร์ต API (ไม่มี `/api` prefix):

```text
VITE_API_ORIGIN=https://api.example.com
```

## Local test (จำลอง Pages)

```bash
cd apps/web
# ชี้ไป Tunnel หรือ API จริง
echo 'VITE_API_ORIGIN=https://st-achievement.ctk-playground.cc/api' > .env.production.local
bun run build
bun run preview
```


เปิด `http://localhost:4173` — เรียก API คนละ origin (ต้อง CORS ซึ่ง API ตั้ง `origin: true` อยู่แล้ว)

## Deploy ด้วย Wrangler (ทางเลือก)

```bash
cd apps/web
bun run build
npx wrangler pages deploy dist --project-name=st-achievement-web
```

ตั้ง `VITE_API_ORIGIN` ก่อน `bun run build` เพราะ Vite bake ค่าตอน build

## Checklist หลังขึ้น Pages

1. เปิดไซต์ Pages → Login ได้
2. Dashboard / Games โหลดข้อมูลจาก API
3. Ebook อ่าน PDF ได้ (Range request ผ่าน Tunnel)
4. Avatar / cover รูปขึ้น (asset URL ถูก resolve ไป API origin)

## Rollback

Docker `web` service ยังใช้ได้ — `VITE_API_ORIGIN` ว่าง = same-origin `/api` ผ่าน nginx
