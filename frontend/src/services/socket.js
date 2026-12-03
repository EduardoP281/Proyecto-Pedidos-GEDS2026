const DEFAULT_API_URL = 'http://localhost:3000/api';
const MAX_RECONNECT_DELAY_MS = 30_000;

const normalizeBaseUrl = (value) => {
  if (!value) return '';
  let normalized = value.trim();
  if (normalized.startsWith('[') && normalized.includes('](')) {
    normalized = normalized.slice(1, normalized.indexOf(']('));
  } else if (normalized.startsWith('[') && normalized.endsWith(']')) {
    normalized = normalized.slice(1, -1);
  }
  if (normalized.startsWith('(') && normalized.endsWith(')')) {
    normalized = normalized.slice(1, -1);
  }
  return normalized.replace(/\/+$/, '');
};

const createCorrelationId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.random() * 16 | 0;
    return (character === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
  });
};

export const getWebSocketUrl = () => {
  const configuredSocketUrl = normalizeBaseUrl(import.meta.env.VITE_WS_URL);
  if (configuredSocketUrl) return configuredSocketUrl;

  const apiUrl = normalizeBaseUrl(import.meta.env.VITE_API_URL) || DEFAULT_API_URL;
  return apiUrl.replace(/\/api$/i, '');
};

class OrderSocket {
  constructor(token) {
    this.auth = { token };
    this.listeners = new Map();
    this.connection = null;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.manuallyClosed = false;
    this.connected = false;
    this.correlationId = createCorrelationId();
    this.connect();
  }

  on(eventName, listener) {
    const listeners = this.listeners.get(eventName) ?? new Set();
    listeners.add(listener);
    this.listeners.set(eventName, listeners);
    return this;
  }

  off(eventName, listener) {
    if (!listener) {
      this.listeners.delete(eventName);
      return this;
    }
    this.listeners.get(eventName)?.delete(listener);
    return this;
  }

  emit(eventName) {
    if (eventName === 'order:subscribe' || eventName === 'order:unsubscribe') {
      return this;
    }
    return this;
  }

  dispatch(eventName, payload) {
    for (const listener of this.listeners.get(eventName) ?? []) {
      listener(payload);
    }
  }

  connect() {
    if (this.manuallyClosed) return;

    const endpoint = new URL('/ws', getWebSocketUrl());
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    endpoint.searchParams.set('token', this.auth.token);
    endpoint.searchParams.set('correlationId', this.correlationId);

    this.connection = new WebSocket(endpoint);

    this.connection.addEventListener('open', () => {
      this.connected = true;
      this.reconnectAttempts = 0;
      this.dispatch('connect');
    });

    this.connection.addEventListener('message', (message) => {
      let envelope;
      try {
        envelope = JSON.parse(message.data);
      } catch (error) {
        this.dispatch('connect_error', error);
        return;
      }

      if (envelope.event === 'connection.ready') {
        this.dispatch('connection:ready', {
          ...envelope.data,
          correlationId: envelope.correlationId,
          connectedAt: new Date().toISOString(),
        });
        return;
      }

      if (envelope.event === 'order:status_updated') {
        const order = envelope.data ?? {};
        this.dispatch('order:status_updated', {
          ...order,
          order_id: order.order_id ?? order.id,
          estado: order.estado ?? order.status,
          updated_at: order.updated_at ?? order.updatedAt,
          previous_status: order.previous_status ?? order.previousStatus,
          updated_by: order.updated_by ?? order.updatedBy,
          updated_by_role: order.updated_by_role ?? order.updatedByRole,
          correlationId: envelope.correlationId,
        });
      }
    });

    this.connection.addEventListener('error', (event) => {
      this.dispatch('connect_error', event);
    });

    this.connection.addEventListener('close', () => {
      const wasConnected = this.connected;
      this.connected = false;
      if (wasConnected) this.dispatch('disconnect');
      if (this.manuallyClosed) return;

      this.dispatch('connect_error');
      const baseDelay = Math.min(1000 * (2 ** this.reconnectAttempts), MAX_RECONNECT_DELAY_MS);
      const delay = Math.round(baseDelay * (0.8 + Math.random() * 0.4));
      this.reconnectAttempts += 1;
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    });

    return this;
  }

  removeAllListeners() {
    this.listeners.clear();
    return this;
  }

  disconnect() {
    this.manuallyClosed = true;
    this.connected = false;
    clearTimeout(this.reconnectTimer);
    this.connection?.close(1000, 'Sesión cerrada');
    this.connection = null;
  }
}

let socket = null;

export const connectSocket = (token) => {
  if (!token) return null;

  if (socket?.auth.token === token && !socket.manuallyClosed) {
    return socket;
  }
  socket?.disconnect();
  socket = new OrderSocket(token);
  return socket;
};

export const getSocket = () => socket;

export const subscribeToOrder = () => {};

export const unsubscribeFromOrder = () => {};

export const disconnectSocket = () => {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
};
