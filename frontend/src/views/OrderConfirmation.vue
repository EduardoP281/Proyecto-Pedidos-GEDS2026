<script setup>
import { ref, watch, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import { ordersService } from '../services/orders';
import { useNotificationsStore } from '../stores/notifications';
import { subscribeToOrder, unsubscribeFromOrder } from '../services/socket';

const route = useRoute();
const notifications = useNotificationsStore();

const orderId = route.query.orderId || '';
const order = ref(null);
const loading = ref(false);

const loadOrder = async () => {
  if (!orderId) return;
  loading.value = true;
  try {
    const res = await ordersService.getOrderById(orderId);
    const data = res.data?.data || res.data || null;
    order.value = data
      ? {
        ...data,
        order_id: data.order_id ?? data.id,
        estado: data.estado ?? data.status,
      }
      : null;
    subscribeToOrder(orderId);
  } catch {
    order.value = null;
  } finally {
    loading.value = false;
  }
};

watch(
  () => notifications.lastOrderEvent,
  (event) => {
    if (!event || !orderId || String(event.orderId) !== String(orderId)) return;
    if (order.value && event.status) {
      order.value.estado = event.status;
      order.value.status_name = event.status;
    }
    if (order.value && event.repartidorNombre) {
      order.value.repartidor_nombre = event.repartidorNombre;
    }
  }
);

onMounted(loadOrder);
onUnmounted(() => {
  if (orderId) unsubscribeFromOrder(orderId);
});
</script>

<template>
  <div class="max-w-lg mx-auto my-8 p-7 bg-white rounded-2xl shadow-sm border border-slate-200 text-center space-y-5">
    <div class="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-3xl font-bold">
      <span class="material-symbols-outlined text-4xl">check_circle</span>
    </div>

    <div>
      <h1 class="text-2xl font-bold text-slate-800">¡Pedido Confirmado!</h1>
      <p class="text-slate-600 text-sm mt-1">
        Tu orden ha sido registrada correctamente y recibirás notificaciones en tiempo real de cada cambio.
      </p>
    </div>

    <div class="bg-slate-50 py-3.5 px-4 rounded-xl text-slate-800 text-sm border border-slate-200 space-y-1">
      <p class="font-mono">
        Orden ID: <strong>#{{ orderId || 'N/A' }}</strong>
      </p>
      <p v-if="order" class="text-xs text-slate-600">
        Estado actual: <strong class="text-blue-700">{{ order.estado || 'CREADO' }}</strong> · Total:
        <strong>${{ Number(order.total || 0).toFixed(2) }}</strong>
      </p>
      <p v-if="order?.direccionEntrega" class="text-xs text-slate-500">
        Entrega en: {{ order.direccionEntrega }}
      </p>
    </div>

    <div v-if="loading" class="text-xs text-slate-400">Cargando resumen en vivo...</div>

    <div class="flex flex-col gap-2.5">
      <router-link
        to="/orders"
        class="bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-semibold transition shadow-xs"
      >
        Seguir estado de mi pedido en vivo
      </router-link>
      <router-link to="/catalog" class="text-blue-600 hover:underline text-sm font-medium py-1">
        Volver al catálogo
      </router-link>
    </div>
  </div>
</template>
