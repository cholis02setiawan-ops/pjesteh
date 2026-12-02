# ADR-007: Local-first demo memakai localStorage

**Status:** Diterapkan (demo)
**Konteks:** Alur QR → POS → KDS → laporan harus bisa dicoba tanpa database atau server.

**Keputusan:**
- Web demo menyimpan pesanan, keranjang, shift, reservasi, dan katalog yang diedit di `localStorage`.
- Data dimuat setelah mount untuk menghindari hydration mismatch.
- Semua halaman memberi label bahwa data hanya ada di perangkat tersebut.

**Konsekuensi:**
- Demo berjalan tanpa API dan tanpa akun.
- Tidak ada sinkronisasi antar-perangkat atau antar-browser.
- localStorage bukan IndexedDB/Dexie dan bukan antrean offline produksi.
- Nomor pesanan hanya unik di browser tersebut.

## ADR-008: Auth API bcrypt + JWT; auth web hanya demo

**Status:** Diterapkan
**Konteks:** Autentikasi produksi tidak boleh bergantung pada `localStorage`.

**Keputusan:**
- API: bcrypt + JWT 8 jam, role guard, tenant filter.
- Web demo: SHA-256 bersalt + iterasi, sesi 8 jam di `localStorage`.
- Web demo tidak mengirim token ke API karena belum terhubung.

**Konsekuensi:**
- Auth web hanya menghalangi UI admin, bukan akses data.
- Belum ada refresh token, rate limit, atau lockout.
- RLS PostgreSQL belum aktif.
- Sebelum produksi, auth demo harus dihapus/diganti.

## ADR-009: Ruang lingkup akuntansi demo

**Status:** Diterapkan (demo)
**Konteks:** Neraca/arus kas penuh terlalu besar untuk purwarupa.

**Keputusan:**
- Demo menampilkan jurnal penjualan, DP, dan selisih kas dengan prinsip debit = kredit.
- COA statis ditampilkan di admin.
- API belum memposting jurnal.

**Konsekuensi:**
- Laporan demo berguna untuk verifikasi alur, bukan pembukuan resmi.
- Posting jurnal server-side, period close, dan rekonsiliasi masih harus dibangun.

## ADR-010: Kebijakan DP sederhana

**Status:** Diterapkan (demo)
**Konteks:** Kebijakan DP kompleks (per tanggal/area/hari) belum dibutuhkan untuk validasi alur.

**Keputusan:**
- Kebijakan DP mendukung `FLAT`, `PER_PAX`, `PERCENT`, dan `NONE`.
- Scope berupa teks yang dicocokkan dengan area/hari.
- Kebijakan dapat diedit di admin demo.

**Konsekuensi:**
- Perubahan kebijakan hanya berlaku untuk reservasi baru.
- Belum ada versioning kebijakan di API atau penguncian slot/kapasitas.
- DP tidak masuk gateway pembayaran.
