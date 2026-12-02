<script setup>
import { computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from './stores/auth';
import { useTelemetryStore } from './stores/telemetry';
import api from './services/api';
import TelemetryDrawer from './components/TelemetryDrawer.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const telemetry = useTelemetryStore();

let pingInterval = null;

// Lógica de interfaz basada en la ruta actual
const showDashboard = computed(() => !['Login', 'Register'].includes(route.name));
const userRole = computed(() => (authStore.user?.role_id ? Number(authStore.user.role_id) : null));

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

// Generador de iniciales (AD, JD, etc.)
const userInitials = computed(() => {
  const name = authStore.user?.full_name || authStore.user?.email || 'U';
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';
});

const logout = () => {
  authStore.logout();
};

// Verificador de API con medición de latencia para Telemetría
const checkApiStatus = async () => {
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

onMounted(() => {
  checkApiStatus();
  pingInterval = setInterval(checkApiStatus, 10000);
});

onUnmounted(() => {
  if (pingInterval) clearInterval(pingInterval);
});

// Función para alternar el menú Cliente/Admin en la cabecera (Solo visual)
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
        <!-- Logo -->
        <div class="flex items-center gap-3 px-6 py-5 border-b border-slate-100">
          <div class="flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white">
            <span class="material-symbols-outlined text-xl">storefront</span>
          </div>
          <h1 class="text-xl font-bold tracking-tight">Pedidos</h1>
        </div>

        <!-- Usuario -->
        <div class="px-6 py-5 flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <span class="material-symbols-outlined">
              {{ userRole === 3 ? 'two_wheeler' : 'dashboard' }}
            </span>
          </div>
          <div class="leading-tight">
            <p class="text-sm font-semibold text-slate-800">
              {{ userRole === 2 ? 'Administración' : userRole === 3 ? 'Operación Moto' : 'Panel Principal' }}
            </p>
            <p class="text-xs text-slate-500">
              {{ userRole === 3 ? 'Entregas en Ruta' : 'Gestión de Tienda' }}
            </p>
          </div>
        </div>

        <div v-if="userRole === 2" class="px-4 mb-4">
          <button @click="router.push('/admin')" class="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition">
            <span class="material-symbols-outlined text-sm">add</span> Crear Producto
          </button>
        </div>

        <!-- Links de Navegación por Rol -->
        <nav class="px-3 space-y-1">
          <template v-if="userRole === 1 || !userRole">
            <router-link to="/catalog" class="nav-item">
              <span class="material-symbols-outlined text-lg">grid_view</span> Catálogo
            </router-link>
            <router-link v-if="userRole === 1" to="/cart" class="nav-item">
              <span class="material-symbols-outlined text-lg">shopping_cart</span> Carrito
            </router-link>
            <router-link v-if="userRole === 1" to="/orders" class="nav-item">
              <span class="material-symbols-outlined text-lg">receipt_long</span> Mis pedidos
            </router-link>
            <router-link v-if="!userRole" to="/login" class="nav-item">
              <span class="material-symbols-outlined text-lg">login</span> Iniciar Sesión
            </router-link>
          </template>

          <template v-else-if="userRole === 2">
            <router-link to="/catalog" class="nav-item">
              <span class="material-symbols-outlined text-lg">grid_view</span> Catálogo
            </router-link>
            <router-link to="/admin" class="nav-item" :class="{'router-link-exact-active': route.path === '/admin'}">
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

      <div class="border-t border-slate-200 p-4">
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
      <header class="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 shadow-sm z-10">
        <!-- Pestañas de ruta actual -->
        <div class="flex items-center gap-4 sm:gap-6 text-sm font-medium text-slate-500">
          <router-link v-if="userRole !== 3" to="/catalog" class="flex items-center gap-2 hover:text-blue-600 transition" :class="{'text-blue-600 font-semibold': route.path === '/catalog' || route.path === '/'}">
            <span class="material-symbols-outlined text-lg">grid_view</span>
            <span class="hidden sm:inline">Catálogo</span>
          </router-link>
          <router-link v-if="userRole === 2" to="/admin" class="flex items-center gap-2 hover:text-blue-600 transition" :class="{'text-blue-600 font-semibold': route.path.includes('/admin')}">
            <span class="material-symbols-outlined text-lg">settings</span>
            <span class="hidden sm:inline">Administración</span>
          </router-link>
          <router-link v-if="userRole === 3" to="/repartidor" class="flex items-center gap-2 hover:text-blue-600 transition" :class="{'text-blue-600 font-semibold': route.path === '/repartidor'}">
            <span class="material-symbols-outlined text-lg">two_wheeler</span>
            <span>Repartidor</span>
          </router-link>
        </div>

        <!-- Controles Derechos -->
        <div class="flex items-center gap-3 sm:gap-4">
          <button
            @click="(userRole === 2 || userRole === 3) && telemetry.openDrawer()"
            :class="[
              'flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600 transition',
              (userRole === 2 || userRole === 3) ? 'hover:bg-slate-100 cursor-pointer' : 'cursor-default',
            ]"
            title="Estado de conexión y telemetría"
          >
            <span :class="statusDotClass" class="h-2 w-2 rounded-full"></span>
            <span>{{ statusLabel }}</span>
            <span v-if="telemetry.lastLatencyMs !== null" class="hidden sm:inline text-slate-400">
              ({{ telemetry.lastLatencyMs }} ms)
            </span>
            <span
              v-if="(userRole === 2 || userRole === 3) && telemetry.recentErrorsCount > 0"
              class="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700"
            >
              {{ telemetry.recentErrorsCount }}
            </span>
          </button>

          <button v-if="userRole === 2" @click="router.push('/admin')" class="hidden sm:inline-flex rounded-lg bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700 transition">
            + Nuevo Producto
          </button>

          <!-- Toggle de Vistas (Visual) - Solo visible para Admins -->
          <div v-if="userRole === 2" class="hidden lg:flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button @click="toggleRoleView('/catalog')" :class="!route.path.includes('/admin') ? 'bg-white shadow text-slate-800' : 'text-slate-500'" class="rounded px-3 py-1 text-xs font-semibold transition">Cliente</button>
            <button @click="toggleRoleView('/admin')" :class="route.path.includes('/admin') ? 'bg-white shadow text-slate-800' : 'text-slate-500'" class="rounded px-3 py-1 text-xs font-semibold transition">Admin</button>
          </div>

          <!-- Usuario y Perfil -->
          <div class="flex items-center gap-3 border-l border-slate-200 pl-3 sm:pl-4 text-slate-500">
            <button v-if="userRole === 1" @click="router.push('/cart')" class="hover:text-blue-600 transition"><span class="material-symbols-outlined">shopping_cart</span></button>
            <div class="flex items-center gap-2 group cursor-pointer" @click="logout" title="Cerrar sesión">
              <div class="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700 group-hover:bg-red-100 group-hover:text-red-600 transition">
                {{ userInitials }}
              </div>
            </div>
          </div>
        </div>
      </header>

      <!-- VISTA DINÁMICA -->
      <main class="flex-1 overflow-auto p-4 sm:p-6 relative">
        <router-view />

        <!-- Alerta Offline -->
        <transition enter-active-class="transition ease-out duration-300" enter-from-class="transform translate-y-10 opacity-0" enter-to-class="transform translate-y-0 opacity-100" leave-active-class="transition ease-in duration-200" leave-from-class="transform translate-y-0 opacity-100" leave-to-class="transform translate-y-10 opacity-0">
          <div v-if="!isApiConnected" class="fixed bottom-6 right-6 flex items-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-lg z-50">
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

/* Vue-router asigna automáticamente esta clase al link activo */
.router-link-exact-active {
  background: #eff6ff;
  color: #2563eb;
}

.router-link-exact-active .material-symbols-outlined {
  color: #2563eb;
}
</style>
