import { createServer } from 'node:http';
import { createApp } from './app.js';
import { createRepositories } from './infrastructure/repositories/repositoryFactory.js';
import { createOrderEventHub } from './infrastructure/websocket/orderEventHub.js';

export function createBackendServer({ repositories = createRepositories() } = {}) {
  let orderEventHub;
  const app = createApp({
    repositories,
    orderEventPublisher: {
      publishOrderStatusUpdated: (order, correlationId) => (
        orderEventHub?.publishOrderStatusUpdated(order, correlationId)
      ),
    },
  });
  const server = createServer(app);
  orderEventHub = createOrderEventHub(server, {
    identityRepository: repositories.identityRepository,
  });

  return { app, server, orderEventHub, repositories };
}
