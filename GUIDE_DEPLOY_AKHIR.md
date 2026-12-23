# PANDUAN DEPLOY WEBSITE — Langkah Demi Langkah (Mudah)

Panduan ini memandu Anda **dari awal sampai website selesai & bisa login**,
memakai:
- **Hosting:** Railway
- **Database:** Neon (PostgreSQL serverless, gratis)
- **Aplikasi:** Next.js + AI (sudah ada di repo GitHub Anda)

Ikuti **satu langkah per satu**. Jangan lompat-lompat. Di tiap langkah saya
beri tahu **kenapa**, supaya Anda paham, bukan hanya klik.

---

## BAGIAN 0 — Yang Anda butuhkan

Pastikan Anda sudah punya:
- [ ] Akun **GitHub** (repo `Maersk-kontardomarulituaaritonang`)
- [ ] Akun **Railway** (dengan repo sudah pernah connect — kode sudah ada di `main`)
- [ ] Akun **Neon** (buat di https://neon.tech — gratis)

> Kalau sudah punya semua, lanjut ke Bagian 1.

---

## BAGIAN 1 — Buat DATABASE di Neum (PostgreSQL gratis)

1. Buka https://neon.tech → **Sign up** / **Log in**.
2. Klik **"Create a project"** (atau "New Project").
   - **Name:** `maersk` (bebas)
   - **Region:** pilih yang dekat (mis. Singapore / apapun)
   - **Plan:** Free
3. Klik **"Create"**.
4. Neon menampilkan **Connection String**:
   ```
   postgresql://user:password@ep-xxx.region.aws.neon.tech/neondb?sslmode=require
   ```
5. Klik **Copy** pada connection string tersebut.
6. **Simpan di notepad sementara** — kita pakai nanti.
   > JANGAN share string ini ke siapapun / ke repo. Password-nya rahasia.

✅ **Bagian 1 selesai.** Sekarang Anda punya database Postgres di cloud (Neon).

---

## BAGIAN 2 — Siapkan VARIABEL di Railway

Sekarang kita beri tahu aplikasi di Railway: "database kamu yang ini".

1. Buka https://railway.app → masuk ke **project** Anda.
2. Klik pada **service APLIKASI** (yang bernama `Maersk-...` — yang berisi kode website),
   **bukan** service PostgreSQL lama (kalau ada).
3. Klik tab **"Variables"**.
4. Klik tombol **"+ New Variable"** (atau "Add Variable").
5. Tambahkan TIGA variabel ini satu per satu:

   **Variabel 1 — DATABASE_URL**
   - **Name:** `DATABASE_URL`
   - **Value:** tempel **connection string Neon** dari Bagian 1.
     (persis, termasuk `?sslmode=require`)

   **Variabel 2 — DIRECT_URL**
   - **Name:** `DIRECT_URL`
   - **Value:** tempel **connection string Neon yang SAMA** lagi.
     (Jadi `DATABASE_URL` dan `DIRECT_URL` isinya sama persis. Ini penting untuk Prisma + Neon.)

   **Variabel 3 — JWT_SECRET**
   - **Name:** `JWT_SECRET`
   - **Value:** `maersk-demo-secret-2026-panjang-sekali-rahasia`

6. Setelah ketiganya masuk, pastikan terlihat di daftar Variables.

✅ **Bagian 2 selesai.** Aplikasi kini tahu URL database-nya.

---

## BAGIAN 3 — Deploy / Redeploy (bangun ulang website)

1. Di service APLIKASI, buka tab **"Deployments"**.
2. Klik **"Redeploy"** (atau tunggu auto-deploy karena repo terhubung).
   - Kalau tidak ada tombol, buka commit baru di GitHub (mis. edit file lalu commit) untuk memicu.
3. **TUNGGU sampai selesai.** Ciri deploy berhasil:
   - Warna berubah jadi **hijau / ✓**
   - Tulisannya **"Active"** / **"Healthy"** (bukan "Failed" / "CrashLoop")
   - Build memakan waktu beberapa menit (menginstal Node + Python) — ini normal, jangan panik.

✅ **Bagian 3 selesai.** Website sedang dibangun ulang.

---

## BAGIAN 4 — Dapatkan URL / Domain

1. Di service APLIKASI, buka tab **"Settings"**.
2. Gulir ke bagian **"Networking"**.
3. Klik **"Generate Domain"** jika belum ada.
4. Salin domain-nya (contoh: `https://maersk-production-xxxx.up.railway.app`).

---

## BAGIAN 5 — Buka & Cek Website

1. Buka domain dari Bagian 4 di browser.
2. Jika muncul **halaman Login** = bagus, website sudah hidup.
3. Sekarang pastikan database terhubung — buka alamat ini (ganti domain):
   ```
   https://<domain-Anda>/api/debug/db
   ```
   - Akan muncul JSON. Yang kita cari:
     - `"dbStatus": "ok"` →
     - `"userCount": 5` → database berisi akun demo ✅
   - Tempel isi JSON ini ke saya (saya bisa bantu cek). Tapi karena halaman ini menyensor password, aman.

---

## BAGIAN 6 — Login

1. Buka halaman Login website.
2. Masukkan:
   - **Email:** `admin@maersk-demo.id`
   - **Password:** `admin123`
3. Klik **Sign in**.
4. Seharusnya masuk ke **Dashboard Admin**.

- Jika berhasil → **SELESAI! 🎉**
- Jika muncul **"Invalid credentials"** → berarti DB tersambung tapi data belum ada (kita seed ulang).
- Jika muncul **"login failed"** → ada error koneksi (tempel hasil `/api/debug/db` ke saya).

---

## BAGIAN 7 — Verifikasi Fitur AI (Delay Prediction)

1. Di Dashboard Admin, klik **"Shipments"**.
2. Klik **"Run Prediction (AI)"**.
3. Jika berhasil, muncul pesan seperti:
   ```
   Predicted N shipments · model rf_cape_v1
   ```
   Artinya AI **benar-benar jalan** (bukan "fallback").
4. Buka **Detail** salah satu shipment → kartu **Delay Prediction** menunjukkan
   persen risiko + level.

✅ **Semua selesai — website + login + AI bekerja!**

---

## TIPS & PENGECUALIAN (baca sekali)

- **Database Neon GRATIS**, tidak perlu bayar.
- Kalau **ganti database** di masa depan, cukup ganti value `DATABASE_URL` dan `DIRECT_URL` di Railway, lalu redeploy. Data lama berhenti, pakai data baru.
- **Jangan bagian `DATABASE_URL` / `DIRECT_URL`** (berisi password) ke repo Github — `.env` di gitignore jadi aman.
- Kalau *build* pernah **gagal**, hampir selalu karena cache lama. Trik pemecah cache: edit `Dockerfile` (tambah spasi/komentar `# rebuild-cache <angkabaru>`), commit, push → railway build baru yang bersih.
- Halaman **`/api/debug/db`** itu alat bantu cek — tidak wajib dihapus, tapi boleh dibiarkan.

---

## JIKA TETAP GAGAL

Langkah paling cepat untuk saya bantu:
1. Tempel hasil `https://<domain>/api/debug/db` (berupa JSON).
2. Atau tempel **pesan error dari tab Deployments / Deploy Logs** di Railway.

Dengan itu saya bisa tunjukkan perbaikan yang PASTI, bukan menebak.