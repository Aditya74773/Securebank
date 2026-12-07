'use strict';

const client = require('prom-client');

function createMetrics(serviceName) {
  const register = new client.Registry();
  register.setDefaultLabels({ service: serviceName });
  client.collectDefaultMetrics({ register });

  const httpRequestsTotal = new client.Counter({
    name: 'securebank_http_requests_total',
    help: 'Total number of HTTP requests handled',
    labelNames: ['method', 'route', 'status'],
    registers: [register],
  });

  const httpRequestDurationSeconds = new client.Histogram({
    name: 'securebank_http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [register],
  });

  const middleware = (req, res, next) => {
    if (req.path === '/metrics') return next();
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const route = req.route ? req.route.path : req.path;
      const labels = {
        method: req.method,
        route,
        status: String(res.statusCode),
      };
      httpRequestsTotal.inc(labels);
      const durationSec = Number(process.hrtime.bigint() - startNs) / 1e9;
      httpRequestDurationSeconds.observe(labels, durationSec);
    });
    next();
  };

  const handler = async (req, res) => {
    res.setHeader('Content-Type', register.contentType);
    res.end(await register.metrics());
  };

  return { register, middleware, handler, client };
}

module.exports = { createMetrics };
