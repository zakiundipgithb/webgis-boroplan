(function (global) {
  if (global.lucide) global.lucide.createIcons();

  const { state, resetExtent, locateMe, toggleSidebarMenu, gantiBasemap } = global.BoroplanMap;
  const layers = global.BoroplanLayers;
  const query = global.BoroplanQuery;
  const measure = global.BoroplanMeasure;
  const crud = global.BoroplanPersilCrud;

  global.BoroplanAuth.initAuthModal({
    onLoginSuccess: async () => {
      crud.tutupSidebar();
      await layers.muatKonfigurasiPeta();
    },
    onLogout: async () => {
      state.isAdminLoggedIn = false;
      state.role = 'guest';
      crud.tutupSidebar();
      await layers.muatKonfigurasiPeta();
    }
  });

  // Expose handlers referenced by HTML inline events
  Object.assign(global, {
    resetExtent,
    locateMe,
    toggleSidebarMenu,
    gantiBasemap,
    perbaruiLabelNop: layers.perbaruiLabelNop,
    toggleHoverTooltip: layers.toggleHoverTooltip,
    toggleLayerPersil: layers.toggleLayerPersil,
    toggleLayerPolaRuang: layers.toggleLayerPolaRuang,
    ubahOpacityPersil: layers.ubahOpacityPersil,
    ubahOpacityPolaRuang: layers.ubahOpacityPolaRuang,
    applyFilter: layers.applyFilter,
    ubahTemaPersil: layers.ubahTemaPersil,
    cariNOP: query.cariNOP,
    jalankanQueryFilter: query.jalankanQueryFilter,
    zoomKeHasilQuery: query.zoomKeHasilQuery,
    resetQueryFilter: query.resetQueryFilter,
    unduhGeoJsonPeta: query.unduhGeoJsonPeta,
    ubahSnapDistance: measure.ubahSnapDistance,
    toggleSnapping: measure.toggleSnapping,
    mulaiGambar: measure.mulaiGambar,
    batalGambar: measure.batalGambar,
    hapusSemuaHasilUkur: measure.hapusSemuaHasilUkur,
    mulaiEditGeometri: crud.mulaiEditGeometri,
    simpanEditGeometri: crud.simpanEditGeometri,
    cetakInfoBidang: crud.cetakInfoBidang,
    tutupSidebar: crud.tutupSidebar,
    bukaModalEdit: crud.bukaModalEdit,
    tutupModalCrud: crud.tutupModalCrud,
    simpanCrudPersil: crud.simpanCrudPersil,
    hapusPersilPostGIS: crud.hapusPersilPostGIS,
    bukaModalUploadGeoJson: crud.bukaModalUploadGeoJson,
    tutupModalUploadGeoJson: crud.tutupModalUploadGeoJson,
    prosesUploadGeoJson: crud.prosesUploadGeoJson
  });

  layers.muatKonfigurasiPeta().then(() => {
    const params = new URLSearchParams(window.location.search);
    const gidParam = Number(params.get('gid'));
    const nopParam = params.get('nop');
    if (Number.isInteger(gidParam) && gidParam > 0) {
      crud.muatDanTampilkanDetailBidang(gidParam, true);
    } else if (nopParam) {
      document.getElementById('searchNopInput').value = nopParam;
      query.cariNOP();
    }
  });
})(window);
