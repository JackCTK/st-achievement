# Deploy API บน Fly.io

คู่มือย้าย API จากเครื่องนี้ (Docker + Cloudflare Tunnel) ไปรันบน [Fly.io](https://fly.io)
ไฟล์ตั้งค่าคือ [`fly.toml`](./fly.toml) ใช้ `Dockerfile` เดิม ไม่ต้องแก้โค้ด

ข้อมูลย้ายไปแล้วก่อนหน้านี้: ฐานข้อมูลอยู่ที่ Neon และไฟล์ถาวรอยู่ที่ Cloudflare R2
ดิสก์บน Fly จึงเป็นแค่ที่ทำงานชั่วคราว ไม่ต้องย้ายไฟล์อะไร

> ราคาของ Fly เปลี่ยนได้ เช็คที่ [fly.io/docs/about/pricing](https://fly.io/docs/about/pricing/)
> ก่อนเริ่ม ต้องผูกบัตรเครดิตกับบัญชี Fly

## สิ่งที่ fly.toml กำหนดไว้

| หัวข้อ | ค่า | เหตุผล |
|---|---|---|
| Region | `sin` (สิงคโปร์) | ใกล้ผู้ใช้ในไทย |
| เครื่อง | `shared-cpu-1x`, RAM 1 GB | PDF split ไฟล์ใหญ่ใช้ RAM เพิ่ม ถ้าไม่พอค่อยปรับ |
| จำนวนเครื่อง | 1 เครื่อง พักเองเมื่อไม่มีคนใช้ | ประหยัดเครดิตแผน Free คำขอแรกหลังพักจะรอเครื่องเปิดไม่กี่วินาที ระหว่างแบ่ง PDF หรือ sync เกมให้เปิดหน้าเว็บค้างไว้จนเสร็จ |
| Volume | `uploads` 5 GB ที่ `/data` | แผน Free ของ Fly จำกัด volume ไม่เกิน 5 GB พอสำหรับ ebook ปกติ (จำกัด 300 MB ต่อไฟล์) แต่ PDF split ไฟล์ต้นฉบับเกินประมาณ 700 MB อาจดิสก์เต็ม (ไฟล์ 2 GB ต้องใช้ที่ราว 6–8 GB) ถ้าต้องการให้อัปเกรดเป็น Pay As You Go แล้ว `fly volumes extend` |
| `UPLOAD_DIR` | `/data/uploads` | ชี้เข้า volume |
| Health check | `GET /health` | ให้เวลา 30 วินาทีสำหรับ migration ตอนเริ่ม |

## ขั้นตอน

ทุกคำสั่งรันในโฟลเดอร์ `apps/api`

### 1. ติดตั้งและ login

```powershell
winget install Fly-io.flyctl
fly auth login
```

### 2. สร้างแอปและ volume

แก้ `app = "..."` ใน `fly.toml` ให้เป็นชื่อที่ยังว่าง แล้ว:

```powershell
fly apps create <ชื่อแอป>
fly volumes create uploads --region sin --size 5
```

> ใช้ volume เดียวและเครื่องเดียวเท่านั้น ถ้ามีหลายเครื่อง chunk อัปโหลดจะกระจายคนละเครื่อง
> และประกอบไฟล์ไม่ได้ (ดูขั้นตอน deploy ที่ใช้ `--ha=false`)

### 3. ตั้งค่า secrets

**ต้องใช้ค่าเดิมจากเครื่องนี้** โดยเฉพาะ `JWT_SECRET` (ถ้าเปลี่ยน ทุกคนจะถูก logout)
และ `VAPID_*` (ถ้าเปลี่ยน การแจ้งเตือนที่สมัครไว้จะใช้ไม่ได้)

คำสั่งนี้อ่านเฉพาะตัวแปรที่แอปใช้จาก `.env` ที่ root ของโปรเจกต์ และไม่แสดงค่าบนหน้าจอ
(ไม่ส่ง `TUNNEL_TOKEN` และ `API_PORT` ขึ้นไป):

```powershell
Get-Content ..\..\.env | Where-Object { $_ -match '^(DATABASE_URL|JWT_SECRET|STEAM_API_KEY|TMDB_API_KEY|VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY|VAPID_SUBJECT|R2_ACCOUNT_ID|R2_ACCESS_KEY_ID|R2_SECRET_ACCESS_KEY|R2_BUCKET)=' } | fly secrets import
```

ตรวจว่าครบ (แสดงเฉพาะชื่อ ไม่แสดงค่า):

```powershell
fly secrets list
```

ควรเห็น 11 ตัว: `DATABASE_URL`, `JWT_SECRET`, `STEAM_API_KEY`, `TMDB_API_KEY`,
`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `R2_ACCOUNT_ID`,
`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`

`APP_RELEASE_TOKEN` (ไม่บังคับ) ให้ GitHub ส่ง APK ของ `ctk-apps-rust` มาได้ ต้องยาว 32 ตัวอักษรขึ้นไป
และตรงกับ secret `CTK_RELEASE_TOKEN` ใน repo นั้น ถ้าไม่ตั้งไว้จะส่ง APK ไม่ได้

`WEB_PROXY_KEY` (ไม่บังคับ) ให้ API รู้ IP จริงของคนที่ล็อกอินผ่าน `ctk-apps-web` ต้องยาว 32 ตัวอักษรขึ้นไป
และตรงกับ secret ชื่อเดียวกันในโปรเจกต์ Cloudflare Pages ของเว็บนั้น ถ้าไม่ตั้งไว้หรือไม่ตรงกัน API ทำงานแบบเดิม

(ตัวที่ว่างใน `.env` เช่น `VAPID_*` ถ้าไม่ได้ใช้ก็อาจไม่ขึ้น)

### 4. Deploy ครั้งแรก

```powershell
fly deploy --ha=false
fly status
fly logs
```

`--ha=false` สำคัญ: ค่าเริ่มต้นของ Fly คือสร้างเครื่อง 2 เครื่องเพื่อความพร้อมใช้งานสูง
ซึ่งใช้กับแอปนี้ไม่ได้ ตรวจด้วย `fly status` ว่ามีเครื่องเดียว ถ้ามีสองให้ลบเครื่องที่เกิน
(`fly machine destroy <id> --force`) หรือสั่ง `fly scale count 1`

ใน log ควรเห็น `Migrations complete` และ `API listening` migration ใช้ฐานข้อมูล Neon
เดียวกับเครื่องเดิม และรันซ้ำได้อย่างปลอดภัย

### 5. ทดสอบที่ URL ของ Fly ก่อนสลับอะไรทั้งนั้น

```powershell
curl.exe -s https://<ชื่อแอป>.fly.dev/health
fly ssh console -C "sh -c 'cd /app && bun src/scripts/r2-uploads.ts check'"
```

ลอง login และเปิดรายการ PDF จากแอปที่ชี้มาที่ `https://<ชื่อแอป>.fly.dev`
(ตั้ง `VITE_API_ORIGIN` ตอน build web ในเครื่อง หรือทดสอบด้วย curl)
และลองอัปโหลดไฟล์ใหญ่หนึ่งไฟล์ รวมถึงเปิดหน้าที่ใช้ WebSocket (กระดิ่งคำขอสิทธิ์ของแอดมิน `/admin/access/live`)
ว่าไม่หลุดเมื่อเงียบเกิน 1 นาที

ระหว่างนี้เครื่องเดิมยังทำงานอยู่ ใช้ฐานข้อมูลและ R2 ชุดเดียวกัน จึงรันคู่กันได้

### 6. สลับโดเมนมาที่ Fly

โดเมนปัจจุบันคือ `st-achievement.ctk-playground.cc` ชี้ผ่าน Cloudflare Tunnel
ถ้าคงโดเมนเดิม **ไม่ต้องปล่อย web หรือ Android ใหม่** (Android ฝัง `API_BASE_URL` ไว้ตอน build)

```powershell
fly certs add st-achievement.ctk-playground.cc
fly certs show st-achievement.ctk-playground.cc
```

จากนั้นที่ Cloudflare DNS:

1. ลบ Public Hostname ของ tunnel ที่ใช้โดเมนนี้ (Zero Trust → Tunnels)
2. สร้าง CNAME `st-achievement` ไปที่ `<ชื่อแอป>.fly.dev` ตั้งเป็น **DNS only**
   (เมฆสีเทา) ก่อน จนกว่า `fly certs show` จะรายงานว่า certificate พร้อม
   ถ้าจะเปิด proxy (เมฆสีส้ม) ภายหลัง ให้ตั้ง SSL/TLS เป็น Full (strict)

### 7. ปิดของเดิม

หลังสลับโดเมนและทดสอบจริงแล้ว:

```powershell
docker compose -f ..\..\docker-compose.yml --profile tunnel down
```

คำสั่งนี้หยุด API และ `cloudflared` ในเครื่อง (volume `ebook_uploads` ยังอยู่ ไม่ถูกลบ)
ควรเก็บไว้สักพักเผื่อย้อนกลับ ส่วนคอนเทนเนอร์ `cloudflared` อีกตัวที่ไม่ได้มาจาก compose
ต้องหยุดแยก

## การ deploy ครั้งต่อไป

ใช้แทน `deploy-api.ps1` เดิม (ลบแล้ว):

```powershell
cd apps\api
fly deploy
```

การอัปโหลดที่กำลังทำอยู่ตอน deploy จะขาดกลางทาง (chunk อยู่บนดิสก์ของเครื่อง)

## ย้อนกลับ

ถ้ามีปัญหา ชี้ DNS กลับไปที่ tunnel เดิมแล้วเปิดเครื่องเดิมด้วย
`docker compose --profile tunnel up -d` เพราะข้อมูลอยู่ที่ Neon กับ R2 ไม่ได้ผูกกับเครื่อง

## ข้อควรระวัง

- ไฟล์ในเครื่องใหม่เป็นแค่สำเนาทำงาน ถ้า volume หาย ไฟล์ยังอยู่ใน R2 และถูกดึงกลับเมื่อมีคนเปิด
- ไม่มีการล้างสำเนาเก่าบน volume อัตโนมัติ ถ้าดิสก์ใกล้เต็มให้รัน
  `fly ssh console -C "sh -c 'cd /app && bun src/scripts/r2-uploads.ts prune --dry-run'"` แล้วรันจริงโดยไม่มี `--dry-run`
- ถ้า RAM ไม่พอตอน PDF split ไฟล์ใหญ่ ปรับ `memory` ใน `fly.toml` แล้ว `fly deploy`
- **ไม่มีการ deploy อัตโนมัติแล้ว:** repo `st-achievement` หยุดพัฒนา `.github/workflows/deploy-api.yml` เหลือแค่ `workflow_dispatch:` (PR #99) และ Actions ทุก workflow ถูก disable ไว้ การ push เข้า `main` จึงไม่ปล่อยอะไร
  ปล่อย/ย้อน API ปัจจุบันใช้ repo `JackCTK/ctk-apps-api` ([DEPLOY.md](https://github.com/JackCTK/ctk-apps-api/blob/main/docs/DEPLOY.md)) หรือใช้ `fly deploy` เองจากโฟลเดอร์ `apps/api` ตามหัวข้อด้านบน
- ถ้า deploy พัง ย้อนกลับด้วย `fly releases` แล้ว `fly deploy --image <image ของ release ก่อนหน้า>`
