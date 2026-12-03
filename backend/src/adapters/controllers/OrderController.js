import { createOrderUseCase } from '../../application/usecases/orders/CreateOrder.js';
import pool from '../../infrastructure/database/db.js';
import Order from '../../domain/entities/Order.js';
import { validateAddress, validatePhone, containsTestString } from '../../utils/validators.js';
import {
  emitOrderCreated,
  emitOrderDeliveryAssigned,
  emitOrderStatusUpdated,
} from '../../infrastructure/websocket/socketServer.js';

const normalizeOrderItems = (items = []) =>
  items.map((item) => ({
    product_id: item.product_id ?? item.productId ?? item.id ?? item.product?.product_id,
    quantity: Number(item.quantity ?? item.cantidad ?? 1),
    unit_price: Number(item.unit_price ?? item.precioSinIva ?? item.price ?? item.product?.price ?? 0),
  }));

const mapOrderRow = (row) => ({
  id: row.order_id ?? row.id,
  order_id: row.order_id ?? row.id,
  customer_id: row.customer_id ?? null,
  customer_name: row.customer_name ?? null,
  address_id: row.address_id ?? null,
  status_id: row.status_id ?? null,
  estado: (row.status_name ?? row.estado ?? 'CREADO').toUpperCase(),
  status_name: (row.status_name ?? row.estado ?? 'CREADO').toUpperCase(),
  subtotal: Number(row.subtotal ?? 0),
  delivery_fee: Number(row.delivery_fee ?? 0),
  total: Number(row.total ?? 0),
  notes: row.notes ?? null,
  createdAt: row.created_at ?? row.createdAt ?? null,
  created_at: row.created_at ?? row.createdAt ?? null,
  updated_at: row.updated_at ?? row.updatedAt ?? null,
  direccionEntrega: row.address_line ?? row.direccionEntrega ?? row.direccion_entrega ?? null,
  ciudadEntrega: row.city ?? null,
  referenciaEntrega: row.reference_point ?? null,
  telefonoContacto: row.phone ?? row.telefonoContacto ?? row.telefono ?? null,
  repartidor_id: row.delivery_user_id ?? null,
  repartidor_nombre: row.delivery_user_name ?? null,
  assigned_at: row.assigned_at ?? null,
  items: typeof row.items === 'string' ? JSON.parse(row.items || '[]') : row.items || [],
});

const attachItemsToOrders = async (orders) => {
  if (!orders.length) return orders;
  const orderIds = orders.map((o) => o.order_id ?? o.id);
  const placeholders = orderIds.map(() => '?').join(',');
  const [detailRows] = await pool.query(
    `SELECT od.order_id, od.product_id, p.name AS product_name, od.quantity, od.unit_price, od.subtotal
     FROM order_details od
     LEFT JOIN products p ON p.product_id = od.product_id
     WHERE od.order_id IN (${placeholders})`,
    orderIds
  );

  const itemsByOrder = new Map();
  for (const row of detailRows) {
    if (!itemsByOrder.has(row.order_id)) {
      itemsByOrder.set(row.order_id, []);
    }
    itemsByOrder.get(row.order_id).push({
      product_id: row.product_id,
      product_name: row.product_name || `Producto #${row.product_id}`,
      quantity: Number(row.quantity),
      unit_price: Number(row.unit_price),
      subtotal: Number(row.subtotal),
    });
  }

  return orders.map((ord) => ({
    ...ord,
    items: itemsByOrder.get(ord.id) || ord.items || [],
  }));
};

const createDomainError = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.isDomain = true;
  return err;
};

export const createOrder = async (req, res, next) => {
  try {
    const user = req.user || {};
    const body = req.body || {};
    const customer_id = user.user_id || body.customer_id || null;
    if (!customer_id) {
      return res.status(400).json({ success: false, error: { message: 'customer_id es requerido' } });
    }

    let address_id = body.address_id ?? null;
    const rawAddress = String(body.direccionEntrega || body.address_line || body.direccion || '').trim();
    const rawPhone = String(body.telefonoContacto || body.phone || '').trim();
    const rawNotes = String(body.notes || body.notas || '').trim();

    if (rawNotes && containsTestString(rawNotes)) {
      throw createDomainError('Las notas del pedido no pueden contener cadenas de prueba.');
    }

    if (!address_id) {
      const addressErr = validateAddress(rawAddress);
      if (addressErr) throw createDomainError(addressErr);

      const phoneErr = validatePhone(rawPhone || user.phone);
      if (phoneErr) throw createDomainError(phoneErr);

      const city = String(body.city || body.deliveryAddress?.city || 'San Miguel').trim();
      const department = String(body.department || 'San Miguel').trim();
      const referencePoint = String(body.reference_point || body.deliveryAddress?.reference_point || '').trim();
      const phoneToSave = rawPhone || user.phone;

      const [addressResult] = await pool.execute(
        `INSERT INTO customer_addresses (user_id, address_line, city, department, postal_code, reference_point, is_default)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [customer_id, rawAddress, city, department, body.postal_code || '', referencePoint, 1]
      );

      address_id = addressResult.insertId;

      if (phoneToSave) {
        await pool.execute('UPDATE users SET phone = ? WHERE user_id = ?', [phoneToSave, customer_id]);
      }
    } else if (rawPhone) {
      const phoneErr = validatePhone(rawPhone);
      if (phoneErr) throw createDomainError(phoneErr);
      await pool.execute('UPDATE users SET phone = ? WHERE user_id = ?', [rawPhone, customer_id]);
    }

    const normalizedItems = normalizeOrderItems(body.items || []);
    const result = await createOrderUseCase({
      customer_id,
      address_id,
      items: normalizedItems,
      notes: rawNotes || null,
    });

    const orderId = result.order_id ?? result.id;

    const [createdRows] = await pool.execute(
      `SELECT o.order_id, o.customer_id, u.full_name AS customer_name, o.address_id,
              o.status_id, os.name AS status_name, o.subtotal, o.delivery_fee, o.total,
              o.notes, o.created_at, o.updated_at, ca.address_line, ca.city, ca.reference_point, u.phone
       FROM orders o
       LEFT JOIN users u ON u.user_id = o.customer_id
       LEFT JOIN customer_addresses ca ON ca.address_id = o.address_id
       LEFT JOIN order_status os ON os.status_id = o.status_id
       WHERE o.order_id = ?`,
      [orderId]
    );

    const mappedOrders = createdRows.length ? await attachItemsToOrders(createdRows.map(mapOrderRow)) : [];
    const createdOrder = mappedOrders[0] || {
      id: orderId,
      order_id: orderId,
      customer_id,
      estado: 'CREADO',
      status_name: 'CREADO',
      subtotal: result.subtotal,
      total: result.total,
      direccionEntrega: rawAddress,
      telefonoContacto: rawPhone,
      items: normalizedItems,
      created_at: new Date().toISOString(),
    };

    emitOrderCreated({
      ...createdOrder,
      event: 'order:created',
      message: `Nuevo pedido #${orderId} registrado por ${createdOrder.customer_name || 'Cliente'}.`,
    });

    return res.status(201).json({
      success: true,
      data: {
        id: orderId,
        order_id: orderId,
        subtotal: result.subtotal,
        total: result.total,
        order: createdOrder,
      },
    });
  } catch (err) {
    return next(err);
  }
};

export const getMyOrders = async (req, res, next) => {
  try {
    const customer_id = req.user?.user_id;
    if (!customer_id) {
      return res.status(401).json({ success: false, error: { message: 'Usuario no autenticado' } });
    }

    const [rows] = await pool.execute(
      `SELECT o.order_id, o.customer_id, u.full_name AS customer_name, o.address_id,
              o.status_id, os.name AS status_name, o.subtotal, o.delivery_fee, o.total,
              o.notes, o.created_at, o.updated_at,
              ca.address_line, ca.city, ca.reference_point, u.phone,
              da.delivery_user_id, du.full_name AS delivery_user_name, da.assigned_at
       FROM orders o
       LEFT JOIN order_status os ON os.status_id = o.status_id
       LEFT JOIN customer_addresses ca ON ca.address_id = o.address_id
       LEFT JOIN users u ON u.user_id = o.customer_id
       LEFT JOIN delivery_assignments da ON da.order_id = o.order_id
       LEFT JOIN users du ON du.user_id = da.delivery_user_id
       WHERE o.customer_id = ?
       ORDER BY o.created_at DESC`,
      [customer_id]
    );

    const mapped = await attachItemsToOrders(rows.map(mapOrderRow));
    return res.status(200).json({ success: true, data: mapped });
  } catch (err) {
    return next(err);
  }
};

export const getAllOrders = async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT o.order_id, o.customer_id, u.full_name AS customer_name, o.address_id,
              o.status_id, os.name AS status_name, o.subtotal, o.delivery_fee, o.total,
              o.notes, o.created_at, o.updated_at,
              ca.address_line, ca.city, ca.reference_point, u.phone,
              da.delivery_user_id, du.full_name AS delivery_user_name, da.assigned_at
       FROM orders o
       LEFT JOIN users u ON u.user_id = o.customer_id
       LEFT JOIN customer_addresses ca ON ca.address_id = o.address_id
       LEFT JOIN order_status os ON os.status_id = o.status_id
       LEFT JOIN delivery_assignments da ON da.order_id = o.order_id
       LEFT JOIN users du ON du.user_id = da.delivery_user_id
       ORDER BY o.created_at DESC`
    );

    const mapped = await attachItemsToOrders(rows.map(mapOrderRow));
    return res.status(200).json({ success: true, data: mapped });
  } catch (err) {
    return next(err);
  }
};

export const getOrderById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.execute(
      `SELECT o.order_id, o.customer_id, u.full_name AS customer_name, o.address_id,
              o.status_id, os.name AS status_name, o.subtotal, o.delivery_fee, o.total,
              o.notes, o.created_at, o.updated_at,
              ca.address_line, ca.city, ca.reference_point, u.phone,
              da.delivery_user_id, du.full_name AS delivery_user_name, da.assigned_at
       FROM orders o
       LEFT JOIN users u ON u.user_id = o.customer_id
       LEFT JOIN customer_addresses ca ON ca.address_id = o.address_id
       LEFT JOIN order_status os ON os.status_id = o.status_id
       LEFT JOIN delivery_assignments da ON da.order_id = o.order_id
       LEFT JOIN users du ON du.user_id = da.delivery_user_id
       WHERE o.order_id = ?`,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ success: false, error: { message: 'Pedido no encontrado' } });
    }

    const mapped = await attachItemsToOrders(rows.map(mapOrderRow));
    return res.status(200).json({ success: true, data: mapped[0] });
  } catch (err) {
    return next(err);
  }
};

export const acceptOrderDelivery = async (req, res, next) => {
  try {
    const { id } = req.params;
    const deliveryUserId = req.user?.user_id;
    const deliveryUserName = req.user?.full_name || req.user?.email || 'Repartidor';

    const [orderRows] = await pool.execute(
      `SELECT o.order_id, o.customer_id, UPPER(os.name) AS status_name
       FROM orders o
       LEFT JOIN order_status os ON os.status_id = o.status_id
       WHERE o.order_id = ?`,
      [id]
    );

    if (!orderRows.length) {
      return res.status(404).json({ success: false, error: { message: 'Pedido no encontrado' } });
    }

    await pool.execute(
      `INSERT INTO delivery_assignments (order_id, delivery_user_id, accepted_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON DUPLICATE KEY UPDATE
         delivery_user_id = VALUES(delivery_user_id),
         accepted_at = CURRENT_TIMESTAMP`,
      [id, deliveryUserId]
    );

    const payload = {
      id: Number(id),
      order_id: Number(id),
      customer_id: orderRows[0].customer_id,
      status: orderRows[0].status_name,
      estado: orderRows[0].status_name,
      repartidor_id: deliveryUserId,
      repartidor_nombre: deliveryUserName,
      updated_by: deliveryUserName,
      updated_by_role: 'repartidor',
      assigned_at: new Date().toISOString(),
      message: `El repartidor ${deliveryUserName} aceptó tu pedido #${id}.`,
    };

    emitOrderDeliveryAssigned(payload);

    return res.status(200).json({ success: true, data: payload });
  } catch (err) {
    return next(err);
  }
};

export const updateOrderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;

    const rawStatus = req.body.status ?? req.body.estado;
    if (!rawStatus) {
      const err = new Error('No se envió el nuevo estado');
      err.statusCode = 400;
      throw err;
    }
    const requestedStatus = rawStatus.trim().toUpperCase();

    const [orderRows] = await pool.execute(
      `SELECT o.order_id, o.customer_id, UPPER(os.name) AS status_name
       FROM orders o
       JOIN order_status os ON o.status_id = os.status_id
       WHERE o.order_id = ?`,
      [id]
    );

    if (!orderRows.length) {
      const err = new Error('Pedido no encontrado');
      err.statusCode = 404;
      throw err;
    }

    const currentStatus = orderRows[0].status_name;
    const customerId = orderRows[0].customer_id;

    const orderEntity = new Order({ status: currentStatus });
    orderEntity.transitionTo(requestedStatus);

    const [statusRows] = await pool.execute(
      'SELECT status_id FROM order_status WHERE UPPER(name) = ?',
      [requestedStatus]
    );

    if (!statusRows.length) {
      const err = new Error(`Estado '${requestedStatus}' no existe en la tabla order_status`);
      err.statusCode = 400;
      throw err;
    }

    await pool.execute(
      'UPDATE orders SET status_id = ?, updated_at = CURRENT_TIMESTAMP WHERE order_id = ?',
      [statusRows[0].status_id, id]
    );

    const actorRole =
      Number(req.user?.role_id) === 2
        ? 'admin'
        : Number(req.user?.role_id) === 3
          ? 'repartidor'
          : req.user?.role_name || 'sistema';

    const actorLabel = actorRole === 'repartidor' ? 'Repartidor' : actorRole === 'admin' ? 'Administrador' : 'Sistema';
    const actorName = req.user?.full_name || req.user?.email || actorLabel;
    const updatedAt = new Date().toISOString();

    emitOrderStatusUpdated({
      id: Number(id),
      order_id: Number(id),
      customer_id: customerId,
      previous_status: currentStatus,
      status: requestedStatus,
      estado: requestedStatus,
      status_name: requestedStatus,
      updated_by: actorName,
      updated_by_role: actorRole,
      updated_at: updatedAt,
      message: `${actorLabel} (${actorName}) actualizó el pedido #${id} de ${currentStatus} a ${requestedStatus}.`,
    });

    return res.status(200).json({
      success: true,
      message: `Estado actualizado a ${requestedStatus}`,
      data: {
        id: Number(id),
        order_id: Number(id),
        estado: requestedStatus,
        status_name: requestedStatus,
        updated_at: updatedAt,
      },
    });
  } catch (err) {
    if (err.message.includes('Transición inválida') || err.message.includes('Estado')) {
      err.isDomain = true;
      err.statusCode = 400;
    }
    return next(err);
  }
};