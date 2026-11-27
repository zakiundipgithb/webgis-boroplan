const { BadGatewayError } = require('../../domain/errors/AppError');

class HttpWmsGateway {
  constructor({ geoserverUrl, workspace }) {
    this.geoserverUrl = geoserverUrl;
    this.workspace = workspace;
  }

  async forward({ method, query, body }) {
    try {
      const queryParams = new URLSearchParams(query).toString();
      const targetUrl = `${this.geoserverUrl}/${this.workspace}/wms${queryParams ? '?' + queryParams : ''}`;

      const fetchOptions = { method };
      if (method === 'POST') {
        fetchOptions.headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
        fetchOptions.body = new URLSearchParams(body).toString();
      }

      const gsResponse = await fetch(targetUrl, fetchOptions);
      const contentType = gsResponse.headers.get('content-type') || 'image/png';
      const buffer = Buffer.from(await gsResponse.arrayBuffer());

      return {
        status: gsResponse.status,
        contentType,
        buffer
      };
    } catch (err) {
      console.error('Error Proxy WMS GeoServer:', err.message);
      throw new BadGatewayError('Gagal terhubung ke layanan GeoServer WMS.');
    }
  }
}

module.exports = HttpWmsGateway;
