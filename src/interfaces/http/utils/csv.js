'use strict';

function csvCell(value) {
  if (value === null || value === undefined) return '""';
  return `"${String(value).replace(/"/g, '""')}"`;
}

function buildDashboardCsv(rows, { isAdmin = false } = {}) {
  const headers = ['No', 'NOP'];
  if (isAdmin) {
    headers.push('Nama Wajib Pajak', 'Letak Objek', 'NJOP Total (Rp)');
  }
  headers.push(
    'Luas (m2)',
    'Jenis Hak',
    'INFOJPT',
    'Kode ZNT',
    'Zona Pola Ruang',
    'Tahun Data',
    'Pekerjaan'
  );

  const lines = [headers.map(csvCell).join(',')];

  rows.forEach((row, index) => {
    const luas = row.luasM2Num !== null && row.luasM2Num !== undefined
      ? row.luasM2Num
      : (row.infoLuasTa || '');
    const values = [index + 1, row.nop || ''];
    if (isAdmin) {
      values.push(
        row.infoSubjek || '',
        row.infoLetakO || '',
        row.njopTotalNum !== null && row.njopTotalNum !== undefined
          ? row.njopTotalNum
          : (row.infoNJOPTo || '')
      );
    }
    values.push(
      luas,
      row.infoStatus || '',
      row.infoJPT || '',
      row.infoKodeZN || '',
      row.zonaPolaRuang || '',
      row.infoTahunP || '',
      row.infoPekerj || ''
    );
    lines.push(values.map(csvCell).join(','));
  });

  return lines.join('\r\n');
}

module.exports = { buildDashboardCsv, csvCell };
