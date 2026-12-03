import express from 'express';
import cors from 'cors';
import { createRepositories } from './infrastructure/repositories/repositoryFactory.js';
import { buildCatalogRoutes } from './api/routes/catalogRoutes.js';
import { buildOrderRoutes } from './api/routes/orderRoutes.js';
import { buildIdentityRoutes } from './api/routes/identityRoutes.js';
import errorHandler from './api/middleware/errorHandler.js';
import { requestContext } from './api/middleware/requestContext.js';
import { config } from './config/environment.js';
import { logger } from './utils/logger.js';

export function createApp({ repositories = createRepositories(), orderEventPublisher } = {}) {
  const app = express();
  if (!orderEventPublisher) {
    logger.warn('websocket.publisher_unavailable');
  }

  app.use(requestContext);
  app.use(cors({ origin: config.corsOrigin, exposedHeaders: ['X-Correlation-ID'] }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/test', (_req, res) => {
    res.json({ success: true, data: { status: 'ok' } });
  });

  const liveness = (_req, res) => {
    res.json({ success: true, data: { status: 'ok' } });
  };

  app.get(['/health/live', '/api/health', '/api/health/live'], liveness);
  app.get(['/health/ready', '/api/health/ready'], (_req, res) => {
    try {
      if (typeof repositories.healthCheck !== 'function' || !repositories.healthCheck()) {
        throw new Error('La base de datos no pasó la comprobación de disponibilidad.');
      }

      res.json({ success: true, data: { status: 'ready' } });
    } catch (error) {
      logger.error('health.readiness_failed', {
        correlationId: res.getHeader('X-Correlation-ID'),
        error: error?.message ?? String(error),
      });
      res.status(503).json({
        success: false,
        error: { code: 'NOT_READY', message: 'El servicio no está listo.' },
        correlationId: res.getHeader('X-Correlation-ID'),
      });
    }
  });

  app.use('/api', buildCatalogRoutes(repositories));
  app.use('/api', buildIdentityRoutes(repositories));
  app.use('/api', buildOrderRoutes({ ...repositories, orderEventPublisher }));

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: `Ruta no encontrada: ${req.originalUrl}`,
      },
    });
  });

  app.use(errorHandler);

  app.locals.repositories = repositories;
  return app;
}
