(function (global) {
  const API_BASE = '/api';
  const TOKEN_KEY = 'boroplan_admin_token';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || null;
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
  }

  function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
  }

  function getAuthHeaders(extra = {}) {
    const token = getToken();
    return token ? { ...extra, Authorization: `Bearer ${token}` } : { ...extra };
  }

  async function request(path, options = {}) {
    const url = path.startsWith('http') || path.startsWith('/api') ? path : `${API_BASE}${path}`;
    const headers = getAuthHeaders(options.headers || {});
    return fetch(url, { ...options, headers });
  }

  global.BoroplanApi = {
    API_BASE,
    getToken,
    setToken,
    clearToken,
    getAuthHeaders,
    request
  };
})(window);
