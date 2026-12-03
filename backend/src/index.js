import { createBackendServer } from './server.js';
import { config } from './config/environment.js';
import { logger } from './utils/logger.js';

const { server, orderEventHub, repositories } = createBackendServer();
let shuttingDown = false;

server.on('error', (error) => {
  logger.error('server.error', {
    code: error.code,
    error: error.message,
  });
  process.exitCode = 1;
});

server.listen(config.port, '0.0.0.0', () => {
  logger.info('server.started', { port: config.port });
});

const shutdown = (signal) => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  logger.info('server.shutdown_started', { signal });
  orderEventHub.close();
  server.close((error) => {
    if (error) {
      logger.error('server.shutdown_failed', { error: error.message });
      process.exitCode = 1;
    }

    repositories.close?.();
  });
};

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
