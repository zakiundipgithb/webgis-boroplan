# Rencana Implementasi Perbaikan — BOROPLAN

> Dokumen kerja bertahap untuk seluruh temuan audit proyek WebGIS BOROPLAN.
> Status: **siap dieksekusi** · Dibuat: 26 November 2026

## Keputusan yang Sudah Ditetapkan

| Topik | Keputusan |
| :--- | :--- |
| Format angka | **Auto-detect** (mendukung format Indonesia & desimal internasional) |
| Tailwind CSS | **Build CSS self-host** (bukan CDN) |
| Dashboard | **Opsi 1:** agregasi server-side + paginasi tabel + export CSV server-side |
| NOP | **Rekomendasi:** audit duplikat dulu → unique index bila bersih; bila tidak, penanganan di level aplikasi |
| Password default | **Skrip generator hash bcrypt** — sudah tersedia di `scripts/generate_password_hash.js` (`npm run hash`) |

## Prinsip Eksekusi

- Satu fase = satu branch/commit terpisah agar mudah di-*rollback*.
- Setiap fase wajib lulus `npm test` + uji manual terkait sebelum lanjut.
- Perubahan skema/DB selalu didahului backup `pg_dump`.
- Definisi selesai: kode jalan, test lulus, `README.md` diperbarui, tidak ada regresi fitur lama.
- Urutan pengerjaan: **Keamanan → Integritas data → Performa → Frontend → Dokumentasi → UAT**.
- Fase 4 (frontend/offline) boleh dikerjakan paralel dengan Fase 2–3.

---

## Ringkasan Temuan & Prioritas

| # | Temuan | Prioritas | Fase |
| :--- | :--- | :---: | :---: |
| 1 | `userRepository` tidak diteruskan ke `createAuthMiddlewares` → akun nonaktif & perubahan role tidak dicek | 🔴 Kritis | 1.1 |
| 2 | Password default & tidak ada `SUPER_ADMIN_PASSWORD_HASH` | 🔴 Kritis | 1.2 |
| 3 | XSS/injection pada `bukaModalEdit` (apostrof tidak di-encode) | 🔴 Kritis | 1.3 |
| 4 | Rate limiter menghitung login sukses & tidak reset | 🔴 Kritis | 1.4 |
| 5 | Parsing angka menghapus semua titik (`12.5` → `125`) | 🟠 Medium | 2.1 |
| 6 | Wildcard NOP tidak di-escape, potensi duplikat | 🟡 Minor | 2.2 |
| 7 | `info_tahun` / `info_pekerjaan` tidak konsisten di API | 🟡 Minor | 2.3 |
| 8 | Filter 500 hasil tanpa info terpotong | 🟠 Medium | 2.4 |
| 9 | Dashboard memuat ±4.936 baris + subquery spasial per baris | 🟠 Medium | 3.1 |
| 10 | Upload 10 MB mepet & insert satu-per-satu | 🟠 Medium | 3.2 |
| 11 | CDN tidak dipin, `lucide@latest`, Tailwind CDN | 🟠 Medium | 4 |
| 12 | Git berantakan, dokumentasi & test belum lengkap | 🟡 Minor | 0, 5 |

---

## FASE 0 — Persiapan & Snapshot (0,5 hari)

**Tujuan:** titik aman sebelum refactor.

### Langkah

1. Backup database:
   ```bash
   pg_dump -Fc -U postgres -d boroplan_db -f backup_boroplan_pre_fix.dump
   ```
2. Rapikan Git:
   - Review `git status` (file root lama terhapus; `public/ src/ scripts/ tests/ geoserver/` untracked).
   - Commit baseline refactor:
     ```bash
     git add -A
     git commit -m "chore: restructure project into public/ + clean architecture src/"
     ```
   - Pastikan `.env` **tidak** ikut ter-commit (`.gitignore` sudah benar).
3. Catat baseline: `npm test` → 21 test lulus.
4. Buat branch: `git checkout -b fix/security-hardening`.

### Acceptance

- Working tree bersih, backup tersedia, baseline test tercatat.

---

## FASE 1 — Keamanan Inti (1–1,5 hari) 🔴

### 1.1 Aktifkan pengecekan user aktif & role

**File:** `src/container.js`, `src/interfaces/http/middlewares/authMiddleware.js`, `tests/server.test.js`

**Perubahan:**

- `src/container.js:89`:
  ```js
  const authMiddlewares = createAuthMiddlewares(authService, { userRepository });
  ```
- `authMiddleware.js`:
  - `resolveActiveUser()` query `userRepository.findById(decoded.id)`.
  - User tidak ada / `is_active === false` → `null`.
  - Gunakan role dari DB, bukan dari payload JWT (agar downgrade langsung berlaku).
  - Opsional: cache in-memory 30 detik per `id` untuk mengurangi query.
- Pisahkan error pada `wajibRole`:
  - Token tidak ada/invalid → **401** (`UnauthorizedError`).
  - User nonaktif / role tidak sesuai → **403** (`ForbiddenError`).
  - Error database → `next(err)` → **500** (jangan ditelan menjadi 403).
- `cekTokenOpsional`: token valid tapi user nonaktif → `guest`.

**Test baru:**

- Login → token valid → mock user `is_active: false` → `GET /api/config` = guest, `GET /api/users` = 403.
- Token `super_admin` → DB mengembalikan role `admin` → `GET /api/users` = 403.

**Acceptance:** JWT lama milik akun nonaktif/downgrade tidak lagi punya akses.

### 1.2 Hardening konfigurasi & password

**File:** `.env.example`, `src/infrastructure/config/env.js`, `scripts/migrate_auth.js`, `server.js`, `README.md`

**Perubahan:**

- `env.js`: tambah `superAdmin.passwordHash = process.env.SUPER_ADMIN_PASSWORD_HASH || null`.
- `migrate_auth.js`: seed super admin memakai:
  ```js
  const superAdminHash = await resolvePasswordHash(
    config.superAdmin.password,
    config.superAdmin.passwordHash
  );
  ```
- `server.js`: validasi startup:
  - `NODE_ENV=production` + JWT/password default → **throw / process.exit(1)**.
  - Development → tetap warning informatif.
- `.env.example`: tambah:
  ```env
  SUPER_ADMIN_USERNAME=superadmin
  SUPER_ADMIN_PASSWORD=ganti_password_superadmin
  # SUPER_ADMIN_PASSWORD_HASH=$2b$12$...
  ```
- **Aksi manual:** ganti `ADMIN_PASSWORD`, `SUPER_ADMIN_PASSWORD`, `JWT_SECRET` di `.env` dengan nilai unik. Gunakan `npm run hash` untuk membuat hash.

**Alur generator hash (sudah dibuat):**

```bash
npm run hash
# atau
node scripts/generate_password_hash.js --role=super_admin
# atau tanpa prompt (hati-hati riwayat shell)
BOROPLAN_PASSWORD='password-ku' node scripts/generate_password_hash.js --role=admin --quiet
```

Output ditempel ke `.env` sebagai `ADMIN_PASSWORD_HASH=` atau `SUPER_ADMIN_PASSWORD_HASH=`.

**Acceptance:** tidak ada akun/secret default; server menolak start produksi dengan nilai default.

### 1.3 Hilangkan XSS pada tombol dinamis

**File:** `public/assets/js/peta/persilCrud.js`, `public/assets/js/pages/dashboardPage.js`

**Perubahan:**

- `persilCrud.js:63,92` — hapus pola:
  ```js
  const propsEncoded = encodeURIComponent(JSON.stringify(props));
  onclick="bukaModalEdit('${propsEncoded}')"
  ```
  Ganti dengan:
  ```js
  onclick="bukaModalEdit()"   // membaca state.activeSelectedData.props
  ```
  atau `data-gid` + event delegation.
- `bukaModalEdit()` menerima `gid` opsional; jika tidak ada state, fetch `/api/persil/detail/:gid`.
- `dashboardPage.js:315` — ganti interpolasi username ke `data-id` + listener terdelegasi.
- Audit seluruh `onclick`/`innerHTML` yang menyisipkan data server:
  - `queryFilter.js:89` (gid numerik — aman, verifikasi ulang).
  - `layerManager.js` (sudah memakai `escapeHtml`).
  - `persilCrud.js` `tampilkanInfoPolaRuangSaja` (sudah escape).

**Uji manual:** isi NOP/subjek/letak dengan `O'Brien <img src=x onerror=alert(1)>`, buka detail, klik Edit Atribut → tidak ada dialog dan form tetap terbuka normal.

### 1.4 Perbaiki rate limiter login

**File:** `src/interfaces/http/middlewares/rateLimiter.js`, `AuthController.js`, `app.js`, `tests/server.test.js`

**Perubahan:**

- Middleware menyediakan:
  - `registerFailure(req)` → tambah counter.
  - `reset(req)` → hapus counter.
- Handler login memanggil `registerFailure` hanya saat kredensial salah / akun nonaktif; `reset` saat sukses.
- Tetap blokir (429 + `Retry-After`) sebelum handler saat batas terlampaui.
- `app.js`: `app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false)` agar `req.ip` benar di balik reverse proxy.
- Pertahankan `middleware.reset()` untuk kebutuhan test.

**Test:**

- 5 percobaan gagal → percobaan ke-6 = 429.
- Login sukses → counter kembali 0 → login berikutnya tidak diblokir.
- Pastikan test lama tetap lulus.

### 1.5 CORS & header keamanan (disarankan)

**File:** `src/interfaces/http/app.js`, `.env.example`

- `cors({ origin: process.env.CORS_ORIGIN?.split(',') || true })` dengan default lokal.
- Tambah `helmet` atau minimal:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: SAMEORIGIN`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- Dokumentasikan `CORS_ORIGIN` di `.env.example`.

---

## FASE 2 — Integritas Data & Validasi (1 hari) 🟠

### 2.1 Parsing angka auto-detect

**File:** `src/domain/entities/persil.js`, `scripts/normalize_numeric.js` (baru), `scripts/migrate_auth.js`, `PgPersilRepository.getStats`, `import_data.js`, `tests/usecases.test.js`

**Aturan auto-detect:**

1. Buang satuan `m2`, `m²`, spasi, dan karakter non-angka selain `.`, `,`, `-`.
2. Jika ada `.` **dan** `,` → `.` = pemisah ribuan, `,` = desimal (`1.234,56` → `1234.56`).
3. Jika hanya `,` → `,` = desimal (`550,5` → `550.5`).
4. Jika hanya `.`:
   - Cocok pola `^\d{1,3}(\.\d{3})+$` → pemisah ribuan (`1.255` → `1255`).
   - Selain pola itu → desimal (`12.5` → `12.5`, `0.75` → `0.75`).
5. Nilai negatif / tidak valid → `null`.
6. Terapkan logika yang sama untuk `parseNjopNumber` (NJOP selalu bilangan bulat; desimal dibulatkan).

**Backfill data lama:**

- Buat `scripts/normalize_numeric.js`:
  - `--dry-run` (default aman) → tampilkan jumlah baris berubah + contoh.
  - `--apply` → update `luas_m2_num` & `njop_total_num` per batch 500.
- Jalankan: `node scripts/normalize_numeric.js` → review → `--apply`.
- Samakan fallback SQL di `getStats()` dengan aturan baru (atau ganti fallback agar memakai kolom hasil backfill saja).

**Test:** `"12.5"`, `"1.255"`, `"550,5"`, `"1.234,56"`, `"1,234.56"`, `"-"`, `"abc"`.

**Acceptance:** tidak ada salah hitung luas untuk data desimal; hasil backfill terverifikasi.

### 2.2 Pencarian NOP & duplikasi

**File:** `src/infrastructure/repositories/PgPersilRepository.js`, `scripts/audit_nop.js` (baru)

- Escape wildcard:
  ```sql
  WHERE LOWER(nop) LIKE LOWER($1) ESCAPE '\'
  ```
  dengan parameter `%${keyword.replace(/[\\%_]/g, '\\$&')}%`.
- Skrip audit:
  ```sql
  SELECT nop, COUNT(*) AS jumlah
  FROM persil
  WHERE nop IS NOT NULL AND TRIM(nop) <> ''
  GROUP BY nop HAVING COUNT(*) > 1
  ORDER BY jumlah DESC;
  ```
- **Rekomendasi:**
  - Jika hasil audit kosong → tambah `CREATE UNIQUE INDEX ... ON persil (nop) WHERE nop IS NOT NULL`.
  - Jika ada duplikat → jangan pasang unique index; tangani di aplikasi (peringatan saat create/upload) dan dokumentasikan.
- Alternatif bila duplikat hanya sedikit: bersihkan dulu dengan persetujuan pemilik data, lalu pasang unique index.

### 2.3 Kelengkapan atribut

**File:** `PgPersilRepository.js`, `PersilUseCases.js`, `validateRequest.js`, `persilCrud.js`, `peta.html`

Pilih salah satu (rekomendasi: **A**):

- **A. Tampilkan & kelola:** tambah `info_tahun` (`infoTahunP`) dan `info_pekerjaan` (`infoPekerj`) ke `findById`, `getDashboardSummary`, `filterPersil`, `create`, `updateAttributes`, validator, dan form edit.
- **B. Sembunyikan:** hapus kolom dari import & skema agar tidak misleading.

### 2.4 Transparansi hasil filter >500

**File:** `PgPersilRepository.filterPersil`, `FilterPersilUseCase`, `queryFilter.js`, `tests/server.test.js`

- Tambah `COUNT(*) OVER() AS total_matched` pada query filter (dihitung sebelum `LIMIT`).
- Response:
  ```json
  {
    "type": "FeatureCollection",
    "totalCount": 500,
    "totalMatched": 1240,
    "truncated": true,
    "features": []
  }
  ```
- UI menampilkan: “Menampilkan 500 dari 1.240 bidang”.

### 2.5 Validasi upload

- Batas jumlah fitur (rekomendasi 10.000) + ukuran payload.
- Validasi setiap fitur (sudah ada); tambah ringkasan error yang lebih jelas.
- Tolak NOP kosong dengan fallback unik (sudah ada) — pastikan tidak bentrok.

---

## FASE 3 — Performa (1,5–2 hari) 🟠

### 3.1 Dashboard Opsi 1: agregasi + paginasi + export server-side

**Backend — endpoint baru** (`MapController`, `MapUseCases`, `PgPersilRepository`, `apiRoutes.js`):

1. `GET /api/dashboard/aggregates` (publik/opsional JWT)
   - KPI: total bidang, total luas, dominasi hak, dominasi JPT.
   - Chart: distribusi `info_status`, `info_jpt`, `info_kode_znt`, `zona_pola_ruang`.
   - Opsi filter: daftar hak & zona unik.
   - Sensitif (NJOP/subjek) hanya untuk admin.

   Contoh response:
   ```json
   {
     "kpi": { "totalBidang": 4936, "totalLuasM2": 0, "dominasiHak": {}, "dominasiJpt": {} },
     "charts": { "hak": {}, "jpt": {}, "znt": {}, "zona": {} },
     "options": { "hak": [], "zona": [] }
   }
   ```

2. `GET /api/dashboard/records?page=1&limit=50&search=&jenisHak=&zonaPolaRuang=`
   - Paginasi server-side, default 50, maks 200.
   - Response: `{ records, page, limit, total, totalPages }`.
   - Kolom sensitif hanya admin.

3. `GET /api/dashboard/export.csv?search=&jenisHak=&zonaPolaRuang=`
   - Khusus `admin`/`super_admin`.
   - Streaming CSV (BOM UTF-8), kolom sensitif hanya admin.

4. Pertahankan `/api/dashboard/summary` sebagai *deprecated* sampai frontend baru stabil, lalu hapus.

**Query agregasi yang disarankan:**

- Hitung distribusi langsung dengan `GROUP BY`:
  ```sql
  SELECT info_status AS kategori, COUNT(*)::int AS jumlah FROM persil GROUP BY 1 ORDER BY 2 DESC;
  ```
- Untuk zona, gunakan satu query `LEFT JOIN LATERAL` per persil (hanya dijalankan sekali) atau denormalisasi.

**Denormalisasi (jika agregasi zona masih lambat):**

- Tambah kolom `zona_kode VARCHAR(30)`, `zona_nama VARCHAR(150)` pada `persil`.
- Isi saat import, create, dan update geometri.
- Backfill lewat `scripts/backfill_zona.js` (batch).
- Index: `CREATE INDEX idx_persil_zona_kode ON persil (zona_kode);`
- Trade-off: data zona bisa *stale* jika `pola_ruang` berubah → sediakan skrip refresh.

**Frontend (`dashboardPage.js`, `dashboard.html`):**

- Chart memakai `/api/dashboard/aggregates`.
- Tabel memakai `/api/dashboard/records` + kontrol paginasi (Prev/Next, nomor halaman, total).
- Filter keyword/hak/zona dikirim ke server (debounce 300 ms).
- Export CSV memanggil endpoint server (bukan membangun CSV dari seluruh data di browser).
- Target: **< 2 detik** dengan ±5.000 data, DOM maksimal 50–100 baris.

### 3.2 Upload GeoJSON batch

**File:** `app.js`, `apiRoutes.js`, `PgPersilRepository.js`, `PersilUseCases.js`

- Naikkan limit body khusus upload (rekomendasi 25 MB) atau parser kondisional.
- Insert batch 250–500 fitur per transaksi:
  ```sql
  INSERT INTO persil (...) VALUES (...), (...), ...
  ```
- Hitung `repaired` dengan pengecekan `ST_IsValid` massal.
- Batas 10.000 fitur per upload; tolak lebih.
- Audit log tetap mencatat ringkasan.
- Uji dengan `data/persil.geojson` (8,53 MB).

**Acceptance:** upload 8–10 MB selesai wajar, tidak timeout, data atomik per batch.

### 3.3 Optimasi query & index

- Jalankan `EXPLAIN ANALYZE` untuk:
  - agregasi dashboard,
  - `filterPersil` dengan zona,
  - `findIntersectingByPersilGid`.
- Tambah index yang kurang (mis. `pola_ruang(kode_zon)`, `persil(info_jpt)`).
- Jalankan `ANALYZE` setelah backfill/import.

---

## FASE 4 — Ketahanan Frontend & Offline (0,5–1 hari) 🟠

### 4.1 Tailwind build self-host

**File:** `package.json`, `tailwind.config.js` (baru), `public/assets/css/input.css` (baru), `public/assets/css/tailwind.css` (hasil build), `index.html`, `peta.html`, `dashboard.html`

**Langkah:**

1. Install:
   ```bash
   npm install -D tailwindcss@3.4.17
   ```
2. Buat `tailwind.config.js` (migrasi dari `public/assets/js/core/tailwindConfig.js`):
   ```js
   module.exports = {
     content: ['./public/**/*.{html,js}'],
     darkMode: 'class',
     theme: {
       extend: {
         fontFamily: {
           sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
           display: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif']
         },
         colors: {
           brand: {
             DEFAULT: '#CA5C7E',
             light: '#DF7A99',
             dark: '#A64160',
             subtle: 'rgba(202, 92, 126, 0.12)',
             border: 'rgba(202, 92, 126, 0.35)'
           },
           surface: { light: '#FFFFFF', dark: '#141C28' },
           canvas: { light: '#F8FAFC', dark: '#0B0F17' }
         }
       }
     }
   };
   ```
3. `public/assets/css/input.css`:
   ```css
   @tailwind base;
   @tailwind components;
   @tailwind utilities;

   /* pindahkan style kustom dari <style> di HTML ke sini */
   ```
4. Script npm:
   ```json
   "build:css": "tailwindcss -i ./public/assets/css/input.css -o ./public/assets/css/tailwind.css --minify",
   "watch:css": "tailwindcss -i ./public/assets/css/input.css -o ./public/assets/css/tailwind.css --watch"
   ```
5. Update ketiga HTML:
   - Hapus `<script src="https://cdn.tailwindcss.com"></script>`.
   - Hapus `<script src="assets/js/core/tailwindConfig.js"></script>`.
   - Tambah `<link rel="stylesheet" href="assets/css/tailwind.css">` sebelum `<style>`.
   - Pindahkan isi `<style>` kustom ke `input.css` (atau biarkan sebagai style halaman).
6. Jalankan `npm run build:css` sebelum start/demo.

### 4.2 Pin & self-host library lain

**Langkah:**

1. Tentukan versi persis:
   - Leaflet `1.9.4` (sudah).
   - Leaflet-Geoman `2.15.0` (sudah).
   - Turf `6.5.0` (atau versi tetap).
   - Lucide `0.4xx` (versi tetap, ganti `@latest`).
   - Chart.js `4.4.x`.
   - html2canvas `1.4.1`.
2. Simpan ke `public/vendor/<nama>/...` (copy dari `node_modules` atau unduh sekali).
3. Update `<script src>` & `<link rel="stylesheet">` di `index.html`, `peta.html`, `dashboard.html`.
4. Font Google (`Inter`, `Plus Jakarta Sans`): unduh WOFF2 dan self-host di `public/assets/fonts/`, atau tetap CDN dengan fallback.
5. Basemap tile (OSM/Esri) tetap online — dokumentasikan bahwa peta dasar butuh internet; layer GeoServer tetap lokal.
6. Tambah fallback kecil: jika `L`/`Chart` gagal dimuat, tampilkan pesan yang jelas.

**Acceptance:** halaman & peta tetap berfungsi tanpa internet (selain basemap).

---

## FASE 5 — Kebersihan, Dokumentasi & Test (0,5–1 hari) 🟡

### 5.1 Dokumentasi

Update `README.md`:

- Variabel `.env` baru: `SUPER_ADMIN_PASSWORD_HASH`, `TRUST_PROXY`, `CORS_ORIGIN`.
- Perintah `npm run hash` beserta contoh.
- Peringatan `npm run import` bersifat **destruktif** (`DROP TABLE`) → backup dulu.
- Endpoint dashboard baru (`aggregates`, `records`, `export.csv`).
- Batas upload (25 MB / 10.000 fitur).
- Langkah build Tailwind (`npm run build:css`).
- Catatan GeoServer (workspace, layer, SLD).

### 5.2 Perbaikan minor

- CORS terbatas (Fase 1.5).
- Error mapping middleware (Fase 1.1).
- Escape wildcard NOP (Fase 2.2).
- Konsistensi format angka di UI (`ui.js` & backend).
- Hapus/rapikan kode mati & komentar usang.
- Pertimbangkan `npm audit` dan update dependency minor.

### 5.3 Test tambahan

`tests/server.test.js`:

- Token user nonaktif → guest/403.
- Downgrade role → 403.
- Rate limiter: blokir 5 gagal, reset saat sukses.
- Filter `totalMatched` & `truncated`.
- Dashboard `records` paginasi & `export.csv` RBAC.
- Upload batch ringkasan.

`tests/usecases.test.js`:

- Parser angka auto-detect (semua kasus).
- `normalizePersilAttributes` dengan format desimal.
- Upload use case dengan batch mock.
- Agregasi dashboard use case.

Opsional: tambah ESLint + Prettier (belum ada tooling).

---

## FASE 6 — Verifikasi & UAT (0,5–1 hari)

### Matriks uji

| Area | Skenario | Ekspektasi |
| :--- | :--- | :--- |
| Auth | Token milik user dinonaktifkan | 403 / guest |
| Auth | Admin akses endpoint super admin | 403 |
| Auth | 5 login gagal | 429 + `Retry-After` |
| Auth | Login sukses setelah gagal | counter reset |
| Security | Payload XSS di NOP/subjek/letak | tidak tereksekusi |
| Data | Luas `"12.5"` | 12,5 m² |
| Data | Luas `"1.255"` | 1.255 m² |
| Data | NJOP `"Rp 1.085.876.000"` | 1085876000 |
| Filter | Hasil > 500 | `truncated: true`, total benar |
| Upload | File 8,5 MB | sukses, ringkasan benar |
| Dashboard | 5.000 data | < 2 detik, ≤ 100 baris/halaman |
| Export | CSV sebagai admin | file terunduh, kolom sensitif ada |
| Export | CSV sebagai guest | 401/403 |
| Offline | Internet dimatikan | UI & layer lokal tetap jalan |
| Regresi | `npm test` | semua lulus |

### Perintah verifikasi

```bash
npm test
npm run build:css
npm start
# uji manual: login, filter, upload, export CSV/GeoJSON, cetak PDF
```

---

## Estimasi & Urutan

| Fase | Fokus | Estimasi |
| :--- | :--- | :--- |
| 0 | Snapshot & Git | 0,5 hari |
| 1 | Keamanan inti | 1–1,5 hari |
| 2 | Integritas data | 1 hari |
| 3 | Performa | 1,5–2 hari |
| 4 | Frontend & offline | 0,5–1 hari |
| 5 | Dokumentasi & test | 0,5–1 hari |
| 6 | Verifikasi & UAT | 0,5–1 hari |
| **Total** | | **5,5–8 hari kerja** |

---

## Risiko & Mitigasi

| Risiko | Mitigasi |
| :--- | :--- |
| Backup DB terlupa | Wajib Fase 0 sebelum migrasi |
| Backfill angka mengubah data | `--dry-run` + backup + review selisih |
| Refactor dashboard merusak grafik | Endpoint lama dipertahankan sampai frontend baru stabil |
| Upload batch gagal di tengah | Transaksi per batch + ringkasan gagal |
| Perubahan middleware memicu 500 | Test regresi + error handler jelas |
| Tailwind build lupa dijalankan | Dokumentasi + script `prestart` opsional |
| Konflik Git dengan pekerjaan lama | Commit baseline dulu, branch per fase |

---

## Checklist Progres

### Fase 0
- [ ] Backup database
- [ ] Commit baseline refactor
- [ ] Baseline `npm test`
- [ ] Branch `fix/security-hardening`

### Fase 1
- [ ] Pass `userRepository` ke auth middleware
- [ ] Error mapping 401/403/500
- [ ] Test user nonaktif & downgrade role
- [ ] Tambah `SUPER_ADMIN_PASSWORD_HASH`
- [ ] Validasi startup produksi
- [ ] Ganti password & secret di `.env`
- [ ] Fix XSS `bukaModalEdit`
- [ ] Perbaiki rate limiter + trust proxy
- [ ] CORS & header keamanan

### Fase 2
- [ ] Parser angka auto-detect
- [ ] Skrip backfill numerik
- [ ] Escape wildcard NOP + audit duplikat
- [ ] Keputusan unique index NOP
- [ ] Konsistensi `info_tahun` & `info_pekerjaan`
- [ ] `totalMatched` & `truncated`
- [ ] Validasi upload

### Fase 3
- [ ] Endpoint `dashboard/aggregates`
- [ ] Endpoint `dashboard/records` (paginasi)
- [ ] Endpoint `dashboard/export.csv`
- [ ] Frontend dashboard baru
- [ ] Upload batch + limit 25 MB
- [ ] Optimasi index & `ANALYZE`

### Fase 4
- [ ] Tailwind build (`tailwind.config.js`, `input.css`, script)
- [ ] Hapus CDN Tailwind
- [ ] Pin & self-host Leaflet/Geoman/Turf/Lucide/Chart.js/html2canvas
- [ ] Self-host font (opsional)
- [ ] Uji offline

### Fase 5
- [ ] Update `README.md`
- [ ] Test tambahan
- [ ] Perbaikan minor
- [ ] `npm audit`

### Fase 6
- [ ] Matriks UAT
- [ ] `npm test` final
- [ ] Demo build (`npm run build:css`)
