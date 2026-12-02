# Audit & Perbaikan

Tanggal audit: Desember 2026

Dokumen ini mencatat apa yang ditemukan, apa yang diperbaiki, dan apa yang **belum** dikerjakan. Tujuannya agar status repo tidak lagi bergantung pada klaim README lama.

## Ringkasan

Repo awal tidak bisa dibangun sebagai monorepo: workspace tidak konsisten, paket API menunjuk modul yang tidak ada, schema Prisma invalid, dan banyak artefak dependency/build ikut ter-commit. Web demo juga menampilkan fitur yang tidak berfungsi (Socket.IO, QRIS, GPS, PWA) seolah sudah ada.

Setelah perbaikan dan integrasi lanjutan:

- Monorepo memiliki web Next.js, API NestJS, Prisma/PostgreSQL, unit test, CI, dan konfigurasi Docker.
- Alur utama QR → POS/pembayaran → KDS → laporan memakai API/PostgreSQL.
- CRUD katalog/outlet dan operasi shift tersedia melalui API terautentikasi.
- POS memakai ulang idempotency key saat pembayaran dengan keranjang yang sama dicoba kembali; POS/KDS/Admin mengikuti outlet akun staf atau outlet yang dipilih admin.
- Status koneksi di navigasi dicek dari endpoint health; label umum tidak lagi menyatakan semua data tersimpan lokal.
- Schema Prisma valid dan dapat di-seed.
- Reservasi/DP, delivery/kurir, dan posting jurnal tetap dinyatakan sebagai prototipe/belum tersambung.
- Rubrik C1–C7 sudah dipetakan; soal UTS yang merinci fitur wajib masih diperlukan untuk finalisasi C1. Lihat [TRACEABILITY.md](TRACEABILITY.md).

## Status tahapan pengerjaan

| Tahap | Status | Bukti / batas |
| --- | --- | --- |
| 1. Audit repository | Selesai | README, dokumentasi, workspace, aplikasi, Prisma, Docker, dan workflow CI ditinjau. Temuan awal dan perbaikannya dicatat di dokumen ini. |
| 2. Audit fitur | Selesai dengan batas | Halaman, menu, alur, CRUD, dan sumber datanya diinventarisasi. Fitur lokal dan gap terhadap soal UTS dipisah di [TRACEABILITY.md](TRACEABILITY.md). |
| 3. Perbaikan fungsional | Implementasi selesai; verifikasi DB tertunda | Frontend merespons HTTP 200 dan API mengembalikan health 503 `database=down` saat PostgreSQL tidak tersedia. Integration test mencoba login tetapi gagal karena koneksi DB tidak tersedia. |
| 4. Perbaikan UI/UX | Implementasi selesai; pemeriksaan visual tertunda | State UI, label prototipe, identitas visual, dan breakpoint responsif tersedia. Browser tidak tersedia untuk smoke test visual desktop/tablet/mobile. |
| 5. Kualitas kode | Gate lokal lulus | Lint, typecheck, unit test, pemeriksaan environment, dan `git diff --check` dijalankan. Penghapusan artefak terlacak yang sudah staged tidak diubah saat audit ini. |
| 6. Dokumentasi dan deployment | Dokumentasi diperbarui; deployment belum diverifikasi | README, contoh env, Dockerfile, Compose, dan CI ditinjau. Docker tidak tersedia; screenshot dan URL deployment aktif belum ada. |
| 7. Testing | Gate lokal lulus; integration/Docker tertunda | Lint, typecheck, unit test, build monorepo, dan `prisma validate` lulus. HTTP smoke frontend lulus; API health dengan DB mati mengembalikan 503 sesuai rancangan. Integration test gagal di setup karena DB tidak dapat dijangkau; pemeriksaan Docker tidak dapat dijalankan. |

## Temuan utama

### 1. Build monorepo rusak

- Root `package.json` dan `pnpm-workspace.yaml` tidak sinkron dengan lokasi aplikasi.
- Next.js berada di root, bukan di workspace `apps/web`.
- `apps/api` mengimpor modul yang tidak ada (`src/modules/*` hanya sebagian, beberapa import gagal).
- `apps/api/src/main.ts` memanggil `ConfigService.get` secara statis.
- Package `@esteh/config`, `@esteh/domain`, dan `@esteh/money` tidak memiliki script `typecheck`.

**Perbaikan**

- Web dipindahkan ke `apps/web`; root menjadi orkestrator workspace.
- API ditulis ulang dengan modul yang benar-benar ada.
- Script `typecheck` ditambahkan ke seluruh package.
- Build API menjalankan `prisma generate` lebih dulu.

### 2. Schema Prisma invalid

- Tipe `BigDecimal` tidak ada (seharusnya `Decimal`).
- 22 relasi model tidak memiliki field relasi balik.
- Seed lama berada di lokasi yang salah dan tidak sesuai schema.

**Perbaikan**

- Schema diperbaiki dan `prisma validate` lolos.
- Seed baru di `packages/db/prisma/seed.ts`: tenant, outlet, area, meja, kategori, produk/varian, user, kebijakan DP, zona antar, dan COA.
- Seed memakai `upsert` agar aman dijalankan berulang.

### 3. Artefak dependency/build ter-commit

- `node_modules`, `.next`, file `.js`/`.d.ts` hasil kompilasi, log, dan `tsbuildinfo` ikut git (sekitar 12.904 file).

**Perbaikan**

- Artefak dihapus dari index git dan `.gitignore` diperluas.
- Build output tetap bisa dibuat ulang dari source.

### 4. Web demo menampilkan fitur palsu

Temuan:

- Klaim PWA/offline-first, service worker, IndexedDB/Dexie, Socket.IO real-time, QRIS, ESC/POS, GPS kurir, dan WhatsApp.
- Halaman POS/KDS/admin memakai data mock statis, bukan pesanan yang dibuat pengguna.
- Login admin memakai hash lemah/plain text dan tidak kedaluwarsa.

**Perbaikan**

- Data layer browser yang masih dipakai untuk prototipe lokal dan perhitungan tampilan:
  - `lib/orders.ts` — pesanan, total, status, pembayaran, pembatalan.
  - `lib/cart.ts` — keranjang per meja.
  - `lib/shift.ts` — shift, kas masuk/keluar, hitung kas.
  - `lib/reservations.ts` — kebijakan DP dan siklus reservasi.
  - `lib/reports.ts` — ringkasan penjualan dan jurnal berpasangan.
  - `lib/auth.ts` — alur autentikasi demo lama; alur staf utama sekarang memakai JWT API.
- Halaman QR, POS, KDS, login, serta data katalog/laporan/shift admin memakai API untuk alur utama.
- Reservasi/DP, delivery/kurir, dan perhitungan jurnal belum tersambung ke API.
- Label simulasi ditambahkan pada QRIS, DP, tarif antar, dan pembayaran.
- Klaim Socket.IO/PWA/IndexedDB dihapus dari UI dan dokumentasi.

### 5. API tidak sesuai dokumentasi

**Perbaikan**

- `GET /api/health` melaporkan status database.
- Auth: bcrypt + JWT, `GET /api/auth/me`.
- Katalog: outlet, menu per outlet, produk.
- CRUD produk/outlet dengan pemeriksaan role; endpoint admin katalog dapat melihat produk nonaktif.
- Pesanan: create (publik/QR), list (auth), detail lengkap (auth), status publik tanpa PII, ubah status, bayar.
- POS terautentikasi dan shift: buka, mutasi kas, penutupan, rekonsiliasi.
- Idempotency key untuk create pesanan.
- Transisi status divalidasi; pembayaran dan event outbox ditulis dalam transaksi.
- Pembayaran memakai conditional update agar dua request bersamaan tidak bisa melunasi pesanan dua kali.
- Laporan penjualan: omzet, pajak, ongkir, per kanal, per produk, per hari.
- Sync: status event dan acknowledge; belum ada worker.

### 6. Keamanan

**Diperbaiki**

- API memakai bcrypt + JWT 8 jam; tenant filter pada query pesanan/laporan.
- Login dan endpoint publik (katalog + QR order) menerima `tenantSlug`; lookup ambigu lintas tenant ditolak.
- `ValidationPipe` dengan whitelist + forbid unknown fields.
- CORS dibatasi lewat `CORS_ORIGIN`.
- Header keamanan Next.js (`nosniff`, `DENY`, referrer policy, permissions policy).
- Password demo tidak lagi plain text.
- `GET /api/orders/:id` memerlukan Bearer token; tracking publik memakai `GET /api/orders/:id/status` yang tidak mengembalikan nama/telepon/alamat.

**Belum diperbaiki**

- Web menyimpan token sesi di `localStorage`; ini perlu diganti dengan cookie aman sebelum produksi.
- Belum ada refresh token, rate limiting, lockout, atau audit trail otomatis.
- RLS PostgreSQL belum aktif.
- PII belum dienkripsi.

### 7. Testing & CI

**Diperbaiki**

- Unit test web: total pesanan, nomor pesanan, state machine, ringkasan penjualan, jurnal, rekonsiliasi kas shift, kuotasi DP, harga, SHA-256.
- Unit test API: kalkulasi total dan format nomor pesanan.
- Unit test domain: state machine pesanan/reservasi.
- Integration test API mencakup health, auth, CRUD katalog/outlet, order QR/POS, shift, pembayaran, transisi dapur, laporan, dan outbox.
- CI: quality (install → lint → typecheck → test → build), API integration dengan service PostgreSQL, dan build image Docker.

**Belum ada**

- E2E browser (Playwright).
- Load test.
- E2E browser penuh untuk alur web ↔ API.

## Verifikasi

Gate terbaru setelah integrasi web/API:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Lint, typecheck, unit test (43 test), build, dan `prisma validate` lulus. Validasi schema memakai URL PostgreSQL placeholder dan tidak membuat koneksi database. HTTP smoke frontend `/` mengembalikan 200; API health melalui proxy web mengembalikan 503 dengan `database=down`, yang mengonfirmasi API/proxy hidup tetapi bukan koneksi database. Percobaan integration test terbaru gagal pada hook login (`500`) karena Prisma tidak dapat menjangkau `localhost:5432`; sembilan test tidak mencapai assertions bisnis. Docker juga tidak terpasang di environment ini.

Verifikasi PostgreSQL 17 pernah dijalankan pada baseline sebelumnya. Untuk
mengulanginya, atur `DATABASE_URL`, `JWT_SECRET`, dan `SEED_PASSWORD` dengan
nilai lokal di environment; jangan simpan credential tersebut di repository:

```bash
pnpm --filter @esteh/db db:deploy
pnpm --filter @esteh/db db:seed
pnpm --filter @esteh/api test:integration
```

Integration test juga dikonfigurasi di CI dengan service `postgres:16-alpine`; test baru untuk CRUD/outlet/POS-shift tetap perlu dijalankan terhadap PostgreSQL.

## Risiko yang tersisa

1. Reservasi/DP dan delivery/kurir masih lokal; jangan anggap data di halaman tersebut tersimpan di server.
2. Jurnal akuntansi hanya dihitung untuk tampilan dan belum diposting ke database.
3. Pembayaran QRIS/VA tidak diverifikasi gateway; endpoint pembayaran staf hanya mencatat pembayaran yang dikonfirmasi petugas.
4. Tidak ada stok/BOM; menonaktifkan produk tidak mengubah stok fisik.
5. KDS mengambil data berkala; belum ada WebSocket atau worker outbox.
6. Web menyimpan bearer token di `localStorage`; RLS, rate limiting, refresh/revocation, dan audit trail belum tersedia.
7. Belum ada E2E browser dan deployment target belum diverifikasi.
8. Fitur wajib khusus soal UTS belum dapat diverifikasi tanpa soal lengkap; pemetaan rubrik C1–C7 tersedia.

## Rekomendasi berikutnya

1. Jalankan integration test PostgreSQL terbaru dan smoke test browser QR → POS → KDS → laporan.
2. Cocokkan daftar fitur wajib dari soal UTS ke pemetaan C1–C7 di [TRACEABILITY.md](TRACEABILITY.md).
3. Implementasikan modul reservasi/DP dan delivery di API jika memang diwajibkan.
4. Tambahkan E2E browser untuk alur kritis.
5. Pindahkan token ke cookie aman, aktifkan RLS/audit trail, dan lakukan hardening produksi.
6. Integrasikan payment gateway resmi dengan webhook dan rekonsiliasi bila diperlukan.
