# Architecture Decision Records

## ADR-001: Monolit modular untuk API, web terpisah

**Status:** Diterapkan
**Konteks:** Skala pilot satu outlet tidak membenarkan mikrolayanan. Web demo dan API juga memiliki kebutuhan runtime yang berbeda.

**Keputusan:**
- API NestJS adalah monolit modular: `health`, `auth`, `catalog`, `orders`, `reports`, `sync`.
- Web Next.js berdiri sendiri di `apps/web`.
- Web demo dan API **belum terhubung**; web memakai localStorage.

**Konsekuensi:**
- Satu proses deploy API, satu proses deploy web.
- Batas modul belum ditegakkan oleh aturan impor otomatis.
- Integrasi web ↔ API adalah pekerjaan berikutnya, bukan fitur yang sudah ada.

## ADR-002: Uang memakai Decimal di database, integer di aplikasi

**Status:** Diterapkan
**Konteks:** Floating point tidak boleh dipakai untuk uang.

**Keputusan:**
- Schema Prisma memakai `Decimal` untuk nilai uang.
- Web demo memakai integer rupiah.
- Package `@esteh/money` memakai `bigint` satuan sen untuk perhitungan yang membutuhkan presisi.

**Konsekuensi:**
- Tidak ada `float`/`double` untuk nilai transaksi.
- Konversi antar representasi harus eksplisit dan diuji.

## ADR-003: Outbox event ditulis, worker belum ada

**Status:** Sebagian diterapkan
**Konteks:** Event domain harus ditulis dalam transaksi yang sama dengan perubahan bisnis.

**Keputusan:**
- API menulis `domain_events` saat pesanan dibuat/dibayar.
- Endpoint `sync` hanya membaca status dan menandai event sebagai processed.

**Konsekuensi:**
- Tidak ada event yang hilang saat crash pada tahap penulisan.
- Belum ada worker/retry/dead-letter; event tidak diproses otomatis.
- Jangan mengklaim sistem event-driven sudah lengkap.

## ADR-004: DP reservasi adalah liabilitas

**Status:** Diterapkan di demo web
**Konteks:** DP bukan pendapatan sampai tamu datang atau DP hangus.

**Keputusan:**
- Jurnal demo mencatat DP sebagai `Pendapatan diterima di muka — DP`.
- Nominal DP disimpan saat reservasi dibuat agar perubahan kebijakan tidak mengubah tagihan lama.

**Konsekuensi:**
- Laporan demo tidak menganggap DP sebagai omzet.
- Modul reservasi di API belum ada, jadi keputusan ini belum diterapkan di server.

## ADR-005: Satu aplikasi Next.js untuk semua peran

**Status:** Diterapkan sebagian
**Konteks:** QR menu, POS, KDS, kurir, dan admin lebih murah dibangun sebagai route dalam satu aplikasi.

**Keputusan:**
- Semua peran memakai satu aplikasi Next.js dengan route terpisah.
- Tidak ada manifest PWA terpisah per peran.

**Konsekuensi:**
- Satu build web.
- PWA/service worker belum ada; klaim offline-first penuh dihapus.
- Tablet Android direkomendasikan untuk pengujian UI.

## ADR-006: Target deployment belum ditetapkan

**Status:** Terbuka
**Konteks:** Repo menyediakan Docker Compose dan workflow GHCR, tetapi belum ada lingkungan produksi nyata.

**Keputusan:**
- Sediakan Dockerfile API/web dan compose dasar.
- Jangan mengklaim region, RTO, atau RPO sampai infrastruktur nyata dipilih.

**Konsekuensi:**
- Konfigurasi produksi harus ditinjau sebelum go-live.
- Backup/restore belum diotomatisasi di repo.
