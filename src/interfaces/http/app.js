const express = require('express');
const cors = require('cors');
const path = require('path');
const { errorHandler } = require('./middlewares/errorHandler');

function parseTrustProxy(value) {
  if (value === undefined || value === null || value === '') return false;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true') return 1;
  if (normalized === 'false') return false;
  const hops = Number(normalized);
  return Number.isInteger(hops) && hops >= 0 ? hops : normalized;
}

function parseCorsOrigin(value) {
  if (!value || !String(value).trim()) return true; // default: izinkan (mode pengembangan)
  return String(value)
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function createExpressApp({ rootDir, apiRouter, mapController }) {
  const app = express();
  const publicDir = path.join(rootDir, 'public');

  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

  app.use(cors({ origin: parseCorsOrigin(process.env.CORS_ORIGIN) }));
  // Header keamanan dasar tanpa menambah dependency.
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  // Batas body 25 MB agar upload GeoJSON (data/persil.geojson ±8,5 MB) aman.
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ extended: true, limit: '25mb' }));

  // Melayani file frontend & aset dari folder public/ (folder /data & /src tetap aman tidak diekspos)
  app.use(express.static(publicDir));
  app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));

  // Reverse proxy GeoServer WMS & REST API routes
  app.all('/geoserver/wms', mapController.proxyWms);
  app.use('/api', apiRouter);

  // Global Clean Architecture error mapper
  app.use(errorHandler);

  return app;
}

module.exports = { createExpressApp, parseTrustProxy, parseCorsOrigin };
