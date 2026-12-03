import dotenv from 'dotenv';

dotenv.config();

const databaseMode = process.env.DB_MODE ?? (process.env.DB_HOST ? 'mysql' : 'sqlite');
const jwtSecret = process.env.JWT_SECRET ?? (
  process.env.NODE_ENV === 'production' ? '' : 'development-only-secret-change-before-deploy-32-bytes'
);
if (Buffer.byteLength(jwtSecret) < 32) {
  throw new Error('JWT_SECRET es obligatorio en producción y debe tener al menos 32 bytes.');
}

const configuredOrigins = process.env.CORS_ORIGIN?.split(',').map((origin) => origin.trim()).filter(Boolean);
if (configuredOrigins?.length === 0) {
  throw new Error('CORS_ORIGIN debe contener al menos un origen válido.');
}

const parsePositiveInteger = (value, name, fallback) => {
  if (value === undefined || value === '') {
    return fallback;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} debe ser un entero mayor que cero.`);
  }

  return parsed;
};

export const config = {
  port: parsePositiveInteger(process.env.PORT, 'PORT', 3000),
  databaseMode,
  jwtSecret,
  useMemoryDb: process.env.USE_MEMORY_DB === 'true' || databaseMode === 'sqlite',
  corsOrigin: !configuredOrigins || configuredOrigins.includes('*') ? '*' : configuredOrigins,
  websocket: {
    maxConnections: parsePositiveInteger(process.env.WS_MAX_CONNECTIONS, 'WS_MAX_CONNECTIONS', 1000),
    heartbeatIntervalMs: parsePositiveInteger(
      process.env.WS_HEARTBEAT_INTERVAL_MS,
      'WS_HEARTBEAT_INTERVAL_MS',
      30000
    ),
  },
  sqlite: {
    path: process.env.DB_PATH ?? './data/pedidos.db',
  },
  mysql: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    database: process.env.DB_NAME ?? 'pedidos_db',
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
  },
};
