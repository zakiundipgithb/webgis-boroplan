(function (global) {
  const { map, state, groups } = global.BoroplanMap;
  const { escapeHtml, formatLuasM2, formatLuasHa, formatRupiah, formatZnt } = global.BoroplanUI;

  let activeQueryParams = null;

  async function cariNOP() {
    const keyword = document.getElementById('searchNopInput').value.trim();
    const feedback = document.getElementById('searchFeedback');
    feedback.classList.add('hidden');
    if (!keyword) return;

    try {
      const res = await global.BoroplanApi.request(`/persil/cari?q=${encodeURIComponent(keyword)}`);
      const data = await res.json();
      if (!res.ok) {
        feedback.textContent = data.error || `NOP "${keyword}" tidak ditemukan.`;
        feedback.classList.remove('hidden');
        return;
      }
      await global.BoroplanPersilCrud.muatDanTampilkanDetailBidang(data.gid, true);
    } catch (_) {
      feedback.textContent = 'Gagal melakukan pencarian NOP.';
      feedback.classList.remove('hidden');
    }
  }

  function kumpulkanKriteriaFilter() {
    const minLuas = document.getElementById('qMinLuas')?.value.trim() || '';
    const maxLuas = document.getElementById('qMaxLuas')?.value.trim() || '';
    const minNjop = document.getElementById('qMinNjop')?.value.trim() || '';
    const maxNjop = document.getElementById('qMaxNjop')?.value.trim() || '';
    const jenisHak = document.getElementById('qJenisHak')?.value || 'ALL';
    const zonaPolaRuang = document.getElementById('qZona')?.value.trim() || '';
    const penggunaan = document.getElementById('qPenggunaan')?.value.trim() || '';

    const params = new URLSearchParams();
    if (minLuas) params.set('minLuas', minLuas);
    if (maxLuas) params.set('maxLuas', maxLuas);
    if (minNjop) params.set('minNjop', minNjop);
    if (maxNjop) params.set('maxNjop', maxNjop);
    if (jenisHak && jenisHak !== 'ALL') params.set('jenisHak', jenisHak);
    if (zonaPolaRuang && zonaPolaRuang !== 'ALL') params.set('zonaPolaRuang', zonaPolaRuang);
    if (penggunaan) params.set('penggunaan', penggunaan);
    return params;
  }

  async function jalankanQueryFilter() {
    const params = kumpulkanKriteriaFilter();
    activeQueryParams = params;
    const summaryEl = document.getElementById('queryResultSummary');
    const btnZoom = document.getElementById('btnZoomQuery');

    summaryEl.textContent = 'Mencari bidang tanah...';
    summaryEl.classList.remove('hidden');

    try {
      const res = await global.BoroplanApi.request(`/persil/filter?${params.toString()}`);
      const fc = await res.json();
      if (!res.ok) {
        summaryEl.textContent = fc.error || 'Query filter gagal.';
        return;
      }

      groups.queryResultGroup.clearLayers();
      if (fc.features && fc.features.length > 0) {
        const layer = L.geoJSON(fc, {
          style: {
            color: '#06b6d4',
            weight: 2.5,
            fillColor: '#06b6d4',
            fillOpacity: 0.35
          },
          onEachFeature: (feat, lyr) => {
            const p = feat.properties || {};
            const luasTxt = formatLuasM2(p.infoLuasTa || p.luasM2Num);
            const zntTxt = formatZnt(p.infoKodeZN);
            const njopLine = state.isAdminLoggedIn
              ? `<div>NJOP Total: <b>${escapeHtml(formatRupiah(p.infoNJOPTo))}</b></div>`
              : '';
            lyr.bindPopup(`
              <div class="text-xs space-y-1 p-0.5">
                <div class="font-mono font-bold text-brand">${escapeHtml(p.nop || '-')}</div>
                <div>Luas: <b>${escapeHtml(luasTxt)}</b> (${escapeHtml(formatLuasHa(p.infoLuasTa || p.luasM2Num))})</div>
                <div>Hak: <b>${escapeHtml(p.infoStatus || '-')}</b></div>
                <div>ZNT: <b>${escapeHtml(zntTxt)}</b></div>
                <div>Pola Ruang: <b>${escapeHtml(p.zonaPolaRuang || '-')}</b></div>
                ${njopLine}
                <button onclick="BoroplanPersilCrud.muatDanTampilkanDetailBidang(${Number(p.gid)}, false)" class="mt-1 px-2 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold">
                  Lihat Detail Lengkap
                </button>
              </div>
            `);
          }
        }).addTo(groups.queryResultGroup);

        if (layer.getBounds().isValid()) {
          map.fitBounds(layer.getBounds(), { maxZoom: 19, padding: [24, 24] });
        }
        btnZoom.classList.remove('hidden');
      } else {
        btnZoom.classList.add('hidden');
      }

      const jumlahTampil = Number(fc.totalCount || 0).toLocaleString('id-ID');
      const jumlahTotal = Number(fc.totalMatched || fc.totalCount || 0).toLocaleString('id-ID');
      const infoTerpotong = fc.truncated
        ? ` <span class="text-amber-600 dark:text-amber-400 font-semibold">(menampilkan ${jumlahTampil} dari ${jumlahTotal} bidang — persempit filter untuk melihat sisanya)</span>`
        : '';
      summaryEl.innerHTML = `Ditemukan <strong>${jumlahTotal} bidang</strong> • Total luas tampil: <strong>${escapeHtml(formatLuasM2(fc.totalLuasM2 || 0))}</strong> (${escapeHtml(formatLuasHa(fc.totalLuasM2 || 0))})${infoTerpotong}`;
    } catch (_) {
      summaryEl.textContent = 'Gagal terhubung ke server untuk query spasial.';
    }
  }

  function zoomKeHasilQuery() {
    const layers = groups.queryResultGroup.getLayers();
    if (layers.length > 0 && layers[0].getBounds && layers[0].getBounds().isValid()) {
      map.fitBounds(layers[0].getBounds(), { maxZoom: 19, padding: [24, 24] });
    }
  }

  function resetQueryFilter() {
    ['qMinLuas', 'qMaxLuas', 'qMinNjop', 'qMaxNjop', 'qZona', 'qPenggunaan'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    const sel = document.getElementById('qJenisHak');
    if (sel) sel.value = 'ALL';
    activeQueryParams = null;
    groups.queryResultGroup.clearLayers();
    document.getElementById('queryResultSummary').classList.add('hidden');
    document.getElementById('btnZoomQuery').classList.add('hidden');
  }

  async function unduhGeoJsonPeta() {
    if (!state.isAdminLoggedIn) {
      alert('Akses ditolak. Fitur Unduh GeoJSON khusus Admin & Super Admin.');
      return;
    }

    const params = activeQueryParams || kumpulkanKriteriaFilter();
    try {
      const res = await global.BoroplanApi.request(`/persil/export?${params.toString()}`);
      if (global.BoroplanMap.tanganiSesiKedaluwarsa(res)) return;
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || 'Gagal mengunduh GeoJSON.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `BOROPLAN_Persil_${new Date().toISOString().slice(0, 10)}.geojson`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (_) {
      alert('Gagal terhubung ke server saat mengunduh GeoJSON.');
    }
  }

  global.BoroplanQuery = {
    cariNOP,
    jalankanQueryFilter,
    zoomKeHasilQuery,
    resetQueryFilter,
    unduhGeoJsonPeta
  };
})(window);
