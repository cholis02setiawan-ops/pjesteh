# Keamanan

## Pelaporan Kerentanan

Jangan membuat issue publik untuk kerentanan. Gunakan **Private vulnerability reporting** pada tab Security repositori GitHub, atau hubungi maintainer melalui kanal privat yang terdaftar di profil organisasi.

## Status Keamanan Saat Ini

Repo ini adalah **demo/purwarupa**, bukan sistem produksi.

| Kontrol | Status |
| --- | --- |
| Login owner web demo | Hash SHA-256 bersalt + 3000 iterasi di `localStorage` |
| Sesi web demo | Kedaluwarsa 8 jam, disimpan di `localStorage` |
| Otorisasi web demo | Hanya menyembunyikan UI admin; tidak ada pemeriksaan server |
| Login API | bcrypt + JWT 8 jam (`JWT_SECRET`) |
| Otorisasi API | `JwtAuthGuard` + `RolesGuard` per endpoint |
| Login multi-tenant | `tenantSlug` opsional; username duplikat tanpa slug ditolak |
| Tracking pesanan publik | `GET /api/orders/:id/status` tanpa PII; detail lengkap butuh Bearer |
| Tenant isolation API | Query difilter `tenantId` dari token; RLS PostgreSQL belum aktif |
| Refresh token / rotasi | Belum ada |
| PIN kasir / OTP WhatsApp | Belum ada |
| Enkripsi PII di database | Belum ada |
| Audit trail | Tabel `audit_logs` ada di schema, belum ditulis otomatis |
| Payment gateway | Tidak ada; QRIS/transfer hanya simulasi |
| Rate limiting / lockout | Belum ada |
| Secret scanning / CodeQL | Workflow GitHub Actions tersedia |

## Yang Tidak Boleh Di-commit

- `JWT_SECRET`
- `DATABASE_URL` dengan kredensial nyata
- API key payment gateway
- Kunci enkripsi
- Kredensial cloud provider

Gunakan GitHub Secrets atau file `.env` yang sudah masuk `.gitignore`.

## Sebelum Produksi

1. Ganti autentikasi demo dengan API bcrypt + JWT dan hapus penyimpanan kredensial di browser.
2. Aktifkan RLS PostgreSQL atau tegakkan tenant filter di setiap query.
3. Tambahkan rate limiting, lockout, dan audit trail.
4. Integrasikan payment gateway resmi; jangan menandai pesanan lunas dari klien.
5. Tambahkan enkripsi PII dan kebijakan retensi.
6. Uji E2E untuk alur kritis dan lakukan review keamanan independen.
