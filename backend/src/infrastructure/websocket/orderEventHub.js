import { randomUUID } from 'node:crypto';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { config } from '../../config/environment.js';
import { normalizeCorrelationId } from '../../api/middleware/requestContext.js';
import { verifyAccessToken } from '../../utils/credentials.js';
import { logger } from '../../utils/logger.js';

const WEBSOCKET_PATH = '/ws';
const MAX_PAYLOAD_BYTES = 16 * 1024;

export function createOrderEventHub(server, { identityRepository, ...options } = {}) {
  const maxConnections = options.maxConnections ?? config.websocket.maxConnections;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? config.websocket.heartbeatIntervalMs;
  const allowedOrigins = config.corsOrigin === '*' ? null : config.corsOrigin;
  const websocketServer = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });

  server.on('upgrade', (request, socket, head) => {
    let requestUrl;
    try {
      requestUrl = new URL(request.url ?? '/', 'http://localhost');
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (requestUrl.pathname !== WEBSOCKET_PATH) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const origin = request.headers.origin;
    if (origin && allowedOrigins && !allowedOrigins.includes(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const claims = verifyAccessToken(requestUrl.searchParams.get('token'));
    const user = claims ? identityRepository.getUserById(claims.id) : null;
    if (!user || !user.isActive || user.role !== claims.role) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    if (websocketServer.clients.size >= maxConnections) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    websocketServer.handleUpgrade(request, socket, head, (client) => {
      client.correlationId = normalizeCorrelationId(
        requestUrl.searchParams.get('correlationId') ?? request.headers['x-correlation-id']
      );
      client.user = { id: user.id, role: user.role };
      client.profileId = user.role === 'CLIENT'
        ? identityRepository.getClientByUserId(user.id)?.id
        : user.role === 'DRIVER'
          ? identityRepository.getDriverByUserId(user.id)?.id
          : null;
      websocketServer.emit('connection', client, request);
    });
  });

  websocketServer.on('connection', (client) => {
    client.isAlive = true;
    client.on('pong', () => {
      client.isAlive = true;
    });
    client.on('error', (error) => {
      logger.warn('websocket.connection_error', {
        correlationId: client.correlationId,
        error: error.message,
      });
    });
    client.on('close', () => {
      logger.info('websocket.disconnected', {
        correlationId: client.correlationId,
        activeConnections: websocketServer.clients.size,
      });
    });

    client.send(JSON.stringify({
      event: 'connection.ready',
      correlationId: client.correlationId,
      data: {
        connectionId: randomUUID(),
        role: client.user.role,
        activeConnections: websocketServer.clients.size,
      },
    }));
    logger.info('websocket.connected', {
      correlationId: client.correlationId,
      activeConnections: websocketServer.clients.size,
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of websocketServer.clients) {
      if (!client.isAlive) {
        client.terminate();
        continue;
      }

      client.isAlive = false;
      client.ping();
    }
  }, heartbeatIntervalMs);
  heartbeat.unref();

  return {
    publishOrderStatusUpdated(order, correlationId) {
      const event = JSON.stringify({
        event: 'order:status_updated',
        correlationId,
        data: order,
      });

      for (const client of websocketServer.clients) {
        if (client.readyState !== WebSocket.OPEN) {
          continue;
        }
        const currentUser = identityRepository.getUserById(client.user.id);
        if (!currentUser?.isActive || currentUser.role !== client.user.role) {
          client.close(4401, 'La cuenta ya no está disponible');
          continue;
        }
        const isRecipient = client.user.role === 'ADMIN'
          || (client.user.role === 'CLIENT' && client.profileId === order.clientId)
          || (client.user.role === 'DRIVER' && client.profileId === order.driverId);
        if (!isRecipient) continue;

        client.send(event, (error) => {
          if (error) {
            logger.warn('websocket.event_delivery_failed', {
              correlationId,
              orderId: order.id,
              error: error.message,
            });
          }
        });
      }
    },
    close() {
      clearInterval(heartbeat);
      for (const client of websocketServer.clients) {
        client.close(1001, 'Servidor apagándose');
      }
      websocketServer.close();
    },
    get connectionCount() {
      return websocketServer.clients.size;
    },
  };
}
