(function (global) {
  const { map, state, groups } = global.BoroplanMap;
  const { formatLuasM2, formatLuasHa } = global.BoroplanUI;

  map.pm.setLang('id');

  async function muatPanduanSnapLokal() {
    groups.snapGuideGroup.clearLayers();
    if (!state.isSnappingActive) return;

    const b = map.getBounds();
    let minx = b.getWest();
    let miny = b.getSouth();
    let maxx = b.getEast();
    let maxy = b.getNorth();

    if ((maxx - minx) > 0.018 || (maxy - miny) > 0.018) {
      const c = map.getCenter();
      minx = c.lng - 0.008;
      maxx = c.lng + 0.008;
      miny = c.lat - 0.008;
      maxy = c.lat + 0.008;
    }

    try {
      const res = await global.BoroplanApi.request(`/persil/snap-guides?bbox=${minx},${miny},${maxx},${maxy}`);
      const fc = await res.json();
      L.geoJSON(fc, {
        style: { color: '#38bdf8', weight: 1, opacity: 0.35, fillOpacity: 0 },
        interactive: false
      }).addTo(groups.snapGuideGroup);
    } catch (err) {
      console.warn('Gagal memuat panduan snap:', err);
    }
  }

  function terapkanOpsiSnapPadaModeAktif() {
    map.pm.setGlobalOptions({
      snappable: state.isSnappingActive,
      snapDistance: state.snapDistance
    });

    if (state.modeGambarAktif && state.modeGambarAktif !== 'EditGeometri') {
      mulaiGambar(state.modeGambarAktif);
    } else if (state.modeGambarAktif === 'EditGeometri' && state.editablePolygonLayer) {
      state.editablePolygonLayer.eachLayer(layer => {
        layer.pm.enable({
          allowSelfIntersection: false,
          snappable: state.isSnappingActive,
          snapDistance: state.snapDistance
        });
      });
    }
  }

  function ubahSnapDistance(val) {
    state.snapDistance = Number(val) || 20;
    document.getElementById('snapDistanceVal').textContent = `${state.snapDistance} px`;
    terapkanOpsiSnapPadaModeAktif();
  }

  async function toggleSnapping(enable) {
    state.isSnappingActive = enable;
    document.getElementById('snapToleranceContainer').classList.toggle('hidden', !state.isSnappingActive);

    if (state.isSnappingActive) {
      await muatPanduanSnapLokal();
    } else {
      groups.snapGuideGroup.clearLayers();
    }

    terapkanOpsiSnapPadaModeAktif();
  }

  function mulaiGambar(mode) {
    batalGambar();
    state.modeGambarAktif = mode;
    if (global.BoroplanPersilCrud) global.BoroplanPersilCrud.tutupSidebar();

    if (state.isSnappingActive) muatPanduanSnapLokal();

    const statusBox = document.getElementById('measureStatusBox');
    const hintText = document.getElementById('measureHintText');
    const hudPill = document.getElementById('measureHudPill');
    const hudMode = document.getElementById('measureHudMode');

    let labelMode = 'Mengukur...';
    if (mode === 'Line') {
      labelMode = 'Ukur Jarak';
      map.pm.enableDraw('Line', {
        snappable: state.isSnappingActive,
        snapDistance: state.snapDistance,
        templineStyle: { color: '#CA5C7E', weight: 3 }
      });
    } else if (mode === 'Polygon') {
      labelMode = 'Ukur Luas';
      map.pm.enableDraw('Polygon', {
        snappable: state.isSnappingActive,
        snapDistance: state.snapDistance,
        templineStyle: { color: '#f59e0b', weight: 3 }
      });
    } else if (mode === 'NewPersil') {
      labelMode = 'Digitasi Persil';
      map.pm.enableDraw('Polygon', {
        snappable: state.isSnappingActive,
        snapDistance: state.snapDistance,
        templineStyle: { color: '#CA5C7E', weight: 3 }
      });
    }

    hintText.textContent = `Mode ${labelMode} aktif`;
    hudMode.textContent = `Mode ${labelMode}`;
    statusBox.classList.remove('hidden');
    hudPill.classList.remove('hidden');
    if (global.lucide) global.lucide.createIcons();

    const sidebarContent = document.querySelector('#mainLeftSidebar > div.p-3\\.5');
    if (sidebarContent) sidebarContent.scrollTop = sidebarContent.scrollHeight;
  }

  function batalGambar() {
    map.pm.disableDraw();
    if (state.editablePolygonLayer) {
      map.removeLayer(state.editablePolygonLayer);
      state.editablePolygonLayer = null;
    }
    state.editingGid = null;
    state.modeGambarAktif = null;
    document.getElementById('measureStatusBox').classList.add('hidden');
    document.getElementById('measureHudPill').classList.add('hidden');
    document.getElementById('btnSimpanGeometriHud').classList.add('hidden');
  }

  map.on('pm:create', function (e) {
    const layer = e.layer;
    const geojson = layer.toGeoJSON();
    map.removeLayer(layer);

    if (state.modeGambarAktif === 'NewPersil' && state.isAdminLoggedIn) {
      const luasM2 = Math.round(turf.area(geojson));
      state.pendingGeometry = geojson.geometry;
      document.getElementById('crudModalTitle').textContent = 'Tambah Bidang Tanah Baru';
      document.getElementById('crudGid').value = '';
      document.getElementById('crudLuas').value = luasM2.toLocaleString('id-ID');
      document.getElementById('crudPersilModal').classList.remove('hidden');
    } else if (e.shape === 'Line') {
      groups.measureGroup.addLayer(layer);
      const panjangMeter = (turf.length(geojson, { units: 'kilometers' }) * 1000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      layer.setStyle({ color: '#CA5C7E', weight: 3 });
      layer.bindPopup(`<div class="text-xs p-1"><b>Hasil Ukur Jarak:</b><br><span class="text-brand font-bold text-sm">${panjangMeter} m</span></div>`).openPopup();
      document.getElementById('btnHapusUkur').classList.remove('hidden');
    } else if (e.shape === 'Polygon') {
      groups.measureGroup.addLayer(layer);
      const luasM2 = Math.round(turf.area(geojson));
      layer.setStyle({ color: '#f59e0b', fillColor: '#f59e0b', fillOpacity: 0.3 });
      layer.bindPopup(`<div class="text-xs p-1"><b>Hasil Ukur Luas:</b><br><span class="text-amber-600 font-bold text-sm">${formatLuasM2(luasM2)}</span><br><span class="text-[11px] text-slate-500">(${formatLuasHa(luasM2)})</span></div>`).openPopup();
      document.getElementById('btnHapusUkur').classList.remove('hidden');
    }

    batalGambar();
    if (global.lucide) global.lucide.createIcons();
  });

  function hapusSemuaHasilUkur() {
    groups.measureGroup.clearLayers();
    document.getElementById('btnHapusUkur').classList.add('hidden');
  }

  global.BoroplanMeasure = {
    muatPanduanSnapLokal,
    ubahSnapDistance,
    toggleSnapping,
    mulaiGambar,
    batalGambar,
    hapusSemuaHasilUkur
  };
})(window);
