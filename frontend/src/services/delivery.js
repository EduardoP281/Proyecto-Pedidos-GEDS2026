import api from './api';

export const ALLOWED_TRANSITIONS = {
  CREADO: ['PAGADO', 'CANCELADO'],
  PAGADO: ['EN_PREPARACION', 'CANCELADO'],
  EN_PREPARACION: ['EN_CAMINO', 'CANCELADO'],
  EN_CAMINO: ['ENTREGADO', 'CANCELADO'],
  ENTREGADO: [],
  CANCELADO: [],
};

export const DRIVER_TRANSITIONS = {
  CREADO: [],
  PAGADO: [],
  EN_PREPARACION: ['EN_CAMINO'],
  EN_CAMINO: ['ENTREGADO'],
  ENTREGADO: [],
  CANCELADO: [],
};

export const deliveryService = {
  async getOrders(currentUserId = null) {
    const res = await api.getAllOrders();
    const list = res.data?.data || res.data || [];

    return list.map((order) => {
      const assignedId =
        order.driverId ?? order.driver_id ?? order.repartidor_id ?? order.delivery_user_id ?? null;
      const address = order.deliveryAddress ?? order.delivery_address;

      const resolvedAddress =
        order.direccionEntrega ||
        order.address_line ||
        order.direccion ||
        (typeof address === 'string'
          ? address
          : address
            ? [
                address.street,
                address.exteriorNumber,
                address.interiorNumber,
                address.neighborhood,
                address.city,
                address.state,
              ]
                .filter(Boolean)
                .join(', ')
            : '');

      return {
        ...order,
        id: String(order.id ?? order.order_id),
        estado: (order.estado || order.status || order.status_name || 'CREADO').toUpperCase(),
        acceptedByMe: Boolean(
          assignedId && currentUserId && Number(assignedId) === Number(currentUserId)
        ),
        customer_id: order.customer_id ?? order.clientId,
        customer_name: order.customer_name ?? order.customerName,
        direccionEntrega: resolvedAddress,
        telefonoContacto:
          order.telefonoContacto ?? order.phone ?? order.deliveryPhone ?? order.delivery_phone,
        acceptedAt: order.assignedAt ?? order.assigned_at ?? null,
      };
    });
  },

  async getOrderDetails(orderId) {
    const res = await api.getOrderById(orderId);
    const order = res.data?.data || res.data;
    return {
      ...order,
      items: (order?.items || []).map((item) => ({
        ...item,
        product_id: item.product_id ?? item.productId,
        product_name: item.product_name ?? item.name,
        subtotal: item.subtotal ?? item.lineTotal,
        unit_price: item.unit_price ?? item.unitPrice,
      })),
    };
  },

  async acceptOrder(order) {
    const orderId = order.id ?? order.order_id;
    const res = await api.post(`/orders/${orderId}/accept`);
    return {
      accepted: true,
      orderId,
      data: res.data?.data || res.data,
    };
  },

  async updateStatus(orderId, nextStatus) {
    const res = await api.updateOrderStatus(orderId, nextStatus);
    return res.data;
  },
};