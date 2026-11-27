# BOROPLAN — WebGIS Pertanahan & Kesesuaian Pola Ruang

Aplikasi **WebGIS Full-Stack** dengan **Clean Architecture** untuk visualisasi bidang tanah (persil), manajemen basis data spasial pertanahan, query multi-variabel, audit trail, dan analisis kesesuaian pemanfaatan ruang (*auto-overlay*) terhadap rencana pola ruang wilayah.

* **Lokasi Studi Kasus:** Bidang tanah (persil) di Desa Borobudur dan cakupan pola ruang Kecamatan Borobudur, Kabupaten Magelang, Jawa Tengah (`CRS: WGS 84 / EPSG:4326`).

---

## Fitur Utama & Kontrol Akses (RBAC 3 Role)

### 1. Guest (Publik / Pengunjung Umum)
* **Beranda Dinamis (`index.html`):** Ringkasan statistik *real-time* PostGIS melalui `/api/stats` (jumlah persil, total luas dalam $\text{m}^2$ & Ha, jumlah kategori zona pola ruang, dan status koneksi server).
* **Peta Interaktif (`peta.html`):**
  * **GeoServer WMS** via reverse proxy `/geoserver/wms` + *Basemap Switcher* (OpenStreetMap & Esri World Imagery).
  * **Simbologi Tematik Persil:** Standar, Jenis Hak / Status (`persil_jenis_hak.sld`), dan Zona Nilai Tanah (`persil_znt.sld`).
  * **Informasi CRS & Koordinat Real-Time:** Badge `CRS: WGS 84 / EPSG:4326`, skala kartografis metrik, koordinat kursor bergerak (`Lat, Lng`), tombol **Extent Awal** & **Lokasi Saya (GPS)**.
  * **Label NOP Dinamis** (zoom $\ge 18$), *Hover Tooltip* atribut publik (`m²`), serta *Auto-Overlay* Pola Ruang + evaluasi kesesuaian (`Sesuai` / `Perlu Kajian` / `Bersyarat` / `Tidak Sesuai`) & luas irisan saat persil diklik.
  * **Query / Cari Tanah Multi-Variabel (`/api/persil/filter`):** Pencarian kombinasi `minLuas`, `maxLuas`, `minNjop`, `maxNjop`, `jenisHak`, `zonaPolaRuang`, dan `penggunaan` lengkap dengan info `totalMatched`/`truncated`, highlight poligon, ringkasan luas ($\text{m}^2$ / Ha), dan **Zoom ke Hasil**.
  * **Alat Ukur & Snap Sudut:** Pengukuran jarak (`m`) dan luas ($\text{m}^2$ / Ha) dengan toleransi snap (`5–40 px`).
* **Dashboard Adaptif 3 Role (`dashboard.html`):**
  * **Guest (Publik):** Statistik Pertanahan Publik (4 KPI terbuka, 3 grafik Chart.js, Metadata Spasial, dan banner akses login).
  * **Admin (Operator):** Workspace Operator dengan KPI Data Belum Lengkap & Estimasi NJOP, serta 2 tab (Rekapitulasi & Edit Atribut Persil + Grafik Analitik).
  * **Super Admin:** Pusat Kontrol RBAC dengan KPI User Aktif & Total Aktivitas Audit, serta 4 tab (Manajemen User, Audit Log Aktivitas, Data Persil & Upload GeoJSON Batch, dan Grafik Analitik).

### 2. Admin (`role: 'admin'`)
* **Autentikasi JWT + Rate Limiter:** Login via `/api/login` (dibatasi maksimal **5 percobaan gagal per 15 menit per IP**, otomatis reset saat login sukses), verifikasi status `is_active` & `role` langsung dari tabel `users` PostgreSQL.
* **Akses Data Sensitif & Rekapitulasi Server-Side:** Membuka atribut Wajib Pajak (`infoSubjek`, `infoLetakO`, `infoNJOPTo`, `infoTahunP`, `infoPekerj`), tabel rekapitulasi terpaginasi (`/api/dashboard/records`), ekspor **Excel (CSV)** streaming (`/api/dashboard/export.csv`), cetak **PDF Resmi** (dengan North Arrow), dan **Unduh GeoJSON (`/api/persil/export`)**.
* **Tambah & Edit Persil:** Digitasi persil baru (`POST /api/persil`), edit atribut (`PUT /api/persil/:gid`), dan edit geometri (`PUT /api/persil/:gid/geometry`). Setiap perubahan tercatat otomatis di `audit_logs`.

### 3. Super Admin (`role: 'super_admin'`)
* Memiliki seluruh hak akses **Admin**, ditambah:
* **Hapus Permanen Persil (`DELETE /api/persil/:gid`):** Hanya tersedia untuk `super_admin` (disembunyikan pada UI untuk `admin`).
* **Upload Data Spasial GeoJSON Batch (`POST /api/persil/upload`):** Mendukung upload hingga **25 MB / 10.000 fitur** secara batch dalam transaksi database, memvalidasi/memperbaiki geometri dengan `ST_MakeValid`, dan melaporkan jumlah fitur berhasil/diperbaiki/gagal.
* **Manajemen User (`/api/users`):** Melihat daftar user, menambah user Admin/Super Admin, reset password, dan mengaktifkan/menonaktifkan akun.
* **Audit Log (`/api/audit-logs`):** Memantau riwayat aksi (`CREATE_PERSIL`, `UPDATE_ATTR`, `UPDATE_GEOM`, `DELETE_PERSIL`, `UPLOAD_GEOJSON`, manajemen user) langsung dari Dashboard.

---

## Ketahanan Offline & Build Frontend

* **Self-Hosted Tailwind CSS:** CSS dikompilasi lokal ke `public/assets/css/tailwind.css` menggunakan `tailwindcss@3.4.17` (`npm run build:css`, otomatis dijalankan oleh `prestart` saat `npm start`).
* **Self-Hosted Vendor Libraries (`public/vendor/`):** Seluruh library frontend (`leaflet@1.9.4`, `@geoman-io/leaflet-geoman-free@2.15.0`, `@turf/turf@6.5.0`, `lucide@0.468.0`, `chart.js@4.4.7`, `html2canvas@1.4.1`) tersimpan lokal sehingga UI, analitik, dan layer GeoServer lokal tetap berjalan tanpa internet.
* **Catatan Online:** Basemap tile eksternal (OpenStreetMap & Esri World Imagery) serta Google Fonts tetap membutuhkan internet (UI menggunakan fallback font sistem bila offline).

> **Mau deploy ke Cloud / Supabase?** Ikuti panduan langkah demi langkah lengkap di **[DEPLOY_SUPABASE.md](DEPLOY_SUPABASE.md)** (termasuk pengisian 4.936 persil + 4.243 pola ruang, akun RBAC, SSL `DATABASE_URL`, dan koneksi GeoServer).

---

## Panduan Setup & Urutan Menjalankan Server

1. **Salin & sesuaikan konfigurasi environment:**
   Salin `.env.example` menjadi `.env`. Variabel keamanan & database penting:
   * `DATABASE_URL` & `DB_SSL`: Opsional untuk koneksi cloud seperti **Supabase** (Session Pooler URI port `5432` + `DB_SSL=true`). Jika kosong, sistem memakai `DB_HOST`, `DB_USER`, `DB_NAME`, `DB_PASSWORD`, `DB_PORT`.
   * `NODE_ENV`: Set ke `production` saat rilis (server menolak start jika `JWT_SECRET` atau password masih default).
   * `TRUST_PROXY`: Set `true` (atau `1`) bila berjalan di belakang reverse proxy (Nginx/PM2) agar `req.ip` untuk rate limiter akurat.
   * `CORS_ORIGIN`: Daftar origin yang diizinkan dipisahkan koma (misal `https://boroplan.example.com`), kosongkan untuk mode pengembangan lokal.
   * `ADMIN_PASSWORD_HASH` & `SUPER_ADMIN_PASSWORD_HASH`: Hash `bcryptjs` untuk kredensial awal. Generate dengan:
     ```bash
     npm run hash
     # atau pilih role langsung:
     node scripts/generate_password_hash.js --role=super_admin
     ```
2. **Instal dependensi & build CSS:**
   ```bash
   npm install
   npm run build:css
   ```
3. **Impor data spasial & jalankan migrasi RBAC/Audit:**
   > **Peringatan:** `npm run import` bersifat **destruktif** (`DROP TABLE IF EXISTS persil, pola_ruang`). Selalu buat backup terlebih dahulu sebelum mengulang impor pada database aktif (`pg_dump -Fc -U postgres -d boroplan_db -f backup_boroplan.dump`).
   ```bash
   npm run import
   npm run migrate
   ```
   * Skrip pemeliharaan data tambahan (aman dijalankan pada database berjalan):
     * `npm run backfill:numeric` (default `--dry-run`, tambahkan `-- --apply` untuk menyinkronkan `luas_m2_num` & `njop_total_num` dengan parser *auto-detect*).
     * `npm run audit:nop` (memeriksa duplikasi NOP pada tabel `persil`).
4. **Konfigurasi GeoServer:**
   * Buat workspace sesuai `GEOSERVER_WORKSPACE` (default: `pertanahan`).
   * Hubungkan Store PostGIS ke database `boroplan_db` dan publikasikan layer `persil` dan `pola_ruang` dengan template SLD di `geoserver/` (`persil.sld`, `persil_jenis_hak.sld`, `persil_znt.sld`, `pola_ruang.sld`).
5. **Jalankan server & pengujian:**
   ```bash
   npm start
   npm test
   ```

---

## Ringkasan Endpoint API Utama

| Method & Path | Akses | Deskripsi |
| :--- | :--- | :--- |
| `POST /api/login` | Publik (Rate Limit 5/15m gagal) | Login user dari tabel `users` -> JWT `{ id, username, role }` |
| `GET /api/stats` & `GET /api/config` | Publik / Opsional JWT | Statistik ringkas Beranda & konfigurasi WMS + role aktif |
| `GET /api/dashboard/aggregates` | Publik / Opsional JWT | Agregasi KPI, chart, & opsi filter untuk Dashboard |
| `GET /api/dashboard/records` | Publik / Opsional JWT | Paginasi tabel persil (`page`, `limit` maks 200, `search`, `jenisHak`, `zonaPolaRuang`) |
| `GET /api/dashboard/export.csv` | `admin`, `super_admin` | Ekspor CSV server-side ber-BOM UTF-8 sesuai filter aktif |
| `GET /api/dashboard/summary` | Publik / Opsional JWT | *(Deprecated)* Ringkasan penuh lama untuk kompatibilitas |
| `GET /api/persil/detail/:gid` | Publik / Opsional JWT | Detail persil + *auto-overlay* zona pola ruang + evaluasi kesesuaian |
| `GET /api/persil/labels` & `snap-guides` | Publik | Label NOP viewport (zoom $\ge 18$) & geometri panduan snap |
| `GET /api/persil/cari` | Publik | Pencarian cepat berdasarkan NOP (wildcard ter-escape) |
| `GET /api/persil/filter` | Publik / Opsional JWT | Filter multi-variabel (batas 500 fitur + `totalMatched` & `truncated`) |
| `GET /api/persil/export` | `admin`, `super_admin` | Unduh hasil persil sebagai file `.geojson` valid |
| `POST /api/persil`, `PUT /api/persil/:gid`, `PUT /api/persil/:gid/geometry` | `admin`, `super_admin` | Tambah, ubah atribut, dan ubah geometri persil + audit log |
| `DELETE /api/persil/:gid` | `super_admin` | Hapus persil permanen + audit log |
| `POST /api/persil/upload` | `super_admin` | Unggah massal `.geojson` batch (maks 25 MB / 10.000 fitur) + audit log |
| `GET/POST /api/users`, `PATCH /api/users/:id`, `PATCH /api/users/:id/password` | `super_admin` | Manajemen akun Admin & Super Admin |
| `GET /api/audit-logs` | `super_admin` | Riwayat audit perubahan data & user |

---

## Struktur Direktori Proyek (Clean Architecture)

```text
WEBGIS BOROPLAN/
├── data/
│   ├── persil.geojson          # Data sumber bidang tanah (4.936 fitur)
│   └── polaruang.geojson       # Data sumber rencana pola ruang (4.243 fitur)
├── geoserver/
│   ├── persil.sld              # Template style SLD default layer persil
│   ├── persil_jenis_hak.sld    # Template style SLD tematik Jenis Hak
│   ├── persil_znt.sld          # Template style SLD tematik Zona Nilai Tanah (ZNT)
│   └── pola_ruang.sld          # Template style SLD layer pola ruang
├── public/
│   ├── assets/
│   │   ├── css/                # input.css & hasil build tailwind.css (self-hosted)
│   │   ├── js/
│   │   │   ├── core/           # themeInit, ui (format satuan), apiClient, authModal
│   │   │   ├── peta/           # mapCore, layerManager, queryFilter, measureTools, persilCrud
│   │   │   └── pages/          # indexPage, dashboardPage, petaPage
│   │   ├── foto_borobudur.webp # Aset foto terkompresi (< 300 KB)
│   │   └── Logo_Kelompok.svg
│   ├── vendor/                 # Library pinned self-hosted (leaflet, geoman, turf, lucide, chartjs, html2canvas)
│   ├── index.html              # Halaman Beranda
│   ├── peta.html               # Halaman Peta Interaktif WebGIS
│   └── dashboard.html          # Halaman Dashboard Analitik & Panel Super Admin
├── scripts/
│   ├── audit_nop.js            # Audit duplikasi NOP pada tabel persil
│   ├── generate_password_hash.js # Generator hash bcrypt untuk .env
│   ├── migrate_auth.js         # Migrasi non-destruktif tabel users, audit_logs, & seed RBAC
│   └── normalize_numeric.js    # Backfill luas_m2_num & njop_total_num (auto-detect)
├── src/
│   ├── domain/                 # Entitas, parser angka auto-detect, evaluasi kesesuaian, & AppError
│   ├── application/            # Use-case bisnis (auth, admin, map, persil)
│   ├── infrastructure/         # PgPersilRepository, PgUserRepository, PgAuditLogRepository, bcrypt/JWT, WMS
│   ├── interfaces/http/        # Controller, authMiddleware (wajibRole), rateLimiter, validateRequest, routes
│   └── container.js            # Composition root (Dependency Injection)
├── tests/
│   ├── server.test.js          # Pengujian REST API, RBAC, rate limiter, dashboard, upload/export, & static public/
│   └── usecases.test.js        # Pengujian unit Domain & Use-Case terisolasi
├── .env.example                # Contoh variabel environment
├── desain.md                   # Panduan sistem desain UI/UX
├── import_data.js              # Skrip impor GeoJSON ke PostGIS (destruktif)
├── package.json                # Daftar dependensi & skrip npm
├── server.js                   # Entrypoint server HTTP
├── tailwind.config.js          # Konfigurasi Tailwind CSS self-hosted
└── README.md                   # Dokumentasi proyek
```
