import api from './api';

const FALLBACK_REPARTIDORES = [
  {
    user_id: 9001,
    full_name: 'Carlos Méndez (Demo)',
    email: 'carlos.moto@minierp.local',
    phone: '7120-4410',
    role_id: 3,
    role_name: 'repartidor',
    is_active: true,
    ordersCount: 0,
    isFallback: true,
  },
  {
    user_id: 9002,
    full_name: 'Luis Hernández (Demo)',
    email: 'luis.moto@minierp.local',
    phone: '7845-9921',
    role_id: 3,
    role_name: 'repartidor',
    is_active: true,
    ordersCount: 0,
    isFallback: true,
  },
];

export const usersService = {
  async getUsersSummary(orders = []) {
    try {
      const res = await api.get('/users', { skipTelemetry: false });
      const data = res.data?.data || res.data || [];
      return {
        users: data,
        usingFallback: false,
      };
    } catch {
      const customersMap = new Map();

      for (const ord of orders) {
        const cid = ord.customer_id;
        if (!cid) continue;
        if (!customersMap.has(cid)) {
          customersMap.set(cid, {
            user_id: cid,
            full_name: ord.customer_name || `Cliente #${cid}`,
            email: ord.customer_email || 'No expuesto en /orders',
            phone: ord.telefonoContacto || 'N/A',
            role_id: 1,
            role_name: 'cliente',
            is_active: true,
            ordersCount: 0,
            totalSpent: 0,
            isFallback: false,
          });
        }
        const entry = customersMap.get(cid);
        entry.ordersCount += 1;
        entry.totalSpent += Number(ord.total || 0);
      }

      const clients = Array.from(customersMap.values());

      return {
        users: [...clients, ...FALLBACK_REPARTIDORES],
        usingFallback: true,
      };
    }
  },
};
