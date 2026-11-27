(function (global) {
  if (typeof global.L === 'undefined') {
    const mapEl = document.getElementById('map');
    if (mapEl) {
      mapEl.innerHTML = '<div class="p-6 text-center text-sm text-rose-500 font-semibold">Library peta (Leaflet) gagal dimuat. Periksa aset di public/vendor/leaflet/.</div>';
    }
    return;
  }

  const DEFAULT_CENTER = [-7.6055, 110.2155];
  const DEFAULT_ZOOM = 17;

  const map = L.map('map', {
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: true,
    preferCanvas: true
  });

  // Skala kartografis standar (meter / kilometer)
  L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

  const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 21,
    crossOrigin: true,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  const satelitLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 21,
    crossOrigin: true,
    attribution: '&copy; Esri World Imagery'
  });

  const state = {
    isAdminLoggedIn: false,
    role: 'guest',
    gsConfig: {
      wmsUrl: '/geoserver/wms',
      layerPersil: 'pertanahan:persil',
      layerPolaRuang: 'pertanahan:pola_ruang'
    },
    wmsPersilLayer: null,
    wmsPolaRuangLayer: null,
    highlightBidangLayer: null,
    editablePolygonLayer: null,
    editingGid: null,
    currentOpacity: 0.65,
    currentPersilOpacity: 0.85,
    modeGambarAktif: null,
    pendingGeometry: null,
    activeSelectedData: null,
    isSnappingActive: false,
    snapDistance: 20
  };

  const groups = {
    measureGroup: L.layerGroup().addTo(map),
    nopLabelGroup: L.layerGroup().addTo(map),
    snapGuideGroup: L.layerGroup().addTo(map),
    queryResultGroup: L.layerGroup().addTo(map),
    gpsMarkerGroup: L.layerGroup().addTo(map)
  };

  function resetExtent() {
    map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true });
  }

  function locateMe() {
    if (!navigator.geolocation) {
      alert('Browser Anda tidak mendukung fitur Geolocation.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        groups.gpsMarkerGroup.clearLayers();
        L.circle([latitude, longitude], {
          radius: Math.min(accuracy || 25, 100),
          color: '#3b82f6',
          fillColor: '#3b82f6',
          fillOpacity: 0.15,
          weight: 1.5
        }).addTo(groups.gpsMarkerGroup);
        L.circleMarker([latitude, longitude], {
          radius: 6,
          color: '#ffffff',
          weight: 2,
          fillColor: '#2563eb',
          fillOpacity: 1
        })
          .bindPopup(`<div class="text-xs p-0.5"><b>Lokasi Anda</b><br><span class="font-mono">${latitude.toFixed(6)}, ${longitude.toFixed(6)}</span></div>`)
          .addTo(groups.gpsMarkerGroup)
          .openPopup();
        map.setView([latitude, longitude], 18, { animate: true });
      },
      (err) => {
        alert(`Gagal mendapatkan lokasi GPS: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  // Penampil koordinat kursor real-time (Lat, Lng) dalam WGS 84 / EPSG:4326
  map.on('mousemove', (e) => {
    const el = document.getElementById('cursorCoordsText');
    if (el) {
      el.textContent = `Lat: ${e.latlng.lat.toFixed(6)}, Lng: ${e.latlng.lng.toFixed(6)}`;
    }
  });

  function toggleSidebarMenu() {
    const sidebar = document.getElementById('mainLeftSidebar');
    const openBtn = document.getElementById('btnOpenSidebar');
    const isHidden = sidebar.classList.contains('hidden');

    if (isHidden) {
      sidebar.classList.remove('hidden');
      openBtn.classList.add('hidden');
    } else {
      sidebar.classList.add('hidden');
      openBtn.classList.remove('hidden');
    }
  }

  function gantiBasemap(tipe) {
    const btnOsm = document.getElementById('btnOsm');
    const btnSatelit = document.getElementById('btnSatelit');
    const activeClass = 'py-1.5 px-2 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-bold text-center transition shadow-sm border border-slate-200/60 dark:border-slate-700/60 flex items-center justify-center gap-1.5';
    const inactiveClass = 'py-1.5 px-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium text-center transition flex items-center justify-center gap-1.5';

    if (tipe === 'osm') {
      map.removeLayer(satelitLayer);
      osmLayer.addTo(map);
      btnOsm.className = activeClass;
      btnSatelit.className = inactiveClass;
    } else {
      map.removeLayer(osmLayer);
      satelitLayer.addTo(map);
      btnSatelit.className = activeClass;
      btnOsm.className = inactiveClass;
    }
    if (global.lucide) global.lucide.createIcons();
  }

  function updateUIStatusAdmin() {
    global.BoroplanAuth.updateAuthBadge(state.role);
    const btnTambahAdmin = document.getElementById('btnTambahPersilAdmin');
    const btnUploadSuper = document.getElementById('btnUploadGeoJsonSuperAdmin');
    const btnExportGeoJson = document.getElementById('btnExportGeoJsonPeta');

    if (btnTambahAdmin) btnTambahAdmin.classList.toggle('hidden', !state.isAdminLoggedIn);
    if (btnExportGeoJson) btnExportGeoJson.classList.toggle('hidden', !state.isAdminLoggedIn);
    if (btnUploadSuper) btnUploadSuper.classList.toggle('hidden', state.role !== 'super_admin');
    if (global.lucide) global.lucide.createIcons();
  }

  function tanganiSesiKedaluwarsa(res) {
    if (res.status === 401 || res.status === 403) {
      if (res.status === 401) {
        global.BoroplanApi.clearToken();
        state.isAdminLoggedIn = false;
        state.role = 'guest';
        updateUIStatusAdmin();
        if (global.tutupModalCrud) global.tutupModalCrud();
        if (global.tutupSidebar) global.tutupSidebar();
        global.BoroplanAuth.bukaModalLogin();
      } else {
        alert('Akses ditolak: Role Anda tidak memiliki izin untuk aksi ini.');
      }
      return true;
    }
    return false;
  }

  global.BoroplanMap = {
    map,
    state,
    groups,
    resetExtent,
    locateMe,
    toggleSidebarMenu,
    gantiBasemap,
    updateUIStatusAdmin,
    tanganiSesiKedaluwarsa
  };
})(window);
