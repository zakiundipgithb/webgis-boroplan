(function (global) {
  function bukaModalLogin() {
    document.getElementById('loginErrorMsg').classList.add('hidden');
    document.getElementById('loginModal').classList.remove('hidden');
  }

  function tutupModalLogin() {
    document.getElementById('loginModal').classList.add('hidden');
  }

  function updateAuthBadge(roleOrLoggedIn) {
    const btnLogin = document.getElementById('btnLoginModal');
    const badgeGroup = document.getElementById('adminBadgeGroup');
    const badgeLabel = document.getElementById('adminBadgeLabel');
    if (!btnLogin || !badgeGroup) return;

    let role = 'guest';
    if (roleOrLoggedIn === true) role = 'admin';
    else if (typeof roleOrLoggedIn === 'string') role = roleOrLoggedIn;

    const isLoggedIn = role === 'admin' || role === 'super_admin';

    if (isLoggedIn) {
      btnLogin.classList.add('hidden');
      badgeGroup.classList.remove('hidden');
      badgeGroup.classList.add('flex');
      if (badgeLabel) {
        badgeLabel.textContent = role === 'super_admin' ? 'Super Admin' : 'Mode Admin';
      }
    } else {
      btnLogin.classList.remove('hidden');
      badgeGroup.classList.add('hidden');
      badgeGroup.classList.remove('flex');
    }
    if (global.lucide) global.lucide.createIcons();
  }

  function initAuthModal({ onLoginSuccess, onLogout } = {}) {
    global.bukaModalLogin = bukaModalLogin;
    global.tutupModalLogin = tutupModalLogin;

    global.prosesLoginAdmin = async function (e) {
      e.preventDefault();
      const username = document.getElementById('loginUsername').value;
      const password = document.getElementById('loginPassword').value;
      const errEl = document.getElementById('loginErrorMsg');

      try {
        const res = await global.BoroplanApi.request('/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json();

        if (res.ok && data.token) {
          global.BoroplanApi.setToken(data.token);
          tutupModalLogin();
          if (typeof onLoginSuccess === 'function') await onLoginSuccess(data);
        } else {
          errEl.textContent = data.error || 'Login gagal.';
          errEl.classList.remove('hidden');
        }
      } catch (_) {
        errEl.textContent = 'Gagal terhubung ke server backend.';
        errEl.classList.remove('hidden');
      }
    };

    global.logoutAdmin = async function () {
      global.BoroplanApi.clearToken();
      if (typeof onLogout === 'function') await onLogout();
    };
  }

  global.BoroplanAuth = {
    bukaModalLogin,
    tutupModalLogin,
    updateAuthBadge,
    initAuthModal
  };
})(window);
