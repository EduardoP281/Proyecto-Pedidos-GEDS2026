import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';

let ioInstance = null;

export const initWebSocketServer = (httpServer) => {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    },
  });

  ioInstance.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.query?.token ||
      (socket.handshake.headers?.authorization?.startsWith('Bearer ')
        ? socket.handshake.headers.authorization.split(' ')[1]
        : null);

    if (!token) {
      return next(new Error('Token de autenticación requerido para WebSocket.'));
    }

    try {
      const secret = process.env.JWT_SECRET || 'clave_secreta_provisional_123';
      const decoded = jwt.verify(token, secret);
      socket.user = decoded;
      return next();
    } catch {
      return next(new Error('Token WebSocket inválido o expirado.'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const userId = socket.user?.user_id || socket.user?.id;
    const roleId = Number(socket.user?.role_id);

    if (userId) {
      socket.join(`user:${userId}`);
    }

    if (roleId === 1) socket.join('role:cliente');
    if (roleId === 2) socket.join('role:admin');
    if (roleId === 3) socket.join('role:repartidor');

    socket.emit('connection:ready', {
      user_id: userId,
      role_id: roleId,
      connectedAt: new Date().toISOString(),
    });

    socket.on('order:subscribe', (orderId) => {
      if (!orderId) return;
      socket.join(`order:${orderId}`);
    });

    socket.on('order:unsubscribe', (orderId) => {
      if (!orderId) return;
      socket.leave(`order:${orderId}`);
    });
  });

  return ioInstance;
};

export const getIO = () => ioInstance;

export const emitOrderCreated = (payload) => {
  if (!ioInstance || !payload) return;
  let targets = ioInstance.to('role:admin').to('role:repartidor');
  if (payload.customer_id) {
    targets = targets.to(`user:${payload.customer_id}`);
  }
  targets.emit('order:created', payload);
};

export const emitOrderStatusUpdated = (payload) => {
  if (!ioInstance || !payload) return;
  const orderId = payload.order_id ?? payload.id;
  let targets = ioInstance.to('role:admin').to('role:repartidor');
  if (payload.customer_id) {
    targets = targets.to(`user:${payload.customer_id}`);
  }
  if (orderId) {
    targets = targets.to(`order:${orderId}`);
  }
  targets.emit('order:status_updated', payload);
};

export const emitOrderDeliveryAssigned = (payload) => {
  if (!ioInstance || !payload) return;
  const orderId = payload.order_id ?? payload.id;
  let targets = ioInstance.to('role:admin').to('role:repartidor');
  if (payload.customer_id) {
    targets = targets.to(`user:${payload.customer_id}`);
  }
  if (orderId) {
    targets = targets.to(`order:${orderId}`);
  }
  targets.emit('order:delivery_assigned', payload);
};
