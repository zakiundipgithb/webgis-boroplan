(function (global) {
  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function parseLuasId(val) {
    if (val === null || val === undefined || val === '' || val === '-') return null;
    if (typeof val === 'number') return Number.isFinite(val) ? val : null;
    const cleaned = String(val).replace(/m2|m²/gi, '').trim().replace(/\./g, '').replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
    return Number(cleaned);
  }

  function formatLuasM2(val) {
    const num = parseLuasId(val);
    if (num === null) return '-';
    return `${num.toLocaleString('id-ID', { maximumFractionDigits: 2 })} m²`;
  }

  function formatLuasHa(val) {
    const num = parseLuasId(val);
    if (num === null) return '-';
    return `${(num / 10000).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} Ha`;
  }

  function formatRupiah(val) {
    if (val === null || val === undefined || val === '' || val === '-') return '-';
    const digits = String(val).replace(/[^\d]/g, '');
    if (!digits) return String(val);
    return `Rp ${Number(digits).toLocaleString('id-ID')}`;
  }

  function formatZnt(val) {
    if (!val || val === '-') return '-';
    const str = String(val).trim();
    if (/\/m²|\/m2/i.test(str)) return str;
    const match = str.match(/^([A-Za-z0-9_-]+)\s*\(\s*Rp\.?\s*([\d.,]+)\s*\)$/i);
    if (match) {
      const digits = match[2].replace(/[^\d]/g, '');
      const formatted = digits ? Number(digits).toLocaleString('id-ID') : match[2];
      return `${match[1]} (Rp ${formatted}/m²)`;
    }
    return str;
  }

  function toggleTheme(onAfterToggle) {
    const isDark = document.documentElement.classList.contains('dark');
    if (isDark) {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('boroplan-theme', 'light');
    } else {
      document.documentElement.classList.add('dark');
      localStorage.setItem('boroplan-theme', 'dark');
    }
    if (global.lucide) global.lucide.createIcons();
    if (typeof onAfterToggle === 'function') onAfterToggle();
  }

  function initScrollReveal(options = { threshold: 0.1, rootMargin: '0px 0px -40px 0px' }) {
    const reveals = document.querySelectorAll('.reveal');
    if (!reveals.length) return;
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, options);
    reveals.forEach(el => observer.observe(el));
  }

  global.BoroplanUI = {
    escapeHtml,
    parseLuasId,
    formatLuasM2,
    formatLuasHa,
    formatRupiah,
    formatZnt,
    toggleTheme,
    initScrollReveal
  };

  global.escapeHtml = escapeHtml;
  global.toggleTheme = function () {
    toggleTheme(global.onBoroplanThemeChanged);
  };
})(window);
