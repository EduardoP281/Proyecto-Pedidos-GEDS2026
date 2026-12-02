import api from './api';

export const ALLOWED_TRANSITIONS = {
  CREADO: ['PAGADO', 'CANCELADO'],
  PAGADO: ['EN_PREPARACION', 'CANCELADO'],
  EN_PREPARACION: ['EN_CAMINO', 'CANCELADO'],
  EN_CAMINO: ['ENTREGADO', 'CANCELADO'],
  ENTREGADO: [],
  CANCELADO: [],
};

export const deliveryService = {
  async getOrders(currentUserId = null) {
    const res = await api.getAllOrders();
    const list = res.data?.data || res.data || [];

    return list.map((order) => {
      const assignedId = order.repartidor_id ?? order.delivery_user_id ?? null;
      return {
        ...order,
        id: order.id ?? order.order_id,
        estado: (order.estado || order.status_name || 'CREADO').toUpperCase(),
        acceptedByMe: Boolean(
          assignedId && currentUserId && Number(assignedId) === Number(currentUserId)
        ),
        acceptedAt: order.assigned_at || null,
      };
    });
  },

  async getOrderDetails(orderId) {
    const res = await api.getOrderById(orderId);
    return res.data?.data || res.data;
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
