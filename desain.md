# 📐 PANDUAN DESAIN SISTEM — BOROPLAN (desain.md)
*Dokumen acuan resmi desain UI/UX, palet warna, tipografi, dan tata letak.*

---

## 1. Filosofi & Visi Desain

### "Apple Precision meets Modern SaaS"
- **Karakter Utama:** Minimalis, presisi tinggi, fungsional, dan bernuansa premium. Mengedepankan ruang bernapas (*whitespace*), hierarki visual yang tegas, serta interaksi mikro yang halus.
- **Tujuan:** Mengubah WebGIS yang tadinya kaku dan padat menjadi platform spasial modern yang nyaman digunakan oleh instansi, masyarakat, maupun penguji.

### 🚫 Aturan Anti-AI Slop (Wajib Ditaati)
1. **Dilarang Gradien Neon Murahan:** Tidak boleh menggunakan gradien ungu-biru neon (*cyberpunk style*) atau *radial gradient* berlebihan yang tidak bermakna.
2. **Dilarang Border Radius Raksasa:** Hindari `rounded-3xl` yang memakan ruang dan terkesan kekanak-kanakan. Standar sudut: `rounded-lg` (8px) untuk komponen kecil dan `rounded-xl` (12px) untuk kartu/modal.
3. **Dilarang Emoji sebagai Ikon UI:** Hapus semua emoji teks (`🗺️`, `📊`, `🔍`, `🛡️`, dll.) dari tombol dan navigasi. Ganti dengan ikon SVG vektor konsisten menggunakan **Lucide Icons**.
4. **Dilarang Teks Hiasan Berlebihan:** Hindari slogan atau *buzzword* generik yang tidak informatif. Semua teks harus jelas, ringkas, dan merepresentasikan data spasial nyata.

---

## 2. Palet Warna (Konsep 4 Warna Terukur)

Warna logo kelompok adalah **`#CA5C7E` (Berry Rose)**. Sesuai instruksi, warna ini **bukan warna dominan**, melainkan warna aksen (*accent/highlight*).

Sistem menggunakan **4 Warna Kunci** yang harmonis dan nyaman di mata untuk mode Terang (*Light*) dan Gelap (*Dark*):

| Peran Warna | Light Mode | Dark Mode | Fungsi & Penerapan |
| :--- | :--- | :--- | :--- |
| **1. Base Canvas** | `#F8FAFC` *(Slate 50)* | `#0B0F17` *(Deep Obsidian)* | Latar belakang utama halaman (tidak menyilaukan dan tidak hitam pekat). |
| **2. Surface & Card** | `#FFFFFF` *(Pure White)* | `#141C28` *(Muted Navy-Slate)* | Wadah kartu statistik, sidebar peta, navbar, dan tabel. Dilengkapi garis batas tipis (`#E2E8F0` / `#222F42`). |
| **3. Text & Primary Action** | `#0F172A` *(Deep Ink Slate)* | `#F8FAFC` *(Crisp Slate)* | Warna tipografi utama dan tombol aksi primer bergaya Apple (kontras tajam & elegan). |
| **4. Brand Accent (Harmoni)** | `#CA5C7E` *(Rose Accent)* | `#DF7A99` *(Soft Rose Highlight)* | Aksen aktif (*active pill*, *toggle*, garis batas fokus, pin peta terpilih, badge status). |

> **Catatan Warna Fungsional:**
> - Status Sukses / Pola Ruang Aman: `#10B981` (Emerald)
> - Status Peringatan: `#F59E0B` (Amber)
> - Status Bahaya / Hapus: `#EF4444` (Rose/Red)

---

## 3. Sistem Tipografi

Kombinasi 2 font pilihan Google Fonts untuk membedakan sentuhan kreatif dengan fungsionalitas data:

### A. Font Judul (Kreatif & Berkarakter)
- **Keluarga Font:** **`Plus Jakarta Sans`** (atau `Outfit` / `Syne`)
- **Penerapan:** Judul utama Hero di [index.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/index.html), judul [dashboard.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/dashboard.html), dan nama produk.
- **Karakter:** Geometris, modern, profesional, dan memiliki daya tarik visual tinggi tanpa terlihat norak.

### B. Font UI & Data (Clean & Fungsional)
- **Keluarga Font:** **`Inter`**
- **Penerapan:** Navigasi, teks paragraf, tombol kontrol, form input, tabel, serta data spasial (NOP, Luas, Koordinat).
- **Spesifikasi Khusus:** Wajib mengaktifkan `font-variant-numeric: tabular-nums;` agar angka-angka NOP dan nilai luas di peta sejajar rapi saat dibandingkan.

---

## 4. Struktur Komponen & Tata Letak

### A. Navbar Universal (Semua Halaman)
- **Efek:** *Glassmorphism* halus (`backdrop-blur-md` dengan transparansi 85%).
- **Branding Kiri:**
  1. Slot Logo Kelompok (Format SVG).
  2. Garis pemisah tipis (*divider* `h-5 border-r`).
  3. Logo & Nama **BOROPLAN**.
- **Navigasi Kanan:**
  - Pill menu navigasi (*Beranda*, *Peta*, *Dashboard*).
  - Tombol **Toggle Dark/Light Mode** (ikon matahari/bulan bergaya iOS/macOS).
  - Tombol Login Admin / Profil Admin.

### B. Halaman Peta ([peta.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/peta.html)) — Model Sidebar Ringkas
- **Masalah Lama:** Panel kontrol bertumpuk di kiri atas menutupi peta.
- **Solusi Baru:**
  - **Sidebar Kiri Lipat (*Collapsible Sidebar*):**
    - Lebar ramping (320px), dengan tombol toggle *expand/collapse* yang halus.
    - Struktur tab/accordion rapi: *Cari NOP*, *Peta Dasar & Layer*, *Simbologi*, dan *Alat Ukur*.
    - Peta memiliki ruang visual penuh dan bernapas.
  - **Info Bidang (Sidebar Kanan / Modal Lembaran Bawah):** Muncul dengan animasi transisi saat persil diklik.

### C. Halaman Beranda ([index.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/index.html))
- **Hero Section:** Judul tipografi berkelas, subjudul yang menjelaskan studi kasus Wanurejo Borobudur, tombol aksi minimalis bergaya SaaS, dan *interactive preview mockup*.
- **Live Stats Grid:** 4 kartu metrik dengan angka berukuran besar, label minimalis, dan indikator status PostGIS.

### D. Halaman Dashboard ([dashboard.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/dashboard.html))
- Tata letak grid ala Apple Health / Linear dashboard.
- Grafik Chart.js disesuaikan dengan palet warna dark/light baru (tidak menggunakan warna default Chart.js yang kusam).

---

## 5. Rencana Eksekusi Bertahap

1. **Fase 1:** Pengaturan Token CSS Universal (Variabel Warna Light/Dark, Font Google, Lucide Icons, dan Logika Theme Switcher).
2. **Fase 2:** Redesign [index.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/index.html) (Navbar Logo Kelompok + BOROPLAN, Hero SaaS, Kartu Statistik).
3. **Fase 3:** Redesign [peta.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/peta.html) (Sidebar collapsible Apple-style, perapihan kontrol layer, modal info bidang).
4. **Fase 4:** Redesign [dashboard.html](file:///d:/SEMESTER%205/SIPjos/WEBGIS%20BOROPLAN/dashboard.html) (KPI cards, styling Chart.js adaptif, tabel data persil).
