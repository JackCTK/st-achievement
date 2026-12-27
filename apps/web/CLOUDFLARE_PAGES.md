# Deploy web → Cloudflare Pages

API + ebook storage ยังอยู่เครื่องบ้าน / Tunnel — หน้าเว็บอย่างเดียวไป Pages  
Docker รันเฉพาะ `api` (+ optional `cloudflared`) ไม่มี container `web` แล้ว

มี 2 ทาง: **GitHub Actions (แนะนำ)** หรือ Cloudflare Dashboard build

> เว็บใหม่ (`JackCTK/ctk-apps-web`) จะปล่อยลงโปรเจกต์ `st-achievement` เดียวกัน หลังสลับแล้ว ทุกวิธีในไฟล์นี้จะทับเว็บใหม่ ต้องให้เจ้าของอนุมัติก่อน

---

## A) สั่งปล่อยด้วย GitHub Actions (แนะนำ)

Workflow: [`.github/workflows/cloudflare-pages.yml`](../../.github/workflows/cloudflare-pages.yml)

- Push หรือรวม PR เข้า `main` **ไม่ปล่อยเว็บ**
- **Actions → Deploy Web to Cloudflare Pages → Run workflow** แล้วใส่ version เช่น `1.15.1` หรือ `web-v1.15.1` ระบบ build ซอร์สของแท็กนั้นแล้วปล่อยขึ้น production
- ปล่อยได้เฉพาะรุ่นที่มีแท็ก `web-vX.Y.Z` แล้ว workflow ไม่สร้างแท็กให้ ถ้าจำเป็นต้องปล่อยรุ่นแก้ไขใหม่ ให้ขึ้นเลขใน `apps/web/src/version.ts` รวมเข้า `main` แล้ว push แท็กที่ commit นั้นก่อน
- ห้าม Re-run รอบเก่า ให้เริ่มรอบใหม่เสมอ

### 1. สร้าง Cloudflare API Token

1. [Cloudflare Dashboard](https://dash.cloudflare.com/) → My Profile → API Tokens → Create Token  
2. ใช้ template **Edit Cloudflare Workers** หรือ Custom:
   - Account → **Cloudflare Pages** → Edit  
   - Account → **Account Settings** → Read (ถ้าต้องการ)
3. คัดลอก token

Account ID: หน้า Workers & Pages / Overview ด้านขวา

### 2. GitHub repo secrets & variables

Repo → **Settings → Secrets and variables → Actions**

| Type | Name | ตัวอย่าง |
|------|------|---------|
| Secret | `CLOUDFLARE_API_TOKEN` | token จากข้อ 1 |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | `abc123...` |
| Variable (optional) | `VITE_API_ORIGIN` | `https://api.ctk-playground.cc` |
| Variable (optional) | `CLOUDFLARE_PAGES_PROJECT` | `st-achievement` |

ถ้าไม่ตั้ง `VITE_API_ORIGIN` workflow ใช้ค่า default  
`https://api.ctk-playground.cc`  
(ชื่อนี้ชี้ไปที่ API บน Fly.io; ชื่อเดิม st-achievement.ctk-playground.cc ยังใช้ได้สำหรับแอปรุ่นเก่า)

### 3. ปิด double deploy (สำคัญ)

ถ้าเคย Connect repo ใน Cloudflare Pages แล้ว ให้ **Disconnect Git** / ปิด automatic builds ใน Pages  
ไม่งั้นจะ deploy สองรอบ (CF + GitHub Actions)

เก็บ project name ให้ตรงกับ `CLOUDFLARE_PAGES_PROJECT` (default `st-achievement`)

ดูผลที่ GitHub Actions + Cloudflare Pages → Deployments

---

## B) Build ใน Cloudflare Dashboard (ทางเลือก)

| Setting | Value |
|---------|--------|
| Framework preset | Vite |
| Root directory | `apps/web` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Env | `VITE_API_ORIGIN=https://api.ctk-playground.cc` |

ไม่ต้องใช้ทางนี้ถ้าใช้ GitHub Actions แล้ว

---

## Local test (จำลอง Pages)

```bash
cd apps/web
echo 'VITE_API_ORIGIN=https://api.ctk-playground.cc' > .env.production.local
bun run build
bun run preview
```

เปิด `http://localhost:4173` — เรียก API คนละ origin (API ตั้ง CORS `origin: true` อยู่แล้ว)

## Deploy ด้วย Wrangler จากเครื่อง

```bash
cd apps/web
export VITE_API_ORIGIN=https://api.ctk-playground.cc
bun run build
npx wrangler pages deploy dist --project-name=st-achievement
```

## Checklist หลังขึ้น Pages

1. เปิดไซต์ Pages → Login ได้
2. Dashboard / Games โหลดข้อมูลจาก API
3. Ebook อ่าน PDF ได้ (Range request ผ่าน Tunnel)
4. Avatar / cover รูปขึ้น (asset URL ถูก resolve ไป API origin)
