# Esteh Platform

Monorepo aplikasi kedai es teh. Alur utama QR → POS/pembayaran → KDS → laporan serta katalog, outlet, dan shift memakai API NestJS + PostgreSQL.

Reservasi/DP, delivery/kurir, dan jurnal akuntansi yang tampil di web masih berupa prototipe lokal. Bagian itu belum tersambung ke API/database dan tidak boleh dipakai sebagai transaksi resmi.

## Status integrasi

| Area | Status |
| --- | --- |
| Katalog QR dan status pesanan publik | Membaca katalog dan membuat pesanan QR unpaid melalui API; tracking publik tidak menampilkan PII |
| POS dan shift | Login JWT; katalog, pesanan, pembayaran, mutasi kas, dan rekonsiliasi shift melalui API/PostgreSQL; outlet mengikuti penugasan akun staf |
| KDS | Membaca pesanan outlet akun staf dan memperbarui status sesuai transisi yang diizinkan |
| Admin: katalog dan outlet | CRUD tersimpan di PostgreSQL; admin dapat memilih outlet aktif, perubahan produk dipakai katalog QR/POS |
| Admin: laporan | Ringkasan transaksi lunas dibaca dari endpoint laporan API |
| Jurnal | Kalkulasi browser dari pesanan/shift API dan reservasi DP lokal; belum diposting ke tabel akuntansi |
| Reservasi dan kebijakan DP | Prototipe `localStorage`; pembayaran DP dan endpoint server belum tersedia |
| Delivery, kurir, GPS | Prototipe lokal; order delivery server dan lokasi GPS belum tersedia |
| QRIS/gateway, refund, WhatsApp, struk ESC/POS | Belum terhubung ke penyedia nyata |
| Sinkronisasi latar belakang dan real-time | Belum ada worker/WebSocket; POS, KDS, dan Admin melakukan polling |
| Multi-tenant/RLS produksi | API membatasi banyak query berdasarkan tenant, tetapi PostgreSQL RLS dan hardening produksi belum diaktifkan |

## Struktur

```
apps/
  web/            Next.js 16 (App Router, Tailwind 4, Vitest)
  api/            NestJS 11 (Prisma, JWT, class-validator, Vitest)
packages/
  db/             schema.prisma + seed
  domain/         state machine pesanan/reservasi (pure)
  money/          utilitas uang berbasis bigint
  config/         helper konfigurasi
infra/            konfigurasi nginx
docs/             audit, ADR, checklist produksi
```

## Prasyarat

- Node.js 22+
- pnpm 10 (repo memakai `packageManager: pnpm@10.34.9`)
- Docker (opsional, untuk PostgreSQL)

Jika pnpm belum terpasang:

```bash
corepack enable
# atau jalankan semua perintah dengan: npx --yes pnpm@10 ...
```

## Menjalankan aplikasi

```bash
pnpm install
```

1. Salin environment:

   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env.local
   ```

   Di PowerShell:

    ```powershell
    Copy-Item .env.example .env
    Copy-Item apps/web/.env.example apps/web/.env.local
    ```

   Sebelum melanjutkan, isi `DATABASE_URL`, `POSTGRES_PASSWORD`, `JWT_SECRET`,
   dan `SEED_PASSWORD` di `.env` dengan nilai lokal milik Anda. Password
   PostgreSQL pada `DATABASE_URL` harus sama dengan `POSTGRES_PASSWORD`;
   URL-encode karakter khusus. Buat secret acak, misalnya dengan
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

2. Jalankan PostgreSQL:

   ```bash
   docker compose up -d db
   ```

3. Terapkan migrasi dan seed:

   ```bash
   pnpm db:generate
   pnpm db:deploy
   pnpm db:seed
   ```

   Gunakan `pnpm db:push` hanya untuk eksperimen schema lokal; alur CI dan
   produksi memakai migrasi (`db:deploy`).

4. Jalankan API dan web di dua terminal:

    ```bash
    pnpm dev:api
    pnpm dev:web
    ```

    Web tersedia di <http://localhost:3000>, API di <http://localhost:4000/api>. Next.js meneruskan request `/api` ke API lokal.

     File `.env` root dipakai API, migration, seed, dan nilai build Compose. `apps/web/.env.local` dipakai Next.js saat
     development. Nilai `NEXT_PUBLIC_*` masuk ke bundle browser, jadi jangan isi dengan secret. Seed memakai tenant
     `esteh` dan outlet `KRW01`.

     Untuk preview UI lokal tanpa database, set `NEXT_PUBLIC_LOCAL_DEMO_LOGIN=true` di
     `apps/web/.env.local`, lalu restart Next.js. Halaman login akan menampilkan tombol
     demo Owner/Admin/Kasir/Barista. Ini hanya sesi UI tanpa JWT; data API tidak dimuat
     dan request perubahan ke server diblokir. Jangan aktifkan untuk deployment atau build publik.

5. Login memakai akun seed di bawah, lalu coba alur:

   1. Buka **Menu QR** (`/m/KRW01/M03`) dan buat pesanan.
   2. Login sebagai `kasir`, buka **POS**, mulai shift, lalu catat pembayaran.
   3. Proses pesanan di **KDS** setelah login dengan akun staf yang sesuai.
   4. Buka **Admin** sebagai `owner` untuk laporan API, katalog, outlet, dan shift.

6. Cek health:

   ```bash
   curl http://localhost:4000/api/health
   ```

   Respons `200` dengan `database: "up"` berarti koneksi DB aktif. Respons
   `503` dengan `database: "down"` berarti API berjalan tetapi PostgreSQL belum
   dapat dijangkau.

7. (Opsional) Jalankan integration test terhadap PostgreSQL yang sudah dimigrasi dan di-seed:

   ```bash
    pnpm --filter @esteh/api test:integration
    ```

## Screenshot

Screenshot aplikasi belum disertakan. Tambahkan capture halaman utama, POS/KDS, dan Admin setelah menjalankan stack
API + PostgreSQL; pastikan tidak ada data pelanggan, token, atau credential yang ikut terlihat.

### Akun seed

Semua akun memakai nilai lokal `SEED_PASSWORD`. Proses seed akan berhenti jika
environment tersebut tidak diisi. Jangan membagikan password atau memakai nilai
lokal untuk deployment publik.

| Username | Role |
| --- | --- |
| `owner` | OWNER |
| `admin` | ADMIN |
| `kasir` | CASHIER |
| `barista` | BARISTA |

Contoh login:

```bash
# Ganti <SEED_PASSWORD-lokal> dengan nilai SEED_PASSWORD yang Anda pilih.
curl -X POST http://localhost:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"owner","password":"<SEED_PASSWORD-lokal>","tenantSlug":"esteh"}'
```

`tenantSlug` opsional untuk instalasi satu tenant. Jika username yang sama ada
di lebih dari satu tenant, login tanpa `tenantSlug` ditolak agar API tidak
menebak tenant. Gunakan `Authorization: Bearer <accessToken>` untuk endpoint
yang dilindungi.

## Endpoint API yang tersedia

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/health` | publik |
| POST | `/api/auth/login` | publik |
| GET | `/api/auth/me` | Bearer |
| GET | `/api/catalog/outlets` | publik |
| GET | `/api/catalog/outlets/:code/menu` | publik |
| GET | `/api/catalog/products?outletCode=KRW01` | publik |
| GET | `/api/catalog/manage/products?outletCode=KRW01` | OWNER/ADMIN/SUPERVISOR |
| POST/PATCH/DELETE | `/api/catalog/products` dan `/api/catalog/products/:id` | OWNER/ADMIN/SUPERVISOR |
| POST/PATCH/DELETE | `/api/catalog/outlets` dan `/api/catalog/outlets/:code` | OWNER/ADMIN |
| POST | `/api/orders` | publik (QR) |
| POST | `/api/orders/staff` | Bearer + role (POS) |
| GET | `/api/orders` | Bearer |
| GET | `/api/orders/:id` | Bearer (detail lengkap) |
| GET | `/api/orders/:id/status` | publik (status tanpa data pribadi) |
| PATCH | `/api/orders/:id/status` | Bearer + role |
| POST | `/api/orders/:id/pay` | Bearer + role |
| GET/POST | `/api/shifts`, `/api/shifts/current` | Bearer + role |
| POST | `/api/shifts/:id/movements`, `/api/shifts/:id/close` | Bearer + role |
| GET | `/api/reports/sales` | Bearer + role |
| GET | `/api/sync/status` | Bearer + role |
| POST | `/api/sync/events/ack` | Bearer + role |

Catatan:

- `POST /api/orders` menerima `idempotencyKey` di body atau header `Idempotency-Key`; pengiriman ulang dengan key yang sama mengembalikan pesanan yang sudah ada.
- Endpoint katalog dan pembuatan pesanan menerima `tenantSlug` opsional. Jika kode outlet yang sama ada di lebih dari satu tenant, request tanpa `tenantSlug` ditolak.
- `POST /api/orders` hanya untuk kanal QR dan selalu membuat pesanan `WAITING_PAYMENT` yang belum dibayar. Pembayaran dicatat lewat endpoint staf terautentikasi. Belum ada gateway untuk memverifikasi pembayaran QRIS/VA secara nyata.
- Status pembayaran disimpan di tabel `payments`. `GET /api/orders/:id/status` hanya mengembalikan nomor, status, dan waktu; detail pelanggan memerlukan Bearer token.
- `sync` hanya menulis/membaca tabel `domain_events`. Belum ada worker yang memproses event secara otomatis.
- Modul shift telah tersedia; modul reservasi/DP dan delivery belum tersedia di API.
- Katalog admin memakai endpoint khusus agar produk nonaktif tetap dapat dilihat dan diaktifkan kembali.

## Perintah

```bash
pnpm dev            # alias untuk web; perlu API dan PostgreSQL berjalan terpisah
pnpm dev:web        # web
pnpm dev:api        # API (watch)
pnpm build          # build semua workspace
pnpm lint           # lint semua workspace yang punya script
pnpm typecheck      # typecheck semua workspace yang punya script
pnpm test           # unit test semua workspace
pnpm db:generate    # Prisma client
pnpm db:migrate     # buat/terapkan migrasi (development)
pnpm db:deploy      # terapkan migrasi yang sudah ada (CI/produksi)
pnpm db:push        # sinkronkan schema tanpa migrasi (eksperimen lokal)
pnpm db:seed        # seed data demo
```

`db:*` memuat variabel dari `.env` di root. Build API juga menjalankan `prisma generate`.
Integration test API membutuhkan PostgreSQL yang sudah dimigrasi dan di-seed:

```bash
pnpm --filter @esteh/api test:integration
```

Untuk stack produksi-like, `docker compose -f docker-compose.prod.yml up --build`
menjalankan service `migrate` sebelum API. Seed demo bersifat opsional dan hanya
aktif lewat profile `tools`:

```bash
docker compose -f docker-compose.prod.yml --profile tools run --rm seed
```

Build web Compose memakai `API_PROXY_TARGET=http://api:4000/api` untuk jaringan
internal Docker. Untuk deployment lain, ubah build arg tersebut sesuai alamat
API yang dapat dijangkau container web.

Dockerfile dan Compose disiapkan untuk deployment, tetapi image/stack belum dapat diverifikasi di environment ini
karena Docker tidak tersedia. Belum ada URL deployment aktif yang dapat dicantumkan.

## Batasan dan verifikasi

- Token web disimpan di `localStorage`; untuk produksi pertimbangkan cookie aman `HttpOnly`, rate limiting, refresh/revocation, dan audit trail.
- API memakai bcrypt + JWT 8 jam. `JWT_SECRET` wajib diganti di produksi.
- Jangan memakai data pelanggan nyata untuk pengujian.
- Rubrik C1–C7 sudah dipetakan, tetapi soal UTS yang merinci fitur wajib belum tersedia. Lihat [matriks traceability](docs/TRACEABILITY.md).
- Lihat [SECURITY.md](SECURITY.md) dan [docs/AUDIT.md](docs/AUDIT.md).

## Dokumentasi

- [docs/AUDIT.md](docs/AUDIT.md) — temuan audit, perbaikan, dan batasan yang tersisa
- [docs/TRACEABILITY.md](docs/TRACEABILITY.md) — pemetaan bukti implementasi ke C1–C7 dan gap verifikasi
- [docs/production-readiness.md](docs/production-readiness.md) — checklist menuju produksi
- [docs/adr](docs/adr) — keputusan arsitektur
- [CONTRIBUTING.md](CONTRIBUTING.md) — alur kontribusi
- [SECURITY.md](SECURITY.md) — pelaporan dan kontrol keamanan

## Lisensi

Belum ditentukan. Tambahkan lisensi sebelum distribusi publik.
