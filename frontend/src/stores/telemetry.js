import { defineStore } from 'pinia';

const MAX_EVENTS = 100;

export const useTelemetryStore = defineStore('telemetry', {
  state: () => ({
    connectionStatus: 'online',
    lastLatencyMs: null,
    avgLatencyMs: null,
    totalRequests: 0,
    successCount: 0,
    errorCount: 0,
    lastHealthCheckAt: null,
    events: [],
    drawerOpen: false,
  }),

  getters: {
    successRate: (state) => {
      if (state.totalRequests === 0) return 100;
      return Math.round((state.successCount / state.totalRequests) * 100);
    },
    recentErrorsCount: (state) =>
      state.events.filter((e) => e.severity === 'error').length,
    recentWarningsCount: (state) =>
      state.events.filter((e) => e.severity === 'warn').length,
  },

  actions: {
    _pushEvent(event) {
      this.events.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        ...event,
      });
      if (this.events.length > MAX_EVENTS) {
        this.events.length = MAX_EVENTS;
      }
    },

    _updateLatency(latencyMs) {
      if (typeof latencyMs !== 'number' || Number.isNaN(latencyMs)) return;
      const rounded = Math.round(latencyMs);
      this.lastLatencyMs = rounded;
      if (this.avgLatencyMs === null) {
        this.avgLatencyMs = rounded;
      } else {
        this.avgLatencyMs = Math.round(this.avgLatencyMs * 0.75 + rounded * 0.25);
      }
    },

    recordRequestSuccess({ method, endpoint, status, latencyMs, correlationId }) {
      this.totalRequests += 1;
      this.successCount += 1;
      this._updateLatency(latencyMs);

      if (latencyMs > 1800) {
        this.connectionStatus = 'degraded';
        this._pushEvent({
          severity: 'warn',
          type: 'HIGH_LATENCY',
          method: method?.toUpperCase() || 'GET',
          endpoint,
          status,
          latencyMs: Math.round(latencyMs),
          message: `Respuesta lenta detectada (${Math.round(latencyMs)} ms)`,
          correlationId,
        });
      } else if (this.connectionStatus !== 'online') {
        this.connectionStatus = 'online';
      }

      const upperMethod = method?.toUpperCase();
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(upperMethod)) {
        this._pushEvent({
          severity: 'info',
          type: 'API_MUTATION',
          method: upperMethod,
          endpoint,
          status,
          latencyMs: Math.round(latencyMs),
          message: `${upperMethod} ${endpoint} completado (${status})`,
          correlationId,
        });
      }
    },

    recordRequestError({ method, endpoint, status, latencyMs, message, correlationId }) {
      this.totalRequests += 1;
      this.errorCount += 1;
      this._updateLatency(latencyMs);

      const isNetworkError = !status;
      if (isNetworkError || status >= 500) {
        this.connectionStatus = isNetworkError ? 'offline' : 'degraded';
      }

      const severity = status === 401 || status === 403 || status >= 500 || isNetworkError ? 'error' : 'warn';

      this._pushEvent({
        severity,
        type: isNetworkError ? 'NETWORK_ERROR' : `HTTP_${status}`,
        method: method?.toUpperCase() || 'GET',
        endpoint,
        status: status || 0,
        latencyMs: latencyMs ? Math.round(latencyMs) : null,
        message: message || 'Error en petición HTTP',
        correlationId,
      });
    },

    setHealthStatus({ ok, latencyMs, correlationId }) {
      this.lastHealthCheckAt = new Date().toISOString();
      if (ok) {
        this._updateLatency(latencyMs);
        this.connectionStatus = latencyMs > 1800 ? 'degraded' : 'online';
      } else {
        this.connectionStatus = 'offline';
        this._pushEvent({
          severity: 'error',
          type: 'HEALTH_CHECK_FAILED',
          method: 'GET',
          endpoint: '/products',
          status: 0,
          latencyMs: latencyMs ? Math.round(latencyMs) : null,
          message: 'Health-check fallido: sin respuesta del servidor',
          correlationId,
        });
      }
    },

    recordEvent({ severity = 'info', type = 'SYSTEM', message, endpoint = '-', method = '-', status = null, correlationId = null }) {
      this._pushEvent({
        severity,
        type,
        method,
        endpoint,
        status,
        latencyMs: null,
        message,
        correlationId,
      });
    },

    clearEvents() {
      this.events = [];
    },

    openDrawer() {
      this.drawerOpen = true;
    },

    closeDrawer() {
      this.drawerOpen = false;
    },
  },
});
