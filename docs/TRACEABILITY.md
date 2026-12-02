# Matriks Traceability Penilaian

Rubrik C1–C7 telah diberikan. Rubrik tersebut menentukan sasaran audit, tetapi soal UTS yang merinci fitur wajib aplikasi belum tersedia. Karena itu, status implementasi di bawah dapat dipetakan ke kriteria penilaian, sedangkan kecocokan terhadap fitur wajib spesifik soal UTS tetap belum dapat dipastikan.

| Kriteria | Bobot | Bukti di repository | Status dan gap |
| --- | ---: | --- | --- |
| C1. Kesesuaian dan kelengkapan fitur | 25% | Navigasi halaman utama, QR, POS, KDS, Admin, login, reservasi, delivery, dan courier di `apps/web/app` serta `SiteNav`. CRUD katalog/outlet lewat API; Admin dapat memilih outlet aktif. | **Sebagian.** Alur utama QR → POS → KDS → laporan memakai API. Reservasi/DP dan delivery/kurir tetap lokal. Fitur wajib khusus UTS menunggu soal. |
| C2. Fungsionalitas aplikasi | 25% | Endpoint health/auth/catalog/orders/shifts/reports/sync; validasi DTO, state machine order, idempotency retry POS, outlet staf, loading/error/empty state; unit dan integration test. | **Sebagian.** Lint, typecheck, 43 unit test, build, dan validasi Prisma lulus. HTTP frontend merespons 200; API health melalui proxy merespons 503 `database=down`. Integration test gagal saat setup login karena PostgreSQL tidak dapat dijangkau; alur bisnis/browser belum diverifikasi. |
| C3. Struktur repository dan organisasi kode | 15% | Workspace memisahkan `apps/web`, `apps/api`, serta `packages/config`, `db`, `domain`, dan `money`. Modul Nest terpisah per domain. | **Sesuai secara struktural.** Perubahan lanjutan mempertahankan monorepo; verifikasi khusus file tak terpakai/duplikasi penuh masih perlu bila diwajibkan. |
| C4. Kualitas kode dan praktik dasar | 10% | TypeScript, ESLint, DTO `class-validator`, error API terpusat, env di `.env.example`, `.gitignore` mengecualikan `.env*`; JWT/seed menolak konfigurasi secret/password yang hilang. | **Lulus gate statis.** Token web masih disimpan di `localStorage`; jangan anggap ini hardening produksi. `NEXT_PUBLIC_*` adalah konfigurasi publik, bukan tempat secret. |
| C5. UI/UX dan responsivitas | 10% | Komponen dan halaman memakai Tailwind dengan breakpoint responsif (`sm`, `lg`), warna teal/amber, state loading/error/empty, banner simulasi, serta indikator health API + database. | **Belum diverifikasi penuh.** Build berhasil, tetapi pengujian manual desktop/tablet/mobile dan screenshot belum tersedia. |
| C6. GitHub dan dokumentasi | 10% | `README.md`, `docs/AUDIT.md`, file env contoh, Dockerfile/Compose, GitHub Actions, endpoint API, serta petunjuk lokal tersedia. | **Sebagian.** README sekarang mencatat screenshot belum tersedia. Docker dan deployment target belum dapat diuji; tidak ada URL deployment yang terverifikasi. |
| C7. Kreativitas, orisinalitas, dan deployment | 5% | Identitas Esteh memakai palet teal/amber dan tampilan produk; Docker Compose dan CI image-build disiapkan. | **Sebagian.** Identitas visual dan konfigurasi deployment ada, tetapi image/stack belum dibangun di environment ini dan deployment aktif belum diketahui. |

## Status fitur

| Area | Implementasi nyata | Batas yang harus tetap jelas |
| --- | --- | --- |
| Katalog/menu dan outlet | Baca/tambah/edit/nonaktif produk dan outlet melalui API terautentikasi; produk nonaktif dapat dikelola kembali. | Stok, resep/BOM, dan ketersediaan otomatis belum ada. |
| Pesanan QR | Harga/varian divalidasi server; order dibuat unpaid; endpoint status publik tidak mengirim PII. | QRIS/gateway belum memverifikasi pembayaran. |
| POS dan shift | POS staf, pencatatan pembayaran, mutasi kas, tutup shift, dan rekonsiliasi kas lewat API. | Metode non-tunai masih pencatatan staf tanpa gateway. |
| KDS dan laporan | KDS memperbarui state order API; laporan mengagregasi transaksi lunas PostgreSQL. | Polling, bukan WebSocket; HPP dan settlement gateway belum tersedia. |
| Jurnal | Ringkasan dihitung di browser dari order/shift API dan data DP lokal. | Tidak disimpan atau diposting ke tabel jurnal akuntansi. |
| Reservasi/DP, delivery/kurir | Halaman prototipe tetap ada dan diberi label lokal/simulasi. | Data hanya di browser, bukan transaksi atau status server. |

## Hasil verifikasi terakhir

- `pnpm lint`: lulus.
- `pnpm typecheck`: lulus.
- `pnpm test`: 43 unit test lulus.
- `pnpm build`: lulus.
- `prisma validate`: lulus menggunakan URL PostgreSQL placeholder; perintah ini tidak menguji koneksi DB.
- `pnpm --filter @esteh/api test:integration`: gagal saat setup login karena `localhost:5432` tidak menerima koneksi; 9 test tidak mencapai assertions bisnis.
- HTTP smoke: halaman frontend `/` merespons 200; `/api/health` melalui proxy web merespons 503 `database=down` karena PostgreSQL lokal tidak berjalan.
- Docker tidak terpasang; image/Compose dan deployment belum diverifikasi.
- Screenshot serta pemeriksaan visual lintas ukuran layar belum dilakukan.

## Informasi yang masih diperlukan

1. Soal UTS lengkap untuk memastikan semua fitur wajib C1.
2. PostgreSQL yang dapat dipakai agar migration, seed, dan 9 integration test terbaru dapat dijalankan.
3. Screenshot dari aplikasi yang berjalan dengan data demo yang diberi label, tanpa PII/credential.
4. Target/URL deployment jika sudah ada.
