# Panduan Deploy ke Railway (Langkah Demi Langkah)

Dokumen ini memandu Anda untuk men-deploy **Maersk ICTDPS** ke Railway dengan
fitur AI (Delay Prediction) **benar-benar berjalan** dan **login berhasil**.

> Prinsip: aplikasi berjalan dalam **1 container** yang menjalankan **Next.js**
> (web) + **Python FastAPI** (AI) sekaligus, memakai database **PostgreSQL** persisten.

---

## Ringkasan yang perlu Anda siapkan

| Item | Keterangan |
|---|---|
| Repo GitHub | https://github.com/kontardomarulituaaritonang-beep/Maersk-kontardomarulituaaritonang |
| Database | PostgreSQL (dibuat di Railway) |
| File kunci | `railway.json` + `Dockerfile` (sudah tersedia di repo) |

---

## Langkah 1 — Siapkan akun & repo Railway

1. Login ke **https://railway.app** dengan akun GitHub Anda
   (Railway akan meminta izin akses ke akun GitHub Anda).
2. Pastikan repo Anda sudah ter-push di GitHub (sudah dilakukan — branch `main`).

---

## Langkah 2 — Buat database PostgreSQL

1. Di dashboard Railway, klik **"+ New"** → pilih **Database** → **PostgreSQL**.
2. Railway akan membuat service PostgreSQL dan **otomatis menyediakan variabel
   `DATABASE_URL`** (format `postgresql://user:password@host:5432/dbname`).
3. Catat/copy nilai **`DATABASE_URL`** tersebut — Anda butuh untuk langkah berikut.

---

## Langkah 3 — Deploy service aplikasi

1. Klik **"+ New"** → **"Deploy from GitHub repo"**
2. Pilih repo **Maersk-kontardomarulituaaritonang**
3. Railway mendeteksi **`railway.json`** → builder **DOCKERFILE** → akan memakai
   `Dockerfile` secara otomatis. (Jika Railway minta memilih branch, pilih `main`.)
4. Railway mulai membangun container. Build bisa memakan waktu beberapa menit
   (menginstal Node + Python + dependencies).

---

## Langkah 4 — Sambungkan database & set Environment Variables

Di panel service aplikasi Anda (bukan service Postgres):

1. Masuk tab **Variables**.
2. Tambahkan variabel:
   | Variabel | Nilai |
   |---|---|
   | `DATABASE_URL` | tempel nilai dari **PostgreSQL** (langkah 2) |
   | `JWT_SECRET` | string acak panjang (mis. `sebuah-string-rahasia-panjang-yang-susah-ditebak-123`) |
   | `AI_SERVICE_URL` | `http://127.0.0.1:8001` (sudah default; boleh dikosongkan) |
   | `AI_MODEL_VERSION` | `rf_cape_v1` (sudah default; boleh dikosongkan) |

3. **Cara termudah sambungkan DB:** di tab Variables service app, klik
   **"+ New Variable"** → cari / pilih **`DATABASE_URL`** dari **service
   PostgreSQL** → Railway akan mengisinya otomatis (mirip *reference* antar service).

> Sangat penting: `DATABASE_URL` **wajib** diisi, jika tidak `prisma db push`
> akan gagal dan login tidak akan berfungsi.

---

## Langkah 5 — Deploy / redeploy

1. Setelah env & DB ter-set, klik **Deploy** (atau **Redeploy**) di service app.
2. Saat container start, `scripts/start.sh` otomatis:
   1) `prisma generate`
   2) `prisma db push` (buat skema database)
   3) seed data demo (idempotent — hanya jika database kosong)
   4) start AI service (FastAPI) di `127.0.0.1:8001`
   5) start Next.js di `$PORT`
3. Tunggu status service menjadi **Running / Healthy**.

---

## Langkah 6 — Buka aplikasi

1. Buka tab **Settings** → **Networking** → salin **domain** (mis. `https://xxx.up.railway.app`).
2. Klik **"Generate Domain"** dulu bila belum ada domain.
3. Buka URL tersebut.

---

## Kredensial login (sudah di-seed otomatis)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@maersk-demo.id` | `admin123` |
| Customer | `customer1@maersk-demo.id` | `customer123` |

(Ada customer lain: `customer2` … `customer4` dengan password `customer123`)

---

## ✔️ Cara verifikasi semua jalan

1. **Login Admin** → dashboard menampilkan KPI (harus berisi angka, bukan kosong).
2. Buka **Shipments** → klik **"Run Prediction (AI)"** → pesan sukses
   `Predicted N shipments · model rf_cape_v1` (bukan `fallback`).
3. Cek **Detail shipment** → kartu **Delay Prediction** menampilkan persentase/
   level risiko dari model.

> Jika login kosong (tidak ada data), kemungkinan `DATABASE_URL` belum ter-set
> atau seed gagal — periksa **Deploy Logs** service app.

---

## Troubleshooting cepat

| Gejala | Penyebab & solusi |
|---|---|
| Build gagal | Pastikan repo tidak punya file lokal yang menghalangi; cek tab **Deploy Logs** |
| Login "Invalid credentials" / data kosong | `DATABASE_URL` belum diset / salah → set variabel, redeploy |
| Pesan `prisma db push` error | Database Postgres belum dibuat / URL salah |
| Kesalahan port | Railway otomatis set `$PORT`; jangan hardcode `3000` di production |

---

## Opsional — Deploy manual via CLI (Railway CLI)

Jika Anda lebih suka CLI:
```bash
railway login
railway init
railway link
railway variables set DATABASE_URL=... JWT_SECRET=...
railway up
```