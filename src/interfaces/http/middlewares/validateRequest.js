const { ValidationError } = require('../../../domain/errors/AppError');
const { isValidPolygonGeometry, parsePositiveInt } = require('../../../domain/entities/persil');

function sanitizeStr(val, maxLen = 250) {
  if (val === undefined || val === null) return undefined;
  return String(val).trim().slice(0, maxLen);
}

function sendValidationErrors(next, message, details) {
  return next(new ValidationError(message, details));
}

function parseOptionalNumber(raw, fieldName, details) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) {
    details.push(`${fieldName} harus berupa angka >= 0.`);
    return null;
  }
  return num;
}

function validateCreatePersil(req, res, next) {
  const details = [];
  const body = req.body;
  if (!body || typeof body !== 'object') {
    return sendValidationErrors(next, 'Payload tidak valid.', ['Body JSON wajib berupa objek.']);
  }

  if (!isValidPolygonGeometry(body.geometry)) {
    details.push('geometry harus berupa GeoJSON Polygon atau MultiPolygon dengan koordinat valid.');
  }

  const props = body.properties;
  if (!props || typeof props !== 'object') {
    details.push('properties wajib berupa objek.');
  } else {
    const nop = sanitizeStr(props.nop, 50);
    if (!nop) details.push('properties.nop wajib diisi.');
    body.properties = {
      nop: nop || '',
      infoLuasTa: sanitizeStr(props.infoLuasTa ?? '0', 30) || '0',
      infoStatus: sanitizeStr(props.infoStatus || 'HAK MILIK', 50) || 'HAK MILIK',
      infoJPT: sanitizeStr(props.infoJPT || '-', 100) || '-',
      infoKodeZN: sanitizeStr(props.infoKodeZN || '-', 100) || '-',
      infoSubjek: sanitizeStr(props.infoSubjek || '-', 150) || '-',
      infoLetakO: sanitizeStr(props.infoLetakO || '-', 500) || '-',
      infoNJOPTo: sanitizeStr(props.infoNJOPTo || '-', 100) || '-',
      infoTahunP: sanitizeStr(props.infoTahunP || '-', 10) || '-',
      infoPekerj: sanitizeStr(props.infoPekerj || '-', 100) || '-'
    };
  }

  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }
  return next();
}

function validateUpdatePersilAttr(req, res, next) {
  const details = [];
  if (!parsePositiveInt(req.params.gid)) {
    details.push('Parameter gid harus berupa bilangan bulat positif.');
  }

  const body = req.body;
  if (!body || typeof body !== 'object') {
    details.push('Body JSON wajib berupa objek.');
  } else {
    const nop = sanitizeStr(body.nop, 50);
    if (!nop) details.push('nop wajib diisi.');
    req.body = {
      nop: nop || '',
      infoLuasTa: sanitizeStr(body.infoLuasTa ?? '0', 30) || '0',
      infoStatus: sanitizeStr(body.infoStatus || 'HAK MILIK', 50) || 'HAK MILIK',
      infoJPT: sanitizeStr(body.infoJPT || '-', 100) || '-',
      infoKodeZN: sanitizeStr(body.infoKodeZN || '-', 100) || '-',
      infoSubjek: sanitizeStr(body.infoSubjek || '-', 150) || '-',
      infoLetakO: sanitizeStr(body.infoLetakO || '-', 500) || '-',
      infoNJOPTo: sanitizeStr(body.infoNJOPTo || '-', 100) || '-',
      infoTahunP: sanitizeStr(body.infoTahunP || '-', 10) || '-',
      infoPekerj: sanitizeStr(body.infoPekerj || '-', 100) || '-'
    };
  }

  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }
  return next();
}

function validateUpdatePersilGeom(req, res, next) {
  const details = [];
  if (!parsePositiveInt(req.params.gid)) {
    details.push('Parameter gid harus berupa bilangan bulat positif.');
  }

  const body = req.body;
  if (!body || typeof body !== 'object') {
    details.push('Body JSON wajib berupa objek.');
  } else {
    if (!isValidPolygonGeometry(body.geometry)) {
      details.push('geometry harus berupa GeoJSON Polygon atau MultiPolygon.');
    }
    if (body.infoLuasTa !== undefined && body.infoLuasTa !== null) {
      req.body.infoLuasTa = sanitizeStr(body.infoLuasTa, 30);
    }
  }

  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }
  return next();
}

function validatePersilFilterQuery(req, res, next) {
  const details = [];
  const q = req.query || {};

  const minLuas = parseOptionalNumber(q.minLuas, 'minLuas', details);
  const maxLuas = parseOptionalNumber(q.maxLuas, 'maxLuas', details);
  const minNjop = parseOptionalNumber(q.minNjop, 'minNjop', details);
  const maxNjop = parseOptionalNumber(q.maxNjop, 'maxNjop', details);

  if (minLuas !== null && maxLuas !== null && minLuas > maxLuas) {
    details.push('minLuas tidak boleh lebih besar dari maxLuas.');
  }
  if (minNjop !== null && maxNjop !== null && minNjop > maxNjop) {
    details.push('minNjop tidak boleh lebih besar dari maxNjop.');
  }

  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }

  req.validatedFilter = {
    minLuas,
    maxLuas,
    minNjop,
    maxNjop,
    search: sanitizeStr(q.search, 100) || '',
    onlyIncomplete: q.onlyIncomplete === 'true',
    jenisHak: sanitizeStr(q.jenisHak, 50) || 'ALL',
    zonaPolaRuang: sanitizeStr(q.zonaPolaRuang, 150) || 'ALL',
    penggunaan: sanitizeStr(q.penggunaan, 100) || ''
  };
  return next();
}

function validateUploadGeoJson(req, res, next) {
  const body = req.body;
  if (!body || typeof body !== 'object' || body.type !== 'FeatureCollection' || !Array.isArray(body.features)) {
    return sendValidationErrors(next, 'Payload harus berupa GeoJSON FeatureCollection yang valid.', [
      'type harus "FeatureCollection" dan features harus berupa array.'
    ]);
  }
  if (body.features.length === 0) {
    return sendValidationErrors(next, 'FeatureCollection tidak boleh kosong.', ['Minimal 1 fitur dibutuhkan.']);
  }
  if (body.features.length > 10000) {
    return sendValidationErrors(next, 'Maksimal 10.000 fitur per upload.', [
      `File berisi ${body.features.length} fitur. Pecah menjadi beberapa bagian.`
    ]);
  }
  return next();
}

function validateCreateUser(req, res, next) {
  const details = [];
  const body = req.body || {};
  const username = sanitizeStr(body.username, 80);
  const fullName = sanitizeStr(body.fullName || '', 150) || '';
  const role = sanitizeStr(body.role || 'admin', 20);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    details.push('username minimal 3 karakter (huruf, angka, ., _, -).');
  }
  if (password.length < 6) {
    details.push('password minimal 6 karakter.');
  }
  if (!['admin', 'super_admin'].includes(role)) {
    details.push('role harus admin atau super_admin.');
  }

  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }

  req.body = { username, fullName, role, password };
  return next();
}

function validateUpdateUser(req, res, next) {
  const details = [];
  if (!parsePositiveInt(req.params.id)) {
    details.push('Parameter id user tidak valid.');
  }
  const body = req.body || {};
  const payload = {};

  if (body.fullName !== undefined) {
    payload.fullName = sanitizeStr(body.fullName, 150);
  }
  if (body.role !== undefined) {
    const role = sanitizeStr(body.role, 20);
    if (!['admin', 'super_admin'].includes(role)) {
      details.push('role harus admin atau super_admin.');
    } else {
      payload.role = role;
    }
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      details.push('isActive harus berupa boolean.');
    } else {
      payload.isActive = body.isActive;
    }
  }

  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }

  req.body = payload;
  return next();
}

function validateResetPassword(req, res, next) {
  const details = [];
  if (!parsePositiveInt(req.params.id)) {
    details.push('Parameter id user tidak valid.');
  }
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 6) {
    details.push('newPassword minimal 6 karakter.');
  }
  if (details.length > 0) {
    return sendValidationErrors(next, details[0], details);
  }
  req.body = { newPassword };
  return next();
}

module.exports = {
  validateCreatePersil,
  validateUpdatePersilAttr,
  validateUpdatePersilGeom,
  validatePersilFilterQuery,
  validateUploadGeoJson,
  validateCreateUser,
  validateUpdateUser,
  validateResetPassword
};
