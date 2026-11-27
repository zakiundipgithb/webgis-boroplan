(function (global) {
  const chartInstances = {};

  function renderCharts(countJpt = {}, countZnt = {}, countZona = {}) {
    if (typeof global.Chart === 'undefined') {
      ['chartJpt', 'chartZnt', 'chartPolaRuang'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.parentElement) {
          el.parentElement.innerHTML = '<p class="text-xs text-rose-500 p-4">Library grafik (Chart.js) gagal dimuat.</p>';
        }
      });
      return;
    }

    const isDark = document.documentElement.classList.contains('dark');
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.4)' : 'rgba(226, 232, 240, 0.8)';
    const chartBorderColor = isDark ? '#141C28' : '#ffffff';

    if (chartInstances.jpt) chartInstances.jpt.destroy();
    if (chartInstances.znt) chartInstances.znt.destroy();
    if (chartInstances.zona) chartInstances.zona.destroy();

    const palette = ['#CA5C7E', '#f59e0b', '#3b82f6', '#10b981', '#8b5cf6', '#06b6d4'];

    const canvasJpt = document.getElementById('chartJpt');
    const canvasZnt = document.getElementById('chartZnt');
    const canvasZona = document.getElementById('chartPolaRuang');

    if (canvasJpt) {
      chartInstances.jpt = new global.Chart(canvasJpt, {
        type: 'doughnut',
        data: {
          labels: Object.keys(countJpt),
          datasets: [{
            data: Object.values(countJpt),
            backgroundColor: palette,
            borderColor: chartBorderColor,
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor, font: { size: 10, family: 'Inter' } } } }
        }
      });
    }

    if (canvasZnt) {
      chartInstances.znt = new global.Chart(canvasZnt, {
        type: 'bar',
        data: {
          labels: Object.keys(countZnt),
          datasets: [{
            label: 'Jumlah Bidang',
            data: Object.values(countZnt),
            backgroundColor: '#10b981',
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: textColor, font: { size: 10, family: 'Inter' } }, grid: { display: false } },
            y: { ticks: { color: textColor, font: { size: 10, family: 'Inter' } }, grid: { color: gridColor } }
          }
        }
      });
    }

    if (canvasZona) {
      chartInstances.zona = new global.Chart(canvasZona, {
        type: 'pie',
        data: {
          labels: Object.keys(countZona),
          datasets: [{
            data: Object.values(countZona),
            backgroundColor: ['#f59e0b', '#CA5C7E', '#10b981', '#3b82f6', '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16', '#f97316', '#64748b'],
            borderColor: chartBorderColor,
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: textColor, font: { size: 10, family: 'Inter' } } } }
        }
      });
    }
  }

  function resizeCharts() {
    Object.values(chartInstances).forEach((chart) => {
      if (chart && typeof chart.resize === 'function') {
        chart.resize();
      }
    });
  }

  global.BoroplanDashboardUI = {
    chartInstances,
    renderCharts,
    resizeCharts
  };
})(window);

