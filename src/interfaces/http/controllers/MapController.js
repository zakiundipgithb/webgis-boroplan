const { buildDashboardCsv } = require('../utils/csv');

class MapController {
  constructor({
    getMapConfigUseCase,
    getSystemStatsUseCase,
    getDashboardSummaryUseCase,
    getDashboardAggregatesUseCase,
    getDashboardRecordsUseCase,
    exportDashboardCsvUseCase,
    proxyWmsUseCase
  }) {
    this.getMapConfigUseCase = getMapConfigUseCase;
    this.getSystemStatsUseCase = getSystemStatsUseCase;
    this.getDashboardSummaryUseCase = getDashboardSummaryUseCase;
    this.getDashboardAggregatesUseCase = getDashboardAggregatesUseCase;
    this.getDashboardRecordsUseCase = getDashboardRecordsUseCase;
    this.exportDashboardCsvUseCase = exportDashboardCsvUseCase;
    this.proxyWmsUseCase = proxyWmsUseCase;
  }

  getConfig = (req, res) => {
    const result = this.getMapConfigUseCase.execute({
      isAdmin: req.isAdmin,
      role: req.role,
      user: req.user
    });
    res.json(result);
  };

  getStats = async (req, res, next) => {
    try {
      const stats = await this.getSystemStatsUseCase.execute();
      res.json(stats);
    } catch (err) {
      next(err);
    }
  };

  getDashboardSummary = async (req, res, next) => {
    try {
      const summary = await this.getDashboardSummaryUseCase.execute({
        isAdmin: req.isAdmin,
        role: req.role
      });
      res.json(summary);
    } catch (err) {
      next(err);
    }
  };

  getDashboardAggregates = async (req, res, next) => {
    try {
      const result = await this.getDashboardAggregatesUseCase.execute({
        isAdmin: req.isAdmin,
        role: req.role
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  getDashboardRecords = async (req, res, next) => {
    try {
      const result = await this.getDashboardRecordsUseCase.execute({
        page: req.query.page,
        limit: req.query.limit,
        search: req.query.search,
        jenisHak: req.query.jenisHak,
        zonaPolaRuang: req.query.zonaPolaRuang,
        onlyIncomplete: req.query.onlyIncomplete === 'true',
        isAdmin: req.isAdmin,
        role: req.role
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  };

  exportDashboardCsv = async (req, res, next) => {
    try {
      const { rows, isAdmin } = await this.exportDashboardCsvUseCase.execute({
        search: req.query.search,
        jenisHak: req.query.jenisHak,
        zonaPolaRuang: req.query.zonaPolaRuang,
        onlyIncomplete: req.query.onlyIncomplete === 'true',
        isAdmin: req.isAdmin
      });

      const csv = buildDashboardCsv(rows, { isAdmin });
      const filename = `Rekapitulasi_BOROPLAN_${new Date().toISOString().slice(0, 10)}.csv`;

      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(`\uFEFF${csv}`);
    } catch (err) {
      next(err);
    }
  };

  proxyWms = async (req, res, next) => {
    try {
      const wmsRes = await this.proxyWmsUseCase.execute({
        method: req.method,
        query: req.query,
        body: req.body
      });
      res.set('Content-Type', wmsRes.contentType);
      res.set('Access-Control-Allow-Origin', '*');
      res.status(wmsRes.status).send(wmsRes.buffer);
    } catch (err) {
      next(err);
    }
  };
}

module.exports = MapController;
