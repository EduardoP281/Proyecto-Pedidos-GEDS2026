import api from './api';

const ACCEPTED_STORAGE_KEY = 'delivery_accepted_orders';

export const ALLOWED_TRANSITIONS = {
  CREADO: ['PAGADO', 'CANCELADO'],
  PAGADO: ['EN_PREPARACION', 'CANCELADO'],
  EN_PREPARACION: ['EN_CAMINO', 'CANCELADO'],
  EN_CAMINO: ['ENTREGADO', 'CANCELADO'],
  ENTREGADO: [],
  CANCELADO: [],
};

const readLocalAssignments = () => {
  try {
    const raw = localStorage.getItem(ACCEPTED_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const writeLocalAssignments = (map) => {
  localStorage.setItem(ACCEPTED_STORAGE_KEY, JSON.stringify(map));
};

export const deliveryService = {
  async getOrders() {
    const res = await api.getAllOrders();
    const list = res.data?.data || res.data || [];
    const assignments = readLocalAssignments();

    return list.map((order) => ({
      ...order,
      id: order.id ?? order.order_id,
      estado: (order.estado || order.status_name || 'CREADO').toUpperCase(),
      acceptedByMe: Boolean(assignments[order.id ?? order.order_id]),
      acceptedAt: assignments[order.id ?? order.order_id]?.acceptedAt || null,
    }));
  },

  async getOrderDetails(orderId) {
    const res = await api.getOrderById(orderId);
    return res.data?.data || res.data;
  },

  async acceptOrder(order, repartidorUser) {
    const orderId = order.id ?? order.order_id;
    const assignments = readLocalAssignments();
    assignments[orderId] = {
      delivery_user_id: repartidorUser?.user_id || 'local-repartidor',
      delivery_name: repartidorUser?.full_name || 'Repartidor',
      acceptedAt: new Date().toISOString(),
    };
    writeLocalAssignments(assignments);

    return {
      accepted: true,
      orderId,
      fallbackUsed: true,
    };
  },

  async updateStatus(orderId, nextStatus) {
    const res = await api.updateOrderStatus(orderId, nextStatus);
    return res.data;
  },
};
