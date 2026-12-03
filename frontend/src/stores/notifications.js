import { defineStore } from 'pinia';
import { connectSocket, disconnectSocket } from '../services/socket';
import { useTelemetryStore } from './telemetry';

const MAX_NOTIFICATIONS = 50;

const STATUS_LABELS = {
  CREADO: 'Pedido recibido',
  PAGADO: 'Pago confirmado',
  EN_PREPARACION: 'En preparación',
  EN_CAMINO: 'En camino hacia tu dirección',
  ENTREGADO: 'Pedido entregado',
  CANCELADO: 'Pedido cancelado',
};

const getActorLabel = (role) => {
  if (role === 'repartidor') return 'Repartidor';
  if (role === 'admin' || role === 'administrador') return 'Administrador';
  return 'Sistema';
};

export const useNotificationsStore = defineStore('notifications', {
  state: () => ({
    wsStatus: 'disconnected', // 'disconnected' | 'connecting' | 'connected' | 'reconnecting'
    connectedAt: null,
    notifications: [],
    toasts: [],
    lastOrderEvent: null,
    activeUserId: null,
  }),

  getters: {
    unreadCount: (state) => state.notifications.filter((n) => !n.read).length,
    isWsConnected: (state) => state.wsStatus === 'connected',
  },

  actions: {
    _pushNotification(entry) {
      const item = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        read: false,
        ...entry,
      };

      this.notifications.unshift(item);
      if (this.notifications.length > MAX_NOTIFICATIONS) {
        this.notifications.length = MAX_NOTIFICATIONS;
      }

      const toast = { ...item };
      this.toasts.unshift(toast);
      if (this.toasts.length > 4) {
        this.toasts.length = 4;
      }

      setTimeout(() => {
        this.dismissToast(toast.id);
      }, 6500);
    },

    initRealtime(token, user) {
      if (!token) {
        this.disconnect();
        return;
      }

      this.activeUserId = user?.user_id || null;
      this.wsStatus = 'connecting';
      const socket = connectSocket(token);
      if (!socket) return;

      socket.off('connect');
      socket.off('disconnect');
      socket.off('connect_error');
      socket.off('connection:ready');
      socket.off('order:created');
      socket.off('order:status_updated');
      socket.off('order:delivery_assigned');

      const telemetry = (() => {
        try {
          return useTelemetryStore();
        } catch {
          return null;
        }
      })();

      socket.on('connect', () => {
        this.wsStatus = 'connected';
        this.connectedAt = new Date().toISOString();
        telemetry?.recordEvent({
          severity: 'info',
          type: 'WS_CONNECTED',
          endpoint: 'WebSocket',
          method: 'WS',
          message: 'Canal en tiempo real conectado',
        });
      });

      socket.on('connection:ready', (info) => {
        this.wsStatus = 'connected';
        this.connectedAt = info?.connectedAt || new Date().toISOString();
      });

      socket.on('disconnect', () => {
        this.wsStatus = 'reconnecting';
      });

      socket.on('connect_error', () => {
        this.wsStatus = 'reconnecting';
      });

      socket.on('order:created', (payload) => {
        if (!payload) return;
        const orderId = payload.order_id ?? payload.id;
        this.lastOrderEvent = {
          type: 'order:created',
          orderId,
          status: payload.estado || 'CREADO',
          payload,
          receivedAt: Date.now(),
        };

        const roleId = Number(user?.role_id);
        if (roleId === 2 || roleId === 3) {
          this._pushNotification({
            orderId,
            type: 'ORDER_CREATED',
            title: `Nuevo pedido #${orderId}`,
            message: payload.message || `Se registró el pedido #${orderId} por $${Number(payload.total || 0).toFixed(2)}.`,
            status: 'CREADO',
            actorRole: 'cliente',
          });
        }
      });

      socket.on('order:status_updated', (payload) => {
        if (!payload) return;
        const orderId = payload.order_id ?? payload.id;
        const nextStatus = (payload.estado || payload.status || payload.status_name || '').toUpperCase();
        const actorRole = payload.updated_by_role || 'sistema';
        const actorLabel = getActorLabel(actorRole);
        const actorName = payload.updated_by || actorLabel;

        this.lastOrderEvent = {
          type: 'order:status_updated',
          orderId,
          status: nextStatus,
          previousStatus: payload.previous_status || null,
          updatedAt: payload.updated_at || new Date().toISOString(),
          actorName,
          actorRole,
          payload,
          receivedAt: Date.now(),
        };

        const friendlyStatus = STATUS_LABELS[nextStatus] || nextStatus;
        this._pushNotification({
          orderId,
          type: 'STATUS_UPDATED',
          title: `Pedido #${orderId}: ${friendlyStatus}`,
          message:
            payload.message ||
            `${actorLabel} (${actorName}) cambió el estado a ${nextStatus}.`,
          status: nextStatus,
          previousStatus: payload.previous_status || null,
          actorName,
          actorRole,
        });

        telemetry?.recordEvent({
          severity: 'info',
          type: 'WS_ORDER_STATUS',
          endpoint: `/orders/${orderId}`,
          method: 'WS',
          message: `Pedido #${orderId} → ${nextStatus} (${actorLabel})`,
        });
      });

      socket.on('order:delivery_assigned', (payload) => {
        if (!payload) return;
        const orderId = payload.order_id ?? payload.id;
        const repName = payload.repartidor_nombre || payload.updated_by || 'Repartidor';

        this.lastOrderEvent = {
          type: 'order:delivery_assigned',
          orderId,
          repartidorId: payload.repartidor_id,
          repartidorNombre: repName,
          assignedAt: payload.assigned_at || new Date().toISOString(),
          payload,
          receivedAt: Date.now(),
        };

        this._pushNotification({
          orderId,
          type: 'DELIVERY_ASSIGNED',
          title: `Repartidor asignado al pedido #${orderId}`,
          message: payload.message || `${repName} aceptó tu pedido y gestionará la entrega.`,
          status: (payload.estado || payload.status || 'EN_PREPARACION').toUpperCase(),
          actorName: repName,
          actorRole: 'repartidor',
        });
      });
    },

    markRead(id) {
      const target = this.notifications.find((n) => n.id === id);
      if (target) target.read = true;
    },

    markAllRead() {
      this.notifications.forEach((n) => {
        n.read = true;
      });
    },

    dismissToast(id) {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },

    clearAll() {
      this.notifications = [];
      this.toasts = [];
    },

    disconnect() {
      disconnectSocket();
      this.wsStatus = 'disconnected';
      this.connectedAt = null;
      this.notifications = [];
      this.toasts = [];
      this.lastOrderEvent = null;
      this.activeUserId = null;
    },
  },
});
