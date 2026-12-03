import { logger } from '../../utils/logger.js';

export default function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error);
    return;
  }

  const isDatabaseConstraint = typeof error?.code === 'string'
    && error.code.startsWith('SQLITE_CONSTRAINT');
  const candidateStatus = isDatabaseConstraint ? 409 : error?.statusCode ?? error?.status;
  const statusCode = Number.isInteger(candidateStatus) && candidateStatus >= 400 && candidateStatus < 600
    ? candidateStatus
    : 500;
  const envelope = {
    success: false,
    error: {
      code: isDatabaseConstraint ? 'DATA_CONFLICT' : error?.code ?? 'INTERNAL_ERROR',
      message: statusCode >= 500
        ? 'Error inesperado en la aplicación.'
        : isDatabaseConstraint
          ? 'La operación entra en conflicto con datos existentes o relaciones activas.'
        : error?.message ?? 'Error inesperado en la aplicación.',
    },
    correlationId: req.correlationId,
  };

  if (statusCode >= 500) {
    logger.error('http.request_failed', {
      correlationId: req.correlationId,
      method: req.method,
      path: req.requestPath,
      error: error?.message ?? String(error),
      stack: error?.stack,
    });
  }

  res.status(statusCode).json(envelope);
}
