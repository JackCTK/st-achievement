# Deploy web → Cloudflare Pages

API + ebook storage ยังอยู่เครื่องบ้าน / Tunnel — หน้าเว็บอย่างเดียวไป Pages  
Docker รันเฉพาะ `api` (+ optional `cloudflared`) ไม่มี container `web` แล้ว

มี 2 ทาง: **GitHub Actions (แนะนำ)** หรือ Cloudflare Dashboard build

---

## A) Auto deploy ด้วย GitHub Actions (แนะนำ)

Workflow: [`.github/workflows/cloudflare-pages.yml`](../../.github/workflows/cloudflare-pages.yml)

- เลขเวอร์ชันอยู่ที่ `apps/web/src/version.ts` และโชว์ท้ายหน้า Settings
- `/deploy` ที่มีไฟล์เว็บจะเลือก major, minor หรือ patch แล้ว push แท็ก `web-vX.Y.Z` (ยังไม่มีแท็กเลยเริ่มที่ `1.0.0`)
- Push `main` แล้ว workflow build + deploy เวอร์ชันนั้น ถ้าแท็กยังไม่มีจะสร้างให้ชี้ที่ commit นี้
- Rollback: **Actions → Deploy Web to Cloudflare Pages → Run workflow** แล้วใส่ version เช่น `1.0.2` หรือ `web-v1.0.2` (ไม่สร้างแท็กใหม่ แค่เอาซอร์สของแท็กนั้นขึ้น production อีกครั้ง)
- รันมือโดยไม่ใส่ version = deploy เวอร์ชันที่อยู่ใน `version.ts` ของ branch ที่เลือก ไม่บัมป์เลขให้

แท็กสร้างโดย `GITHUB_TOKEN` ของ Actions ต้องมีสิทธิ์เขียน contents (workflow ขอ `contents: write` ไว้แล้ว)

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
| Variable (optional) | `VITE_API_ORIGIN` | `https://st-achievement.ctk-playground.cc` |
| Variable (optional) | `CLOUDFLARE_PAGES_PROJECT` | `st-achievement` |

ถ้าไม่ตั้ง `VITE_API_ORIGIN` workflow ใช้ค่า default  
`https://st-achievement.ctk-playground.cc`  
(Tunnel ต้องชี้ `http://api:3001` โดยตรง — ไม่มี nginx `/api` prefix แล้ว)

### 3. ปิด double deploy (สำคัญ)

ถ้าเคย Connect repo ใน Cloudflare Pages แล้ว ให้ **Disconnect Git** / ปิด automatic builds ใน Pages  
ไม่งั้นจะ deploy สองรอบ (CF + GitHub Actions)

เก็บ project name ให้ตรงกับ `CLOUDFLARE_PAGES_PROJECT` (default `st-achievement`)

### 4. ทดสอบ

```bash
git push origin main
# หรือเปลี่ยนไฟล์ใน apps/web แล้ว push
```

ดูผลที่ GitHub Actions + Cloudflare Pages → Deployments

---

## B) Build ใน Cloudflare Dashboard (ทางเลือก)

| Setting | Value |
|---------|--------|
| Framework preset | Vite |
| Root directory | `apps/web` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Env | `VITE_API_ORIGIN=https://st-achievement.ctk-playground.cc` |

ไม่ต้องใช้ทางนี้ถ้าใช้ GitHub Actions แล้ว

---

## Local test (จำลอง Pages)

```bash
cd apps/web
echo 'VITE_API_ORIGIN=https://st-achievement.ctk-playground.cc' > .env.production.local
bun run build
bun run preview
```

เปิด `http://localhost:4173` — เรียก API คนละ origin (API ตั้ง CORS `origin: true` อยู่แล้ว)

## Deploy ด้วย Wrangler จากเครื่อง

```bash
cd apps/web
export VITE_API_ORIGIN=https://st-achievement.ctk-playground.cc
bun run build
npx wrangler pages deploy dist --project-name=st-achievement
```

## Checklist หลังขึ้น Pages

1. เปิดไซต์ Pages → Login ได้
2. Dashboard / Games โหลดข้อมูลจาก API
3. Ebook อ่าน PDF ได้ (Range request ผ่าน Tunnel)
4. Avatar / cover รูปขึ้น (asset URL ถูก resolve ไป API origin)
