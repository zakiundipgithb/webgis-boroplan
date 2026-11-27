const { ValidationError } = require('../errors/AppError');

function parsePositiveInt(value) {
  if (!/^\d+$/.test(String(value || ''))) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function isValidPolygonGeometry(geometry) {
  return Boolean(
    geometry &&
    typeof geometry === 'object' &&
    (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') &&
    Array.isArray(geometry.coordinates) &&
    geometry.coordinates.length > 0
  );
}

function parseViewportBbox({ minx, miny, maxx, maxy }, maxSpan) {
  const coords = [Number(minx), Number(miny), Number(maxx), Number(maxy)];
  if (coords.some(n => !Number.isFinite(n)) || coords[0] >= coords[2] || coords[1] >= coords[3]) {
    return null;
  }
  if ((coords[2] - coords[0]) > maxSpan || (coords[3] - coords[1]) > maxSpan) {
    return null;
  }
  return {
    minx: coords[0],
    miny: coords[1],
    maxx: coords[2],
    maxy: coords[3]
  };
}

/**
 * Parsing angka luas dengan auto-detect format:
 * - "1.234,56" (Indonesia) -> 1234.56
 * - "1,234.56" (internasional) -> 1234.56
 * - "550,5" -> 550.5
 * - "1.255" -> 1255 (pola ribuan)
 * - "12.5" -> 12.5 (desimal)
 */
function parseLuasNumber(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;

  let cleaned = String(raw)
    .trim()
    .replace(/m2|m²/gi, '')
    .replace(/\s+/g, '');

  if (!cleaned || cleaned === '-' || cleaned.startsWith('-')) return null;

  cleaned = cleaned.replace(/[^\d.,]/g, '');
  if (!cleaned) return null;

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  if (hasDot && hasComma) {
    // Pemisah yang muncul terakhir adalah desimal.
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      cleaned = cleaned.replace(/\./g, '').replace(/,/g, '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    // Konvensi Indonesia: koma adalah desimal.
    if ((cleaned.match(/,/g) || []).length > 1) return null;
    cleaned = cleaned.replace(/,/g, '.');
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      // Pola ribuan: 1.255 / 12.345.678
      cleaned = cleaned.replace(/\./g, '');
    } else if ((cleaned.match(/\./g) || []).length > 1) {
      return null;
    }
    // Selain pola ribuan, titik diperlakukan sebagai desimal.
  }

  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseNjopNumber(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : null;
  const digits = String(raw).replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isSafeInteger(num) ? num : null;
}

function normalizePersilAttributes(rawProps = {}) {
  const nop = rawProps.nop !== undefined ? String(rawProps.nop).trim() : '';
  if (!nop) {
    throw new ValidationError('Nomor Objek Pajak (NOP) wajib diisi.');
  }

  const infoLuasTa = String(rawProps.infoLuasTa ?? '0').trim() || '0';
  const infoNJOPTo = String(rawProps.infoNJOPTo ?? '-').trim() || '-';

  return {
    nop,
    infoLuasTa,
    luasM2Num: parseLuasNumber(infoLuasTa),
    infoStatus: String(rawProps.infoStatus || 'HAK MILIK').trim(),
    infoJPT: String(rawProps.infoJPT || '-').trim(),
    infoKodeZN: String(rawProps.infoKodeZN || '-').trim(),
    infoSubjek: String(rawProps.infoSubjek || '-').trim(),
    infoLetakO: String(rawProps.infoLetakO || '-').trim(),
    infoNJOPTo,
    njopTotalNum: parseNjopNumber(infoNJOPTo),
    infoTahunP: String(rawProps.infoTahunP ?? rawProps.info_tahun ?? '-').trim() || '-',
    infoPekerj: String(rawProps.infoPekerj ?? rawProps.info_pekerjaan ?? '-').trim() || '-'
  };
}

function evaluateKesesuaianRuang({ infoJPT = '', kodeZona = '', namaZona = '', fungsi = '' } = {}) {
  const jpt = String(infoJPT || '').toUpperCase();
  const kode = String(kodeZona || '').toUpperCase();
  const nama = String(namaZona || '').toUpperCase();
  const fn = String(fungsi || '').toUpperCase();

  const isTerbangun = /BANGUNAN|PERUMAHAN|TOKO|INDUSTRI|JASA|FASILITAS/.test(jpt);
  const isLindung = fn.includes('LINDUNG') || kode === 'BA' || /BADAN AIR|SEMPADAN|LINDUNG|RTH|CAGAR/.test(nama);
  const isPertanian = /PERTANIAN|PANGAN|SAWAH|TANAMAN/.test(nama);

  if (isLindung) {
    if (isTerbangun) {
      return {
        status: 'Tidak Sesuai',
        level: 'danger',
        alasan: 'Pemanfaatan terbangun terdeteksi pada zona fungsi lindung/badan air.'
      };
    }
    return {
      status: 'Bersyarat',
      level: 'warning',
      alasan: 'Berada pada zona lindung; pemanfaatan wajib menjaga kelestarian fungsi lindung.'
    };
  }

  if (isPertanian && isTerbangun) {
    return {
      status: 'Perlu Kajian',
      level: 'warning',
      alasan: 'Bidang terbangun berada di zona pertanian; perlu verifikasi izin alih fungsi lahan.'
    };
  }

  if (fn.includes('BUDIDAYA') || /PERUMAHAN|PERDAGANGAN|JASA|PARIWISATA|CAMPURAN|PERTANIAN/.test(nama)) {
    return {
      status: 'Sesuai',
      level: 'success',
      alasan: 'Penggunaan tanah selaras dengan peruntukan rencana pola ruang.'
    };
  }

  return {
    status: 'Perlu Verifikasi',
    level: 'neutral',
    alasan: 'Ketentuan zonasi memerlukan pemeriksaan RDTR lebih lanjut.'
  };
}

module.exports = {
  parsePositiveInt,
  isValidPolygonGeometry,
  parseViewportBbox,
  parseLuasNumber,
  parseNjopNumber,
  normalizePersilAttributes,
  evaluateKesesuaianRuang
};
