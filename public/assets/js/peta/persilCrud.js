(function (global) {
  const { map, state, tanganiSesiKedaluwarsa } = global.BoroplanMap;
  const { escapeHtml, formatLuasM2, formatLuasHa, formatRupiah, formatZnt } = global.BoroplanUI;

  async function muatDanTampilkanDetailBidang(gid, zoomToBidang = false) {
    try {
      const res = await global.BoroplanApi.request(`/persil/detail/${gid}`);
      if (!res.ok) return;

      const detail = await res.json();
      const props = detail.properties;
      const geometry = detail.geometry;
      const daftarZona = detail.daftarZona;

      if (state.highlightBidangLayer) map.removeLayer(state.highlightBidangLayer);
      if (geometry) {
        state.highlightBidangLayer = L.geoJSON(geometry, {
          style: { color: '#CA5C7E', weight: 4, fillColor: '#CA5C7E', fillOpacity: 0.45 }
        }).addTo(map);

        if (zoomToBidang && state.highlightBidangLayer.getBounds().isValid()) {
          map.fitBounds(state.highlightBidangLayer.getBounds(), { maxZoom: 19 });
        }
      }

      state.activeSelectedData = { props, geometry, daftarZona };

      const badgeClassMap = {
        success: 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        warning: 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30',
        danger: 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30',
        neutral: 'bg-slate-500/20 text-slate-700 dark:text-slate-300 border-slate-500/30'
      };

      const htmlZona = daftarZona.length > 0
        ? daftarZona.map(z => {
          const k = z.kesesuaian || { status: 'Perlu Verifikasi', level: 'neutral', alasan: '' };
          const badgeCls = badgeClassMap[k.level] || badgeClassMap.neutral;
          const overlapInfo = z.luasIrisanM2 !== undefined && z.luasIrisanM2 !== null
            ? `<div class="flex items-center justify-between text-[11px] pt-1 border-t border-emerald-500/15 mt-1.5">
                 <span class="text-slate-500 dark:text-slate-400">Luas Irisan: <strong class="text-slate-800 dark:text-slate-200 tabular-nums">${escapeHtml(formatLuasM2(z.luasIrisanM2))}</strong></span>
                 <span class="font-bold text-brand dark:text-brand-light tabular-nums">${Number(z.persenOverlap || 0).toLocaleString('id-ID')}% bidang</span>
               </div>`
            : '';

          return `
            <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
              <div class="flex items-center justify-between gap-1.5">
                <span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">${escapeHtml(z.KODE_ZONA)}</span>
                <span class="px-2 py-0.5 rounded border text-[10px] font-bold ${badgeCls}">${escapeHtml(k.status)}</span>
              </div>
              <p class="font-bold text-slate-900 dark:text-white text-xs pt-1">${escapeHtml(z.NAMA_ZONA)}</p>
              <p class="text-[11px] text-slate-600 dark:text-slate-300">Sub-Zona ${escapeHtml(z.KODE_SUBZONA)}: ${escapeHtml(z.NAMA_SUBZONA)}</p>
              ${k.alasan ? `<p class="text-[10px] text-slate-500 dark:text-slate-400 italic">${escapeHtml(k.alasan)}</p>` : ''}
              ${overlapInfo}
            </div>
          `;
        }).join('')
        : `<div class="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 text-[11px]">Bidang di luar cakupan rencana pola ruang.</div>`;

      let htmlAdminSection = '';
      if (state.isAdminLoggedIn) {
        const canDelete = state.role === 'super_admin';
        const btnGridCols = canDelete ? 'grid-cols-3' : 'grid-cols-2';
        htmlAdminSection = `
          <div class="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
            <div class="flex items-center justify-between text-amber-700 dark:text-amber-400">
              <div class="flex items-center gap-1.5">
                <i data-lucide="shield-alert" class="w-4 h-4"></i>
                <span class="text-[10px] font-bold uppercase tracking-wider">Data Sensitif (${state.role === 'super_admin' ? 'Super Admin' : 'Admin'})</span>
              </div>
            </div>

            <div>
              <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Nama Wajib Pajak</span>
              <span class="font-display font-bold text-slate-900 dark:text-white text-sm">${escapeHtml(props.infoSubjek || '-')}</span>
            </div>

            <div class="pt-2 border-t border-amber-500/20 space-y-2">
              <div>
                <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Letak Objek Pajak</span>
                <span class="text-slate-800 dark:text-slate-200 font-medium text-xs break-words leading-relaxed">${escapeHtml(props.infoLetakO || '-')}</span>
              </div>
              <div>
                <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">NJOP Total (Rp)</span>
                <span class="text-emerald-700 dark:text-emerald-400 font-bold text-sm tracking-tight tabular-nums">${escapeHtml(formatRupiah(props.infoNJOPTo))}</span>
              </div>
            </div>

            <div class="grid ${btnGridCols} gap-1.5 pt-1">
              <button onclick="bukaModalEdit()" class="py-1.5 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-center transition flex items-center justify-center gap-1" title="Edit Atribut">
                <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
                <span>Atribut</span>
              </button>
              <button onclick="mulaiEditGeometri()" class="py-1.5 px-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-center transition flex items-center justify-center gap-1" title="Geser Titik Sudut Poligon">
                <i data-lucide="move" class="w-3.5 h-3.5"></i>
                <span>Bentuk</span>
              </button>
              ${canDelete ? `
              <button onclick="hapusPersilPostGIS(${Number(props.gid)})" class="py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-center transition flex items-center justify-center gap-1" title="Hapus Permanen (Khusus Super Admin)">
                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                <span>Hapus</span>
              </button>
              ` : ''}
            </div>
          </div>
        `;
      }

      const luasDisplayM2 = formatLuasM2(props.infoLuasTa || props.luasM2Num);
      const luasDisplayHa = formatLuasHa(props.infoLuasTa || props.luasM2Num);
      const zntDisplay = formatZnt(props.infoKodeZN);

      document.getElementById('sidebarBody').innerHTML = `
        ${htmlAdminSection}
        <div class="space-y-2.5">
          <div class="p-3 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
            <span class="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Nomor Objek Pajak (NOP)</span>
            <span class="font-mono font-bold text-sm text-brand dark:text-brand-light select-all">${escapeHtml(props.nop || '-')}</span>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Luas Bidang</span>
              <span class="font-display font-extrabold text-slate-900 dark:text-white text-sm tabular-nums">${escapeHtml(luasDisplayM2)}</span>
              <span class="block text-[10px] text-slate-500 tabular-nums">${escapeHtml(luasDisplayHa)}</span>
            </div>
            <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Jenis Hak / Status</span>
              <span class="font-bold text-amber-600 dark:text-amber-400 text-xs">${escapeHtml(props.infoStatus || '-')}</span>
            </div>
          </div>

          <div class="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
            <div>
              <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Penggunaan Tanah (INFOJPT)</span>
              <span class="font-semibold text-slate-800 dark:text-slate-200">${escapeHtml(props.infoJPT || '-')}</span>
            </div>
            <div class="border-t border-slate-200 dark:border-slate-800 pt-2">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Zona Nilai Tanah (ZNT — Rp/m²)</span>
              <span class="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">${escapeHtml(zntDisplay)}</span>
            </div>
            <div class="border-t border-slate-200 dark:border-slate-800 pt-2 grid grid-cols-2 gap-2">
              <div>
                <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Tahun Data</span>
                <span class="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">${escapeHtml(props.infoTahunP || '-')}</span>
              </div>
              <div>
                <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Pekerjaan</span>
                <span class="font-semibold text-slate-800 dark:text-slate-200">${escapeHtml(props.infoPekerj || '-')}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
          <div class="flex items-center justify-between">
            <span class="font-bold text-slate-900 dark:text-white text-xs">Hasil Auto-Overlay Pola Ruang</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-brand-subtle text-brand font-semibold">EPSG:4326</span>
          </div>
          ${htmlZona}
        </div>

        ${state.isAdminLoggedIn ? `
        <div class="pt-2 border-t border-slate-200 dark:border-slate-800">
          <button onclick="cetakInfoBidang()" class="w-full py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-100 dark:text-slate-950 font-bold flex items-center justify-center gap-2 transition shadow-sm">
            <i data-lucide="printer" class="w-4 h-4"></i>
            <span>Cetak / Simpan PDF Resmi</span>
          </button>
        </div>
        ` : ''}
      `;

      document.getElementById('infoSidebar').classList.remove('hidden');
      if (global.lucide) global.lucide.createIcons();
    } catch (err) {
      console.error('Error memuat detail bidang:', err);
    }
  }

  function tampilkanInfoPolaRuangSaja(z) {
    state.activeSelectedData = null;
    if (state.highlightBidangLayer) {
      map.removeLayer(state.highlightBidangLayer);
      state.highlightBidangLayer = null;
    }

    const kodeZona = escapeHtml(z.kode_zon || z.KODE_ZONA || '-');
    const namaZona = escapeHtml(z.nama_zon || z.NAMA_ZONA || 'Zona Pola Ruang');
    const kodeSubz = escapeHtml(z.kode_subz || z.KODE_SUBZONA || '-');
    const namaSubz = escapeHtml(z.nama_subz || z.NAMA_SUBZONA || '-');

    document.getElementById('sidebarBody').innerHTML = `
      <div class="space-y-3">
        <p class="text-[11px] text-slate-500 dark:text-slate-400">Informasi Rencana Pola Ruang (Klik langsung poligon bidang tanah untuk melihat data persil):</p>
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
          <div>
            <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Kode & Nama Zona</span>
            <span class="font-display font-bold text-brand dark:text-brand-light text-sm">${kodeZona} — ${namaZona}</span>
          </div>
          <div class="border-t border-slate-200 dark:border-slate-800 pt-2">
            <span class="text-[10px] text-slate-500 dark:text-slate-400 block font-medium">Kode & Nama Sub-Zona</span>
            <span class="font-semibold text-slate-800 dark:text-white">${kodeSubz} — ${namaSubz}</span>
          </div>
        </div>
      </div>
    `;
    document.getElementById('infoSidebar').classList.remove('hidden');
    if (global.lucide) global.lucide.createIcons();
  }

  function tutupSidebar() {
    document.getElementById('infoSidebar').classList.add('hidden');
    state.activeSelectedData = null;
    if (state.highlightBidangLayer) {
      map.removeLayer(state.highlightBidangLayer);
      state.highlightBidangLayer = null;
    }
  }

  function mulaiEditGeometri() {
    if (!state.isAdminLoggedIn || !state.activeSelectedData || !state.activeSelectedData.geometry) return;

    state.editingGid = state.activeSelectedData.props.gid;
    state.modeGambarAktif = 'EditGeometri';

    if (state.highlightBidangLayer) {
      map.removeLayer(state.highlightBidangLayer);
      state.highlightBidangLayer = null;
    }

    state.editablePolygonLayer = L.geoJSON(state.activeSelectedData.geometry, {
      style: { color: '#0ea5e9', weight: 3, fillColor: '#0ea5e9', fillOpacity: 0.35 }
    }).addTo(map);

    state.editablePolygonLayer.eachLayer(layer => {
      layer.pm.enable({
        allowSelfIntersection: false,
        snappable: state.isSnappingActive,
        snapDistance: state.snapDistance
      });
    });

    document.getElementById('infoSidebar').classList.add('hidden');
    document.getElementById('measureHudMode').textContent = `Edit Geometri NOP ${state.activeSelectedData.props.nop}`;
    document.getElementById('btnSimpanGeometriHud').classList.remove('hidden');
    document.getElementById('measureHudPill').classList.remove('hidden');
    if (global.lucide) global.lucide.createIcons();
  }

  async function simpanEditGeometri() {
    if (!state.editablePolygonLayer || !state.editingGid) return;

    let updatedGeoJson = null;
    state.editablePolygonLayer.eachLayer(layer => {
      layer.pm.disable();
      updatedGeoJson = layer.toGeoJSON();
    });

    if (!updatedGeoJson) return;
    const luasBaruM2 = Math.round(turf.area(updatedGeoJson)).toLocaleString('id-ID');

    try {
      const res = await global.BoroplanApi.request(`/persil/${state.editingGid}/geometry`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          geometry: updatedGeoJson.geometry,
          infoLuasTa: luasBaruM2
        })
      });

      if (tanganiSesiKedaluwarsa(res)) return;

      const result = await res.json();
      if (res.ok) {
        alert(`${result.message}\nLuas terhitung otomatis: ${luasBaruM2} m²`);
        const savedGid = state.editingGid;
        global.BoroplanMeasure.batalGambar();
        global.BoroplanLayers.refreshWMSCache();
        await muatDanTampilkanDetailBidang(savedGid);
      } else {
        alert(result.error || 'Gagal menyimpan geometri.');
      }
    } catch (_) {
      alert('Gagal terhubung ke server.');
    }
  }

  async function cetakInfoBidang() {
    if (!state.activeSelectedData || !state.highlightBidangLayer) return;
    const { props, daftarZona } = state.activeSelectedData;
    const tgl = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

    map.fitBounds(state.highlightBidangLayer.getBounds(), { maxZoom: 19, animate: false });
    await new Promise(resolve => setTimeout(resolve, 600));

    let mapImageHtml = '';
    try {
      const mapElement = document.getElementById('map');
      const canvas = await html2canvas(mapElement, {
        useCORS: true,
        allowTaint: false,
        logging: false,
        ignoreElements: (el) => el.classList.contains('leaflet-control-container')
      });
      const imgDataUrl = canvas.toDataURL('image/png');
      mapImageHtml = `
        <div style="margin-bottom: 16px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; position: relative;">
          <div style="background: #f1f5f9; padding: 6px 10px; font-size: 11px; font-weight: bold; color: #334155; border-bottom: 1px solid #cbd5e1; display:flex; justify-content:space-between; align-items:center;">
            <span>PETA LOKASI BIDANG TANAH & KESESUAIAN POLA RUANG</span>
            <span>CRS: WGS 84 / EPSG:4326</span>
          </div>
          <img src="${imgDataUrl}" style="width: 100%; height: 260px; object-fit: cover; display: block;" />
          <div style="position:absolute; top:38px; right:10px; background:rgba(255,255,255,0.92); border:1px solid #cbd5e1; border-radius:6px; padding:4px 7px; text-align:center; box-shadow:0 2px 6px rgba(0,0,0,0.12);">
            <svg width="16" height="22" viewBox="0 0 16 22" style="display:block; margin:0 auto;">
              <polygon points="8,1 14,19 8,15 2,19" fill="#0f172a"/>
            </svg>
            <span style="font-size:9px; font-weight:800; color:#0f172a; letter-spacing:0.5px;">U</span>
          </div>
        </div>
      `;
    } catch (err) {
      console.warn('Gagal menangkap gambar peta:', err);
      mapImageHtml = `<p style="font-size:11px; color:#64748b; font-style:italic;">(Pratinjau gambar peta tidak tersedia)</p>`;
    }

    const barisAdmin = state.isAdminLoggedIn ? `
      <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold; background:#fffbeb;">Nama Wajib Pajak</td><td style="padding:7px 10px; border:1px solid #cbd5e1; background:#fffbeb;">${escapeHtml(props.infoSubjek || '-')}</td></tr>
      <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold; background:#fffbeb;">Letak Objek Pajak</td><td style="padding:7px 10px; border:1px solid #cbd5e1; background:#fffbeb;">${escapeHtml(props.infoLetakO || '-')}</td></tr>
      <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold; background:#fffbeb;">NJOP Total</td><td style="padding:7px 10px; border:1px solid #cbd5e1; background:#fffbeb;">${escapeHtml(formatRupiah(props.infoNJOPTo))}</td></tr>
    ` : '';

    const teksZona = daftarZona.length > 0
      ? daftarZona.map(z => {
        const statusK = z.kesesuaian?.status ? ` [${z.kesesuaian.status}]` : '';
        const overlapTxt = z.persenOverlap !== undefined ? ` — ${formatLuasM2(z.luasIrisanM2)} (${z.persenOverlap}%)` : '';
        return `<b>${escapeHtml(z.KODE_ZONA)} - ${escapeHtml(z.NAMA_ZONA)}</b>${escapeHtml(statusK)} (Sub-Zona: ${escapeHtml(z.KODE_SUBZONA)} - ${escapeHtml(z.NAMA_SUBZONA)})${escapeHtml(overlapTxt)}`;
      }).join('<br>')
      : 'Di luar cakupan poligon pola ruang';

    const printEl = document.getElementById('printArea');
    printEl.innerHTML = `
      <div style="font-family: sans-serif; max-width: 720px; margin: auto;">
        <div style="border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end;">
          <div>
            <h2 style="margin:0; font-size: 18px; color: #0f172a;">BOROPLAN — Lembar Informasi Pertanahan & Pola Ruang</h2>
            <p style="margin:3px 0 0; font-size: 11px; color: #475569;">Desa Borobudur, Kecamatan Borobudur, Kabupaten Magelang</p>
          </div>
          <span style="font-size: 11px; color: #475569;">Dicetak: ${escapeHtml(tgl)}</span>
        </div>

        ${mapImageHtml}

        <table style="width:100%; border-collapse: collapse; font-size: 12px; margin-bottom: 14px;">
          <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold; width: 38%;">Nomor Objek Pajak (NOP)</td><td style="padding:7px 10px; border:1px solid #cbd5e1; font-family: monospace; font-weight: bold;">${escapeHtml(props.nop || '-')}</td></tr>
          ${barisAdmin}
          <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold;">Luas Bidang Tanah</td><td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(formatLuasM2(props.infoLuasTa))} (${escapeHtml(formatLuasHa(props.infoLuasTa))})</td></tr>
          <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold;">Status / Jenis Hak</td><td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(props.infoStatus || '-')}</td></tr>
          <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold;">Jenis Penggunaan Tanah (JPT)</td><td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(props.infoJPT || '-')}</td></tr>
          <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold;">Zona Nilai Tanah (ZNT)</td><td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(formatZnt(props.infoKodeZN))}</td></tr>
          <tr><td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold;">Kesesuaian Pola Ruang</td><td style="padding:7px 10px; border:1px solid #cbd5e1;">${teksZona}</td></tr>
        </table>
        <p style="font-size: 10px; color: #64748b; margin: 0;">Dokumen resmi yang dihasilkan melalui WebGIS BOROPLAN (WGS 84 / EPSG:4326 • GeoServer WMS • PostGIS).</p>
      </div>
    `;

    printEl.classList.remove('hidden');
    setTimeout(() => {
      window.print();
      printEl.classList.add('hidden');
    }, 150);
  }

  function bukaModalEdit() {
    const p = state.activeSelectedData?.props;
    if (!p) {
      alert('Pilih bidang tanah terlebih dahulu sebelum mengedit atribut.');
      return;
    }
    document.getElementById('crudModalTitle').textContent = 'Edit Atribut Bidang Tanah';
    document.getElementById('crudGid').value = p.gid;
    document.getElementById('crudNop').value = p.nop || '';
    document.getElementById('crudSubjek').value = p.infoSubjek || '';
    document.getElementById('crudLuas').value = p.infoLuasTa || '';
    document.getElementById('crudStatus').value = p.infoStatus || 'HAK MILIK';
    document.getElementById('crudJpt').value = p.infoJPT || '';
    document.getElementById('crudZnt').value = p.infoKodeZN || '';
    document.getElementById('crudLetak').value = p.infoLetakO || '';
    document.getElementById('crudNjop').value = p.infoNJOPTo || '';
    document.getElementById('crudTahun').value = p.infoTahunP || '';
    document.getElementById('crudPekerjaan').value = p.infoPekerj || '';
    state.pendingGeometry = null;
    document.getElementById('crudPersilModal').classList.remove('hidden');
  }

  function tutupModalCrud() {
    document.getElementById('crudPersilModal').classList.add('hidden');
    document.getElementById('formCrudPersil').reset();
    state.pendingGeometry = null;
  }

  async function simpanCrudPersil(e) {
    e.preventDefault();
    const gid = document.getElementById('crudGid').value;
    const payloadProps = {
      nop: document.getElementById('crudNop').value,
      infoSubjek: document.getElementById('crudSubjek').value,
      infoLuasTa: document.getElementById('crudLuas').value,
      infoStatus: document.getElementById('crudStatus').value,
      infoJPT: document.getElementById('crudJpt').value,
      infoKodeZN: document.getElementById('crudZnt').value,
      infoLetakO: document.getElementById('crudLetak').value,
      infoNJOPTo: document.getElementById('crudNjop').value,
      infoTahunP: document.getElementById('crudTahun').value,
      infoPekerj: document.getElementById('crudPekerjaan').value
    };

    try {
      const res = gid
        ? await global.BoroplanApi.request(`/persil/${gid}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadProps)
          })
        : await global.BoroplanApi.request('/persil', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ properties: payloadProps, geometry: state.pendingGeometry })
          });

      if (tanganiSesiKedaluwarsa(res)) return;

      const result = await res.json();
      if (res.ok) {
        alert(result.message);
        tutupModalCrud();
        tutupSidebar();
        global.BoroplanLayers.refreshWMSCache();
      } else {
        alert(result.error || 'Terjadi kesalahan saat menyimpan.');
      }
    } catch (_) {
      alert('Gagal terhubung ke server.');
    }
  }

  async function hapusPersilPostGIS(gid) {
    const nop = state.activeSelectedData?.props?.nop || gid;
    if (!confirm(`Yakin ingin menghapus bidang tanah NOP ${nop} secara permanen dari database?`)) return;
    try {
      const res = await global.BoroplanApi.request(`/persil/${gid}`, { method: 'DELETE' });
      if (tanganiSesiKedaluwarsa(res)) return;
      const result = await res.json();
      if (res.ok) {
        alert(result.message);
        tutupSidebar();
        global.BoroplanLayers.refreshWMSCache();
      } else {
        alert(result.error || 'Gagal menghapus data.');
      }
    } catch (_) {
      alert('Gagal terhubung ke server.');
    }
  }

  function bukaModalUploadGeoJson() {
    document.getElementById('uploadGeoJsonFeedback').classList.add('hidden');
    document.getElementById('uploadGeoJsonModal').classList.remove('hidden');
  }

  function tutupModalUploadGeoJson() {
    document.getElementById('uploadGeoJsonModal').classList.add('hidden');
    document.getElementById('formUploadGeoJson').reset();
  }

  async function prosesUploadGeoJson(e) {
    e.preventDefault();
    const fileInput = document.getElementById('uploadGeoJsonFile');
    const feedback = document.getElementById('uploadGeoJsonFeedback');
    const file = fileInput.files?.[0];
    if (!file) return;

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);

      feedback.textContent = 'Mengunggah & memvalidasi geometri ke PostGIS...';
      feedback.className = 'text-xs text-slate-600 dark:text-slate-300';
      feedback.classList.remove('hidden');

      const res = await global.BoroplanApi.request('/persil/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed)
      });

      if (tanganiSesiKedaluwarsa(res)) return;
      const result = await res.json();

      if (res.ok) {
        feedback.textContent = `${result.message} (Diperbaiki otomatis: ${result.repaired || 0})`;
        feedback.className = 'text-xs font-semibold text-emerald-600 dark:text-emerald-400';
        global.BoroplanLayers.refreshWMSCache();
      } else {
        feedback.textContent = result.error || 'Gagal mengunggah GeoJSON.';
        feedback.className = 'text-xs font-semibold text-rose-500';
      }
    } catch (err) {
      feedback.textContent = `File GeoJSON tidak valid: ${err.message}`;
      feedback.className = 'text-xs font-semibold text-rose-500';
      feedback.classList.remove('hidden');
    }
  }

  global.BoroplanPersilCrud = {
    muatDanTampilkanDetailBidang,
    tampilkanInfoPolaRuangSaja,
    tutupSidebar,
    mulaiEditGeometri,
    simpanEditGeometri,
    cetakInfoBidang,
    bukaModalEdit,
    tutupModalCrud,
    simpanCrudPersil,
    hapusPersilPostGIS,
    bukaModalUploadGeoJson,
    tutupModalUploadGeoJson,
    prosesUploadGeoJson
  };
})(window);
