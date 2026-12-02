# Checklist Produksi

Status: **belum siap produksi**. Checklist ini adalah daftar pekerjaan yang harus selesai sebelum transaksi nyata.

## 1. Arsitektur & Data

- [x] Monorepo web/API terpisah
- [x] Schema Prisma valid
- [x] Seed data demo
- [x] Migrasi database berversi (`packages/db/prisma/migrations`, `db:deploy`)
- [ ] RLS PostgreSQL atau enforcement tenant di semua query
- [ ] Backup otomatis + uji restore
- [ ] Retensi data dan kebijakan hapus

## 2. Auth & Otorisasi

- [x] bcrypt + JWT di API
- [x] Role guard pada endpoint sensitif
- [ ] Refresh token/rotasi
- [ ] Rate limiting dan lockout
- [ ] MFA/PIN untuk aksi kasir
- [ ] Hapus autentikasi demo dari build produksi
- [ ] Audit trail otomatis

## 3. Penjualan

- [x] Alur QR → POS → KDS di demo browser
- [x] Perhitungan subtotal/pajak/ongkir
- [x] Status pesanan dan pembayaran dasar
- [ ] Modul shift di API
- [ ] Modul reservasi/DP di API
- [ ] Modul delivery/kurir di API
- [ ] Stok/BOM dan pengurangan otomatis
- [ ] Void/refund dengan persetujuan
- [ ] Cetak struk (ESC/POS) atau printer agent

## 4. Pembayaran

- [ ] Payment gateway resmi (QRIS/card/VA)
- [ ] Webhook dengan signature verification
- [ ] Rekonsiliasi settlement
- [ ] Idempotency end-to-end
- [ ] Penanganan gagal/refund/chargeback
- [ ] Hapus tombol “tandai lunas” dari alur produksi

## 5. Pengiriman

- [ ] Zona dan tarif dari database
- [ ] Penugasan kurir
- [ ] Pelacakan status (tanpa klaim GPS jika belum ada)
- [ ] Bukti pengiriman
- [ ] COD reconciliation

## 6. Akuntansi

- [x] Jurnal penjualan/DP/selisih kas di demo
- [ ] Posting jurnal di API
- [ ] Period close
- [ ] Laporan laba rugi, neraca, arus kas
- [ ] Export CSV/Excel
- [ ] Rekonsiliasi gateway

## 7. Kualitas

- [x] Unit test web/API/domain
- [x] Lint, typecheck, build di CI
- [x] Integration test dengan PostgreSQL (migrasi + seed + alur order)
- [ ] E2E Playwright untuk alur kritis
- [ ] Load test
- [ ] Contract test web ↔ API
- [ ] Uji aksesibilitas

## 8. Operasional

- [x] Dockerfile API dan web
- [x] docker-compose dev/prod dasar
- [x] Health check API
- [ ] Observability (log, metrics, trace)
- [ ] Alerting
- [ ] Runbook insiden
- [ ] staging environment
- [ ] deployment rollback

## 9. Keamanan

- [x] Secret tidak di-commit
- [x] Security headers dasar
- [x] CodeQL/audit workflow
- [ ] Penetration test
- [ ] Enkripsi PII
- [ ] Manajemen secret produksi
- [ ] CSP yang ketat
- [ ] Review dependency berkala

## 10. Go-live

- [ ] Data pelanggan nyata diuji di staging
- [ ] Pelatihan staf
- [ ] SOP kasir/shift
- [ ] Dukungan pelanggan
- [ ] Rollback plan
- [ ] Sign-off owner
