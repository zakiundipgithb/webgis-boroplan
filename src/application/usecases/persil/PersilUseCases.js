const { ValidationError, NotFoundError } = require('../../../domain/errors/AppError');
const {
  parsePositiveInt,
  isValidPolygonGeometry,
  parseViewportBbox,
  parseLuasNumber,
  normalizePersilAttributes,
  evaluateKesesuaianRuang
} = require('../../../domain/entities/persil');

class GetPersilDetailUseCase {
  constructor({ persilRepository, polaRuangRepository }) {
    this.persilRepository = persilRepository;
    this.polaRuangRepository = polaRuangRepository;
  }

  async execute({ gid, isAdmin }) {
    const validGid = parsePositiveInt(gid);
    if (!validGid) {
      throw new ValidationError('ID bidang (gid) tidak valid.');
    }

    const row = await this.persilRepository.findById(validGid, { isAdmin: Boolean(isAdmin) });
    if (!row) {
      throw new NotFoundError('Bidang tanah tidak ditemukan.');
    }

    const { geometry, ...properties } = row;
    const rawZona = await this.polaRuangRepository.findIntersectingByPersilGid(validGid);
    const daftarZona = rawZona.map(z => ({
      ...z,
      kesesuaian: evaluateKesesuaianRuang({
        infoJPT: properties.infoJPT,
        kodeZona: z.KODE_ZONA,
        namaZona: z.NAMA_ZONA,
        fungsi: z.FUNGSI
      })
    }));

    return {
      isAdminView: Boolean(isAdmin),
      properties,
      geometry,
      daftarZona
    };
  }
}

class GetPersilLabelsUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ minx, miny, maxx, maxy, hak }) {
    const bbox = parseViewportBbox({ minx, miny, maxx, maxy }, 0.05);
    if (!bbox) return [];

    const hakFilter = String(hak || 'ALL').trim();
    return this.persilRepository.findLabelsInBbox(bbox, { hak: hakFilter });
  }
}

class GetSnapGuidesUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ bbox, lat, lng }) {
    let parsedBox = null;

    if (bbox) {
      const parts = String(bbox).split(',');
      if (parts.length === 4) {
        parsedBox = parseViewportBbox(
          { minx: parts[0], miny: parts[1], maxx: parts[2], maxy: parts[3] },
          0.02
        );
      }
    } else if (lat !== undefined && lng !== undefined) {
      const centerLat = Number(lat);
      const centerLng = Number(lng);
      if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
        parsedBox = parseViewportBbox(
          {
            minx: centerLng - 0.002,
            miny: centerLat - 0.002,
            maxx: centerLng + 0.002,
            maxy: centerLat + 0.002
          },
          0.02
        );
      }
    }

    if (!parsedBox) {
      return { type: 'FeatureCollection', features: [] };
    }

    const geometries = await this.persilRepository.findGeometriesInBbox(parsedBox, { limit: 120 });
    return {
      type: 'FeatureCollection',
      features: geometries.map(geometry => ({
        type: 'Feature',
        properties: {},
        geometry
      }))
    };
  }
}

class SearchPersilByNopUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ q }) {
    const keyword = String(q || '').trim();
    if (!keyword) {
      throw new ValidationError('Kata kunci NOP kosong.');
    }

    const found = await this.persilRepository.findFirstByNop(keyword);
    if (!found) {
      throw new NotFoundError(`NOP "${keyword}" tidak ditemukan.`);
    }

    return found;
  }
}

class FilterPersilUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ criteria = {}, isAdmin = false }) {
    const rows = await this.persilRepository.filterPersil(criteria, { isAdmin, limit: 500 });
    let totalLuasM2 = 0;
    let totalMatched = rows.length;

    const features = rows.map(row => {
      const { geometry, _totalMatched, ...properties } = row;
      if (_totalMatched !== undefined && _totalMatched !== null) {
        totalMatched = Number(_totalMatched) || totalMatched;
      }
      const luas = row.luasM2Num !== null && row.luasM2Num !== undefined
        ? Number(row.luasM2Num)
        : (parseLuasNumber(row.infoLuasTa) || 0);
      totalLuasM2 += luas;

      return {
        type: 'Feature',
        properties,
        geometry
      };
    });

    return {
      type: 'FeatureCollection',
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      totalCount: features.length,
      totalMatched,
      truncated: totalMatched > features.length,
      totalLuasM2,
      features
    };
  }
}

class ExportPersilGeoJsonUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ criteria = {}, isAdmin = true }) {
    const rows = await this.persilRepository.filterPersil(criteria, { isAdmin, limit: null });
    return {
      type: 'FeatureCollection',
      name: 'boroplan_persil_export',
      crs: { type: 'name', properties: { name: 'EPSG:4326' } },
      features: rows.map(({ geometry, _totalMatched, ...properties }) => ({
        type: 'Feature',
        properties,
        geometry
      }))
    };
  }
}

class UploadPersilGeoJsonUseCase {
  constructor({ persilRepository, auditLogRepository }) {
    this.persilRepository = persilRepository;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ featureCollection, actor, ipAddress }) {
    if (!featureCollection || featureCollection.type !== 'FeatureCollection' || !Array.isArray(featureCollection.features)) {
      throw new ValidationError('File harus berupa GeoJSON FeatureCollection yang valid.');
    }

    if (featureCollection.features.length === 0) {
      throw new ValidationError('FeatureCollection tidak memiliki fitur.');
    }

    if (featureCollection.features.length > 10000) {
      throw new ValidationError('Maksimal 10.000 fitur per upload. Pecah file menjadi beberapa bagian.');
    }

    let inserted = 0;
    let repaired = 0;
    let failed = 0;
    const errors = [];
    const validFeatures = [];

    featureCollection.features.forEach((feature, i) => {
      if (!feature || !isValidPolygonGeometry(feature.geometry)) {
        failed++;
        errors.push(`Fitur #${i + 1}: geometri bukan Polygon/MultiPolygon yang valid.`);
        return;
      }

      const rawProps = feature.properties || {};
      const fallbackNop = rawProps.nop && String(rawProps.nop).trim()
        ? String(rawProps.nop).trim()
        : `UPLOAD-${Date.now()}-${i + 1}`;

      try {
        const attrs = normalizePersilAttributes({ ...rawProps, nop: fallbackNop });
        validFeatures.push({
          properties: attrs,
          geometry: feature.geometry,
          sourceIndex: i + 1
        });
      } catch (err) {
        failed++;
        errors.push(`Fitur #${i + 1}: ${err.message}`);
      }
    });

    if (validFeatures.length > 0) {
      const bulk = await this.persilRepository.bulkInsertFeatures(validFeatures);
      inserted = bulk.inserted;
      repaired = bulk.repaired;
      failed += bulk.failed;
      errors.push(...(bulk.errors || []));
    }

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'system',
        action: 'UPLOAD_GEOJSON',
        details: { total: featureCollection.features.length, inserted, repaired, failed },
        ipAddress
      });
    }

    return {
      success: true,
      message: `Upload selesai: ${inserted} berhasil, ${failed} gagal.`,
      total: featureCollection.features.length,
      inserted,
      repaired,
      failed,
      errors: errors.slice(0, 20)
    };
  }
}

class CreatePersilUseCase {
  constructor({ persilRepository, auditLogRepository }) {
    this.persilRepository = persilRepository;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ properties, geometry, actor, ipAddress }) {
    if (!isValidPolygonGeometry(geometry)) {
      throw new ValidationError('Geometri bidang tanah tidak valid (harus Polygon atau MultiPolygon).');
    }

    const attrs = normalizePersilAttributes(properties);
    const gid = await this.persilRepository.create({
      properties: attrs,
      geometry
    });

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'admin',
        action: 'CREATE_PERSIL',
        targetGid: gid,
        details: { nop: attrs.nop, infoStatus: attrs.infoStatus, infoLuasTa: attrs.infoLuasTa },
        ipAddress
      });
    }

    return {
      success: true,
      message: 'Bidang tanah berhasil disimpan ke database!',
      gid
    };
  }
}

class UpdatePersilAttributesUseCase {
  constructor({ persilRepository, auditLogRepository }) {
    this.persilRepository = persilRepository;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ gid, attributes, actor, ipAddress }) {
    const validGid = parsePositiveInt(gid);
    if (!validGid) {
      throw new ValidationError('ID bidang (gid) tidak valid.');
    }

    const attrs = normalizePersilAttributes(attributes);
    const updated = await this.persilRepository.updateAttributes(validGid, attrs);
    if (!updated) {
      throw new NotFoundError('Bidang tanah tidak ditemukan.');
    }

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'admin',
        action: 'UPDATE_ATTR',
        targetGid: validGid,
        details: { nop: attrs.nop, infoStatus: attrs.infoStatus, infoLuasTa: attrs.infoLuasTa },
        ipAddress
      });
    }

    return {
      success: true,
      message: 'Data bidang tanah berhasil diperbarui!'
    };
  }
}

class UpdatePersilGeometryUseCase {
  constructor({ persilRepository, auditLogRepository }) {
    this.persilRepository = persilRepository;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ gid, geometry, infoLuasTa, actor, ipAddress }) {
    const validGid = parsePositiveInt(gid);
    if (!validGid) {
      throw new ValidationError('ID bidang (gid) tidak valid.');
    }

    if (!isValidPolygonGeometry(geometry)) {
      throw new ValidationError('Geometri bidang tanah tidak valid (harus Polygon atau MultiPolygon).');
    }

    const luas = infoLuasTa !== undefined && infoLuasTa !== null && String(infoLuasTa).trim() !== ''
      ? String(infoLuasTa).trim()
      : null;
    const luasM2Num = luas !== null ? parseLuasNumber(luas) : null;

    const updated = await this.persilRepository.updateGeometry(validGid, {
      geometry,
      infoLuasTa: luas,
      luasM2Num
    });
    if (!updated) {
      throw new NotFoundError('Bidang tanah tidak ditemukan.');
    }

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'admin',
        action: 'UPDATE_GEOM',
        targetGid: validGid,
        details: { infoLuasTa: luas, luasM2Num },
        ipAddress
      });
    }

    return {
      success: true,
      message: 'Geometri bidang tanah berhasil diperbarui!',
      gid: validGid
    };
  }
}

class DeletePersilUseCase {
  constructor({ persilRepository, auditLogRepository }) {
    this.persilRepository = persilRepository;
    this.auditLogRepository = auditLogRepository;
  }

  async execute({ gid, actor, ipAddress }) {
    const validGid = parsePositiveInt(gid);
    if (!validGid) {
      throw new ValidationError('ID bidang (gid) tidak valid.');
    }

    const deleted = await this.persilRepository.deleteById(validGid);
    if (!deleted) {
      throw new NotFoundError('Bidang tanah tidak ditemukan.');
    }

    if (this.auditLogRepository && actor) {
      await this.auditLogRepository.record({
        userId: actor.id || null,
        username: actor.username || 'super_admin',
        action: 'DELETE_PERSIL',
        targetGid: validGid,
        details: {},
        ipAddress
      });
    }

    return {
      success: true,
      message: 'Bidang tanah berhasil dihapus dari database.'
    };
  }
}

module.exports = {
  GetPersilDetailUseCase,
  GetPersilLabelsUseCase,
  GetSnapGuidesUseCase,
  SearchPersilByNopUseCase,
  FilterPersilUseCase,
  ExportPersilGeoJsonUseCase,
  UploadPersilGeoJsonUseCase,
  CreatePersilUseCase,
  UpdatePersilAttributesUseCase,
  UpdatePersilGeometryUseCase,
  DeletePersilUseCase
};
