(function (global) {
  if (global.lucide) global.lucide.createIcons();

  function refreshAuthUI(role = 'guest') {
    global.BoroplanAuth.updateAuthBadge(role);
  }

  global.BoroplanAuth.initAuthModal({
    onLoginSuccess: (data) => refreshAuthUI(data.role || 'admin'),
    onLogout: () => refreshAuthUI('guest')
  });

  async function sinkronkanStatusAuth() {
    if (!global.BoroplanApi.getToken()) {
      refreshAuthUI('guest');
      return;
    }
    try {
      const res = await global.BoroplanApi.request('/config');
      if (res.ok) {
        const cfg = await res.json();
        if (!cfg.isAdminView) {
          global.BoroplanApi.clearToken();
          refreshAuthUI('guest');
          return;
        }
        refreshAuthUI(cfg.role || 'admin');
        return;
      }
    } catch (_) {}
    refreshAuthUI('guest');
  }

  async function muatRingkasanBeranda() {
    try {
      const res = await global.BoroplanApi.request('/stats');
      if (!res.ok) throw new Error('Respon server gagal');

      const stats = await res.json();
      const totalPersil = Number(stats.totalPersil || 0);
      const totalLuasM2 = Number(stats.totalLuasM2 || 0);
      const totalKategoriZona = Number(stats.totalKategoriZona || 0);
      const totalPoligonZona = Number(stats.totalPoligonZona || 0);

      document.getElementById('statPersil').textContent = totalPersil.toLocaleString('id-ID');
      document.getElementById('statHektar').textContent = (totalLuasM2 / 10000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      document.getElementById('statMeter').textContent = `Setara ${totalLuasM2.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m²`;
      document.getElementById('statZona').textContent = totalKategoriZona.toLocaleString('id-ID');
      document.getElementById('statPoligonZona').textContent = `Dari ${totalPoligonZona.toLocaleString('id-ID')} poligon rencana ruang`;

      document.getElementById('statusDot').className = 'w-2.5 h-2.5 rounded-full bg-emerald-500';
      document.getElementById('statusServer').textContent = 'PostGIS Online';
    } catch (_) {
      document.getElementById('statPersil').textContent = '-';
      document.getElementById('statHektar').textContent = '-';
      document.getElementById('statZona').textContent = '-';
      document.getElementById('statMeter').textContent = 'Gagal memuat luas poligon';
      document.getElementById('statPoligonZona').textContent = 'Gagal memuat data pola ruang';
      document.getElementById('statusDot').className = 'w-2.5 h-2.5 rounded-full bg-rose-500';
      document.getElementById('statusServer').textContent = 'Server Offline';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    global.BoroplanUI.initScrollReveal({ threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
  });
  global.BoroplanUI.initScrollReveal({ threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

  sinkronkanStatusAuth();
  muatRingkasanBeranda();
})(window);
