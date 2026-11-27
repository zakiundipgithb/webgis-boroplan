class GetMapConfigUseCase {
  constructor({ geoserverConfig }) {
    this.geoserverConfig = geoserverConfig;
  }

  execute({ isAdmin, role = 'guest', user = null }) {
    const { workspace, layerPersil, layerPolaRuang } = this.geoserverConfig;
    return {
      isAdminView: Boolean(isAdmin),
      role,
      user: user ? { id: user.id, username: user.username, role: user.role } : null,
      wmsUrl: '/geoserver/wms',
      layerPersil: `${workspace}:${layerPersil}`,
      layerPolaRuang: `${workspace}:${layerPolaRuang}`
    };
  }
}

class GetSystemStatsUseCase {
  constructor({ persilRepository, polaRuangRepository }) {
    this.persilRepository = persilRepository;
    this.polaRuangRepository = polaRuangRepository;
  }

  async execute() {
    const [persilStats, polaStats] = await Promise.all([
      this.persilRepository.getStats(),
      this.polaRuangRepository.getStats()
    ]);

    return {
      totalPersil: Number(persilStats.totalPersil || 0),
      totalLuasM2: Number(persilStats.totalLuasM2 || 0),
      totalKategoriZona: Number(polaStats.totalKategoriZona || 0),
      totalPoligonZona: Number(polaStats.totalPoligonZona || 0)
    };
  }
}

class GetDashboardSummaryUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ isAdmin, role = 'guest' }) {
    const records = await this.persilRepository.getDashboardSummary({ isAdmin: Boolean(isAdmin) });
    return {
      isAdminView: Boolean(isAdmin),
      role,
      records
    };
  }
}

class GetDashboardAggregatesUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ isAdmin, role = 'guest' }) {
    const adminView = Boolean(isAdmin);
    const aggregates = await this.persilRepository.getDashboardAggregates({ isAdmin: adminView });
    return {
      isAdminView: adminView,
      role,
      ...aggregates
    };
  }
}

class GetDashboardRecordsUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ page, limit, search, jenisHak, zonaPolaRuang, onlyIncomplete = false, isAdmin, role = 'guest' }) {
    const result = await this.persilRepository.getDashboardRecords({
      page,
      limit,
      search,
      jenisHak,
      zonaPolaRuang,
      onlyIncomplete: Boolean(onlyIncomplete),
      isAdmin: Boolean(isAdmin)
    });

    return {
      isAdminView: Boolean(isAdmin),
      role,
      ...result
    };
  }
}

class ExportDashboardCsvUseCase {
  constructor({ persilRepository }) {
    this.persilRepository = persilRepository;
  }

  async execute({ search, jenisHak, zonaPolaRuang, onlyIncomplete = false, isAdmin }) {
    const rows = await this.persilRepository.getDashboardExportRows({
      search,
      jenisHak,
      zonaPolaRuang,
      onlyIncomplete: Boolean(onlyIncomplete),
      isAdmin: Boolean(isAdmin)
    });
    return { rows, isAdmin: Boolean(isAdmin) };
  }
}

class ProxyWmsUseCase {
  constructor({ wmsGateway }) {
    this.wmsGateway = wmsGateway;
  }

  async execute({ method, query, body }) {
    return this.wmsGateway.forward({ method, query, body });
  }
}

module.exports = {
  GetMapConfigUseCase,
  GetSystemStatsUseCase,
  GetDashboardSummaryUseCase,
  GetDashboardAggregatesUseCase,
  GetDashboardRecordsUseCase,
  ExportDashboardCsvUseCase,
  ProxyWmsUseCase
};
