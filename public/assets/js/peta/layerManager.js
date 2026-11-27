(function (global) {
  const { map, state, groups, updateUIStatusAdmin } = global.BoroplanMap;
  const { escapeHtml, formatLuasM2 } = global.BoroplanUI;

  async function muatKonfigurasiPeta() {
    try {
      const res = await global.BoroplanApi.request('/config');
      const cfg = await res.json();

      state.gsConfig = cfg;
      state.isAdminLoggedIn = Boolean(cfg.isAdminView);
      state.role = cfg.role || (state.isAdminLoggedIn ? 'admin' : 'guest');

      if (!state.isAdminLoggedIn && global.BoroplanApi.getToken()) {
        global.BoroplanApi.clearToken();
      }
      updateUIStatusAdmin();
      inisialisasiLayerWMS();
      perbaruiLabelNop();
    } catch (err) {
      console.error('Gagal memuat konfigurasi peta:', err);
      inisialisasiLayerWMS();
    }
  }

  function inisialisasiLayerWMS() {
    if (state.wmsPolaRuangLayer) map.removeLayer(state.wmsPolaRuangLayer);
    if (state.wmsPersilLayer) map.removeLayer(state.wmsPersilLayer);

    state.wmsPolaRuangLayer = L.tileLayer.wms(state.gsConfig.wmsUrl, {
      layers: state.gsConfig.layerPolaRuang,
      format: 'image/png',
      transparent: true,
      version: '1.1.0',
      opacity: state.currentOpacity,
      maxZoom: 21,
      crossOrigin: true,
      zIndex: 10
    });

    if (document.getElementById('chkPolaRuang').checked) {
      state.wmsPolaRuangLayer.addTo(map);
    }

    state.wmsPersilLayer = L.tileLayer.wms(state.gsConfig.wmsUrl, {
      layers: state.gsConfig.layerPersil,
      format: 'image/png',
      transparent: true,
      version: '1.1.0',
      opacity: state.currentPersilOpacity,
      maxZoom: 21,
      crossOrigin: true,
      zIndex: 20
    });

    if (document.getElementById('chkPersil').checked) {
      state.wmsPersilLayer.addTo(map);
    }
  }

  function refreshWMSCache() {
    const bust = Date.now();
    if (state.wmsPersilLayer) state.wmsPersilLayer.setParams({ _t: bust });
    if (state.wmsPolaRuangLayer) state.wmsPolaRuangLayer.setParams({ _t: bust });
    perbaruiLabelNop();
  }

  async function perbaruiLabelNop() {
    groups.nopLabelGroup.clearLayers();
    const showLabel = document.getElementById('chkLabelNop').checked;
    const showPersil = document.getElementById('chkPersil').checked;

    if (!showLabel || !showPersil || map.getZoom() < 19) return;

    const b = map.getBounds();
    const hak = document.getElementById('filterHak').value;
    const params = new URLSearchParams({
      minx: b.getWest(),
      miny: b.getSouth(),
      maxx: b.getEast(),
      maxy: b.getNorth(),
      hak
    });

    try {
      const res = await global.BoroplanApi.request(`/persil/labels?${params.toString()}`);
      const points = await res.json();

      points.forEach(pt => {
        const shortNop = pt.nop ? pt.nop.split('.').slice(-2).join('.') : '';
        if (!shortNop) return;

        const labelIcon = L.divIcon({
          className: 'nop-text-label',
          html: `<span>${escapeHtml(shortNop)}</span>`,
          iconSize: [70, 16],
          iconAnchor: [35, 8]
        });
        L.marker([pt.lat, pt.lng], { icon: labelIcon, interactive: false }).addTo(groups.nopLabelGroup);
      });
    } catch (err) {
      console.warn('Gagal memuat label NOP:', err);
    }
  }

  function buildGetFeatureInfoUrl(layerName, latlng) {
    const point = map.latLngToContainerPoint(latlng, map.getZoom());
    const size = map.getSize();
    const bbox = map.getBounds().toBBoxString();

    const params = new URLSearchParams({
      SERVICE: 'WMS',
      VERSION: '1.1.1',
      REQUEST: 'GetFeatureInfo',
      LAYERS: layerName,
      QUERY_LAYERS: layerName,
      INFO_FORMAT: 'application/json',
      FEATURE_COUNT: '1',
      SRS: 'EPSG:4326',
      WIDTH: String(size.x),
      HEIGHT: String(size.y),
      BBOX: bbox,
      X: String(Math.round(point.x)),
      Y: String(Math.round(point.y))
    });

    if (layerName === state.gsConfig.layerPersil) {
      const hakDipilih = document.getElementById('filterHak').value;
      if (hakDipilih && hakDipilih !== 'ALL') {
        params.set('CQL_FILTER', `info_status ILIKE '%${hakDipilih}%'`);
      }
    }

    return `${state.gsConfig.wmsUrl}?${params.toString()}`;
  }

  const hoverTooltip = L.tooltip({
    direction: 'top',
    offset: [0, -8],
    className: 'text-xs font-sans shadow-lg'
  });
  let hoverTimer = null;

  function toggleHoverTooltip() {
    if (!document.getElementById('chkHoverTooltip').checked) {
      map.closeTooltip(hoverTooltip);
    }
  }

  map.on('mousemove', function (e) {
    clearTimeout(hoverTimer);
    if (state.modeGambarAktif || !document.getElementById('chkHoverTooltip').checked || !document.getElementById('chkPersil').checked) {
      map.closeTooltip(hoverTooltip);
      return;
    }

    hoverTimer = setTimeout(async () => {
      try {
        const urlPersil = buildGetFeatureInfoUrl(state.gsConfig.layerPersil, e.latlng);
        const res = await fetch(urlPersil);
        const data = await res.json();

        if (data.features && data.features.length > 0) {
          const p = data.features[0].properties || {};
          const nop = p.nop || '-';
          const luasDisplay = formatLuasM2(p.info_luas_m2 || p.infoLuasTa);
          const status = p.info_status || p.infoStatus || '-';

          hoverTooltip
            .setLatLng(e.latlng)
            .setContent(`
              <div class="p-1">
                <div class="font-mono font-bold text-brand">${escapeHtml(nop)}</div>
                <div class="text-[11px] text-slate-600">Luas: <b>${escapeHtml(luasDisplay)}</b> • ${escapeHtml(status)}</div>
              </div>
            `)
            .addTo(map);
        } else {
          map.closeTooltip(hoverTooltip);
        }
      } catch (_) {
        map.closeTooltip(hoverTooltip);
      }
    }, 180);
  });

  map.on('mouseout', () => {
    clearTimeout(hoverTimer);
    map.closeTooltip(hoverTooltip);
  });

  map.on('click', async function (e) {
    if (state.modeGambarAktif) return;

    if (document.getElementById('chkPersil').checked) {
      try {
        const urlPersil = buildGetFeatureInfoUrl(state.gsConfig.layerPersil, e.latlng);
        const res = await fetch(urlPersil);
        const data = await res.json();

        if (data.features && data.features.length > 0) {
          const feat = data.features[0];
          let gid = feat.properties?.gid;
          if (!gid && feat.id && feat.id.includes('.')) {
            gid = feat.id.split('.')[1];
          }

          if (gid) {
            await global.BoroplanPersilCrud.muatDanTampilkanDetailBidang(gid);
            return;
          }
        }
      } catch (err) {
        console.warn('GetFeatureInfo persil gagal:', err);
      }
    }

    if (document.getElementById('chkPolaRuang').checked) {
      try {
        const urlPola = buildGetFeatureInfoUrl(state.gsConfig.layerPolaRuang, e.latlng);
        const res = await fetch(urlPola);
        const data = await res.json();

        if (data.features && data.features.length > 0) {
          const z = data.features[0].properties || {};
          global.BoroplanPersilCrud.tampilkanInfoPolaRuangSaja(z);
        }
      } catch (err) {
        console.warn('GetFeatureInfo pola ruang gagal:', err);
      }
    }
  });

  map.on('moveend zoomend', () => {
    perbaruiLabelNop();
    if (state.isSnappingActive && global.BoroplanMeasure) {
      global.BoroplanMeasure.muatPanduanSnapLokal();
    }
  });

  function toggleLayerPersil() {
    if (!state.wmsPersilLayer) return;
    if (document.getElementById('chkPersil').checked) {
      state.wmsPersilLayer.addTo(map);
      perbaruiLabelNop();
    } else {
      map.removeLayer(state.wmsPersilLayer);
      groups.nopLabelGroup.clearLayers();
    }
  }

  function toggleLayerPolaRuang() {
    if (!state.wmsPolaRuangLayer) return;
    if (document.getElementById('chkPolaRuang').checked) {
      state.wmsPolaRuangLayer.addTo(map);
    } else {
      map.removeLayer(state.wmsPolaRuangLayer);
    }
  }

  function ubahOpacityPersil(val) {
    state.currentPersilOpacity = val / 100;
    document.getElementById('opacityPersilVal').textContent = `${val}%`;
    if (state.wmsPersilLayer) state.wmsPersilLayer.setOpacity(state.currentPersilOpacity);
  }

  function ubahOpacityPolaRuang(val) {
    state.currentOpacity = val / 100;
    document.getElementById('opacityVal').textContent = `${val}%`;
    if (state.wmsPolaRuangLayer) state.wmsPolaRuangLayer.setOpacity(state.currentOpacity);
  }

  function applyFilter() {
    if (!state.wmsPersilLayer) return;
    const hakDipilih = document.getElementById('filterHak').value;
    if (hakDipilih === 'ALL') {
      delete state.wmsPersilLayer.wmsParams.CQL_FILTER;
      state.wmsPersilLayer.redraw();
    } else {
      state.wmsPersilLayer.setParams({
        CQL_FILTER: `info_status ILIKE '%${hakDipilih}%'`
      });
    }
    perbaruiLabelNop();
  }

  function ubahTemaPersil() {
    const tema = document.getElementById('temaPersil')?.value || '';
    const legendaBox = document.getElementById('legendaPersilBox');

    if (state.wmsPersilLayer) {
      if (tema) {
        state.wmsPersilLayer.setParams({ STYLES: tema });
      } else {
        delete state.wmsPersilLayer.wmsParams.STYLES;
        state.wmsPersilLayer.redraw();
      }
    }

    if (!legendaBox) return;
    if (tema === 'persil_jenis_hak') {
      legendaBox.innerHTML = `
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-emerald-500"></span> Hak Milik</div>
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-sky-500"></span> Hak Guna Bangunan (HGB)</div>
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500"></span> Hak Pakai</div>
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-rose-500"></span> Tanah Negara / Lainnya</div>
      `;
    } else if (tema === 'persil_znt') {
      legendaBox.innerHTML = `
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-brand"></span> ZNT Tinggi (AA / AC / AE)</div>
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-amber-500"></span> ZNT Menengah (AB / AD)</div>
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-blue-500"></span> ZNT Rendah / Lainnya</div>
      `;
    } else {
      legendaBox.innerHTML = `
        <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm bg-amber-400/70 border border-amber-500"></span> Bidang Tanah Terdaftar (Standar)</div>
      `;
    }
  }

  global.BoroplanLayers = {
    muatKonfigurasiPeta,
    refreshWMSCache,
    perbaruiLabelNop,
    toggleHoverTooltip,
    toggleLayerPersil,
    toggleLayerPolaRuang,
    ubahOpacityPersil,
    ubahOpacityPolaRuang,
    applyFilter,
    ubahTemaPersil
  };
})(window);
