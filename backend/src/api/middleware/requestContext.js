import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { logger } from '../../utils/logger.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const normalizeCorrelationId = (value) => (
  typeof value === 'string' && UUID_PATTERN.test(value) ? value : randomUUID()
);

export function requestContext(req, res, next) {
  req.correlationId = normalizeCorrelationId(req.get('X-Correlation-ID'));
  req.requestPath = req.path;
  res.setHeader('X-Correlation-ID', req.correlationId);

  const startedAt = performance.now();
  res.on('finish', () => {
    logger.info('http.request', {
      correlationId: req.correlationId,
      method: req.method,
      path: req.requestPath,
      statusCode: res.statusCode,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
    });
  });

  next();
}
