<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from './stores/auth';
import { useCartStore } from './stores/cart';
import { useTelemetryStore } from './stores/telemetry';
import { useNotificationsStore } from './stores/notifications';
import api from './services/api';
import TelemetryDrawer from './components/TelemetryDrawer.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const cartStore = useCartStore();
const telemetry = useTelemetryStore();
const notifications = useNotificationsStore();

const notifDropdownOpen = ref(false);
let pingInterval = null;

const showDashboard = computed(() => !['Login', 'Register'].includes(route.name));
const userRole = computed(() => (authStore.user?.role_id ? Number(authStore.user.role_id) : null));
const isAuthenticated = computed(() => Boolean(authStore.token));

const isApiConnected = computed(() => telemetry.connectionStatus !== 'offline');

const statusLabel = computed(() => {
  if (telemetry.connectionStatus === 'online') return 'Online';
  if (telemetry.connectionStatus === 'degraded') return 'Degradado';
  return 'Offline';
});

const statusDotClass = computed(() => {
  if (telemetry.connectionStatus === 'online') return 'bg-emerald-500';
  if (telemetry.connectionStatus === 'degraded') return 'bg-amber-500';
  return 'bg-red-500';
});

const wsBadgeLabel = computed(() => {
  if (!isAuthenticated.value) return 'Inactivo';
  if (notifications.wsStatus === 'connected') return 'Tiempo real';
  if (notifications.wsStatus === 'connecting' || notifications.wsStatus === 'reconnecting') return 'Sincronizando';
  return 'Sin WS';
});

const wsDotClass = computed(() => {
  if (!isAuthenticated.value) return 'bg-slate-400';
  if (notifications.wsStatus === 'connected') return 'bg-emerald-500';
  return 'bg-amber-500';
});

const userInitials = computed(() => {
  const name = authStore.user?.full_name || authStore.user?.email || 'U';
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
});

const logout = () => {
  notifDropdownOpen.value = false;
  authStore.logout();
};

const checkApiStatus = async () => {
  if (!showDashboard.value || document.hidden) return;

  const start = performance.now();
  try {
    const res = await api.get('/products', { skipTelemetry: true });
    const latencyMs = performance.now() - start;
    telemetry.setHealthStatus({
      ok: res.status === 200,
      latencyMs,
      correlationId: res.headers?.['x-correlation-id'] || res.config?.metadata?.correlationId,
    });
  } catch (err) {
    const latencyMs = performance.now() - start;
    telemetry.setHealthStatus({
      ok: false,
      latencyMs,
      correlationId: err?.correlationId,
    });
  }
};

const startHealthPolling = () => {
  if (pingInterval) return;
  checkApiStatus();
  pingInterval = setInterval(checkApiStatus, 15000);
};

const stopHealthPolling = () => {
  if (pingInterval) {
    clearInterval(pingInterval);
    pingInterval = null;
  }
};

const handleNotificationClick = (notif) => {
  notifications.markRead(notif.id);
  notifDropdownOpen.value = false;
  if (userRole.value === 1) {
    router.push('/orders');
  } else if (userRole.value === 3) {
    router.push('/repartidor');
  } else if (userRole.value === 2) {
    router.push('/admin');
  }
};

watch(
  showDashboard,
  (inDashboard) => {
    if (inDashboard) {
      startHealthPolling();
    } else {
      stopHealthPolling();
    }
  },
  { immediate: true }
);

watch(
  () => authStore.token,
  (newToken) => {
    if (newToken) {
      notifications.initRealtime(newToken, authStore.user);
    } else {
      notifications.disconnect();
    }
  }
);

onMounted(() => {
  if (authStore.token) {
    notifications.initRealtime(authStore.token, authStore.user);
  }
});

onUnmounted(() => {
  stopHealthPolling();
  notifications.disconnect();
});

const toggleRoleView = (viewPath) => {
  router.push(viewPath);
};
</script>

<template>
  <!-- Vistas de pantalla completa (Login/Registro) -->
  <div v-if="!showDashboard" class="min-h-screen bg-slate-50">
    <router-view />
  </div>

  <!-- Vistas envueltas en el Dashboard -->
  <div v-else class="flex h-screen w-full bg-slate-50 overflow-hidden text-slate-800 font-sans">
    <!-- SIDEBAR (Menú Lateral) -->
    <aside class="hidden md:flex w-64 flex-col justify-between border-r border-slate-200 bg-white shadow-sm z-10">
      <div>
        <div class="flex items-center gap-3 px-6 py-5 border-b border-slate-100">
          <div class="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white">
            <span class="material-symbols-outlined text-xl">storefront</span>
          </div>
          <h1 class="text-xl font-bold tracking-tight">Pedidos</h1>
        </div>

        <div class="px-6 py-5 flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <span class="material-symbols-outlined">
              {{ userRole === 3 ? 'two_wheeler' : userRole === 1 ? 'person' : 'dashboard' }}
            </span>
          </div>
          <div class="leading-tight min-w-0">
            <p class="text-sm font-semibold text-slate-800 truncate">
              {{
                authStore.user?.full_name ||
                (userRole === 2 ? 'Administración' : userRole === 3 ? 'Operación Moto' : 'Panel Principal')
              }}
            </p>
            <p class="text-xs text-slate-500">
              {{
                userRole === 2
                  ? 'Administrador'
                  : userRole === 3
                    ? 'Repartidor en Ruta'
                    : userRole === 1
                      ? 'Cliente'
                      : 'Visitante'
              }}
            </p>
          </div>
        </div>

        <div v-if="userRole === 2" class="px-4 mb-4">
          <button
            @click="router.push('/admin')"
            class="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <span class="material-symbols-outlined text-sm">add</span> Crear Producto
          </button>
        </div>

        <!-- Links de Navegación por Rol -->
        <nav class="px-3 space-y-1">
          <template v-if="userRole === 1 || !userRole">
            <router-link to="/catalog" class="nav-item">
              <span class="material-symbols-outlined text-lg">grid_view</span> Catálogo
            </router-link>
            <router-link v-if="userRole === 1" to="/cart" class="nav-item justify-between">
              <span class="flex items-center gap-3">
                <span class="material-symbols-outlined text-lg">shopping_cart</span> Carrito
              </span>
              <span
                v-if="cartStore.totalItemsCount > 0"
                class="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white"
              >
                {{ cartStore.totalItemsCount }}
              </span>
            </router-link>
            <router-link v-if="userRole === 1" to="/orders" class="nav-item justify-between">
              <span class="flex items-center gap-3">
                <span class="material-symbols-outlined text-lg">receipt_long</span> Mis pedidos
              </span>
              <span
                v-if="notifications.unreadCount > 0"
                class="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white"
              >
                {{ notifications.unreadCount }}
              </span>
            </router-link>
            <router-link v-if="userRole === 1" to="/profile" class="nav-item">
              <span class="material-symbols-outlined text-lg">manage_accounts</span> Mi perfil
            </router-link>
            <router-link v-if="!userRole" to="/login" class="nav-item">
              <span class="material-symbols-outlined text-lg">login</span> Iniciar Sesión
            </router-link>
            <router-link v-if="!userRole" to="/register" class="nav-item">
              <span class="material-symbols-outlined text-lg">person_add</span> Crear Cuenta
            </router-link>
          </template>

          <template v-else-if="userRole === 2">
            <router-link to="/catalog" class="nav-item">
              <span class="material-symbols-outlined text-lg">grid_view</span> Catálogo
            </router-link>
            <router-link to="/admin" class="nav-item" :class="{ 'router-link-exact-active': route.path === '/admin' }">
              <span class="material-symbols-outlined text-lg">inventory_2</span> Panel Admin
            </router-link>
            <router-link to="/admin/orders" class="nav-item">
              <span class="material-symbols-outlined text-lg">receipt_long</span> Pedidos (Admin)
            </router-link>
            <button @click="telemetry.openDrawer()" class="nav-item w-full text-left">
              <span class="material-symbols-outlined text-lg">monitoring</span> Telemetría
            </button>
          </template>

          <template v-else-if="userRole === 3">
            <router-link to="/repartidor" class="nav-item">
              <span class="material-symbols-outlined text-lg">two_wheeler</span> Mis Entregas
            </router-link>
            <router-link to="/admin/orders" class="nav-item">
              <span class="material-symbols-outlined text-lg">receipt_long</span> Monitor Global
            </router-link>
            <button @click="telemetry.openDrawer()" class="nav-item w-full text-left">
              <span class="material-symbols-outlined text-lg">monitoring</span> Estado de Red
            </button>
          </template>
        </nav>
      </div>

      <div class="border-t border-slate-200 p-4 space-y-2">
        <div
          v-if="isAuthenticated"
          class="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 text-xs font-semibold text-slate-600"
        >
          <div class="flex items-center gap-2">
            <span :class="wsDotClass" class="h-2 w-2 rounded-full"></span>
            WebSocket
          </div>
          <span class="text-[11px] uppercase tracking-wider">{{ wsBadgeLabel }}</span>
        </div>

        <button
          v-if="userRole === 2 || userRole === 3"
          @click="telemetry.openDrawer()"
          class="w-full flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition"
        >
          <div class="flex items-center gap-2">
            <span class="relative flex h-2 w-2">
              <span :class="statusDotClass" class="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"></span>
              <span :class="statusDotClass" class="relative inline-flex h-2 w-2 rounded-full"></span>
            </span>
            Disponibilidad
          </div>
          <span class="uppercase tracking-wider">
            {{ statusLabel }}
            <span v-if="telemetry.lastLatencyMs !== null" class="text-[10px] text-slate-400">
              · {{ telemetry.lastLatencyMs }}ms
            </span>
          </span>
        </button>

        <div v-else class="flex items-center justify-between px-3 py-2 text-xs font-semibold text-slate-500">
          <div class="flex items-center gap-2">
            <span class="relative flex h-2 w-2">
              <span :class="statusDotClass" class="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"></span>
              <span :class="statusDotClass" class="relative inline-flex h-2 w-2 rounded-full"></span>
            </span>
            Servicio
          </div>
          <span class="uppercase tracking-wider">{{ statusLabel }}</span>
        </div>
      </div>
    </aside>

    <!-- ÁREA CENTRAL -->
    <div class="flex flex-1 flex-col overflow-hidden">
      <!-- HEADER (Barra Superior) -->
      <header class="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 shadow-sm z-20">
        <div class="flex items-center gap-3 sm:gap-5 text-sm font-medium text-slate-500 overflow-x-auto">
          <router-link
            v-if="userRole !== 3"
            to="/catalog"
            class="flex items-center gap-1.5 hover:text-blue-600 transition shrink-0"
            :class="{ 'text-blue-600 font-semibold': route.path === '/catalog' || route.path === '/' }"
          >
            <span class="material-symbols-outlined text-lg">grid_view</span>
            <span>Catálogo</span>
          </router-link>
          <router-link
            v-if="userRole === 1"
            to="/orders"
            class="flex items-center gap-1.5 hover:text-blue-600 transition shrink-0"
            :class="{ 'text-blue-600 font-semibold': route.path === '/orders' }"
          >
            <span class="material-symbols-outlined text-lg">receipt_long</span>
            <span class="hidden sm:inline">Mis Pedidos</span>
          </router-link>
          <router-link
            v-if="userRole === 1"
            to="/profile"
            class="flex items-center gap-1.5 hover:text-blue-600 transition shrink-0 md:hidden"
            :class="{ 'text-blue-600 font-semibold': route.path === '/profile' }"
          >
            <span class="material-symbols-outlined text-lg">manage_accounts</span>
          </router-link>
          <router-link
            v-if="userRole === 2"
            to="/admin"
            class="flex items-center gap-1.5 hover:text-blue-600 transition shrink-0"
            :class="{ 'text-blue-600 font-semibold': route.path.includes('/admin') }"
          >
            <span class="material-symbols-outlined text-lg">settings</span>
            <span class="hidden sm:inline">Administración</span>
          </router-link>
          <router-link
            v-if="userRole === 3"
            to="/repartidor"
            class="flex items-center gap-1.5 hover:text-blue-600 transition shrink-0"
            :class="{ 'text-blue-600 font-semibold': route.path === '/repartidor' }"
          >
            <span class="material-symbols-outlined text-lg">two_wheeler</span>
            <span>Repartidor</span>
          </router-link>
        </div>

        <!-- Controles Derechos -->
        <div class="flex items-center gap-2.5 sm:gap-4">
          <div
            v-if="isAuthenticated"
            class="hidden sm:flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600"
            title="Estado de conexión WebSocket en tiempo real"
          >
            <span :class="wsDotClass" class="h-2 w-2 rounded-full"></span>
            <span>{{ wsBadgeLabel }}</span>
          </div>

          <button
            @click="(userRole === 2 || userRole === 3) && telemetry.openDrawer()"
            :class="[
              'hidden md:flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 transition',
              userRole === 2 || userRole === 3 ? 'hover:bg-slate-100 cursor-pointer' : 'cursor-default',
            ]"
            title="Estado de conexión y telemetría"
          >
            <span :class="statusDotClass" class="h-2 w-2 rounded-full"></span>
            <span>{{ statusLabel }}</span>
            <span v-if="telemetry.lastLatencyMs !== null" class="text-slate-400">
              ({{ telemetry.lastLatencyMs }} ms)
            </span>
          </button>

          <button
            v-if="userRole === 2"
            @click="router.push('/admin')"
            class="hidden sm:inline-flex rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 transition"
          >
            + Nuevo Producto
          </button>

          <div v-if="userRole === 2" class="hidden lg:flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              @click="toggleRoleView('/catalog')"
              :class="!route.path.includes('/admin') ? 'bg-white shadow text-slate-800' : 'text-slate-500'"
              class="rounded px-3 py-1 text-xs font-semibold transition"
            >
              Cliente
            </button>
            <button
              @click="toggleRoleView('/admin')"
              :class="route.path.includes('/admin') ? 'bg-white shadow text-slate-800' : 'text-slate-500'"
              class="rounded px-3 py-1 text-xs font-semibold transition"
            >
              Admin
            </button>
          </div>

          <!-- Campana de Notificaciones en Tiempo Real -->
          <div v-if="isAuthenticated" class="relative">
            <button
              @click="notifDropdownOpen = !notifDropdownOpen"
              class="relative flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-600 transition cursor-pointer"
              aria-label="Notificaciones en tiempo real"
              title="Notificaciones en tiempo real"
            >
              <span class="material-symbols-outlined text-xl">notifications</span>
              <span
                v-if="notifications.unreadCount > 0"
                class="absolute -top-1 -right-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white shadow"
              >
                {{ notifications.unreadCount }}
              </span>
            </button>

            <div
              v-if="notifDropdownOpen"
              class="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white shadow-xl z-50 overflow-hidden"
            >
              <div class="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50">
                <div>
                  <h3 class="text-sm font-bold text-slate-800">Notificaciones en Vivo</h3>
                  <p class="text-[11px] text-slate-500">Actualizaciones de repartidor y administrador</p>
                </div>
                <button
                  v-if="notifications.unreadCount > 0"
                  @click="notifications.markAllRead()"
                  class="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  Marcar leídas
                </button>
              </div>

              <div class="max-h-80 overflow-y-auto divide-y divide-slate-100">
                <button
                  v-for="item in notifications.notifications"
                  :key="item.id"
                  @click="handleNotificationClick(item)"
                  :class="[
                    'w-full text-left px-4 py-3 hover:bg-slate-50 transition flex items-start gap-3 cursor-pointer',
                    !item.read ? 'bg-blue-50/50' : '',
                  ]"
                >
                  <span
                    class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    :class="
                      item.actorRole === 'repartidor'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-blue-100 text-blue-700'
                    "
                  >
                    <span class="material-symbols-outlined text-base">
                      {{ item.actorRole === 'repartidor' ? 'two_wheeler' : 'local_shipping' }}
                    </span>
                  </span>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                      <p class="text-xs font-bold text-slate-800 truncate">{{ item.title }}</p>
                      <span v-if="!item.read" class="h-2 w-2 rounded-full bg-blue-600 shrink-0"></span>
                    </div>
                    <p class="mt-0.5 text-xs text-slate-600">{{ item.message }}</p>
                    <p class="mt-1 text-[10px] text-slate-400">
                      {{ new Date(item.timestamp).toLocaleTimeString() }}
                    </p>
                  </div>
                </button>

                <div v-if="!notifications.notifications.length" class="px-4 py-8 text-center text-xs text-slate-500">
                  Sin notificaciones recientes. Recibirás avisos automáticos cuando cambie el estado de tus pedidos.
                </div>
              </div>
            </div>
          </div>

          <!-- Usuario y Carrito -->
          <div class="flex items-center gap-2.5 border-l border-slate-200 pl-2.5 sm:pl-4 text-slate-500">
            <button
              v-if="userRole === 1"
              @click="router.push('/cart')"
              class="relative hover:text-blue-600 transition p-1 cursor-pointer"
              title="Ver carrito"
            >
              <span class="material-symbols-outlined">shopping_cart</span>
              <span
                v-if="cartStore.totalItemsCount > 0"
                class="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white"
              >
                {{ cartStore.totalItemsCount }}
              </span>
            </button>

            <template v-if="isAuthenticated">
              <div class="flex items-center gap-2 group cursor-pointer" @click="logout" title="Cerrar sesión">
                <div class="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 group-hover:bg-red-100 group-hover:text-red-600 transition">
                  {{ userInitials }}
                </div>
              </div>
            </template>
            <template v-else>
              <router-link
                to="/login"
                class="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition"
              >
                Ingresar
              </router-link>
            </template>
          </div>
        </div>
      </header>

      <!-- VISTA DINÁMICA -->
      <main class="flex-1 overflow-auto p-4 sm:p-6 relative">
        <router-view />

        <!-- Notificaciones Toast en Tiempo Real -->
        <div class="fixed top-20 right-4 sm:right-6 z-50 flex flex-col gap-2.5 w-80 sm:w-96 pointer-events-none">
          <transition-group
            enter-active-class="transition ease-out duration-300"
            enter-from-class="transform translate-x-6 opacity-0"
            enter-to-class="transform translate-x-0 opacity-100"
            leave-active-class="transition ease-in duration-200"
            leave-from-class="transform translate-x-0 opacity-100"
            leave-to-class="transform translate-x-6 opacity-0"
          >
            <div
              v-for="toast in notifications.toasts"
              :key="toast.id"
              class="pointer-events-auto rounded-2xl border border-blue-200 bg-white p-4 shadow-xl flex items-start gap-3"
            >
              <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <span class="material-symbols-outlined text-lg">
                  {{ toast.actorRole === 'repartidor' ? 'two_wheeler' : 'notifications_active' }}
                </span>
              </div>
              <div class="flex-1 min-w-0">
                <p class="text-xs font-bold text-slate-900">{{ toast.title }}</p>
                <p class="mt-0.5 text-xs text-slate-600">{{ toast.message }}</p>
                <button
                  v-if="userRole === 1"
                  @click="router.push('/orders'); notifications.dismissToast(toast.id)"
                  class="mt-1.5 text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  Ver seguimiento del pedido &rarr;
                </button>
              </div>
              <button
                @click="notifications.dismissToast(toast.id)"
                class="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <span class="material-symbols-outlined text-base">close</span>
              </button>
            </div>
          </transition-group>
        </div>

        <!-- Alerta Offline -->
        <transition
          enter-active-class="transition ease-out duration-300"
          enter-from-class="transform translate-y-10 opacity-0"
          enter-to-class="transform translate-y-0 opacity-100"
          leave-active-class="transition ease-in duration-200"
          leave-from-class="transform translate-y-0 opacity-100"
          leave-to-class="transform translate-y-10 opacity-0"
        >
          <div
            v-if="!isApiConnected"
            class="fixed bottom-6 right-6 flex items-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-lg z-50"
          >
            <span class="material-symbols-outlined text-red-500">warning</span>
            Modo Offline: Verifique su conexión
          </div>
        </transition>
      </main>
    </div>

    <TelemetryDrawer
      :open="telemetry.drawerOpen"
      :is-admin="userRole === 2"
      @close="telemetry.closeDrawer()"
    />
  </div>
</template>

<style scoped>
.nav-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.6rem 0.75rem;
  border-radius: 0.5rem;
  font-size: 0.875rem;
  color: #475569;
  font-weight: 500;
  transition: all 0.2s ease;
}

.nav-item:hover {
  background: #f1f5f9;
}

.router-link-exact-active {
  background: #eff6ff;
  color: #2563eb;
}

.router-link-exact-active .material-symbols-outlined {
  color: #2563eb;
}
</style>