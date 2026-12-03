import api from './api';

export const ordersService = {
  createOrder(orderData) {
    return api.post('/orders', orderData);
  },

  async getMyOrders() {
    const response = await api.get('/orders/my');
    const orders = response.data?.data;
    if (Array.isArray(orders)) {
      response.data.data = orders.map((order) => ({
        ...order,
        order_id: order.order_id ?? order.id,
        estado: order.estado ?? order.status,
        status_name: order.status_name ?? order.status,
        updated_at: order.updated_at ?? order.updatedAt,
        created_at: order.created_at ?? order.createdAt,
      }));
    }
    return response;
  },

  getOrderById(id) {
    return api.get(`/orders/${id}`);
  },

  getAllOrders(filters = {}) {
    return api.get('/orders', { params: filters });
  },

  updateOrderStatus(id, nuevoEstado) {
    return api.patch(`/orders/${id}/status`, { status: nuevoEstado });
  },
};