import { Router } from 'express';
import {
  acceptOrder,
  assignOrder,
  createOrder,
  deleteOrder,
  getOrder,
  getOrderHistory,
  listOrders,
  updateOrderDetails,
  updateOrderStatus,
} from '../../application/usecases/orderUseCases.js';
import { USER_ROLE } from '../../domain/roles.js';
import { requireAuthentication, requireRoles, optionalAuthentication } from '../middleware/authentication.js';

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res)).catch(next);
};

export function buildOrderRoutes({
  orderRepository,
  productRepository,
  transactionManager,
  identityRepository,
  orderEventPublisher,
}) {
  const router = Router();
  const authenticate = requireAuthentication(identityRepository);
  const adminsOnly = [authenticate, requireRoles(USER_ROLE.ADMIN)];

  router.get('/orders', authenticate, asyncRoute(async (req, res) => {
    const orders = await listOrders(orderRepository, req.user);
    res.json({ success: true, data: orders });
  }));

  router.get('/orders/my-orders', authenticate, asyncRoute(async (req, res) => {
    const orders = await listOrders(orderRepository, req.user);
    res.json({ success: true, data: orders });
  }));

  router.post('/orders', optionalAuthentication(identityRepository), asyncRoute(async (req, res) => {
    const order = await createOrder(
      { orderRepository, productRepository, transactionManager, identityRepository },
      req.body,
      req.user ?? null,
    );
    res.status(201).json({ success: true, data: order });
  }));

  router.get('/orders/:id', authenticate, asyncRoute(async (req, res) => {
    const order = await getOrder(orderRepository, identityRepository, req.params.id, req.user);
    res.json({ success: true, data: order });
  }));

  router.put('/orders/:id', authenticate, asyncRoute(async (req, res) => {
    const actor = { ...req.user };
    if (actor.role === USER_ROLE.CLIENT) {
      const client = await identityRepository.getClientByUserId(actor.id);
      actor.clientId = client?.id;
    }
    const order = await updateOrderDetails(orderRepository, req.params.id, req.body, actor);
    res.json({ success: true, data: order });
  }));
  router.patch('/orders/:id', authenticate, asyncRoute(async (req, res) => {
    const actor = { ...req.user };
    if (actor.role === USER_ROLE.CLIENT) {
      const client = await identityRepository.getClientByUserId(actor.id);
      actor.clientId = client?.id;
    }
    const order = await updateOrderDetails(orderRepository, req.params.id, req.body, actor);
    res.json({ success: true, data: order });
  }));

  router.patch('/orders/:id/status', authenticate, asyncRoute(async (req, res) => {
    const actor = { ...req.user };
    if (actor.role === USER_ROLE.DRIVER) {
      const driver = await identityRepository.getDriverByUserId(actor.id);
      actor.driverId = driver?.id;
    }
    const status = req.body.status ?? req.body.estado;
    const order = await updateOrderStatus(orderRepository, req.params.id, status, actor, req.body.note ?? null);
    orderEventPublisher?.publishOrderStatusUpdated(order, req.correlationId);
    res.json({ success: true, data: order });
  }));

  router.patch('/orders/:id/assign', ...adminsOnly, asyncRoute(async (req, res) => {
    const driverId = req.body.driverId ?? req.body.driver_id ?? req.body.repartidorId;
    const order = await assignOrder(orderRepository, identityRepository, req.params.id, driverId, req.user);
    orderEventPublisher?.publishOrderStatusUpdated(order, req.correlationId);
    res.json({ success: true, data: order });
  }));

  router.post('/orders/:id/accept', authenticate, requireRoles(USER_ROLE.DRIVER), asyncRoute(async (req, res) => {
    const order = await acceptOrder(orderRepository, identityRepository, req.params.id, req.user);
    orderEventPublisher?.publishOrderStatusUpdated(order, req.correlationId);
    res.json({ success: true, data: order });
  }));

  router.get('/orders/:id/history', authenticate, asyncRoute(async (req, res) => {
    const history = await getOrderHistory(orderRepository, identityRepository, req.params.id, req.user);
    res.json({ success: true, data: history });
  }));

  router.delete('/orders/:id', ...adminsOnly, asyncRoute(async (req, res) => {
    await deleteOrder(orderRepository, transactionManager, req.params.id);
    res.status(204).send();
  }));

  return router;
}
