# Steam Achievement Tracker

## MVP

### 1. Login Steam

-   Login ด้วย username / password
-   ผูก Steam ID หลัง login (ดึงชื่อ + รูปโปรไฟล์จาก Steam)

### 2. Add Game

-   ค้นหาเกมจาก Steam
-   เพิ่มเกมที่ต้องการติดตาม
-   ลบเกมออกจากรายการได้

### 3. Dashboard

แสดงภาพรวมของเกมที่ติดตาม

-   จำนวนเกมที่ติดตาม
-   Achievement ที่ปลดแล้ว / ทั้งหมด
-   Completion %
-   เกมที่เล่นล่าสุด
-   เกมที่ใกล้ 100%

ตัวอย่าง

``` text
Resident Evil Requiem   83%
Black Myth: Wukong      52%
Mafia: The Old Country 100%
```

### 4. Game Detail

แสดงข้อมูลของแต่ละเกม

-   รูปปกเกม
-   ชั่วโมงเล่น
-   จำนวน Achievement
-   Progress Bar
-   Achievement ทั้งหมด

Achievement แต่ละรายการแสดง

-   Icon
-   ชื่อ
-   Description
-   Unlock Time
-   Global Unlock %
-   Locked / Unlocked

### 5. Search & Filter

ค้นหา Achievement

Filter

-   Locked
-   Unlocked
-   Rare
-   Hidden

### 6. Manual Sync

ปุ่ม Sync Achievement เพื่อดึงข้อมูลล่าสุดจาก Steam

------------------------------------------------------------------------

# Version 2

## Achievement Notification

-   แจ้งเตือนเมื่อปลด Achievement ใหม่หลัง Sync

## Timeline

-   แสดงประวัติการปลด Achievement ตามวันเวลา

## Favorite Games

-   ปักหมุดเกมบน Dashboard

## Goal Tracking

-   แสดงจำนวน Achievement ที่เหลือเพื่อ 100%

## Statistics

-   Completion Rate
-   Rare Achievement
-   ชั่วโมงเล่นรวม
-   เกมที่ 100%

## Rare Achievement

-   เรียง Achievement ที่หายากที่สุด

## Share Card

-   สร้างภาพสรุป Achievement สำหรับแชร์

------------------------------------------------------------------------

# UI Structure

``` text
Dashboard
├── Resident Evil Requiem
├── Black Myth: Wukong
└── Mafia

↓
Game Detail
├── Progress
├── Achievement List
├── Search
└── Filter
```

------------------------------------------------------------------------

# จุดเด่นของโปรเจกต์

-   ผู้ใช้เลือกเฉพาะเกมที่ต้องการติดตาม
-   Dashboard เรียบง่าย ไม่รก
-   เหมาะสำหรับการเก็บ Achievement 100%
-   Sync ข้อมูลล่าสุดจาก Steam ได้ตลอด

------------------------------------------------------------------------

# Development Priority

1.  Login Steam
2.  Add / Remove Game
3.  Dashboard
4.  Game Detail + Achievement List
5.  Search / Filter
6.  Manual Sync
7.  Statistics
8.  Timeline
9.  Achievement Notification
10. Share Achievement Card
