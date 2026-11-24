# 🗺️ BOROPLAN — WebGIS Pertanahan & Kesesuaian Pola Ruang

Aplikasi **WebGIS Full-Stack** untuk visualisasi bidang tanah (persil), manajemen basis data spasial pertanahan, dan analisis kesesuaian pemanfaatan ruang (*auto-overlay*) terhadap rencana pola ruang wilayah.

* **Lokasi Studi Kasus:** Desa Wanurejo, Kecamatan Borobudur, Kabupaten Magelang, Jawa Tengah.

---

## 🚀 Fitur Utama

### 1. Akses Publik (Pengunjung Umum)
* **Beranda Dinamis (`index.html`):** Menampilkan ringkasan statistik *real-time* langsung dari database PostGIS (jumlah persil terdaftar, total luas dalam hektar, jumlah zona pola ruang, dan status koneksi server).
* **Peta Interaktif Performa Tinggi (`peta.html`):**
  * Menggunakan *Canvas Renderer* untuk visualisasi poligon yang ringan dan responsif.
  * *Basemap Switcher* (Peta Jalan OpenStreetMap vs Citra Satelit Esri World Imagery).
  * *Layer Control & Opacity Slider* untuk mengatur transparansi lapisan Pola Ruang.
  * *Simbologi Tematik Persil:* Pewarnaan otomatis berdasarkan Standar, Jenis Hak/Status, atau Zona Nilai Tanah (ZNT) lengkap dengan legenda dinamis.
  * *Label NOP Dinamis:* Menampilkan nomor akhir persil secara otomatis saat peta diperbesar (*zoom >= 18*).
  * *Pencarian NOP & Filter Jenis Hak.*
  * *Auto-Overlay Spasial:* Deteksi otomatis zona dan sub-zona pola ruang saat bidang tanah diklik.
  * *Alat Ukur Spasial Interaktif:* Pengukuran jarak (meter) dan luas area ($\text{m}^2$) langsung di atas peta.
* **Dashboard Analitik (`dashboard.html`):**
  * Kartu ringkasan KPI, 3 grafik interaktif (Jenis Penggunaan Tanah, Distribusi ZNT, dan Sebaran per Pola Ruang), filter multi-kriteria, serta pintasan klik NOP untuk langsung menuju lokasi bidang di peta.

### 2. Akses Administrator (Terautentikasi JWT)
* **Autentikasi Aman (`/api/login`):** Sesi login berbasis JSON Web Token (JWT).
* **Akses Data Sensitif:** Membuka kolom atribut rahasia wajib pajak yang terkunci bagi publik, meliputi **Nama Wajib Pajak (`infoSubjek`)**, **Letak Objek Pajak (`infoLetakO`)**, dan **NJOP Total (`infoNJOPTo`)**.
* **Manajemen Data Spasial (CRUD PostGIS):** Menambah/mendigitasi bidang tanah baru langsung di peta, mengedit atribut bidang, serta menghapus persil secara permanen dari database.
* **Ekspor Dokumen Eksklusif Admin:**
  * **Cetak / Simpan PDF Info Bidang:** Menghasilkan lembar informasi resmi bidang tanah beserta tangkapan gambar (*capture*) peta lokasi dan hasil kesesuaian pola ruang.
  * **Download Excel (CSV):** Mengunduh laporan rekapitulasi tabel bidang tanah dari halaman Dashboard.

---

## 🛠️ Arsitektur & Teknologi

* **Frontend:** HTML5, Tailwind CSS, Leaflet.js, Leaflet-Geoman, Turf.js, Chart.js, html2canvas.
* **Backend API:** Node.js, Express.js, JSON Web Token (`jsonwebtoken`), `dotenv`, `cors`.
* **Database Spasial:** PostgreSQL + PostGIS (`boroplan_db`) dengan indeks spasial GIST.

---

## 📁 Struktur Direktori Proyek

```text
WEBGIS BOROPLAN/
├── data/
│   ├── persil.geojson          # Data sumber bidang tanah (untuk import awal)
│   └── pola_ruang.geojson      # Data sumber rencana pola ruang (untuk import awal)
├── .env                        # Konfigurasi rahasia database & kredensial Admin
├── package.json                # Daftar dependensi Node.js
├── import_data.js              # Skrip migrasi GeoJSON ke tabel PostGIS
├── server.js                   # Server Backend REST API & kontrol keamanan
├── index.html                  # Halaman Beranda
├── peta.html                   # Halaman Peta Interaktif WebGIS
├── dashboard.html              # Halaman Dashboard Statistik & Rekapitulasi
└── README.md                   # Dokumentasi proyek