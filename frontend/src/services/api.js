import axios from 'axios';
import { useTelemetryStore } from '../stores/telemetry';

const DEFAULT_API_URL = 'http://localhost:3000/api';

const normalizeApiBaseUrl = (value) => {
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

const getApiBaseUrl = () => {
  const envUrl = normalizeApiBaseUrl(import.meta.env.VITE_API_URL);

  if (envUrl) {
    return envUrl;
  }

  return DEFAULT_API_URL;
};

const generateCorrelationId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.random() * 16 | 0;
    return (character === 'x' ? random : (random & 0x3 | 0x8)).toString(16);
  });
};

const extractCorrelationId = (headers = {}, data = null, fallback = null) => {
  return (
    headers['x-correlation-id'] ||
    headers['x-request-id'] ||
    data?.correlationId ||
    data?.error?.correlationId ||
    fallback
  );
};

const getTelemetrySafe = () => {
  try {
    return useTelemetryStore();
  } catch {
    return null;
  }
};

const api = axios.create({
  baseURL: getApiBaseUrl(),
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const correlationId = config.headers['X-Correlation-ID'] || generateCorrelationId();
  config.headers['X-Correlation-ID'] = correlationId;
  config.metadata = {
    startTime: performance.now(),
    correlationId,
  };

  return config;
});

api.interceptors.response.use(
  (response) => {
    const startTime = response.config?.metadata?.startTime;
    const latencyMs = typeof startTime === 'number' ? performance.now() - startTime : 0;
    const correlationId = extractCorrelationId(
      response.headers,
      response.data,
      response.config?.metadata?.correlationId
    );

    const telemetry = getTelemetrySafe();
    if (telemetry && !response.config?.skipTelemetry) {
      telemetry.recordRequestSuccess({
        method: response.config?.method,
        endpoint: response.config?.url,
        status: response.status,
        latencyMs,
        correlationId,
      });
    }

    return response;
  },
  (error) => {
    const startTime = error.config?.metadata?.startTime;
    const latencyMs = typeof startTime === 'number' ? performance.now() - startTime : 0;
    const status = error.response?.status;
    const correlationId = extractCorrelationId(
      error.response?.headers,
      error.response?.data,
      error.config?.metadata?.correlationId
    );

    const message =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      (typeof error.response?.data?.error === 'string'
        ? error.response.data.error
        : error.message || 'Ocurrió un error en la solicitud.');

    const telemetry = getTelemetrySafe();
    if (telemetry && !error.config?.skipTelemetry) {
      telemetry.recordRequestError({
        method: error.config?.method,
        endpoint: error.config?.url,
        status,
        latencyMs,
        message,
        correlationId,
      });
    }

    if (error.response && error.response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }

    const enrichedError = new Error(message);
    enrichedError.status = status;
    enrichedError.correlationId = correlationId;
    enrichedError.response = error.response;
    return Promise.reject(enrichedError);
  }
);

api.getCategories = async () => {
  const response = await api.get('/categories');
  if (Array.isArray(response.data?.data)) {
    response.data.data = response.data.data.map((category) => ({
      ...category,
      category_id: category.category_id ?? category.id,
    }));
  }
  return response;
};

api.createCategory = async (data) => {
  return api.post('/categories', data);
};

api.updateCategory = async (id, data) => {
  return api.put(`/categories/${id}`, data);
};

api.deleteCategory = async (id) => {
  return api.delete(`/categories/${id}`);
};

api.getProducts = async (categoryId = '') => {
  const url = categoryId ? `/products?category_id=${encodeURIComponent(categoryId)}` : '/products';
  const response = await api.get(url);
  if (Array.isArray(response.data?.data)) {
    response.data.data = response.data.data.map((product) => ({
      ...product,
      product_id: product.product_id ?? product.id,
      category_id: product.category_id ?? product.categoryId,
    }));
  }
  return response;
};

api.createProduct = async (data) => {
  return api.post('/products', data);
};

api.updateProduct = async (id, data) => {
  return api.put(`/products/${id}`, data);
};

api.deleteProduct = async (id) => {
  return api.delete(`/products/${id}`);
};

api.getAllOrders = async () => {
  return api.get('/orders');
};

api.getDrivers = async () => {
  return api.get('/drivers');
};

api.getClients = async () => {
  return api.get('/clients');
};

api.assignOrder = async (orderId, driverId) => {
  return api.patch(`/orders/${encodeURIComponent(orderId)}/assign`, { driverId });
};

api.getOrderById = async (id) => {
  return api.get(`/orders/${id}`);
};

api.updateOrderStatus = async (id, status) => {
  return api.patch(`/orders/${id}/status`, { status });
};

api.createOrder = async (data) => {
  return api.post('/orders', data);
};

export const apiMethods = api;
export default api;
