# Contributing

## Branch

- `main` — stabil
- `develop` — integrasi
- `feature/*` — fitur baru (PR ke `develop`)
- `hotfix/*` — perbaikan darurat (PR ke `main` dan `develop`)

## Commit

Gunakan format:

```
<type>(<scope>): <subject>
```

Contoh: `feat(order): tambah idempotency key`, `fix(auth): perbaiki expiry sesi`, `docs(readme): jelaskan batas demo`.

Types: `feat`, `fix`, `refactor`, `docs`, `test`, `style`, `chore`, `security`.

## Development

```bash
pnpm install
pnpm dev                      # web demo (localhost:3000)
pnpm dev:api                  # API (localhost:4000)
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @esteh/api test:integration   # butuh PostgreSQL yang sudah dimigrasi + di-seed
```

Untuk API, siapkan PostgreSQL dan `.env` terlebih dahulu (lihat README).

## Checklist PR

- [ ] `pnpm lint` hijau
- [ ] `pnpm typecheck` hijau
- [ ] `pnpm test` hijau
- [ ] `pnpm build` hijau
- [ ] Tidak ada secret/data sensitif di commit
- [ ] Perubahan schema Prisma disertai migrasi berversi (`db:migrate`) dan `db:deploy` tetap berjalan
- [ ] Perubahan otorisasi ditinjau
- [ ] Dokumentasi diperbarui jika perilaku berubah

## Batas Demo

Jangan menambahkan klaim bahwa fitur berikut sudah produksi tanpa implementasi nyata:

- pembayaran QRIS/transfer
- GPS/pelacakan kurir
- WhatsApp/notifikasi
- PWA/service worker
- sinkronisasi real-time
- RLS/multi-tenant produksi

Beri label **simulasi** atau **belum tersedia** pada UI dan dokumentasi.
