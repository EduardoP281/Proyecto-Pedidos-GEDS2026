import { randomUUID } from 'node:crypto';
import { ORDER_STATUS, isValidTransition } from '../../domain/orderStatus.js';
import { USER_ROLE } from '../../domain/roles.js';
import {
  AuthorizationError,
  ValidationError,
  DomainConflictError,
  NotFoundError,
} from '../../utils/errors.js';
import { validateAddress, validateEmail, validatePhone } from '../../utils/identityValidation.js';

const normalizeCustomerName = (payload) => payload?.customerName ?? payload?.customer_name ?? '';
const normalizeCustomerEmail = (payload) => payload?.customerEmail ?? payload?.customer_email ?? '';
const normalizeOrderItems = (payload) => {
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.products)) return payload.products;
  return [];
};
const isTerminalStatus = (status) => (
  status === ORDER_STATUS.ENTREGADO || status === ORDER_STATUS.CANCELADO
);

export async function listOrders(orderRepository, actor) {
  if (actor.role === USER_ROLE.ADMIN) return orderRepository.list();
  if (actor.role === USER_ROLE.CLIENT) return orderRepository.listByClientUser(actor.id);
  if (actor.role === USER_ROLE.DRIVER) return orderRepository.listByDriverUser(actor.id);
  throw new AuthorizationError();
}

export async function getOrder(orderRepository, identityRepository, orderId, actor) {
  const order = await orderRepository.getById(orderId);
  if (!order) throw new NotFoundError('Pedido no encontrado.');
  if (actor.role === USER_ROLE.ADMIN) return order;
  if (actor.role === USER_ROLE.CLIENT) {
    const client = await identityRepository.getClientByUserId(actor.id);
    if (client?.id === order.clientId) return order;
  }
  if (actor.role === USER_ROLE.DRIVER) {
    const driver = await identityRepository.getDriverByUserId(actor.id);
    if (driver?.id === order.driverId) return order;
  }
  throw new AuthorizationError();
}

export async function createOrder(
  { orderRepository, productRepository, transactionManager, identityRepository },
  payload,
  actor = null,
) {
  const client = actor?.role === USER_ROLE.CLIENT
    ? await identityRepository.getClientByUserId(actor.id)
    : null;
  if (actor?.role === USER_ROLE.CLIENT && !client) {
    throw new NotFoundError('No se encontró el perfil del cliente.');
  }
  if (actor && actor.role !== USER_ROLE.CLIENT && actor.role !== USER_ROLE.ADMIN) {
    throw new AuthorizationError('Solo un cliente puede crear un pedido.');
  }

  const customerName = client?.name ?? String(normalizeCustomerName(payload)).trim();
  const customerEmail = client?.email ?? validateEmail(normalizeCustomerEmail(payload));
  const items = normalizeOrderItems(payload);

  if (!customerName) throw new ValidationError('El nombre del cliente es obligatorio.');
  if (customerName.length > 120) throw new ValidationError('El nombre del cliente no puede superar 120 caracteres.');
  if (items.length === 0) throw new ValidationError('Debe indicar al menos un producto en el pedido.');

  const rawAddress = payload?.deliveryAddress ?? payload?.delivery_address ?? payload?.address ?? client?.address;
  const deliveryAddress = rawAddress ? validateAddress(rawAddress) : null;
  const rawPhone = payload?.deliveryPhone ?? payload?.delivery_phone ?? payload?.phone ?? client?.phone;
  const deliveryPhone = rawPhone ? validatePhone(rawPhone) : null;

  return transactionManager.withTransaction(() => {
    const processedItems = [];
    let subtotal = 0;

    for (const item of items) {
      const productId = item?.productId ?? item?.product_id ?? item?.id;
      const quantity = Number(item?.quantity ?? item?.qty ?? 0);

      if (!productId) {
        throw new ValidationError('Cada producto del pedido requiere un identificador válido.');
      }
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new ValidationError('La cantidad de cada producto debe ser un entero mayor a 0.');
      }

      const product = productRepository.getById(productId);
      if (!product) throw new NotFoundError(`Producto ${productId} no encontrado.`);
      if (product.stock < quantity) {
        throw new DomainConflictError(`No hay stock suficiente para ${product.name}.`);
      }

      const lineTotal = Number((product.price * quantity).toFixed(2));
      subtotal += lineTotal;
      processedItems.push({
        productId,
        productName: product.name,
        quantity,
        unitPrice: product.price,
        lineTotal,
      });
      productRepository.update({
        ...product,
        stock: product.stock - quantity,
        updatedAt: new Date().toISOString(),
      });
    }

    subtotal = Number(subtotal.toFixed(2));
    const iva = Number((subtotal * 0.13).toFixed(2));
    const total = Number((subtotal + iva).toFixed(2));

    return orderRepository.create({
      id: randomUUID(),
      clientId: client?.id,
      customerName,
      customerEmail,
      deliveryAddress,
      deliveryPhone,
      status: ORDER_STATUS.CREADO,
      subtotal,
      iva,
      total,
      items: processedItems,
      createdAt: new Date().toISOString(),
    });
  });
}

export async function updateOrderStatus(orderRepository, orderId, nextStatus, actor = null, note = null) {
  const order = await orderRepository.getById(orderId);
  if (!order) throw new NotFoundError('Pedido no encontrado.');
  if (!isValidTransition(order.status, nextStatus)) {
    throw new ValidationError(`No es posible actualizar el pedido de ${order.status} a ${nextStatus}.`);
  }

  if (actor?.role === USER_ROLE.DRIVER) {
    if (order.driverId !== actor.driverId
      || ![ORDER_STATUS.EN_CAMINO, ORDER_STATUS.ENTREGADO].includes(nextStatus)) {
      throw new AuthorizationError('El repartidor solo puede actualizar el estado de su pedido asignado.');
    }
  } else if (actor && actor.role !== USER_ROLE.ADMIN) {
    throw new AuthorizationError();
  }

  const updatedOrder = await orderRepository.updateStatus(
    orderId,
    order.status,
    nextStatus,
    actor?.id ?? null,
    note,
  );
  if (updatedOrder) return updatedOrder;

  const latestOrder = await orderRepository.getById(orderId);
  if (!latestOrder) throw new NotFoundError('Pedido no encontrado.');
  throw new DomainConflictError('El pedido fue actualizado por otra solicitud. Recargue e inténtelo de nuevo.');
}

export async function assignOrder(orderRepository, identityRepository, orderId, driverId, actor) {
  const order = await orderRepository.getById(orderId);
  if (!order) throw new NotFoundError('Pedido no encontrado.');
  if (isTerminalStatus(order.status)) {
    throw new DomainConflictError('No se puede asignar un pedido finalizado.');
  }
  if (![ORDER_STATUS.PAGADO, ORDER_STATUS.EN_PREPARACION].includes(order.status)) {
    throw new DomainConflictError('El pedido debe estar pagado o en preparación para asignar un repartidor.');
  }

  const driver = await identityRepository.getDriverById(driverId);
  if (!driver || !driver.isActive) throw new NotFoundError('Repartidor no encontrado o inactivo.');
  if (!driver.isAvailable) throw new DomainConflictError('El repartidor no está disponible.');

  const assignedOrder = await orderRepository.assignDriver(orderId, driverId, actor.id);
  if (!assignedOrder) {
    throw new DomainConflictError('El pedido o el repartidor cambió mientras se asignaba. Recargue e inténtelo de nuevo.');
  }
  return assignedOrder;
}

export async function acceptOrder(orderRepository, identityRepository, orderId, actor) {
  if (actor.role !== USER_ROLE.DRIVER) {
    throw new AuthorizationError('Solo un repartidor puede aceptar un pedido.');
  }
  const driver = await identityRepository.getDriverByUserId(actor.id);
  if (!driver || !driver.isActive) {
    throw new NotFoundError('Repartidor no encontrado o inactivo.');
  }
  if (!driver.isAvailable) {
    throw new DomainConflictError('El repartidor ya tiene una entrega activa.');
  }
  return assignOrder(orderRepository, identityRepository, orderId, driver.id, { id: actor.id });
}

export async function updateOrderDetails(orderRepository, orderId, payload, actor) {
  if (![USER_ROLE.ADMIN, USER_ROLE.CLIENT].includes(actor.role)) {
    throw new AuthorizationError();
  }
  const order = await orderRepository.getById(orderId);
  if (!order) throw new NotFoundError('Pedido no encontrado.');
  if (actor.role === USER_ROLE.CLIENT && order.clientId !== actor.clientId) {
    throw new AuthorizationError();
  }
  if (order.status !== ORDER_STATUS.CREADO) {
    throw new DomainConflictError('Solo se puede editar un pedido en estado CREADO.');
  }

  const expectedVersion = Number(payload.version);
  if (!Number.isInteger(expectedVersion) || expectedVersion !== order.version) {
    throw new DomainConflictError('El pedido cambió desde la última consulta. Recargue e inténtelo de nuevo.');
  }
  const requestedAddress = payload.deliveryAddress ?? payload.delivery_address ?? payload.address;
  const deliveryAddress = requestedAddress
    ? validateAddress({ ...(order.deliveryAddress ?? {}), ...requestedAddress })
    : order.deliveryAddress;
  const deliveryPhone = payload.deliveryPhone ?? payload.delivery_phone ?? payload.phone ?? order.deliveryPhone;
  const updated = await orderRepository.updateDetails(orderId, expectedVersion, {
    deliveryAddress,
    deliveryPhone: deliveryPhone ? validatePhone(deliveryPhone) : null,
  });
  if (!updated) throw new DomainConflictError('El pedido fue actualizado por otra solicitud.');
  return updated;
}

export async function deleteOrder(orderRepository, transactionManager, orderId) {
  const order = await orderRepository.getById(orderId);
  if (!order) throw new NotFoundError('Pedido no encontrado.');
  if (order.status !== ORDER_STATUS.CREADO) {
    throw new DomainConflictError('Solo se pueden eliminar pedidos en estado CREADO.');
  }
  const removed = await transactionManager.withTransaction(() => orderRepository.delete(orderId));
  if (!removed) throw new DomainConflictError('El pedido cambió mientras se intentaba eliminarlo.');
}

export async function getOrderHistory(orderRepository, identityRepository, orderId, actor) {
  await getOrder(orderRepository, identityRepository, orderId, actor);
  return orderRepository.getHistory(orderId);
}
