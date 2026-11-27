# Panduan Deploy WebGIS BOROPLAN dengan Supabase (PostgreSQL + PostGIS)

Panduan ini disiapkan agar siapa saja (termasuk rekan tim yang melakukan deploy untuk presentasi dosen) dapat memindahkan database **PostGIS** beserta **seluruh data persil (`4.936` bidang), pola ruang (`4.243` zona), dan akun RBAC** ke **Supabase**, lalu menjalankan atau men-deploy aplikasi Node.js.

---

## Ringkasan Persyaratan
- Akun **Supabase** (tier gratis sudah menyediakan PostgreSQL + ekstensi **PostGIS**).
- **Node.js v18+** di laptop/server deploy (untuk menjalankan `npm run import`, `npm run migrate`, dan `npm start`).
- Folder `data/` (`persil.geojson` & `polaruang.geojson`) sudah ada di dalam proyek ini.

---

## Langkah 1 — Buat Project Supabase & Aktifkan PostGIS

1. Buka [supabase.com](https://supabase.com), klik **New Project**, isi nama project (mis. `boroplan-webgis`), buat **Database Password** yang kuat (simpan password ini), dan pilih region terdekat (mis. **Singapore / `ap-southeast-1`**).
2. Setelah project aktif, buka menu **Database → Extensions** (atau buka **SQL Editor**).
3. Aktifkan ekstensi **`postgis`**:
   - Via UI: cari `postgis` di tab Extensions lalu nyalakan.
   - Atau via **SQL Editor** jalankan:
     ```sql
     CREATE EXTENSION IF NOT EXISTS postgis;
     ```

---

## Langkah 2 — Ambil Connection String (`DATABASE_URL`) dari Supabase

1. Di dashboard Supabase, klik tombol **Connect** di bagian atas (atau masuk ke **Project Settings → Database**).
2. Pilih metode **Session pooler** (port **`5432`**).
   > **Kenapa Session Pooler (port `5432`)?**
   > - Mendukung **IPv4** (tidak gagal di Windows/Render/Railway yang belum mendukung IPv6 dari *Direct Connection*).
   > - Mendukung penuh transaksi & DDL untuk `npm run import`, `npm run migrate`, serta koneksi GeoServer PostGIS Store.
3. Salin URI-nya, formatnya seperti:
   ```text
   postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   ```
   Ganti `[YOUR-PASSWORD]` dengan password database yang Anda buat di Langkah 1.

---

## Langkah 3 — Siapkan Password Hash & File `.env`

1. Instal dependensi proyek:
   ```bash
   npm install
   ```
2. Buat hash password untuk akun **Admin** dan **Super Admin** (wajib jika deploy dengan `NODE_ENV=production`):
   ```bash
   npm run hash -- --role=admin
   npm run hash -- --role=super_admin
   ```
3. Salin `.env.example` menjadi `.env` lalu isi variabel berikut:
   ```env
   PORT=3000
   NODE_ENV=production
   TRUST_PROXY=1

   # Koneksi Supabase (Session Pooler Port 5432 + SSL)
   DATABASE_URL=postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres
   DB_SSL=true

   # Keamanan JWT & Akun RBAC (Isi dengan secret panjang acak & hasil npm run hash)
   JWT_SECRET=isi_dengan_string_acak_minimal_32_karakter
   ADMIN_USERNAME=admin
   ADMIN_PASSWORD_HASH=$2b$10$...
   SUPER_ADMIN_USERNAME=superadmin
   SUPER_ADMIN_PASSWORD_HASH=$2b$10$...

   # Layanan GeoServer WMS (sesuaikan URL publik GeoServer saat deploy)
   GEOSERVER_URL=http://localhost:8080/geoserver
   GEOSERVER_WORKSPACE=boroplan
   GEOSERVER_LAYER_PERSIL=persil
   GEOSERVER_LAYER_POLARUANG=pola_ruang
   ```

---

## Langkah 4 — Isi Database Supabase Beserta Seluruh Datanya

### Opsi A (Paling Praktis & Direkomendasikan): Impor Langsung dari `data/*.geojson`
`import_data.js` sudah dioptimalkan memakai **batch insert (`jsonb_to_recordset`)** sehingga seluruh `4.936` persil + `4.243` zona pola ruang + perhitungan otomatis `zona_kode`/`zona_nama` langsung terkirim ke Supabase dalam beberapa detik.

Jalankan berurutan dari terminal proyek dengan `.env` yang sudah mengarah ke Supabase:

```bash
npm run import
npm run migrate
```

- `npm run import` → Membuat tabel `persil` & `pola_ruang` di Supabase, memasukkan seluruh poligon dari `data/persil.geojson` & `data/polaruang.geojson`, membuat indeks GIST/B-Tree, dan mengisi `zona_nama`.
- `npm run migrate` → Membuat tabel `users` & `audit_logs`, lalu men-seed akun `admin` & `superadmin` sesuai hash di `.env`.

### Opsi B (Alternatif jika Sudah Ada Perubahan Data di PostgreSQL Lokal)
Jika teman Anda sudah mengedit/menambah data persil atau user di database lokal (`boroplan_db`) dan ingin memindahkan isi persisnya ke Supabase:

```bash
# 1. Dump isi database lokal (Windows / Linux terminal dengan PostgreSQL client)
pg_dump -U postgres -d boroplan_db --no-owner --no-privileges --clean --if-exists -f boroplan_dump.sql

# 2. Restore ke Supabase menggunakan Session Pooler URI
psql "postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require" -f boroplan_dump.sql
```

---

## Langkah 5 — Verifikasi Data di Supabase

Buka **SQL Editor** di dashboard Supabase dan jalankan:

```sql
SELECT COUNT(*) AS total_persil,
       COUNT(*) FILTER (WHERE zona_nama IS NOT NULL) AS sudah_punya_zona
FROM persil;

SELECT COUNT(*) AS total_pola_ruang FROM pola_ruang;

SELECT id, username, role, is_active FROM users;
```

Hasil normalnya:
- `total_persil`: `4936`, `sudah_punya_zona`: `4936`
- `total_pola_ruang`: `4243`
- `users`: minimal `admin` dan `superadmin` berstatus `is_active = true`

---

## Langkah 6 — Hubungkan GeoServer WMS ke Supabase

Agar layer peta WMS tampil di WebGIS saat deploy:
1. Jalankan GeoServer (di server/VPS/Docker dengan akses publik HTTPS/HTTP).
2. Buat **Workspace** bernama **`boroplan`** (harus cocok dengan `GEOSERVER_WORKSPACE`).
3. Tambahkan **Store → PostGIS**:
   - **host:** `aws-0-ap-southeast-1.pooler.supabase.com` *(sesuaikan host Session Pooler Anda)*
   - **port:** `5432`
   - **database:** `postgres`
   - **schema:** `public`
   - **user:** `postgres.<PROJECT_REF>`
   - **passwd:** password database Supabase
   - **SSL mode:** `REQUIRE`
   - Centang **Expose primary keys**
4. Publish layer **`persil`** dan **`pola_ruang`**:
   - **Declared SRS:** `EPSG:4326`
   - Klik **Compute from data** dan **Compute from native bounds**.
5. Upload keempat file `.sld` di folder `geoserver/` (`persil.sld`, `persil_jenis_hak.sld`, `persil_znt.sld`, `pola_ruang.sld`) dan pasang ke layer masing-masing.
6. Setel `GEOSERVER_URL` pada environment deploy Node.js ke URL publik GeoServer Anda (mis. `https://geoserver-anda.example.com/geoserver`).

---

## Langkah 7 — Deploy Aplikasi Node.js (Render / Railway / VPS)

1. Push kode ke repository Git (pastikan **`.env` tidak ikut ter-push** karena sudah ada di `.gitignore`).
2. Di platform deploy (Render / Railway / Heroku / VPS):
   - **Build Command:** `npm install && npm run build:css`
   - **Start Command:** `npm start`
   - **Environment Variables:** masukkan variabel yang sama seperti Langkah 3 (`NODE_ENV=production`, `TRUST_PROXY=1`, `DATABASE_URL`, `DB_SSL=true`, `JWT_SECRET`, `ADMIN_PASSWORD_HASH`, `SUPER_ADMIN_PASSWORD_HASH`, `GEOSERVER_URL`, `GEOSERVER_WORKSPACE=boroplan`, `GEOSERVER_LAYER_PERSIL=persil`, `GEOSERVER_LAYER_POLARUANG=pola_ruang`).
3. Uji akses URL deploy:
   - Beranda (`/`) → cek status **PostGIS Online** & angka `4.936` bidang.
   - Dashboard (`/dashboard.html`) → cek statistik Guest, login Admin (`admin`), dan Super Admin (`superadmin`).
   - Peta (`/peta.html`) → cek layer GeoServer WMS, klik bidang, dan filter spasial.
