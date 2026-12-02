import api from './api';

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
      const usersMap = new Map();

      for (const ord of orders) {
        const cid = ord.customer_id;
        if (cid) {
          const key = `1-${cid}`;
          if (!usersMap.has(key)) {
            usersMap.set(key, {
              user_id: cid,
              full_name: ord.customer_name || `Cliente #${cid}`,
              email: ord.customer_email || 'No disponible',
              phone: ord.telefonoContacto || 'No registrado',
              role_id: 1,
              role_name: 'cliente',
              is_active: true,
              ordersCount: 0,
              totalSpent: 0,
            });
          }
          const entry = usersMap.get(key);
          entry.ordersCount += 1;
          entry.totalSpent += Number(ord.total || 0);
        }

        if (ord.repartidor_id) {
          const repKey = `3-${ord.repartidor_id}`;
          if (!usersMap.has(repKey)) {
            usersMap.set(repKey, {
              user_id: ord.repartidor_id,
              full_name: ord.repartidor_nombre || `Repartidor #${ord.repartidor_id}`,
              email: 'No disponible',
              phone: 'No disponible',
              role_id: 3,
              role_name: 'repartidor',
              is_active: true,
              ordersCount: 0,
              totalSpent: 0,
            });
          }
          usersMap.get(repKey).ordersCount += 1;
        }
      }

      return {
        users: Array.from(usersMap.values()),
        usingFallback: true,
      };
    }
  },
};
