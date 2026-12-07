<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useTelemetryStore } from '../stores/telemetry';
import { useNotificationsStore } from '../stores/notifications';
import { deliveryService } from '../services/delivery';

const authStore = useAuthStore();
const telemetry = useTelemetryStore();
const notifications = useNotificationsStore();

const orders = ref([]);
const orderDetailsMap = ref({});
const expandedOrderId = ref(null);
const loadingDetailsId = ref(null);

const loading = ref(false);
const refreshing = ref(false);
const actionError = ref('');
const actionSuccess = ref('');

const activeTab = ref('available');
const pollingIntervalSec = ref(10);
const lastSyncAt = ref(null);
let pollTimer = null;

// El repartidor solo gestiona pedidos ya preparados por cocina/admin o en curso de entrega
const readyStatuses = ['EN_PREPARACION', 'EN_CAMINO'];
const completedStatuses = ['ENTREGADO', 'CANCELADO'];

const availableOrders = computed(() =>
  orders.value.filter((o) => o.estado === 'EN_PREPARACION' && !o.acceptedByMe)
);

const myActiveOrders = computed(() =>
  orders.value.filter((o) => readyStatuses.includes(o.estado) && o.acceptedByMe)
);

const completedOrders = computed(() =>
  orders.value.filter((o) => completedStatuses.includes(o.estado))
);

const displayedOrders = computed(() => {
  if (activeTab.value === 'available') return availableOrders.value;
  if (activeTab.value === 'mine') return myActiveOrders.value;
  return completedOrders.value;
});

const fetchOrders = async (silent = false) => {
  if (!silent) loading.value = true;
  else refreshing.value = true;
  actionError.value = '';

  try {
    const fetched = await deliveryService.getOrders(authStore.user?.user_id);
    orders.value = fetched;
    // Precargar ítems si ya vienen incluidos desde el backend
    for (const ord of fetched) {
      if (Array.isArray(ord.items) && ord.items.length > 0) {
        orderDetailsMap.value[ord.id] = ord.items;
      }
    }
    lastSyncAt.value = new Date().toLocaleTimeString();
  } catch (err) {
    actionError.value = err.message || 'No se pudieron sincronizar los pedidos.';
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
};

const setupPolling = () => {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (pollingIntervalSec.value > 0) {
    pollTimer = setInterval(() => {
      fetchOrders(true);
    }, pollingIntervalSec.value * 1000);
  }
};

const handlePollingChange = () => {
  setupPolling();
};

const toggleOrderItems = async (orderId) => {
  if (expandedOrderId.value === orderId) {
    expandedOrderId.value = null;
    return;
  }
  expandedOrderId.value = orderId;
  if (!orderDetailsMap.value[orderId] || orderDetailsMap.value[orderId].length === 0) {
    loadingDetailsId.value = orderId;
    try {
      const detail = await deliveryService.getOrderDetails(orderId);
      orderDetailsMap.value[orderId] = detail?.items || [];
    } catch {
      orderDetailsMap.value[orderId] = [];
    } finally {
      loadingDetailsId.value = null;
    }
  }
};

const handleAcceptOrder = async (order) => {
  actionError.value = '';
  actionSuccess.value = '';
  try {
    await deliveryService.acceptOrder(order, authStore.user);
    actionSuccess.value = `Pedido #${order.id} aceptado en tu ruta.`;
    telemetry.recordEvent({
      severity: 'info',
      type: 'DELIVERY_ACCEPT',
      message: `Repartidor aceptó el pedido #${order.id}`,
      endpoint: `/orders/${order.id}`,
      method: 'LOCAL',
    });
    activeTab.value = 'mine';
    await fetchOrders(true);
  } catch (err) {
    actionError.value = err.message || 'No se pudo aceptar el pedido.';
  }
};

const handleTransition = async (order, nextStatus) => {
  actionError.value = '';
  actionSuccess.value = '';
  try {
    await deliveryService.updateStatus(order.id, nextStatus);
    actionSuccess.value = `Pedido #${order.id} actualizado a ${nextStatus}.`;
    await fetchOrders(true);
  } catch (err) {
    actionError.value = err.message || 'Error al cambiar el estado del pedido.';
  }
};

// Acciones exclusivas del repartidor una vez aceptado el pedido
const getDriverActions = (estado) => {
  if (estado === 'EN_PREPARACION') {
    return [
      {
        status: 'EN_CAMINO',
        label: 'Iniciar Ruta (EN_CAMINO)',
        icon: 'two_wheeler',
        style: 'bg-primary text-on-primary',
      },
    ];
  }
  if (estado === 'EN_CAMINO') {
    return [
      {
        status: 'ENTREGADO',
        label: 'Marcar como ENTREGADO',
        icon: 'task_alt',
        style: 'bg-emerald-600 text-white',
      },
    ];
  }
  return [];
};

const statusBadgeStyle = (estado) => {
  switch (estado) {
    case 'CREADO':
      return 'bg-tertiary-fixed text-on-tertiary-fixed-variant border-tertiary-fixed-dim';
    case 'PAGADO':
      return 'bg-secondary-container text-on-secondary-container border-secondary-fixed-dim';
    case 'EN_PREPARACION':
      return 'bg-primary-fixed text-on-primary-fixed border-primary-fixed-dim';
    case 'EN_CAMINO':
      return 'bg-primary text-on-primary border-primary-container';
    case 'ENTREGADO':
      return 'bg-surface-container-high text-on-surface border-outline-variant';
    case 'CANCELADO':
      return 'bg-error-container text-on-error-container border-error/30';
    default:
      return 'bg-surface-container text-on-surface-variant border-outline-variant';
  }
};

watch(
  () => notifications.lastOrderEvent,
  (event) => {
    if (!event) return;
    fetchOrders(true);
  }
);

onMounted(() => {
  fetchOrders();
  setupPolling();
});

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-4 pb-10">
    <section class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 sm:p-5 shadow-sm">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-on-primary shadow-sm">
            <span class="material-symbols-outlined text-2xl">two_wheeler</span>
          </div>
          <div>
            <h1 class="text-xl sm:text-2xl font-bold text-on-surface">Panel de Repartidor</h1>
            <p class="text-xs text-on-surface-variant">
              {{ authStore.user?.full_name || 'Moto Activa' }} · Sincronización en tiempo real
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select
            v-model.number="pollingIntervalSec"
            @change="handlePollingChange"
            class="rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs font-semibold text-on-surface focus:border-primary focus:outline-none"
          >
            <option :value="5">Auto: 5s</option>
            <option :value="10">Auto: 10s</option>
            <option :value="30">Auto: 30s</option>
            <option :value="0">Auto: Pausado</option>
          </select>

          <button
            @click="fetchOrders(true)"
            :disabled="refreshing"
            class="inline-flex items-center gap-1.5 rounded-xl bg-primary-fixed px-3.5 py-2 text-xs font-bold text-on-primary-fixed hover:bg-primary-fixed-dim transition disabled:opacity-60 cursor-pointer"
          >
            <span class="material-symbols-outlined text-base" :class="{ 'animate-spin': refreshing }">sync</span>
            {{ refreshing ? 'Sincronizando...' : 'Refrescar' }}
          </button>
        </div>
      </div>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/30 pt-3 text-xs text-on-surface-variant">
        <div class="flex items-center gap-3">
          <span class="inline-flex items-center gap-1.5 font-medium">
            <span
              class="h-2 w-2 rounded-full"
              :class="{
                'bg-secondary': telemetry.connectionStatus === 'online',
                'bg-tertiary-container': telemetry.connectionStatus === 'degraded',
                'bg-error': telemetry.connectionStatus === 'offline',
              }"
            ></span>
            Red: <strong class="uppercase text-on-surface">{{ telemetry.connectionStatus }}</strong>
            <span v-if="telemetry.lastLatencyMs !== null">({{ telemetry.lastLatencyMs }} ms)</span>
          </span>
          <span v-if="telemetry.recentErrorsCount > 0" class="rounded-full bg-error-container px-2 py-0.5 text-[11px] font-bold text-on-error-container">
            {{ telemetry.recentErrorsCount }} error(es)
          </span>
        </div>
        <span>Última sync: <strong class="text-on-surface">{{ lastSyncAt || 'Pendiente' }}</strong></span>
      </div>
    </section>

    <div v-if="actionError" class="flex items-center gap-2 rounded-xl border border-error/30 bg-error-container p-3 text-sm font-medium text-on-error-container">
      <span class="material-symbols-outlined text-lg">error</span>
      <span>{{ actionError }}</span>
    </div>
    <div v-if="actionSuccess" class="flex items-center gap-2 rounded-xl border border-secondary/30 bg-secondary-container p-3 text-sm font-medium text-on-secondary-container">
      <span class="material-symbols-outlined text-lg">check_circle</span>
      <span>{{ actionSuccess }}</span>
    </div>

    <div class="grid grid-cols-3 gap-2 rounded-2xl bg-surface-container p-1.5">
      <button
        @click="activeTab = 'available'"
        :class="[
          'flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-bold transition cursor-pointer',
          activeTab === 'available' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface',
        ]"
      >
        <span class="material-symbols-outlined text-base">notifications_active</span>
        Disponibles ({{ availableOrders.length }})
      </button>
      <button
        @click="activeTab = 'mine'"
        :class="[
          'flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-bold transition cursor-pointer',
          activeTab === 'mine' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface',
        ]"
      >
        <span class="material-symbols-outlined text-base">delivery_dining</span>
        Mis Entregas ({{ myActiveOrders.length }})
      </button>
      <button
        @click="activeTab = 'completed'"
        :class="[
          'flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs sm:text-sm font-bold transition cursor-pointer',
          activeTab === 'completed' ? 'bg-surface-container-lowest text-primary shadow-sm' : 'text-on-surface-variant hover:text-on-surface',
        ]"
      >
        <span class="material-symbols-outlined text-base">history</span>
        Historial ({{ completedOrders.length }})
      </button>
    </div>

    <div v-if="loading" class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-10 text-center text-sm text-on-surface-variant">
      Cargando pedidos de entrega...
    </div>

    <div v-else-if="displayedOrders.length" class="space-y-3">
      <article
        v-for="order in displayedOrders"
        :key="order.id"
        class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-4 shadow-sm transition hover:border-primary/40"
      >
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <span class="text-base font-bold text-on-surface">Pedido #{{ order.id }}</span>
              <span :class="statusBadgeStyle(order.estado)" class="rounded-full border px-2.5 py-0.5 text-[11px] font-bold">
                {{ order.estado }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-on-surface-variant">
              Cliente: <strong class="text-on-surface">{{ order.customer_name || `Cliente #${order.customer_id || 'N/A'}` }}</strong>
            </p>
          </div>
          <div class="text-right">
            <p class="text-lg font-bold text-primary">${{ Number(order.total || 0).toFixed(2) }}</p>
            <p class="text-[11px] text-on-surface-variant">Contra entrega</p>
          </div>
        </div>

        <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-surface-container-low p-3 text-xs">
          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-base text-primary shrink-0">location_on</span>
            <div>
              <span class="font-semibold text-on-surface-variant">Dirección:</span>
              <p class="font-medium text-on-surface">
                {{
                  order.direccionEntrega ||
                  order.address_line ||
                  order.direccion ||
                  order.deliveryAddress?.street ||
                  'Sin dirección especificada'
                }}
              </p>
            </div>
          </div>
          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-base text-secondary shrink-0">call</span>
            <div>
              <span class="font-semibold text-on-surface-variant">Teléfono:</span>
              <p class="font-medium text-on-surface">{{ order.telefonoContacto || order.phone || 'N/A' }}</p>
            </div>
          </div>
        </div>

        <div class="mt-3">
          <button
            @click="toggleOrderItems(order.id)"
            class="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
          >
            <span class="material-symbols-outlined text-sm">
              {{ expandedOrderId === order.id ? 'expand_less' : 'expand_more' }}
            </span>
            {{ expandedOrderId === order.id ? 'Ocultar ítems del pedido' : 'Ver ítems del pedido' }}
          </button>

          <div v-if="expandedOrderId === order.id" class="mt-2 rounded-xl border border-outline-variant/40 bg-surface p-3 text-xs">
            <div v-if="loadingDetailsId === order.id" class="text-on-surface-variant">Cargando ítems...</div>
            <ul v-else-if="(orderDetailsMap[order.id] || order.items)?.length" class="space-y-1.5">
              <li
                v-for="(item, idx) in (orderDetailsMap[order.id] || order.items)"
                :key="idx"
                class="flex items-center justify-between border-b border-outline-variant/20 pb-1 last:border-0 last:pb-0"
              >
                <span class="font-medium text-on-surface">
                  {{ item.product_name || item.name || `Producto #${item.product_id}` }} &times; {{ item.quantity }}
                </span>
                <span class="font-semibold text-on-surface">
                  ${{ Number(item.subtotal || item.unit_price * item.quantity || 0).toFixed(2) }}
                </span>
              </li>
            </ul>
            <p v-else class="text-on-surface-variant">Sin detalle de ítems disponible.</p>
          </div>
        </div>

        <!-- Flujo limpio: 1. Aceptar en Disponibles -> 2. Iniciar Ruta / Entregado en Mis Entregas -->
        <div class="mt-4 flex flex-wrap items-center gap-2 border-t border-outline-variant/30 pt-3">
          <button
            v-if="activeTab === 'available' && !order.acceptedByMe"
            @click="handleAcceptOrder(order)"
            class="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-on-primary shadow-sm hover:bg-primary-container transition cursor-pointer"
          >
            <span class="material-symbols-outlined text-base">front_hand</span>
            Aceptar Pedido
          </button>

          <template v-if="activeTab === 'mine' && order.acceptedByMe">
            <button
              v-for="action in getDriverActions(order.estado)"
              :key="action.status"
              @click="handleTransition(order, action.status)"
              :class="action.style"
              class="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold shadow-xs hover:opacity-90 transition cursor-pointer"
            >
              <span class="material-symbols-outlined text-base">{{ action.icon }}</span>
              {{ action.label }}
            </button>
          </template>

          <span v-if="completedStatuses.includes(order.estado)" class="text-xs font-semibold text-on-surface-variant">
            Estado final alcanzado
          </span>
        </div>
      </article>
    </div>

    <div v-else class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-10 text-center">
      <span class="material-symbols-outlined text-4xl text-outline">inbox</span>
      <p class="mt-2 text-sm font-semibold text-on-surface">No hay pedidos en esta sección</p>
      <p class="text-xs text-on-surface-variant">La vista se actualiza automáticamente cada {{ pollingIntervalSec || '—' }}s.</p>
    </div>
  </div>
</template>