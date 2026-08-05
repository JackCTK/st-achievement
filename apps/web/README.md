# Web (Frontend)

Vue 3 + Vite + Tailwind

## Dev

```bash
docker compose up -d postgres
bun run dev
```

รัน API (`:3001`) กับ Web (`:3000`) พร้อมกัน  
แยกเครื่องได้ด้วย `bun run dev:api` / `bun run dev:web`

Open `http://localhost:3000`

Login ใช้ Steam → callback ที่ `/auth/callback` → เก็บ JWT แล้วกลับหน้า Login (แสดงโปรไฟล์)
