# Intelligent Container Tracking & Delay Prediction System (ICTDPS)

**Academic Maersk prototype** — web-based logistics information system with machine
learning, built from the PRD (`PRD_Final_Intelligent_Container_Tracking_Maersk.pdf`).

This is a **non-commercial academic study case**. It is not Maersk's real system, is not
connected to Maersk/GPS/AIS, and all data is **simulated** (marked `DEMO/SIMULATED`).

---

## Features (PRD §4)

| Feature | Status |
| --- | --- |
| Container Tracking (FR-02) | ✅ |
| ETA Monitoring — original vs current ETA + deviation (FR-03) | ✅ |
| Delay Prediction — classifier + regressor (FR-04) | ✅ |
| Delay Notification (FR-05) | ✅ |
| Shipment Dashboard (FR-06) | ✅ |
| Shipment History / audit (FR-07) | ✅ |
| Shipment Data Management (FR-08, base) | ✅ |
| Route / Schedule Update (FR-09) | ✅ |
| Customer Shipment Access — RBAC isolation (FR-10) | ✅ |
| Filter & search (FR-11) | ✅ |
| Model Evaluation (FR-12) | ✅ |

Roles: **Admin** (operations console) and **Customer** (own shipments only).

---

## Tech stack (PRD §12)

- **Frontend / Backend** — Next.js 14, React, TypeScript, Tailwind CSS
- **Database** — SQLite via Prisma (`prisma/schema.prisma`)
- **AI Service** — Python, FastAPI, scikit-learn (Random Forest classifier + regressor)
- **Visualization** — Recharts (dashboard), React Leaflet (route map)

---

## Architecture (PRD §12.1)

```
Browser  ──►  Next.js (App Router + API routes)  ──►  PostgreSQL/SQLite (Prisma)
                      │
                      └─────►  FastAPI AI service  (/predict)
                               scikit-learn models (ai/models/*.joblib)
```

- Predictions are triggered on route/schedule change and on-demand ("Run Prediction").
- If the AI service is **down** (NFR *Reliability*), the app falls back to last valid
  prediction + a clearly-marked local heuristic; it never fabricates model numbers.

---

## Prerequisites

- **Node.js** 18+ and npm
- **Python** 3.9+ (for the AI service)

---

## Quick start

### 1) Install dependencies

```bash
npm install
npx prisma db push
node prisma/seed.cjs
```

> `node scripts/setup-all.mjs` does the last two steps for you.

### 2) Build & train the AI model

```bash
pip install -r ai/requirements.txt
python ai/train.py            # trains ai/models/{classifier,regressor}.joblib
python data/generate_dataset.py   # (optional) regenerate data/dataset.csv
```

### 3) Run the AI service

```bash
python ai/api.py              # or: cd ai && uvicorn api:app --port 8001
# health check:  curl http://localhost:8001/health
```

### 4) Run the web app

```bash
npm run dev
# open http://localhost:3000
# production: npm run build && npm run start
```

---

## Demo accounts (seeded)

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@maersk-demo.id` | `admin123` |
| Customer | `customer1@maersk-demo.id` (…4) | `customer123` |

---

## Environment variables (`.env`)

```
DATABASE_URL="file:./dev.db"
AI_SERVICE_URL="http://localhost:8001"
AI_MODEL_VERSION="rf_cape_v1"
JWT_SECRET="change-me"
```

---

## AI / ML details (PRD §8)

- **Target label** — delayed if `delay_days > DELAY_THRESHOLD_DAYS (1.0)` vs reference ETA.
- **Classifiers** — RandomForestClassifier → `delay_probability`, `risk_level`.
- **Regressor** — RandomForestRegressor → `predicted_delay_days`.
- **Risk thresholds** (PRD §8.6, prototype): Low < 0.30, Medium 0.30–0.69, High ≥ 0.70.
- **No data leakage** — features are those known *at prediction time*; the actual arrival
  is never an input feature.
- **Temporal split** for evaluation (train on earlier, test on later by departure date).
- Metrics (precision/recall/F1/AUC/MAE/RMSE) are printed by `ai/train.py` vs a baseline.

All predictions are labelled as **estimates** and the contribution factors are shown
(PRD §8.7) as *indicators, not proof of causation*.

---

## Data model (PRD §11)

`users, customers, containers, vessels, ports, routes, shipments, shipment_events,
predictions, notifications, shipment_history`

See `prisma/schema.prisma` for the full model.

---

## UI/UX (PRD §10)

- Navy `#0B1F3A`, Primary Blue `#2563EB`, background `#F5F7FA`.
- Status colors: green On Time, amber At Risk, red Delayed, blue In Transit.
- Responsive; operations console prioritised on desktop.

---

## Testing / Definition of Done (PRD §15)

- Login/logout for both roles; cross-role access checks (customer cannot open another
  customer's shipment — enforced server-side).
- Search by container/booking, timeline, waypoint map.
- ETA deviation calculation and status rules.
- Route/schedule update triggers recompute + history + notification.
- All prediction data is stored, not overwritten (each prediction a new row).

---

## Catatan & disclaimers

- Semua shipment, ports, events dan predictions adalah **simulated** untuk keperluan akademik.
- Metrik pada data simulasi **tidak** membuktikan akurasi operasional di dunia nyata.
- Proyek ini tidak memiliki afiliasi resmi dengan A.P. Moller–Maersk.

Lihat PRD untuk kebutuhan produk lengkap, roadmap dan kriteria penerimaan.

---

## Deploy ke Railway (termasuk fitur AI)

> Aplikasi dirancang berjalan pada satu container yang menjalankan **Next.js (web)** dan **Python FastAPI (AI)** secara bersamaan, dengan database **PostgreSQL** persisten.

### 1. Persiapkan database PostgreSQL
- Di Railway, buat **PostgreSQL** (Database → New → PostgreSQL / plugin).
- Salin **`DATABASE_URL`** dari koneksi Postgres itu. Formatnya seperti:
  `postgresql://user:password@host:5432/dbname`
- Biarkan Railway yang menyediakan variabel `DATABASE_URL` ke service (otomatis bila Postgres di-connect ke service app).

### 2. Deploy service app
- Hubungkan **repo GitHub** Anda ke Railway → buat service (New Service → dari repo).
- Pastikan `railway.json` (builder `DOCKERFILE`) terdeteksi — Railway akan membangun lewat `Dockerfile`.

### 3. Set environment variables di service app
| Variabel | Nilai |
|---|---|
| `DATABASE_URL` | URL PostgreSQL (dari step 1) |
| `JWT_SECRET` | string acak panjang |
| `AI_SERVICE_URL` | `http://127.0.0.1:8001` (default, AI di container yang sama) |
| `AI_MODEL_VERSION` | `rf_cape_v1` (default) |

### 4. Start otomatis (sudah diatur `scripts/start.sh`)
Saat container start, script akan otomatis:
1. `prisma generate`
2. `prisma db push` (buat skema tabel)
3. seed data demo (idempotent — hanya jika database kosong)
4. start AI service (FastAPI) di `127.0.0.1:8001`
5. start Next.js di `$PORT`

### 5. Akses
- Buka URL yang diberikan Railway.
- Login:
  - Admin → `admin@maersk-demo.id` / `admin123`
  - Customer → `customer1@maersk-demo.id` / `customer123`

### Catatan penting
- **Akun login otomatis dibuat** oleh seed → meski database kosong pun login berhasil.
- **Fitur AI Delay Prediction** berjalan nyata karena AI service ikut di-deploy di container yang sama (bukan fallback).
- Jika selama build ada peringatan soal `DATABASE_URL` placeholder, itu normal — Railway menggantinya dengan nilai asli saat runtime.