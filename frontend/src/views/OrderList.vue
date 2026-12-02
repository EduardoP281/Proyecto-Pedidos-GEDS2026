<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { ordersService } from '../services/orders';
import { useNotificationsStore } from '../stores/notifications';
import { subscribeToOrder, unsubscribeFromOrder } from '../services/socket';

const notifications = useNotificationsStore();

const orders = ref([]);
const loading = ref(true);
const syncing = ref(false);
const error = ref('');
const statusFilter = ref('ALL');
const highlightedOrderId = ref(null);
const liveHistoryMap = ref({});
let fallbackPollTimer = null;

const ORDER_STEPS = [
  { key: 'CREADO', label: 'Recibido', icon: 'receipt_long' },
  { key: 'PAGADO', label: 'Confirmado', icon: 'payments' },
  { key: 'EN_PREPARACION', label: 'En preparación', icon: 'inventory_2' },
  { key: 'EN_CAMINO', label: 'En camino', icon: 'two_wheeler' },
  { key: 'ENTREGADO', label: 'Entregado', icon: 'task_alt' },
];

const STATUS_BADGE = {
  CREADO: 'bg-amber-50 text-amber-700 border-amber-200',
  PAGADO: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  EN_PREPARACION: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  EN_CAMINO: 'bg-blue-50 text-blue-700 border-blue-200',
  ENTREGADO: 'bg-slate-100 text-slate-700 border-slate-300',
  CANCELADO: 'bg-red-50 text-red-700 border-red-200',
};

const filteredOrders = computed(() => {
  if (statusFilter.value === 'ALL') return orders.value;
  if (statusFilter.value === 'ACTIVE') {
    return orders.value.filter((o) => !['ENTREGADO', 'CANCELADO'].includes(o.estado));
  }
  return orders.value.filter((o) => o.estado === statusFilter.value);
});

const getStepIndex = (estado) => ORDER_STEPS.findIndex((s) => s.key === estado);

const subscribeAllOrders = (orderList) => {
  orderList.forEach((ord) => {
    subscribeToOrder(ord.id);
  });
};

const cargarPedidos = async (silent = false) => {
  if (!silent) loading.value = true;
  else syncing.value = true;
  error.value = '';
  try {
    const res = await ordersService.getMyOrders();
    const list = (res.data?.data || res.data || []).map((ord) => ({
      ...ord,
      id: ord.id ?? ord.order_id,
      estado: (ord.estado || ord.status_name || 'CREADO').toUpperCase(),
    }));
    orders.value = list;
    subscribeAllOrders(list);
  } catch (err) {
    error.value = err.response?.data?.error?.message || err.message || 'Error al cargar los pedidos';
  } finally {
    loading.value = false;
    syncing.value = false;
  }
};

const triggerHighlight = (orderId) => {
  highlightedOrderId.value = Number(orderId);
  setTimeout(() => {
    if (highlightedOrderId.value === Number(orderId)) {
      highlightedOrderId.value = null;
    }
  }, 4000);
};

watch(
  () => notifications.lastOrderEvent,
  (event) => {
    if (!event || !event.orderId) return;
    const orderId = Number(event.orderId);
    const target = orders.value.find((o) => Number(o.id) === orderId);

    if (event.type === 'order:created' && !target) {
      cargarPedidos(true);
      return;
    }

    if (!target) return;

    if (event.type === 'order:status_updated' && event.status) {
      target.estado = event.status;
      target.status_name = event.status;
      target.updated_at = event.updatedAt || new Date().toISOString();
      if (!liveHistoryMap.value[orderId]) liveHistoryMap.value[orderId] = [];
      liveHistoryMap.value[orderId].unshift({
        time: new Date(target.updated_at).toLocaleTimeString(),
        actor: event.actorRole === 'repartidor' ? 'Repartidor' : 'Administrador',
        actorName: event.actorName,
        text: event.payload?.message || `Estado actualizado a ${event.status}`,
      });
      triggerHighlight(orderId);
    }

    if (event.type === 'order:delivery_assigned') {
      target.repartidor_id = event.repartidorId;
      target.repartidor_nombre = event.repartidorNombre;
      target.assigned_at = event.assignedAt;
      if (!liveHistoryMap.value[orderId]) liveHistoryMap.value[orderId] = [];
      liveHistoryMap.value[orderId].unshift({
        time: new Date().toLocaleTimeString(),
        actor: 'Repartidor',
        actorName: event.repartidorNombre,
        text: `${event.repartidorNombre} aceptó tu pedido y está preparando la entrega.`,
      });
      triggerHighlight(orderId);
    }
  }
);

watch(
  () => notifications.wsStatus,
  (wsStatus) => {
    if (wsStatus === 'connected') {
      subscribeAllOrders(orders.value);
      if (fallbackPollTimer) {
        clearInterval(fallbackPollTimer);
        fallbackPollTimer = null;
      }
    } else if (!fallbackPollTimer) {
      fallbackPollTimer = setInterval(() => {
        cargarPedidos(true);
      }, 15000);
    }
  }
);

onMounted(async () => {
  await cargarPedidos();
  if (notifications.wsStatus !== 'connected') {
    fallbackPollTimer = setInterval(() => {
      cargarPedidos(true);
    }, 15000);
  }
});

onUnmounted(() => {
  orders.value.forEach((ord) => unsubscribeFromOrder(ord.id));
  if (fallbackPollTimer) clearInterval(fallbackPollTimer);
});
</script>

<template>
  <div class="max-w-5xl mx-auto space-y-6 pb-8">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-sm">
      <div>
        <h1 class="text-2xl sm:text-3xl font-bold text-on-surface">Mis Pedidos</h1>
        <p class="text-xs sm:text-sm text-on-surface-variant mt-1">
          Visualiza el avance de tus pedidos y recibe actualizaciones del administrador y repartidor sin recargar.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <div
          class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold"
          :class="
            notifications.isWsConnected
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-amber-200 bg-amber-50 text-amber-700'
          "
        >
          <span class="relative flex h-2 w-2">
            <span
              :class="notifications.isWsConnected ? 'bg-emerald-500' : 'bg-amber-500'"
              class="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
            ></span>
            <span
              :class="notifications.isWsConnected ? 'bg-emerald-500' : 'bg-amber-500'"
              class="relative inline-flex h-2 w-2 rounded-full"
            ></span>
          </span>
          {{ notifications.isWsConnected ? 'WebSocket Conectado' : 'Sincronizando...' }}
        </div>

        <button
          @click="cargarPedidos(true)"
          :disabled="syncing"
          class="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface px-3.5 py-2 text-xs font-bold text-on-surface hover:bg-surface-container transition cursor-pointer"
        >
          <span class="material-symbols-outlined text-base" :class="{ 'animate-spin': syncing }">sync</span>
          Actualizar
        </button>
      </div>
    </div>

    <div class="flex flex-wrap gap-2">
      <button
        v-for="tab in [
          { key: 'ALL', label: `Todos (${orders.length})` },
          { key: 'ACTIVE', label: 'En curso' },
          { key: 'ENTREGADO', label: 'Entregados' },
          { key: 'CANCELADO', label: 'Cancelados' },
        ]"
        :key="tab.key"
        @click="statusFilter = tab.key"
        :class="[
          'rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer',
          statusFilter === tab.key
            ? 'bg-primary text-on-primary shadow-xs'
            : 'bg-surface-container-lowest border border-outline-variant/50 text-on-surface-variant hover:bg-surface-container-low',
        ]"
      >
        {{ tab.label }}
      </button>
    </div>

    <div v-if="loading" class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-12 text-center text-sm text-on-surface-variant">
      Cargando el historial de tus pedidos...
    </div>

    <div v-else-if="error" class="rounded-xl border border-error/30 bg-error-container p-4 text-sm font-medium text-on-error-container">
      {{ error }}
    </div>

    <div v-else-if="filteredOrders.length === 0" class="rounded-2xl border border-dashed border-outline-variant bg-surface-container-lowest p-12 text-center space-y-3">
      <span class="material-symbols-outlined text-5xl text-outline">receipt_long</span>
      <p class="text-base font-semibold text-on-surface">No hay pedidos para mostrar</p>
      <p class="text-xs text-on-surface-variant">Explora el catálogo para realizar tu primer pedido.</p>
      <router-link
        to="/catalog"
        class="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-container transition"
      >
        Ir al catálogo
      </router-link>
    </div>

    <div v-else class="space-y-4">
      <article
        v-for="ord in filteredOrders"
        :key="ord.id"
        :class="[
          'rounded-2xl border bg-surface-container-lowest p-5 shadow-sm transition-all duration-300',
          highlightedOrderId === Number(ord.id)
            ? 'border-blue-500 ring-2 ring-blue-500/20'
            : 'border-outline-variant/40 hover:shadow-md',
        ]"
      >
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-outline-variant/25">
          <div>
            <div class="flex items-center gap-2.5">
              <span class="text-base font-bold text-on-surface">Pedido #{{ ord.id }}</span>
              <span :class="STATUS_BADGE[ord.estado] || STATUS_BADGE.CREADO" class="rounded-full border px-3 py-0.5 text-[11px] font-bold">
                {{ ord.estado }}
              </span>
            </div>
            <p class="mt-1 text-xs text-on-surface-variant">
              Realizado el {{ new Date(ord.created_at || Date.now()).toLocaleString() }}
            </p>
          </div>

          <div class="sm:text-right">
            <p class="text-xl font-bold text-primary">${{ Number(ord.total || 0).toFixed(2) }}</p>
            <p class="text-[11px] text-on-surface-variant">IVA incluido · Pago contra entrega</p>
          </div>
        </div>

        <!-- Stepper Visual del Estado del Pedido -->
        <div v-if="ord.estado !== 'CANCELADO'" class="py-5 border-b border-outline-variant/25">
          <div class="grid grid-cols-5 gap-1 sm:gap-2">
            <div
              v-for="(step, idx) in ORDER_STEPS"
              :key="step.key"
              class="flex flex-col items-center text-center"
            >
              <div
                class="flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all"
                :class="
                  getStepIndex(ord.estado) >= idx
                    ? 'border-primary bg-primary text-on-primary shadow-xs'
                    : 'border-outline-variant bg-surface text-outline'
                "
              >
                <span class="material-symbols-outlined text-base">{{ step.icon }}</span>
              </div>
              <span
                class="mt-1.5 text-[10px] sm:text-xs font-semibold leading-tight"
                :class="getStepIndex(ord.estado) >= idx ? 'text-primary' : 'text-on-surface-variant'"
              >
                {{ step.label }}
              </span>
            </div>
          </div>
        </div>

        <div v-else class="my-4 flex items-center gap-2 rounded-xl border border-error/30 bg-error-container/60 p-3 text-xs font-semibold text-on-error-container">
          <span class="material-symbols-outlined text-base">cancel</span>
          Este pedido fue cancelado.
        </div>

        <!-- Datos Reales de Entrega y Repartidor -->
        <div class="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-surface-container-low p-3.5 text-xs">
          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-base text-primary shrink-0">location_on</span>
            <div>
              <span class="font-semibold text-on-surface-variant">Dirección de entrega</span>
              <p class="font-medium text-on-surface">{{ ord.direccionEntrega || 'Sin dirección registrada' }}</p>
            </div>
          </div>

          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-base text-secondary shrink-0">call</span>
            <div>
              <span class="font-semibold text-on-surface-variant">Teléfono</span>
              <p class="font-medium text-on-surface">{{ ord.telefonoContacto || 'Sin teléfono' }}</p>
            </div>
          </div>

          <div class="flex items-start gap-2">
            <span class="material-symbols-outlined text-base text-amber-600 shrink-0">two_wheeler</span>
            <div>
              <span class="font-semibold text-on-surface-variant">Repartidor asignado</span>
              <p class="font-medium text-on-surface">
                {{ ord.repartidor_nombre || 'Pendiente de asignación' }}
              </p>
            </div>
          </div>
        </div>

        <!-- Detalle de Productos del Pedido -->
        <div v-if="ord.items && ord.items.length" class="mt-4">
          <p class="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">Productos incluidos</p>
          <div class="rounded-xl border border-outline-variant/30 divide-y divide-outline-variant/20 text-xs">
            <div
              v-for="(item, idx) in ord.items"
              :key="idx"
              class="flex items-center justify-between px-3.5 py-2"
            >
              <span class="font-medium text-on-surface">
                {{ item.product_name || `Producto #${item.product_id}` }} &times; {{ item.quantity }}
              </span>
              <span class="font-bold text-on-surface">
                ${{ Number(item.subtotal || item.unit_price * item.quantity || 0).toFixed(2) }}
              </span>
            </div>
          </div>
        </div>

        <!-- Bitácora en Tiempo Real -->
        <div v-if="liveHistoryMap[ord.id]?.length" class="mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-1.5">
          <p class="text-[11px] font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1">
            <span class="material-symbols-outlined text-sm">bolt</span>
            Actualizaciones en vivo
          </p>
          <div
            v-for="(ev, idx) in liveHistoryMap[ord.id]"
            :key="idx"
            class="flex items-center justify-between text-xs text-slate-700"
          >
            <span>
              <strong>{{ ev.actor }}:</strong> {{ ev.text }}
            </span>
            <span class="text-[11px] text-slate-500 shrink-0 ml-2">{{ ev.time }}</span>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
