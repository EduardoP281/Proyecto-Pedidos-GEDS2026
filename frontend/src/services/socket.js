import { io } from 'socket.io-client';

const DEFAULT_API_URL = 'https://backend-development-8ce5.up.railway.app/api';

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

export const getWebSocketUrl = () => {
  const wsEnv = normalizeBaseUrl(import.meta.env.VITE_WS_URL);
  if (wsEnv) return wsEnv;

  const apiEnv = normalizeBaseUrl(import.meta.env.VITE_API_URL) || DEFAULT_API_URL;
  return apiEnv.replace(/\/api$/i, '');
};

let socket = null;

export const connectSocket = (token) => {
  if (!token) return null;

  if (socket) {
    if (socket.auth?.token === token && socket.connected) {
      return socket;
    }
    socket.disconnect();
    socket = null;
  }

  socket = io(getWebSocketUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
    timeout: 8000,
  });

  return socket;
};

export const getSocket = () => socket;

export const subscribeToOrder = (orderId) => {
  if (socket && socket.connected && orderId) {
    socket.emit('order:subscribe', orderId);
  }
};

export const unsubscribeFromOrder = (orderId) => {
  if (socket && socket.connected && orderId) {
    socket.emit('order:unsubscribe', orderId);
  }
};

export const disconnectSocket = () => {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
  }
};
