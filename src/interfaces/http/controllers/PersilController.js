class PersilController {
  constructor({
    getPersilDetailUseCase,
    getPersilLabelsUseCase,
    getSnapGuidesUseCase,
    searchPersilByNopUseCase,
    filterPersilUseCase,
    exportPersilGeoJsonUseCase,
    uploadPersilGeoJsonUseCase,
    createPersilUseCase,
    updatePersilAttributesUseCase,
    updatePersilGeometryUseCase,
    deletePersilUseCase
  }) {
    this.getPersilDetailUseCase = getPersilDetailUseCase;
    this.getPersilLabelsUseCase = getPersilLabelsUseCase;
    this.getSnapGuidesUseCase = getSnapGuidesUseCase;
    this.searchPersilByNopUseCase = searchPersilByNopUseCase;
    this.filterPersilUseCase = filterPersilUseCase;
    this.exportPersilGeoJsonUseCase = exportPersilGeoJsonUseCase;
    this.uploadPersilGeoJsonUseCase = uploadPersilGeoJsonUseCase;
    this.createPersilUseCase = createPersilUseCase;
    this.updatePersilAttributesUseCase = updatePersilAttributesUseCase;
    this.updatePersilGeometryUseCase = updatePersilGeometryUseCase;
    this.deletePersilUseCase = deletePersilUseCase;
  }

  getDetail = async (req, res, next) => {
    try {
      const detail = await this.getPersilDetailUseCase.execute({
        gid: req.params.gid,
        isAdmin: req.isAdmin
      });
      res.json(detail);
    } catch (err) {
      next(err);
    }
  };

  getLabels = async (req, res, next) => {
    try {
      const labels = await this.getPersilLabelsUseCase.execute(req.query);
      res.json(labels);
    } catch (err) {
      next(err);
    }
  };

  getSnapGuides = async (req, res) => {
    try {
      const fc = await this.getSnapGuidesUseCase.execute(req.query);
      res.json(fc);
    } catch (_) {
      res.json({ type: 'FeatureCollection', features: [] });
    }
  };

  searchByNop = async (req, res, next) => {
    try {
      const found = await this.searchPersilByNopUseCase.execute({ q: req.query.q });
      res.json(found);
    } catch (err) {
      next(err);
    }
  };

  filter = async (req, res, next) => {
    try {
      const fc = await this.filterPersilUseCase.execute({
        criteria: req.validatedFilter || req.query,
        isAdmin: req.isAdmin
      });
      res.json(fc);
    } catch (err) {
      next(err);
    }
  };

  exportGeoJson = async (req, res, next) => {
    try {
      const fc = await this.exportPersilGeoJsonUseCase.execute({
        criteria: req.validatedFilter || req.query,
        isAdmin: req.isAdmin
      });
      const dateStr = new Date().toISOString().slice(0, 10);
      res.set('Content-Type', 'application/geo+json; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="BOROPLAN_Persil_${dateStr}.geojson"`);
      res.json(fc);
    } catch (err) {
      next(err);
    }
  };

  uploadGeoJson = async (req, res, next) => {
    try {
      const result = await this.uploadPersilGeoJsonUseCase.execute({
        featureCollection: req.body,
        actor: req.user,
        ipAddress: req.ip
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  };

  create = async (req, res, next) => {
    try {
      const created = await this.createPersilUseCase.execute({
        ...(req.body || {}),
        actor: req.user,
        ipAddress: req.ip
      });
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  };

  updateAttributes = async (req, res, next) => {
    try {
      const result = await this.updatePersilAttributesUseCase.execute({
        gid: req.params.gid,
        attributes: req.body || {},
        actor: req.user,
        ipAddress: req.ip
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  updateGeometry = async (req, res, next) => {
    try {
      const { geometry, infoLuasTa } = req.body || {};
      const result = await this.updatePersilGeometryUseCase.execute({
        gid: req.params.gid,
        geometry,
        infoLuasTa,
        actor: req.user,
        ipAddress: req.ip
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  delete = async (req, res, next) => {
    try {
      const result = await this.deletePersilUseCase.execute({
        gid: req.params.gid,
        actor: req.user,
        ipAddress: req.ip
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };
}

module.exports = PersilController;
