<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { ordersService } from '../services/orders';
import { useNotificationsStore } from '../stores/notifications';

const notifications = useNotificationsStore();

const orders = ref([]);
const loading = ref(false);
const syncing = ref(false);
const error = ref('');
const statusFilter = ref('ALL');
const highlightedOrderId = ref(null);
let fallbackPollTimer = null;

// Obtener usuario y rol actual (2 = Admin, 3 = Repartidor)
const currentUser = computed(() => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
});

const isAdmin = computed(() => Number(currentUser.value?.role_id) === 2);
const isRepartidor = computed(() => Number(currentUser.value?.role_id) === 3);

const STATUS_BADGE = {
  CREADO: 'bg-amber-50 text-amber-700 border-amber-200',
  PAGADO: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  EN_PREPARACION: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  EN_CAMINO: 'bg-blue-50 text-blue-700 border-blue-200',
  ENTREGADO: 'bg-slate-100 text-slate-700 border-slate-300',
  CANCELADO: 'bg-red-50 text-red-700 border-red-200',
};

// Transiciones permitidas estrictamente por rol
const getTransicionesPorRol = (estado) => {
  if (isAdmin.value) {
    const mapAdmin = {
      CREADO: [
        {
          next: 'PAGADO',
          label: 'Confirmar Pago',
          icon: 'payments',
          style: 'bg-emerald-600 text-white hover:bg-emerald-700',
        },
        {
          next: 'CANCELADO',
          label: 'Cancelar',
          icon: 'cancel',
          style: 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100',
        },
      ],
      PAGADO: [
        {
          next: 'EN_PREPARACION',
          label: 'Pasar a Preparación',
          icon: 'inventory_2',
          style: 'bg-indigo-600 text-white hover:bg-indigo-700',
        },
        {
          next: 'CANCELADO',
          label: 'Cancelar',
          icon: 'cancel',
          style: 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100',
        },
      ],
      EN_PREPARACION: [],
      EN_CAMINO: [],
      ENTREGADO: [],
      CANCELADO: [],
    };
    return mapAdmin[estado] || [];
  }

  if (isRepartidor.value) {
    const mapRepartidor = {
      EN_PREPARACION: [
        {
          next: 'EN_CAMINO',
          label: 'Aceptar e Iniciar Ruta',
          icon: 'two_wheeler',
          style: 'bg-blue-600 text-white hover:bg-blue-700',
        },
      ],
      EN_CAMINO: [
        {
          next: 'ENTREGADO',
          label: 'Marcar como ENTREGADO',
          icon: 'task_alt',
          style: 'bg-emerald-600 text-white hover:bg-emerald-700',
        },
      ],
    };
    return mapRepartidor[estado] || [];
  }

  return [];
};

// Filtrado base según el rol
const roleBaseOrders = computed(() => {
  if (isRepartidor.value) {
    return orders.value.filter((o) =>
      ['EN_PREPARACION', 'EN_CAMINO', 'ENTREGADO'].includes(o.estado)
    );
  }
  return orders.value;
});

// Pestañas de filtro rápido
const filterTabs = computed(() => {
  if (isRepartidor.value) {
    return [
      { key: 'ALL', label: `Todos (${roleBaseOrders.value.length})` },
      { key: 'EN_PREPARACION', label: 'Listos para recoger' },
      { key: 'EN_CAMINO', label: 'En ruta' },
      { key: 'ENTREGADO', label: 'Entregados' },
    ];
  }
  return [
    { key: 'ALL', label: `Todos (${roleBaseOrders.value.length})` },
    { key: 'CREADO', label: 'Nuevos (Creado)' },
    { key: 'PAGADO', label: 'Pagados' },
    { key: 'EN_PREPARACION', label: 'En preparación' },
    { key: 'EN_CAMINO', label: 'En camino' },
    { key: 'ENTREGADO', label: 'Entregados' },
  ];
});

const visibleOrders = computed(() => {
  if (statusFilter.value === 'ALL') return roleBaseOrders.value;
  return roleBaseOrders.value.filter((o) => o.estado === statusFilter.value);
});

const triggerHighlight = (orderId) => {
  highlightedOrderId.value = String(orderId);
  setTimeout(() => {
    if (highlightedOrderId.value === String(orderId)) {
      highlightedOrderId.value = null;
    }
  }, 4000);
};

const cargarOrdenes = async (silent = false) => {
  if (!silent) loading.value = true;
  else syncing.value = true;
  error.value = '';

  try {
    const res = await ordersService.getAllOrders();
    orders.value = (res.data?.data || res.data || []).map((ord) => ({
      ...ord,
      id: ord.id ?? ord.order_id,
      estado: (ord.estado || ord.status_name || 'CREADO').toUpperCase(),
    }));
  } catch (err) {
    error.value =
      err.response?.data?.error?.message || err.message || 'Error al cargar los pedidos';
  } finally {
    loading.value = false;
    syncing.value = false;
  }
};

const cambiarEstado = async (orderId, nuevoEstado) => {
  try {
    await ordersService.updateOrderStatus(orderId, nuevoEstado);
    await cargarOrdenes(true);
    triggerHighlight(orderId);
  } catch (err) {
    alert(
      err.response?.data?.error?.message ||
        err.message ||
        'Error al ejecutar transición de estado'
    );
  }
};

// Escuchar eventos en tiempo real vía WebSockets
watch(
  () => notifications.lastOrderEvent,
  async (event) => {
    if (!event) return;
    await cargarOrdenes(true);
    if (event.orderId) {
      triggerHighlight(event.orderId);
    }
  }
);

watch(
  () => notifications.wsStatus,
  (wsStatus) => {
    if (wsStatus === 'connected' && fallbackPollTimer) {
      clearInterval(fallbackPollTimer);
      fallbackPollTimer = null;
    } else if (wsStatus !== 'connected' && !fallbackPollTimer) {
      fallbackPollTimer = setInterval(() => cargarOrdenes(true), 10000);
    }
  }
);

onMounted(async () => {
  await cargarOrdenes();
  if (notifications.wsStatus !== 'connected') {
    fallbackPollTimer = setInterval(() => cargarOrdenes(true), 10000);
  }
});

onUnmounted(() => {
  if (fallbackPollTimer) clearInterval(fallbackPollTimer);
});
</script>

<template>
  <div class="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
    <!-- Encabezado con Rol y Estado de Conexión -->
    <div
      class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div>
        <div class="flex items-center gap-2">
          <span
            class="px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider"
            :class="
              isRepartidor
                ? 'bg-blue-100 text-blue-800'
                : 'bg-indigo-100 text-indigo-800'
            "
          >
            {{ isRepartidor ? 'Rol: Moto / Repartidor' : 'Rol: Administrador' }}
          </span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-bold text-slate-800 mt-1">
          {{
            isRepartidor
              ? 'Panel de Entregas en Tiempo Real'
              : 'Monitoreo y Gestión de Órdenes'
          }}
        </h1>
        <p class="text-xs sm:text-sm text-slate-500 mt-1">
          {{
            isRepartidor
              ? 'Acepta pedidos preparados, inicia ruta de entrega y confirma la recepción del cliente.'
              : 'Recibe órdenes nuevas al instante, verifica pagos y envía pedidos a cocina/preparación.'
          }}
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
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
          {{ notifications.isWsConnected ? 'WebSocket En Vivo' : 'Sincronizando...' }}
        </div>

        <button
          @click="cargarOrdenes(true)"
          :disabled="syncing"
          class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
        >
          <span class="material-symbols-outlined text-base" :class="{ 'animate-spin': syncing }">
            sync
          </span>
          Actualizar
        </button>
      </div>
    </div>

    <!-- Filtros rápidos por estado -->
    <div class="flex flex-wrap gap-2">
      <button
        v-for="tab in filterTabs"
        :key="tab.key"
        @click="statusFilter = tab.key"
        :class="[
          'rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer',
          statusFilter === tab.key
            ? 'bg-slate-900 text-white shadow-xs'
            : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50',
        ]"
      >
        {{ tab.label }}
      </button>
    </div>

    <!-- Error -->
    <div
      v-if="error"
      class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700"
    >
      {{ error }}
    </div>

    <!-- Loading -->
    <div
      v-if="loading"
      class="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-500"
    >
      Actualizando lista de pedidos...
    </div>

    <!-- Tabla de Pedidos -->
    <div
      v-else
      class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-x-auto"
    >
      <table class="w-full text-left text-sm text-slate-600">
        <thead
          class="bg-slate-50 text-slate-700 uppercase font-semibold text-xs border-b border-slate-200"
        >
          <tr>
            <th class="p-4">Orden</th>
            <th class="p-4">Cliente, Entrega y Productos</th>
            <th class="p-4">Total</th>
            <th class="p-4">Estado Actual</th>
            <th class="p-4">Acción (Máquina de Estados)</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr
            v-for="ord in visibleOrders"
            :key="ord.id"
            :class="[
              'transition-colors duration-300',
              highlightedOrderId === String(ord.id)
                ? 'bg-blue-50/70'
                : 'hover:bg-slate-50',
            ]"
          >
            <td class="p-4 align-top">
              <span class="font-bold text-slate-900 text-base">#{{ ord.id }}</span>
              <p class="text-[11px] text-slate-400 mt-0.5">
                {{ new Date(ord.created_at || Date.now()).toLocaleTimeString() }}
              </p>
            </td>

            <td class="p-4 align-top space-y-1.5">
              <p v-if="ord.customer_name || ord.cliente_nombre" class="font-bold text-slate-800">
                {{ ord.customer_name || ord.cliente_nombre }}
              </p>
              <p class="font-medium text-slate-700">
                {{ ord.direccionEntrega || ord.address_line || 'Sin dirección registrada' }}
              </p>
              <p class="text-xs text-slate-500">
                Tel: <span class="font-semibold">{{ ord.telefonoContacto || 'Sin teléfono' }}</span>
              </p>

              <!-- Lista de productos incluidos en el pedido -->
              <div v-if="ord.items && ord.items.length" class="pt-2 mt-2 border-t border-slate-100">
                <p class="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Productos pedidos:
                </p>
                <ul class="space-y-1 text-xs text-slate-700">
                  <li
                    v-for="(item, idx) in ord.items"
                    :key="idx"
                    class="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-2 py-1"
                  >
                    <span>
                      {{ item.product_name || item.name || `Producto #${item.product_id}` }}
                      <strong class="text-slate-900">&times; {{ item.quantity }}</strong>
                    </span>
                    <span class="font-semibold text-slate-600">
                      ${{ Number(item.subtotal || item.unit_price * item.quantity || 0).toFixed(2) }}
                    </span>
                  </li>
                </ul>
              </div>
            </td>

            <td class="p-4 align-top">
              <span class="font-bold text-slate-900 text-base">
                ${{ Number(ord.total || 0).toFixed(2) }}
              </span>
              <p class="text-[11px] text-slate-400">
                {{ ord.payment_method || 'Contra entrega' }}
              </p>
            </td>

            <td class="p-4 align-top">
              <span
                :class="STATUS_BADGE[ord.estado] || STATUS_BADGE.CREADO"
                class="inline-block px-3 py-1 rounded-full text-xs font-bold border"
              >
                {{ ord.estado }}
              </span>
            </td>

            <td class="p-4 align-top">
              <div class="flex gap-2 flex-wrap">
                <button
                  v-for="accion in getTransicionesPorRol(ord.estado)"
                  :key="accion.next"
                  @click="cambiarEstado(ord.id, accion.next)"
                  :class="accion.style"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shadow-xs"
                >
                  <span class="material-symbols-outlined text-base">{{ accion.icon }}</span>
                  {{ accion.label }}
                </button>

                <span
                  v-if="getTransicionesPorRol(ord.estado).length === 0"
                  class="text-xs text-slate-400 font-semibold italic py-1.5"
                >
                  {{
                    ord.estado === 'EN_PREPARACION' && isAdmin
                      ? 'Esperando a Moto / Repartidor'
                      : ord.estado === 'EN_CAMINO' && isAdmin
                      ? 'Repartidor en ruta'
                      : 'Estado Final Alcanzado'
                  }}
                </span>
              </div>
            </td>
          </tr>

          <tr v-if="!visibleOrders.length">
            <td colspan="5" class="p-10 text-center text-slate-500">
              No hay pedidos en esta categoría para tu rol actualmente.
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>