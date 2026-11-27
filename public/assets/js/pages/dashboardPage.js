(function (global) {
  const { escapeHtml, formatLuasM2, formatLuasHa, formatRupiah, formatZnt } = global.BoroplanUI;
  const { renderCharts, resizeCharts } = global.BoroplanDashboardUI;

  const ROLE_DEFAULT_TAB = {
    guest: 'charts',
    admin: 'persil',
    super_admin: 'users'
  };

  const state = {
    role: 'guest',
    username: '',
    activeTab: 'charts',
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
    search: '',
    jenisHak: 'ALL',
    zona: 'ALL',
    onlyIncomplete: false,
    aggregates: null,
    users: [],
    auditTotal: 0,
    pendingGeoJson: null,
    pendingGeoJsonMeta: null
  };

  const recordMap = new Map();
  const userMap = new Map();
  let filterTimer = null;

  // ================= TOAST & LOADING UTILITIES =================
  function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const palette = {
      success: 'bg-emerald-600 text-white border-emerald-500',
      error: 'bg-rose-600 text-white border-rose-500',
      warning: 'bg-amber-500 text-slate-950 border-amber-400',
      info: 'bg-slate-900 dark:bg-slate-800 text-white border-slate-700'
    };

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs font-semibold flex items-center justify-between gap-3 transition-all duration-200 ${palette[type] || palette.info}`;
    toast.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button type="button" class="opacity-80 hover:opacity-100 font-bold" aria-label="Tutup">✕</button>
    `;
    toast.querySelector('button').onclick = () => toast.remove();
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 220);
    }, 3800);
  }

  async function withButtonLoading(btn, loadingLabel, task) {
    if (!btn) return task();
    if (btn.dataset.loading === '1') return undefined;
    const originalHtml = btn.innerHTML;
    btn.dataset.loading = '1';
    btn.disabled = true;
    btn.innerHTML = `<span>${escapeHtml(loadingLabel)}</span>`;
    try {
      return await task();
    } finally {
      delete btn.dataset.loading;
      btn.disabled = false;
      btn.innerHTML = originalHtml;
      if (global.lucide) global.lucide.createIcons();
    }
  }

  global.onBoroplanThemeChanged = function () {
    if (state.aggregates?.charts) {
      const { jpt = {}, znt = {}, zona = {} } = state.aggregates.charts;
      renderCharts(jpt, znt, zona);
    }
  };

  // ================= HEADER ADAPTIF & KPI PER ROLE =================
  function renderHeaderByRole() {
    const titleEl = document.getElementById('dashboardTitle');
    const subEl = document.getElementById('dashboardSubtitle');
    const badgeEl = document.getElementById('dashboardRoleBadge');
    const navPillEl = document.getElementById('navRolePill');
    const userLabelEl = document.getElementById('dashboardUserLabel');
    const actionsEl = document.getElementById('headerQuickActions');

    if (state.role === 'super_admin') {
      titleEl.textContent = 'Pusat Kontrol Super Admin';
      subEl.textContent = 'Manajemen pengguna RBAC, audit aktivitas spasial, upload GeoJSON batch, dan pengelolaan persil penuh.';
      badgeEl.textContent = 'Super Admin';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-brand-subtle text-brand dark:text-brand-light border border-brand-border text-[11px] font-bold uppercase tracking-wider';
      if (navPillEl) navPillEl.textContent = 'Super Admin';
      if (userLabelEl) {
        userLabelEl.textContent = state.username ? `@${state.username}` : '';
        userLabelEl.classList.toggle('hidden', !state.username);
      }
      actionsEl.innerHTML = `
        <button type="button" onclick="quickToUploadGeoJson()" class="px-4 py-2 rounded-xl bg-brand text-white hover:opacity-90 font-bold text-xs transition flex items-center gap-1.5 shadow-sm">
          <i data-lucide="upload-cloud" class="w-3.5 h-3.5"></i>
          <span>Upload GeoJSON</span>
        </button>
        <button type="button" onclick="quickToAddUser()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-sm">
          <i data-lucide="user-plus" class="w-3.5 h-3.5"></i>
          <span>+ Tambah User</span>
        </button>
      `;
    } else if (state.role === 'admin') {
      titleEl.textContent = 'Workspace Operator Pertanahan';
      subEl.textContent = 'Verifikasi atribut bidang tanah, pelacakan data belum lengkap, dan rekapitulasi spasial Desa Borobudur.';
      badgeEl.textContent = 'Admin / Operator';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[11px] font-bold uppercase tracking-wider';
      if (navPillEl) navPillEl.textContent = 'Operator';
      if (userLabelEl) {
        userLabelEl.textContent = state.username ? `@${state.username}` : '';
        userLabelEl.classList.toggle('hidden', !state.username);
      }
      actionsEl.innerHTML = `
        <a href="peta.html" class="px-4 py-2 rounded-xl bg-brand-subtle text-brand dark:text-brand-light border border-brand-border hover:bg-brand hover:text-white font-bold text-xs transition flex items-center gap-1.5">
          <i data-lucide="plus-circle" class="w-3.5 h-3.5"></i>
          <span>+ Digitasi Persil</span>
        </a>
        <button type="button" onclick="exportTabelKeCSV(this)" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-sm">
          <i data-lucide="download" class="w-3.5 h-3.5"></i>
          <span>Unduh Rekap CSV</span>
        </button>
      `;
    } else {
      titleEl.textContent = 'Statistik Pertanahan Publik';
      subEl.textContent = 'Wilayah Studi: Desa Borobudur, Kecamatan Borobudur, Kabupaten Magelang';
      badgeEl.textContent = 'Akses Publik (Read-Only)';
      badgeEl.className = 'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-brand-subtle text-brand dark:text-brand-light border border-brand-border text-[11px] font-bold uppercase tracking-wider';
      if (navPillEl) navPillEl.textContent = 'Publik';
      if (userLabelEl) userLabelEl.classList.add('hidden');
      actionsEl.innerHTML = `
        <a href="peta.html" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow-sm">
          <i data-lucide="map" class="w-3.5 h-3.5 text-brand"></i>
          <span>Buka Peta Interaktif</span>
        </a>
      `;
    }
  }

  function kpiCardHtml({ label, value, subtext, icon, accentClass = 'text-slate-900 dark:text-white', borderClass = 'border-slate-200/90 dark:border-slate-800/90', onClick = '' }) {
    const clickAttr = onClick ? `onclick="${onClick}" role="button" tabindex="0"` : '';
    const cursorClass = onClick ? 'cursor-pointer hover:border-amber-500/60' : '';
    return `
      <div ${clickAttr} class="p-5 rounded-xl bg-surface-light dark:bg-surface-dark border ${borderClass} shadow-sm transition ${cursorClass}">
        <div class="flex items-center justify-between">
          <p class="text-xs text-slate-500 dark:text-slate-400 uppercase font-bold tracking-wider">${escapeHtml(label)}</p>
          <div class="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
            <i data-lucide="${escapeHtml(icon)}" class="w-4 h-4"></i>
          </div>
        </div>
        <h3 class="font-display font-extrabold text-2xl sm:text-3xl ${accentClass} mt-2 tabular-nums truncate">${escapeHtml(value)}</h3>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">${escapeHtml(subtext)}</p>
      </div>
    `;
  }

  function renderKpisByRole() {
    const grid = document.getElementById('kpiGrid');
    const kpi = state.aggregates?.kpi || {};
    const totalBidang = Number(kpi.totalBidang || 0);
    const totalLuas = Number(kpi.totalLuasM2 || 0);
    const totalNjop = Number(kpi.totalNjop || 0);
    const incompleteCount = Number(kpi.dataBelumLengkap || 0);

    let cards = [];

    if (state.role === 'super_admin') {
      const aktifUsers = state.users.filter((u) => u.isActive).length;
      const totalUsers = state.users.length;
      cards = [
        {
          label: 'Total Bidang Tanah',
          value: totalBidang.toLocaleString('id-ID'),
          subtext: `${formatLuasHa(totalLuas)} terpetakan`,
          icon: 'layers'
        },
        {
          label: 'User Aktif',
          value: `${aktifUsers} / ${totalUsers}`,
          subtext: 'Akun Admin & Super Admin',
          icon: 'users',
          accentClass: 'text-brand dark:text-brand-light'
        },
        {
          label: 'Total Aktivitas Audit',
          value: Number(state.auditTotal || 0).toLocaleString('id-ID'),
          subtext: 'Log mutasi data & keamanan',
          icon: 'history',
          accentClass: 'text-amber-600 dark:text-amber-400'
        },
        {
          label: 'Total Estimasi NJOP',
          value: formatRupiah(totalNjop),
          subtext: 'Akumulasi nilai pajak bumi',
          icon: 'banknote',
          accentClass: 'text-emerald-600 dark:text-emerald-400',
          borderClass: 'border-emerald-500/30'
        }
      ];
    } else if (state.role === 'admin') {
      cards = [
        {
          label: 'Total Bidang Tanah',
          value: totalBidang.toLocaleString('id-ID'),
          subtext: 'Persil terpetakan PostGIS',
          icon: 'layers'
        },
        {
          label: 'Total Estimasi NJOP',
          value: formatRupiah(totalNjop),
          subtext: 'Akumulasi NJOP seluruh bidang',
          icon: 'banknote',
          accentClass: 'text-emerald-600 dark:text-emerald-400',
          borderClass: 'border-emerald-500/30'
        },
        {
          label: 'Data Belum Lengkap',
          value: incompleteCount.toLocaleString('id-ID'),
          subtext: 'NOP / Wajib Pajak / Luas kosong (klik untuk filter)',
          icon: 'alert-triangle',
          accentClass: incompleteCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400',
          borderClass: incompleteCount > 0 ? 'border-amber-500/40' : 'border-slate-200/90 dark:border-slate-800/90',
          onClick: 'filterDataBelumLengkapDariKpi()'
        },
        {
          label: 'Total Luas',
          value: formatLuasHa(totalLuas),
          subtext: formatLuasM2(totalLuas),
          icon: 'maximize-2'
        }
      ];
    } else {
      const domHak = kpi.dominasiHak;
      const persenHak = domHak && totalBidang > 0
        ? `${Number(domHak.jumlah).toLocaleString('id-ID')} bidang (${((Number(domHak.jumlah) / totalBidang) * 100).toFixed(1)}%)`
        : '0% dari total bidang';
      cards = [
        {
          label: 'Total Bidang Tanah',
          value: totalBidang.toLocaleString('id-ID'),
          subtext: 'Persil terpetakan',
          icon: 'layers'
        },
        {
          label: 'Total Luas Terpetakan',
          value: formatLuasHa(totalLuas),
          subtext: formatLuasM2(totalLuas),
          icon: 'maximize-2'
        },
        {
          label: 'Dominasi Jenis Hak',
          value: domHak?.kategori || '-',
          subtext: persenHak,
          icon: 'award',
          accentClass: 'text-emerald-600 dark:text-emerald-400'
        },
        {
          label: 'Dominasi Penggunaan',
          value: kpi.dominasiJpt?.kategori || '-',
          subtext: 'Kategori pemanfaatan tanah',
          icon: 'activity'
        }
      ];
    }

    grid.innerHTML = cards.map(kpiCardHtml).join('');
  }

  // ================= ROLE VISIBILITY & TAB MANAGEMENT =================
  function applyTabVisibility() {
    const adminTabs = document.getElementById('adminTabsBar');
    const superTabs = document.getElementById('superAdminTabsBar');
    const guestMeta = document.getElementById('guestMetaSection');
    const chartsSec = document.getElementById('chartsSection');
    const usersSec = document.getElementById('superAdminUsersSection');
    const auditSec = document.getElementById('superAdminAuditSection');
    const uploadSec = document.getElementById('uploadGeoJsonPanel');
    const persilSec = document.getElementById('persilTableSection');
    const roleTag = document.getElementById('persilTableRoleTag');

    const isAdmin = state.role === 'admin';
    const isSuper = state.role === 'super_admin';
    const isGuest = !isAdmin && !isSuper;

    adminTabs.classList.toggle('hidden', !isAdmin);
    superTabs.classList.toggle('hidden', !isSuper);
    guestMeta.classList.toggle('hidden', !isGuest);

    chartsSec.classList.toggle('hidden', !(isGuest || state.activeTab === 'charts'));
    usersSec.classList.toggle('hidden', !(isSuper && state.activeTab === 'users'));
    auditSec.classList.toggle('hidden', !(isSuper && state.activeTab === 'logs'));
    uploadSec.classList.toggle('hidden', !(isSuper && state.activeTab === 'persil'));
    persilSec.classList.toggle('hidden', !((isAdmin || isSuper) && state.activeTab === 'persil'));

    if (roleTag) {
      roleTag.textContent = isSuper ? 'Super Admin (Full CRUD)' : 'Operator (Edit Atribut)';
      roleTag.className = isSuper
        ? 'px-2 py-0.5 rounded text-[10px] font-bold bg-brand-subtle text-brand dark:text-brand-light border border-brand-border'
        : 'px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30';
    }

    const activeCls = 'px-3.5 py-2 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm font-bold text-xs transition flex items-center gap-1.5';
    const inactiveCls = 'px-3.5 py-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-semibold text-xs transition flex items-center gap-1.5';

    document.querySelectorAll('[data-role-tab]').forEach((btn) => {
      const btnTab = btn.getAttribute('data-tab');
      btn.className = btnTab === state.activeTab ? activeCls : inactiveCls;
    });

    if (isGuest || state.activeTab === 'charts') {
      requestAnimationFrame(() => resizeCharts());
    }
  }

  async function switchRoleTab(tab) {
    state.activeTab = tab;
    applyTabVisibility();

    if (tab === 'persil' && (state.role === 'admin' || state.role === 'super_admin')) {
      await muatRecords();
    } else if (tab === 'logs' && state.role === 'super_admin') {
      await muatAuditLogs();
    } else if (tab === 'users' && state.role === 'super_admin') {
      await muatDaftarUser();
    }
  }

  function quickToUploadGeoJson() {
    if (state.role !== 'super_admin') return;
    switchRoleTab('persil').then(() => {
      document.getElementById('uploadGeoJsonPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function quickToAddUser() {
    if (state.role !== 'super_admin') return;
    switchRoleTab('users').then(() => {
      document.getElementById('newUserUsername')?.focus();
    });
  }

  function filterDataBelumLengkapDariKpi() {
    if (state.role !== 'admin') return;
    state.onlyIncomplete = true;
    state.page = 1;
    syncIncompleteButtonUI();
    switchRoleTab('persil');
  }

  // ================= MAIN DATA LOADER & LOGIN/LOGOUT SYNC =================
  global.BoroplanAuth.initAuthModal({
    onLoginSuccess: async (data) => {
      showToast(`Login berhasil sebagai ${data.role === 'super_admin' ? 'Super Admin' : 'Admin'}.`, 'success');
      await muatDashboard({ preserveTab: false });
    },
    onLogout: async () => {
      showToast('Anda telah keluar ke tampilan Publik.', 'info');
      state.users = [];
      state.auditTotal = 0;
      userMap.clear();
      recordMap.clear();
      await muatDashboard({ preserveTab: false });
    }
  });

  async function muatDashboard({ preserveTab = false } = {}) {
    state.page = 1;
    state.search = '';
    state.jenisHak = 'ALL';
    state.zona = 'ALL';
    state.onlyIncomplete = false;
    syncIncompleteButtonUI();

    const kwEl = document.getElementById('filterKeyword');
    if (kwEl) kwEl.value = '';

    try {
      const hasToken = Boolean(global.BoroplanApi.getToken());
      const [cfgRes, aggRes] = await Promise.all([
        hasToken ? global.BoroplanApi.request('/config') : Promise.resolve(null),
        global.BoroplanApi.request('/dashboard/aggregates')
      ]);

      if (!aggRes.ok) throw new Error(`HTTP ${aggRes.status}`);
      const aggregates = await aggRes.json();
      const cfg = cfgRes && cfgRes.ok ? await cfgRes.json() : null;

      let resolvedRole = 'guest';
      let resolvedUsername = '';
      if (aggregates.isAdminView) {
        resolvedRole = aggregates.role || cfg?.role || 'admin';
        resolvedUsername = cfg?.user?.username || '';
      } else if (hasToken) {
        global.BoroplanApi.clearToken();
      }

      const roleChanged = resolvedRole !== state.role;
      state.role = resolvedRole;
      state.username = resolvedUsername;
      state.aggregates = aggregates;

      if (!preserveTab || roleChanged) {
        state.activeTab = ROLE_DEFAULT_TAB[state.role] || 'charts';
      }

      global.BoroplanAuth.updateAuthBadge(state.role);
      renderHeaderByRole();
      isiOpsiFilter(aggregates);

      if (state.role === 'super_admin') {
        await Promise.all([muatDaftarUser(), muatAuditLogs()]);
        if (state.activeTab === 'persil') await muatRecords();
      } else if (state.role === 'admin') {
        await muatRecords();
      }

      renderKpisByRole();
      applyTabVisibility();

      const charts = aggregates.charts || {};
      renderCharts(charts.jpt || {}, charts.znt || {}, charts.zona || {});

      if (global.lucide) global.lucide.createIcons();
    } catch (err) {
      console.error('Gagal memuat dashboard:', err);
      state.role = 'guest';
      state.activeTab = 'charts';
      global.BoroplanAuth.updateAuthBadge('guest');
      renderHeaderByRole();
      renderKpisByRole();
      applyTabVisibility();
      showToast('Gagal memuat data dashboard dari server.', 'error');
      if (global.lucide) global.lucide.createIcons();
    }
  }

  // ================= TABEL REKAPITULASI & FILTER PERSIL =================
  function buildRecordQuery({ includePagination = true } = {}) {
    const params = new URLSearchParams();
    if (includePagination) {
      params.set('page', String(state.page));
      params.set('limit', String(state.limit));
    }
    if (state.search) params.set('search', state.search);
    if (state.jenisHak && state.jenisHak !== 'ALL') params.set('jenisHak', state.jenisHak);
    if (state.zona && state.zona !== 'ALL') params.set('zonaPolaRuang', state.zona);
    if (state.onlyIncomplete) params.set('onlyIncomplete', 'true');
    return params.toString();
  }

  function isiOpsiFilter(aggregates) {
    const charts = aggregates?.charts || {};
    const selHak = document.getElementById('filterSelectHak');
    const selZona = document.getElementById('filterSelectZona');
    if (!selHak || !selZona) return;

    const hakCount = charts.hak || {};
    const zonaCount = charts.zona || {};

    selHak.innerHTML = '<option value="ALL">Semua Jenis Hak</option>' + Object.keys(hakCount)
      .sort()
      .map((h) => `<option value="${escapeHtml(h)}">${escapeHtml(h)} (${Number(hakCount[h] || 0).toLocaleString('id-ID')})</option>`)
      .join('');

    selZona.innerHTML = '<option value="ALL">Semua Zona Pola Ruang</option>' + Object.keys(zonaCount)
      .sort()
      .map((z) => `<option value="${escapeHtml(z)}">${escapeHtml(z)} (${Number(zonaCount[z] || 0).toLocaleString('id-ID')})</option>`)
      .join('');

    selHak.value = state.jenisHak;
    selZona.value = state.zona;
    if (selHak.value !== state.jenisHak) state.jenisHak = 'ALL';
    if (selZona.value !== state.zona) state.zona = 'ALL';
  }

  function syncIncompleteButtonUI() {
    const btn = document.getElementById('btnToggleIncomplete');
    if (!btn) return;
    btn.setAttribute('aria-pressed', state.onlyIncomplete ? 'true' : 'false');
    btn.className = state.onlyIncomplete
      ? 'px-3 py-2 rounded-lg border border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold transition flex items-center justify-center gap-2'
      : 'px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 text-xs font-semibold hover:border-amber-500/60 transition flex items-center justify-center gap-2';
  }

  function toggleIncompleteFilter() {
    state.onlyIncomplete = !state.onlyIncomplete;
    state.page = 1;
    syncIncompleteButtonUI();
    muatRecords();
  }

  async function muatRecords() {
    if (state.role !== 'admin' && state.role !== 'super_admin') return;
    const tbody = document.getElementById('tabelBody');
    try {
      const res = await global.BoroplanApi.request(`/dashboard/records?${buildRecordQuery()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();

      if (!payload.isAdminView) {
        global.BoroplanApi.clearToken();
        await muatDashboard({ preserveTab: false });
        return;
      }

      state.total = Number(payload.total || 0);
      state.totalPages = Number(payload.totalPages || 0);
      state.page = Number(payload.page || 1);

      renderTabel(payload.records || []);
      renderPaginasi();
    } catch (err) {
      console.error('Gagal memuat records:', err);
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" class="py-8 text-center text-rose-500">Gagal memuat data persil dari server.</td></tr>';
      }
      showToast('Gagal memuat daftar persil.', 'error');
    }
  }

  function renderTabel(records) {
    recordMap.clear();
    records.forEach((r) => recordMap.set(Number(r.gid), r));

    const jumlahEl = document.getElementById('jumlahTampil');
    if (jumlahEl) jumlahEl.textContent = state.total.toLocaleString('id-ID');

    const tbody = document.getElementById('tabelBody');
    if (!tbody) return;

    if (records.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="py-8 text-center text-slate-400">Tidak ada data persil yang cocok dengan kriteria filter.</td></tr>';
      return;
    }

    const canDelete = state.role === 'super_admin';

    tbody.innerHTML = records.map((p, idx) => {
      const no = (state.page - 1) * state.limit + idx + 1;
      const gid = Number(p.gid);
      const nop = p.nop || '-';
      const subjek = p.infoSubjek || '-';
      const njop = formatRupiah(p.infoNJOPTo);
      const luas = formatLuasM2(p.infoLuasTa || p.luasM2Num);
      const hak = p.infoStatus || 'Tidak Diketahui';
      const jpt = p.infoJPT || '-';
      const znt = formatZnt(p.infoKodeZN || '-');
      const zona = p.zonaPolaRuang || 'Di luar cakupan pola ruang';

      const deleteBtn = canDelete
        ? `<button type="button" onclick="bukaModalDeletePersil(${gid})" class="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-600 text-rose-600 dark:text-rose-400 hover:text-white font-semibold transition">Hapus</button>`
        : '';

      return `
        <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
          <td class="py-2.5 px-3 text-slate-400 tabular-nums">${no}</td>
          <td class="py-2.5 px-3 font-mono font-bold whitespace-nowrap">${escapeHtml(nop)}</td>
          <td class="py-2.5 px-3 font-semibold text-amber-700 dark:text-amber-300">${escapeHtml(subjek)}</td>
          <td class="py-2.5 px-3 font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums whitespace-nowrap">${escapeHtml(njop)}</td>
          <td class="py-2.5 px-3 font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">${escapeHtml(luas)}</td>
          <td class="py-2.5 px-3"><span class="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold border border-amber-500/20 text-[11px] whitespace-nowrap">${escapeHtml(hak)}</span></td>
          <td class="py-2.5 px-3">${escapeHtml(jpt)}</td>
          <td class="py-2.5 px-3 text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums whitespace-nowrap">${escapeHtml(znt)}</td>
          <td class="py-2.5 px-3 font-medium text-slate-800 dark:text-slate-200">${escapeHtml(zona)}</td>
          <td class="py-2.5 px-3 text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-1.5">
              <button type="button" onclick="bukaModalEditPersil(${gid})" class="px-2 py-1 rounded bg-amber-500/15 hover:bg-amber-500 text-amber-700 dark:text-amber-300 hover:text-slate-950 font-semibold transition">
                Edit Atribut
              </button>
              <a href="peta.html?gid=${gid}" class="px-2 py-1 rounded bg-brand-subtle hover:bg-brand text-brand dark:text-brand-light hover:text-white border border-brand-border font-semibold transition">
                Lihat di Peta
              </a>
              ${deleteBtn}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function renderPaginasi() {
    const info = document.getElementById('paginationInfo');
    const pageLabel = document.getElementById('paginationPage');
    const btnPrev = document.getElementById('btnPrevPage');
    const btnNext = document.getElementById('btnNextPage');
    if (!info || !pageLabel) return;

    if (state.total === 0) {
      info.textContent = 'Tidak ada data';
      pageLabel.textContent = '0 / 0';
    } else {
      const start = (state.page - 1) * state.limit + 1;
      const end = Math.min(state.page * state.limit, state.total);
      info.textContent = `Menampilkan ${start.toLocaleString('id-ID')}–${end.toLocaleString('id-ID')} dari ${state.total.toLocaleString('id-ID')} bidang`;
      pageLabel.textContent = `${state.page} / ${Math.max(1, state.totalPages)}`;
    }

    if (btnPrev) btnPrev.disabled = state.page <= 1;
    if (btnNext) btnNext.disabled = state.page >= state.totalPages;
  }

  function terapkanFilterTabel() {
    state.search = document.getElementById('filterKeyword')?.value.trim() || '';
    state.jenisHak = document.getElementById('filterSelectHak')?.value || 'ALL';
    state.zona = document.getElementById('filterSelectZona')?.value || 'ALL';
    state.page = 1;

    if (filterTimer) clearTimeout(filterTimer);
    filterTimer = setTimeout(() => muatRecords(), 300);
  }

  function gantiHalaman(delta) {
    const next = state.page + delta;
    if (next < 1 || next > state.totalPages) return;
    state.page = next;
    muatRecords();
  }

  // ================= EKSPOR CSV & GEOJSON =================
  async function downloadEndpoint(path, filename, btn, loadingText, errFallback) {
    return withButtonLoading(btn, loadingText, async () => {
      try {
        const res = await global.BoroplanApi.request(path);
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || errFallback, 'error');
          return;
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast(`Berhasil mengunduh ${filename}.`, 'success');
      } catch (_) {
        showToast('Gagal terhubung ke server saat mengunduh file.', 'error');
      }
    });
  }

  function exportTabelKeCSV(btn) {
    if (state.role !== 'admin' && state.role !== 'super_admin') {
      showToast('Ekspor CSV hanya untuk Admin atau Super Admin.', 'warning');
      return;
    }
    const q = buildRecordQuery({ includePagination: false });
    const dateStr = new Date().toISOString().slice(0, 10);
    return downloadEndpoint(`/dashboard/export.csv?${q}`, `Rekapitulasi_BOROPLAN_${dateStr}.csv`, btn, 'Menyiapkan CSV...', 'Gagal mengunduh CSV.');
  }

  function exportDashboardGeoJSON(btn) {
    if (state.role !== 'admin' && state.role !== 'super_admin') {
      showToast('Ekspor GeoJSON hanya untuk Admin atau Super Admin.', 'warning');
      return;
    }
    const q = buildRecordQuery({ includePagination: false });
    const dateStr = new Date().toISOString().slice(0, 10);
    return downloadEndpoint(`/persil/export?${q}`, `BOROPLAN_Persil_${dateStr}.geojson`, btn, 'Menyiapkan GeoJSON...', 'Gagal mengunduh GeoJSON.');
  }

  // ================= EDIT ATRIBUT & HAPUS PERMANEN PERSIL =================
  function bukaModalEditPersil(gid) {
    const item = recordMap.get(Number(gid));
    if (!item) return;

    document.getElementById('editPersilGid').value = String(item.gid);
    document.getElementById('editPersilSubtitle').textContent = `GID #${item.gid}`;
    document.getElementById('editPersilNop').value = item.nop || '';
    document.getElementById('editPersilSubjek').value = item.infoSubjek || '';
    document.getElementById('editPersilLetak').value = item.infoLetakO || '';
    document.getElementById('editPersilLuas').value = item.infoLuasTa || '';
    document.getElementById('editPersilHak').value = item.infoStatus || 'HAK MILIK';
    document.getElementById('editPersilJpt').value = item.infoJPT || '';
    document.getElementById('editPersilZnt').value = item.infoKodeZN || '';
    document.getElementById('editPersilNjop').value = item.infoNJOPTo || '';
    document.getElementById('editPersilTahun').value = item.infoTahunP || '-';
    document.getElementById('editPersilPekerj').value = item.infoPekerj || '-';

    document.getElementById('editPersilModal').classList.remove('hidden');
  }

  function tutupModalEditPersil() {
    document.getElementById('editPersilModal').classList.add('hidden');
  }

  async function refreshAggregatesAndRecords() {
    const aggRes = await global.BoroplanApi.request('/dashboard/aggregates');
    if (aggRes.ok) {
      state.aggregates = await aggRes.json();
      isiOpsiFilter(state.aggregates);
      renderKpisByRole();
      const charts = state.aggregates.charts || {};
      renderCharts(charts.jpt || {}, charts.znt || {}, charts.zona || {});
    }
    await muatRecords();
    if (state.role === 'super_admin') {
      await muatAuditLogs();
      renderKpisByRole();
    }
    if (global.lucide) global.lucide.createIcons();
  }

  async function simpanEditPersil(e) {
    e.preventDefault();
    const btn = document.getElementById('btnSimpanEditPersil');
    const gid = document.getElementById('editPersilGid').value;

    const payload = {
      nop: document.getElementById('editPersilNop').value.trim(),
      infoSubjek: document.getElementById('editPersilSubjek').value.trim(),
      infoLetakO: document.getElementById('editPersilLetak').value.trim(),
      infoLuasTa: document.getElementById('editPersilLuas').value.trim() || '0',
      infoStatus: document.getElementById('editPersilHak').value.trim() || 'HAK MILIK',
      infoJPT: document.getElementById('editPersilJpt').value.trim(),
      infoKodeZN: document.getElementById('editPersilZnt').value.trim(),
      infoNJOPTo: document.getElementById('editPersilNjop').value.trim(),
      infoTahunP: document.getElementById('editPersilTahun').value.trim() || '-',
      infoPekerj: document.getElementById('editPersilPekerj').value.trim() || '-'
    };

    await withButtonLoading(btn, 'Menyimpan...', async () => {
      try {
        const res = await global.BoroplanApi.request(`/persil/${gid}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Gagal menyimpan perubahan persil.', 'error');
          return;
        }
        tutupModalEditPersil();
        showToast(data.message || 'Atribut persil berhasil diperbarui.', 'success');
        await refreshAggregatesAndRecords();
      } catch (_) {
        showToast('Gagal terhubung ke server saat menyimpan.', 'error');
      }
    });
  }

  function bukaModalDeletePersil(gid) {
    if (state.role !== 'super_admin') return;
    const item = recordMap.get(Number(gid));
    document.getElementById('deletePersilGid').value = String(gid);
    document.getElementById('deletePersilNopLabel').textContent = item?.nop || `GID #${gid}`;
    document.getElementById('deletePersilModal').classList.remove('hidden');
  }

  function tutupModalDeletePersil() {
    document.getElementById('deletePersilModal').classList.add('hidden');
  }

  async function konfirmasiHapusPersil(btn) {
    if (state.role !== 'super_admin') return;
    const gid = document.getElementById('deletePersilGid').value;
    await withButtonLoading(btn, 'Menghapus...', async () => {
      try {
        const res = await global.BoroplanApi.request(`/persil/${gid}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Gagal menghapus bidang tanah.', 'error');
          return;
        }
        tutupModalDeletePersil();
        showToast(data.message || 'Bidang tanah berhasil dihapus permanen.', 'success');
        await refreshAggregatesAndRecords();
      } catch (_) {
        showToast('Gagal terhubung ke server saat menghapus persil.', 'error');
      }
    });
  }

  // ================= UPLOAD GEOJSON MASSAL (SUPER ADMIN) =================
  function initGeoJsonDropZone() {
    const dropZone = document.getElementById('geoJsonDropZone');
    const fileInput = document.getElementById('geoJsonFileInput');
    if (!dropZone || !fileInput) return;

    dropZone.onclick = () => fileInput.click();
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('border-brand', 'bg-brand-subtle/20');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('border-brand', 'bg-brand-subtle/20');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('border-brand', 'bg-brand-subtle/20');
      const file = e.dataTransfer?.files?.[0];
      if (file) handleGeoJsonFile(file);
    });
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleGeoJsonFile(file);
    });
  }

  async function handleGeoJsonFile(file) {
    const summaryEl = document.getElementById('geoJsonPreviewSummary');
    const badgeEl = document.getElementById('uploadFilePreviewBadge');
    const btnUpload = document.getElementById('btnStartUploadGeoJson');
    const btnClear = document.getElementById('btnClearUpload');
    const reportEl = document.getElementById('geoJsonUploadReport');
    reportEl.classList.add('hidden');

    if (file.size > 25 * 1024 * 1024) {
      showToast('Ukuran file melebihi batas maksimal 25 MB.', 'error');
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
        showToast('File harus berupa GeoJSON FeatureCollection yang valid.', 'error');
        return;
      }
      if (parsed.features.length === 0) {
        showToast('FeatureCollection kosong (0 fitur).', 'warning');
        return;
      }

      state.pendingGeoJson = parsed;
      state.pendingGeoJsonMeta = { name: file.name, count: parsed.features.length, sizeKb: (file.size / 1024).toFixed(1) };

      summaryEl.textContent = `File: ${file.name} (${state.pendingGeoJsonMeta.sizeKb} KB) siap diunggah.`;
      badgeEl.textContent = `${parsed.features.length.toLocaleString('id-ID')} Fitur Terdeteksi`;
      badgeEl.classList.remove('hidden');
      btnUpload.disabled = false;
      btnClear.classList.remove('hidden');
    } catch (_) {
      showToast('Gagal membaca atau mem-parsing file JSON/GeoJSON.', 'error');
    }
  }

  function resetUploadGeoJson() {
    state.pendingGeoJson = null;
    state.pendingGeoJsonMeta = null;
    document.getElementById('geoJsonFileInput').value = '';
    document.getElementById('geoJsonPreviewSummary').textContent = 'Belum ada file dipilih.';
    document.getElementById('uploadFilePreviewBadge').classList.add('hidden');
    document.getElementById('btnClearUpload').classList.add('hidden');
    document.getElementById('btnStartUploadGeoJson').disabled = true;
    document.getElementById('geoJsonUploadReport').classList.add('hidden');
  }

  async function prosesUploadGeoJson(btn) {
    if (state.role !== 'super_admin' || !state.pendingGeoJson) return;
    const reportEl = document.getElementById('geoJsonUploadReport');

    await withButtonLoading(btn, 'Mengunggah...', async () => {
      try {
        const res = await global.BoroplanApi.request('/persil/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state.pendingGeoJson)
        });
        const data = await res.json();
        if (!res.ok) {
          reportEl.className = 'text-xs px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-500 flex-1';
          reportEl.textContent = data.error || 'Upload GeoJSON gagal.';
          reportEl.classList.remove('hidden');
          showToast(data.error || 'Upload GeoJSON gagal.', 'error');
          return;
        }

        const inserted = Number(data.inserted || 0);
        const repaired = Number(data.repaired || 0);
        const failed = Number(data.failed || 0);
        reportEl.className = `text-xs px-3.5 py-2 rounded-lg border flex-1 ${failed > 0 ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'}`;
        reportEl.innerHTML = `Selesai: <strong>${inserted} berhasil</strong>, ${repaired} geometri diperbaiki, <strong>${failed} gagal</strong>.`;
        reportEl.classList.remove('hidden');

        showToast(`Upload selesai: ${inserted} fitur masuk ke PostGIS.`, failed > 0 ? 'warning' : 'success');
        await refreshAggregatesAndRecords();
      } catch (_) {
        showToast('Gagal terhubung ke server saat upload GeoJSON.', 'error');
      }
    });
  }

  // ================= MANAJEMEN USER & AUDIT LOG (SUPER ADMIN) =================
  async function muatDaftarUser() {
    if (state.role !== 'super_admin') return;
    const tbody = document.getElementById('usersTableBody');
    try {
      const res = await global.BoroplanApi.request('/users');
      if (!res.ok) return;
      const data = await res.json();
      const users = data.users || [];
      state.users = users;
      userMap.clear();
      users.forEach((u) => userMap.set(Number(u.id), u));

      tbody.innerHTML = users.map((u) => {
        const uid = Number(u.id);
        return `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
            <td class="py-2.5 px-4 font-mono font-bold text-slate-900 dark:text-white">${escapeHtml(u.username)}</td>
            <td class="py-2.5 px-4">${escapeHtml(u.fullName || '-')}</td>
            <td class="py-2.5 px-4">
              <select aria-label="Role ${escapeHtml(u.username)}" onchange="ubahRoleUser(${uid}, this.value, this)"
                class="px-2 py-1 rounded-md text-[11px] font-bold border ${u.role === 'super_admin' ? 'bg-brand-subtle text-brand border-brand-border' : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'} focus:outline-none">
                <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option>
                <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>super_admin</option>
              </select>
            </td>
            <td class="py-2.5 px-4">
              <span class="px-2 py-0.5 rounded text-[10px] font-bold ${u.isActive ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'}">
                ${u.isActive ? 'Aktif' : 'Nonaktif'}
              </span>
            </td>
            <td class="py-2.5 px-4 text-slate-500 tabular-nums">${u.lastLoginAt ? formatWaktuWib(u.lastLoginAt) : '-'}</td>
            <td class="py-2.5 px-4">
              <div class="flex items-center gap-1.5">
                <button type="button" onclick="toggleStatusUser(${uid}, ${!u.isActive}, this)" class="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold transition">
                  ${u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                </button>
                <button type="button" onclick="bukaModalResetPassword(${uid})" class="px-2.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-semibold transition">
                  Reset Password
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    } catch (err) {
      console.error('Gagal memuat daftar user:', err);
    }
  }

  async function tambahUserBaru(e) {
    e.preventDefault();
    const btn = document.getElementById('btnSubmitUser');
    const username = document.getElementById('newUserUsername').value.trim();
    const fullName = document.getElementById('newUserFullName').value.trim();
    const role = document.getElementById('newUserRole').value;
    const password = document.getElementById('newUserPassword').value;

    await withButtonLoading(btn, 'Menyimpan...', async () => {
      try {
        const res = await global.BoroplanApi.request('/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, fullName, role, password })
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Gagal menambah user.', 'error');
          return;
        }
        document.getElementById('formTambahUser').reset();
        showToast(data.message || `User "${username}" berhasil ditambahkan.`, 'success');
        await Promise.all([muatDaftarUser(), muatAuditLogs()]);
        renderKpisByRole();
      } catch (_) {
        showToast('Gagal terhubung ke server.', 'error');
      }
    });
  }

  async function toggleStatusUser(id, isActive, btn) {
    await withButtonLoading(btn, 'Memproses...', async () => {
      try {
        const res = await global.BoroplanApi.request(`/users/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive })
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Gagal memperbarui status user.', 'error');
          return;
        }
        showToast(`Status akun berhasil diubah menjadi ${isActive ? 'Aktif' : 'Nonaktif'}.`, 'success');
        await Promise.all([muatDaftarUser(), muatAuditLogs()]);
        renderKpisByRole();
      } catch (_) {
        showToast('Gagal terhubung ke server.', 'error');
      }
    });
  }

  async function ubahRoleUser(id, nextRole, selectEl) {
    const prevRole = userMap.get(Number(id))?.role;
    if (selectEl) selectEl.disabled = true;
    try {
      const res = await global.BoroplanApi.request(`/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole })
      });
      const data = await res.json();
      if (!res.ok) {
        if (selectEl && prevRole) selectEl.value = prevRole;
        showToast(data.error || 'Gagal mengubah role user.', 'error');
        return;
      }
      showToast(`Role user diperbarui menjadi ${nextRole}.`, 'success');
      await Promise.all([muatDaftarUser(), muatAuditLogs()]);
      renderKpisByRole();
    } catch (_) {
      if (selectEl && prevRole) selectEl.value = prevRole;
      showToast('Gagal terhubung ke server.', 'error');
    } finally {
      if (selectEl) selectEl.disabled = false;
    }
  }

  function bukaModalResetPassword(id) {
    const user = userMap.get(Number(id));
    document.getElementById('resetPasswordUserId').value = String(id);
    document.getElementById('resetPasswordSubtitle').textContent = user ? `@${user.username}` : `User #${id}`;
    document.getElementById('resetPasswordInput').value = '';
    document.getElementById('resetPasswordModal').classList.remove('hidden');
    document.getElementById('resetPasswordInput').focus();
  }

  function tutupModalResetPassword() {
    document.getElementById('resetPasswordModal').classList.add('hidden');
  }

  async function prosesResetPasswordUser(e) {
    e.preventDefault();
    const id = document.getElementById('resetPasswordUserId').value;
    const newPassword = document.getElementById('resetPasswordInput').value;
    const btn = document.getElementById('btnSubmitResetPassword');

    await withButtonLoading(btn, 'Menyimpan...', async () => {
      try {
        const res = await global.BoroplanApi.request(`/users/${id}/password`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ newPassword })
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Gagal mereset password.', 'error');
          return;
        }
        tutupModalResetPassword();
        showToast(data.message || 'Password user berhasil direset.', 'success');
        await muatAuditLogs();
        renderKpisByRole();
      } catch (_) {
        showToast('Gagal terhubung ke server.', 'error');
      }
    });
  }

  function formatWaktuWib(isoStr) {
    if (!isoStr) return '-';
    return `${new Date(isoStr).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })} WIB`;
  }

  function getAuditBadgeClass(action) {
    const map = {
      CREATE_PERSIL: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      UPDATE_ATTR: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
      UPDATE_GEOM: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
      DELETE_PERSIL: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
      UPLOAD_GEOJSON: 'bg-brand-subtle text-brand dark:text-brand-light border-brand-border',
      CREATE_USER: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      UPDATE_USER: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      RESET_PASSWORD: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30'
    };
    return map[action] || 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';
  }

  function formatAuditDetails(action, details = {}) {
    if (!details || typeof details !== 'object') return '-';
    if (action === 'UPLOAD_GEOJSON') {
      return `Upload batch: ${details.inserted ?? 0} masuk, ${details.repaired ?? 0} diperbaiki, ${details.failed ?? 0} gagal`;
    }
    if (action === 'CREATE_USER') {
      return `Tambah user "${details.createdUsername || '-'}" (${details.role || 'admin'})`;
    }
    if (action === 'UPDATE_USER') {
      const statusTxt = details.isActive === undefined ? '' : (details.isActive ? ' • Aktif' : ' • Nonaktif');
      return `Update user #${details.targetUserId || '-'} -> role ${details.role || '-'}${statusTxt}`;
    }
    if (action === 'RESET_PASSWORD') {
      return `Reset password user #${details.targetUserId || '-'}`;
    }
    if (details.nop || details.infoSubjek || details.infoStatus) {
      const parts = [];
      if (details.nop) parts.push(`NOP ${details.nop}`);
      if (details.infoSubjek) parts.push(`WP: ${details.infoSubjek}`);
      if (details.infoStatus) parts.push(details.infoStatus);
      return parts.join(' • ');
    }
    const pairs = Object.entries(details)
      .filter(([, v]) => v !== null && v !== undefined && v !== '')
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
    return pairs.length > 0 ? pairs.join(' • ') : '-';
  }

  async function muatAuditLogs(btn = null) {
    if (state.role !== 'super_admin') return;
    const action = document.getElementById('filterAuditAction')?.value || 'ALL';
    const tbody = document.getElementById('auditLogsBody');
    if (!tbody) return;

    const run = async () => {
      try {
        const res = await global.BoroplanApi.request(`/audit-logs?action=${encodeURIComponent(action)}&limit=100`);
        if (!res.ok) return;
        const data = await res.json();
        const logs = data.logs || [];
        if (action === 'ALL') {
          state.auditTotal = Number(data.total ?? logs.length);
        }

        if (logs.length === 0) {
          tbody.innerHTML = '<tr><td colspan="5" class="py-6 text-center text-slate-400">Belum ada riwayat aktivitas tercatat.</td></tr>';
          return;
        }

        tbody.innerHTML = logs.map((l) => `
          <tr class="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
            <td class="py-2.5 px-4 text-slate-500 tabular-nums whitespace-nowrap">${escapeHtml(formatWaktuWib(l.createdAt))}</td>
            <td class="py-2.5 px-4 font-mono font-bold text-slate-900 dark:text-white">${escapeHtml(l.username)}</td>
            <td class="py-2.5 px-4">
              <span class="px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${getAuditBadgeClass(l.action)}">${escapeHtml(l.action)}</span>
            </td>
            <td class="py-2.5 px-4 tabular-nums">${l.targetGid ? `#${Number(l.targetGid)}` : '-'}</td>
            <td class="py-2.5 px-4 text-slate-600 dark:text-slate-300">${escapeHtml(formatAuditDetails(l.action, l.details))}</td>
          </tr>
        `).join('');
      } catch (err) {
        console.error('Gagal memuat audit log:', err);
        showToast('Gagal memuat audit log.', 'error');
      }
    };

    if (btn) await withButtonLoading(btn, 'Memuat...', run);
    else await run();
  }

  Object.assign(global, {
    switchRoleTab,
    quickToUploadGeoJson,
    quickToAddUser,
    filterDataBelumLengkapDariKpi,
    terapkanFilterTabel,
    toggleIncompleteFilter,
    gantiHalaman,
    exportTabelKeCSV,
    exportDashboardGeoJSON,
    bukaModalEditPersil,
    tutupModalEditPersil,
    simpanEditPersil,
    bukaModalDeletePersil,
    tutupModalDeletePersil,
    konfirmasiHapusPersil,
    resetUploadGeoJson,
    prosesUploadGeoJson,
    tambahUserBaru,
    toggleStatusUser,
    ubahRoleUser,
    bukaModalResetPassword,
    tutupModalResetPassword,
    prosesResetPasswordUser,
    muatAuditLogs
  });

  initGeoJsonDropZone();
  muatDashboard({ preserveTab: false });
})(window);
