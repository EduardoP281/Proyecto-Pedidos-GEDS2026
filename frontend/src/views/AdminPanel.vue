<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import api from '../services/api';
import { usersService } from '../services/users';
import { ALLOWED_TRANSITIONS } from '../services/delivery';
import { useTelemetryStore } from '../stores/telemetry';
import { useNotificationsStore } from '../stores/notifications';
import { validateCatalogText } from '../utils/validators';

const telemetry = useTelemetryStore();
const notifications = useNotificationsStore();

const currentTab = ref('products');
const products = ref([]);
const categories = ref([]);
const orders = ref([]);
const drivers = ref([]);
const users = ref([]);
const usersUsingFallback = ref(false);
const loading = ref(false);

const orderStatusFilter = ref('ALL');
const orderSearchQuery = ref('');

const showOrderDetailModal = ref(false);
const selectedOrderDetail = ref(null);
const selectedDriverId = ref('');
const loadingOrderDetail = ref(false);

const userRoleFilter = ref('all');

// Estados para Modales de Producto y Categoría
const showProductModal = ref(false);
const editingProduct = ref(null);
const productForm = ref({ name: '', description: '', price: 0, stock: 0, category_id: '', image_url: '' });

const showCategoryModal = ref(false);
const editingCategory = ref(null);
const categoryForm = ref({ name: '', description: '' });

const extractList = (settledResult) => {
  if (settledResult.status !== 'fulfilled') return [];
  const res = settledResult.value;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res)) return res;
  return [];
};

// Cargar toda la información del servidor de forma independiente
const loadData = async () => {
  loading.value = true;
  try {
    const [catRes, prodRes, ordRes, driverRes] = await Promise.allSettled([
      api.getCategories(),
      api.getProducts(),
      api.getAllOrders(),
      api.getDrivers(),
    ]);

    categories.value = extractList(catRes).map((c) => ({
      ...c,
      category_id: c.category_id ?? c.id,
      name: c.name ?? c.nombre ?? '',
      description: c.description ?? c.descripcion ?? '',
    }));

    products.value = extractList(prodRes).map((p) => ({
      ...p,
      product_id: p.product_id ?? p.id,
      category_id: p.category_id ?? p.categoryId ?? '',
      name: p.name ?? p.nombre ?? '',
      price: Number(p.price ?? p.precio ?? 0),
      stock: Number(p.stock ?? 0),
    }));

    drivers.value = extractList(driverRes).filter((driver) => driver.isAvailable !== false);

    orders.value = extractList(ordRes).map((o) => ({
      ...o,
      id: o.id ?? o.order_id,
      estado: (o.estado || o.status || o.status_name || 'CREADO').toUpperCase(),
      customer_name: o.customer_name ?? o.customerName,
      customer_id: o.customer_id ?? o.clientId,
      created_at: o.created_at ?? o.createdAt,
      direccionEntrega: typeof (o.deliveryAddress ?? o.delivery_address) === 'string'
        ? (o.deliveryAddress ?? o.delivery_address)
        : [o.deliveryAddress?.street, o.deliveryAddress?.exteriorNumber, o.deliveryAddress?.neighborhood, o.deliveryAddress?.city]
          .filter(Boolean)
          .join(', '),
      telefonoContacto: o.telefonoContacto ?? o.deliveryPhone,
    }));

    try {
      const usersResult = await usersService.getUsersSummary(orders.value);
      users.value = usersResult.users;
      usersUsingFallback.value = usersResult.usingFallback;
    } catch {
      users.value = [];
    }
  } catch (e) {
    console.error('Error al cargar datos:', e);
  } finally {
    loading.value = false;
  }
};

const kpis = computed(() => {
  const totalOrders = orders.value.length;
  const activeOrders = orders.value.filter((o) =>
    ['CREADO', 'PAGADO', 'EN_PREPARACION', 'EN_CAMINO'].includes(o.estado)
  ).length;
  const inTransitOrders = orders.value.filter((o) => o.estado === 'EN_CAMINO').length;
  const deliveredOrders = orders.value.filter((o) => o.estado === 'ENTREGADO').length;
  const cancelledOrders = orders.value.filter((o) => o.estado === 'CANCELADO').length;

  const nonCancelled = orders.value.filter((o) => o.estado !== 'CANCELADO');
  const totalRevenue = nonCancelled.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const totalSubtotal = nonCancelled.reduce((sum, o) => sum + Number(o.subtotal || 0), 0);
  const totalVat = Math.max(0, totalRevenue - totalSubtotal);

  const deliveryRate = totalOrders > 0 ? Math.round((deliveredOrders / totalOrders) * 100) : 0;

  return {
    totalOrders,
    activeOrders,
    inTransitOrders,
    deliveredOrders,
    cancelledOrders,
    totalRevenue,
    totalVat,
    deliveryRate,
  };
});

const statusBreakdown = computed(() => {
  const statuses = ['CREADO', 'PAGADO', 'EN_PREPARACION', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO'];
  const total = orders.value.length || 1;
  return statuses.map((status) => {
    const count = orders.value.filter((o) => o.estado === status).length;
    return {
      status,
      count,
      percent: Math.round((count / total) * 100),
    };
  });
});

const filteredOrders = computed(() => {
  const q = orderSearchQuery.value.trim().toLowerCase();
  return orders.value.filter((ord) => {
    if (orderStatusFilter.value !== 'ALL' && ord.estado !== orderStatusFilter.value) {
      return false;
    }
    if (!q) return true;
    return `#${ord.id} ${ord.customer_name || ''} ${ord.direccionEntrega || ''} ${ord.telefonoContacto || ''}`
      .toLowerCase()
      .includes(q);
  });
});

const filteredUsers = computed(() => {
  if (userRoleFilter.value === 'all') return users.value;
  if (userRoleFilter.value === 'client') return users.value.filter((u) => Number(u.role_id) === 1);
  if (userRoleFilter.value === 'repartidor') return users.value.filter((u) => Number(u.role_id) === 3);
  return users.value;
});

// --- LÓGICA DE PEDIDOS ---
const changeOrderStatus = async (orderId, newStatus) => {
  try {
    await api.updateOrderStatus(orderId, newStatus);
    await loadData();
    if (selectedOrderDetail.value && selectedOrderDetail.value.id === orderId) {
      await openOrderDetail(orderId);
    }
  } catch (error) {
    alert(error.message || 'Error al cambiar estado');
    await loadData();
  }
};

const openOrderDetail = async (orderId) => {
  showOrderDetailModal.value = true;
  loadingOrderDetail.value = true;
  try {
    const res = await api.getOrderById(orderId);
    const data = res.data?.data || res.data;
    selectedOrderDetail.value = {
      ...data,
      id: data.id ?? data.order_id,
      estado: (data.estado || data.status || data.status_name || 'CREADO').toUpperCase(),
      created_at: data.created_at ?? data.createdAt,
      driverId: data.driverId ?? data.driver_id ?? '',
      items: (data.items || []).map((item) => ({
        ...item,
        product_id: item.product_id ?? item.productId,
        subtotal: item.subtotal ?? item.lineTotal,
        unit_price: item.unit_price ?? item.unitPrice,
      })),
    };
    selectedDriverId.value = String(selectedOrderDetail.value.driverId || '');
  } catch (error) {
    alert(error.message || 'No se pudo cargar el detalle del pedido');
    showOrderDetailModal.value = false;
  } finally {
    loadingOrderDetail.value = false;
  }
};

const assignSelectedDriver = async () => {
  if (!selectedOrderDetail.value || !selectedDriverId.value) return;
  try {
    await api.assignOrder(selectedOrderDetail.value.id, selectedDriverId.value);
    await loadData();
    await openOrderDetail(selectedOrderDetail.value.id);
  } catch (error) {
    alert(error.message || 'No se pudo asignar el repartidor.');
  }
};

const getAllowedNextStatuses = (currentStatus) => {
  return ALLOWED_TRANSITIONS[currentStatus] || [];
};

// --- LÓGICA DE CATEGORÍAS ---
const getCategoryName = (id) => {
  const cat = categories.value.find((c) => Number(c.category_id) === Number(id));
  return cat ? cat.name : 'N/A';
};

const openCategoryModal = (cat = null) => {
  editingCategory.value = cat;
  if (cat) {
    categoryForm.value = { ...cat };
  } else {
    categoryForm.value = { name: '', description: '' };
  }
  showCategoryModal.value = true;
};

const saveCategory = async () => {
  const nameErr = validateCatalogText(categoryForm.value.name, 'El nombre de la categoría', 2);
  if (nameErr) return alert(nameErr);

  try {
    if (editingCategory.value?.category_id) {
      await api.updateCategory(editingCategory.value.category_id, categoryForm.value);
    } else {
      await api.createCategory(categoryForm.value);
    }
    showCategoryModal.value = false;
    await loadData();
  } catch (error) {
    alert(error.response?.data?.error || error.message || 'Error al guardar la categoría');
  }
};

const deleteCategory = async (id) => {
  if (confirm('¿Está seguro de eliminar esta categoría? Si tiene productos asignados, podría dar error.')) {
    try {
      await api.deleteCategory(id);
      await loadData();
    } catch (error) {
      alert(error.response?.data?.error || error.message || 'Error al eliminar categoría');
    }
  }
};

// --- LÓGICA DE PRODUCTOS ---
const openProductModal = (product = null) => {
  editingProduct.value = product;
  if (product) {
    productForm.value = { ...product };
  } else {
    productForm.value = {
      name: '',
      description: '',
      price: 0,
      stock: 0,
      category_id: categories.value[0]?.category_id || '',
      image_url: '',
    };
  }
  showProductModal.value = true;
};

const saveProduct = async () => {
  const nameErr = validateCatalogText(productForm.value.name, 'El nombre del producto', 2);
  if (nameErr) return alert(nameErr);
  if (productForm.value.price <= 0) return alert('El precio debe ser mayor a 0');
  if (productForm.value.stock < 0) return alert('El stock debe ser mayor o igual a 0');
  if (!productForm.value.category_id) return alert('Debe seleccionar una categoría');

  try {
    if (editingProduct.value?.product_id) {
      await api.updateProduct(editingProduct.value.product_id, productForm.value);
    } else {
      await api.createProduct(productForm.value);
    }
    showProductModal.value = false;
    await loadData();
  } catch (error) {
    alert(error.response?.data?.error || error.message || 'Error al guardar el producto');
  }
};

const deleteProduct = async (id) => {
  if (confirm('¿Está seguro de eliminar este producto?')) {
    try {
      await api.deleteProduct(id);
      await loadData();
    } catch (error) {
      alert(error.response?.data?.error || error.message || 'Error al eliminar producto');
    }
  }
};

watch(
  () => notifications.lastOrderEvent,
  (event) => {
    if (!event) return;
    loadData();
  }
);

onMounted(() => {
  loadData();
});
</script>

<template>
  <div class="space-y-6">
    <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      <div class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-xs">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Total Pedidos</span>
          <span class="material-symbols-outlined rounded-lg bg-primary-fixed p-1.5 text-primary">receipt_long</span>
        </div>
        <p class="mt-2 text-3xl font-bold text-on-surface">{{ kpis.totalOrders }}</p>
        <p class="mt-1 text-xs text-on-surface-variant">
          <strong class="text-primary">{{ kpis.activeOrders }}</strong> activos ·
          <strong class="text-secondary">{{ kpis.inTransitOrders }}</strong> en camino
        </p>
      </div>

      <div class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-xs">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Ingresos Totales</span>
          <span class="material-symbols-outlined rounded-lg bg-secondary-container p-1.5 text-on-secondary-container">payments</span>
        </div>
        <p class="mt-2 text-3xl font-bold text-on-surface">${{ kpis.totalRevenue.toFixed(2) }}</p>
        <p class="mt-1 text-xs text-on-surface-variant">
          IVA incluido: <strong class="text-on-surface">${{ kpis.totalVat.toFixed(2) }}</strong> (13%)
        </p>
      </div>

      <div class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-xs">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Tasa de Entrega</span>
          <span class="material-symbols-outlined rounded-lg bg-secondary-container p-1.5 text-secondary">task_alt</span>
        </div>
        <p class="mt-2 text-3xl font-bold text-secondary">{{ kpis.deliveryRate }}%</p>
        <p class="mt-1 text-xs text-on-surface-variant">
          <strong class="text-on-surface">{{ kpis.deliveredOrders }}</strong> entregados ·
          <strong class="text-error">{{ kpis.cancelledOrders }}</strong> cancelados
        </p>
      </div>

      <div class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-xs">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">Salud & Telemetría</span>
          <span class="material-symbols-outlined rounded-lg bg-surface-container p-1.5 text-primary">monitoring</span>
        </div>
        <p class="mt-2 text-xl font-bold uppercase text-on-surface">{{ telemetry.connectionStatus }}</p>
        <div class="mt-2 flex items-center justify-between text-xs text-on-surface-variant">
          <span>Latencia: <strong>{{ telemetry.lastLatencyMs ?? '—' }} ms</strong></span>
          <button @click="telemetry.openDrawer()" class="font-bold text-primary hover:underline">
            Ver logs ({{ telemetry.recentErrorsCount }} err)
          </button>
        </div>
      </div>
    </section>

    <section class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 shadow-xs">
      <div class="mb-3 flex items-center justify-between">
        <h3 class="text-sm font-bold text-on-surface">Distribución de Pedidos por Estado</h3>
        <button @click="loadData" class="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
          <span class="material-symbols-outlined text-sm" :class="{ 'animate-spin': loading }">sync</span>
          Actualizar datos
        </button>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div
          v-for="item in statusBreakdown"
          :key="item.status"
          class="rounded-xl bg-surface-container-low p-3 border border-outline-variant/30"
        >
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-on-surface truncate">{{ item.status }}</span>
            <span class="font-semibold text-primary">{{ item.count }}</span>
          </div>
          <div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-highest">
            <div class="h-full rounded-full bg-primary transition-all" :style="{ width: `${item.percent}%` }"></div>
          </div>
          <p class="mt-1 text-[10px] text-on-surface-variant">{{ item.percent }}% del total</p>
        </div>
      </div>
    </section>

    <div class="rounded-[28px] border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
      <!-- ENCABEZADO Y BOTONES DINÁMICOS -->
      <div class="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-2xl sm:text-3xl font-bold text-on-surface">Panel de Administración</h2>
          <p class="mt-1 text-sm text-on-surface-variant">Gestión del catálogo, supervisión de pedidos y usuarios.</p>
        </div>

        <div class="flex items-center gap-2">
          <button
            v-if="currentTab === 'products'"
            @click="openProductModal()"
            class="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-on-primary hover:bg-primary-container transition"
          >
            + Crear Producto
          </button>

          <button
            v-if="currentTab === 'categories'"
            @click="openCategoryModal()"
            class="rounded-xl bg-secondary px-4 py-2 text-sm font-semibold text-on-secondary hover:opacity-90 transition"
          >
            + Crear Categoría
          </button>

          <button
            @click="telemetry.openDrawer()"
            class="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface px-3.5 py-2 text-sm font-semibold text-on-surface hover:bg-surface-container transition"
          >
            <span class="material-symbols-outlined text-base text-primary">terminal</span>
            Eventos ({{ telemetry.events.length }})
          </button>
        </div>
      </div>

      <!-- PESTAÑAS (TABS) -->
      <div class="mb-6 flex flex-wrap gap-2 border-b border-outline-variant/40 pb-3">
        <button
          @click="currentTab = 'products'"
          :class="['rounded-xl px-4 py-2 text-sm font-semibold transition', currentTab === 'products' ? 'bg-primary text-on-primary shadow' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high']"
        >
          Productos ({{ products.length }})
        </button>
        <button
          @click="currentTab = 'categories'"
          :class="['rounded-xl px-4 py-2 text-sm font-semibold transition', currentTab === 'categories' ? 'bg-secondary text-on-secondary shadow' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high']"
        >
          Categorías ({{ categories.length }})
        </button>
        <button
          @click="currentTab = 'orders'"
          :class="['rounded-xl px-4 py-2 text-sm font-semibold transition', currentTab === 'orders' ? 'bg-inverse-surface text-inverse-on-surface shadow' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high']"
        >
          Pedidos ({{ orders.length }})
        </button>
        <button
          @click="currentTab = 'users'"
          :class="['rounded-xl px-4 py-2 text-sm font-semibold transition', currentTab === 'users' ? 'bg-primary-container text-on-primary shadow' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high']"
        >
          Clientes y Repartidores ({{ users.length }})
        </button>
      </div>

      <!-- TABLA DE PRODUCTOS -->
      <div v-if="currentTab === 'products'" class="overflow-x-auto rounded-xl border border-outline-variant/40">
        <table class="w-full text-left text-sm text-on-surface-variant">
          <thead class="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface border-b border-outline-variant/40">
            <tr>
              <th class="px-4 py-3 font-semibold">ID</th>
              <th class="px-4 py-3 font-semibold">Nombre</th>
              <th class="px-4 py-3 font-semibold">Precio</th>
              <th class="px-4 py-3 font-semibold">Stock</th>
              <th class="px-4 py-3 font-semibold">Categoría</th>
              <th class="px-4 py-3 font-semibold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="product in products" :key="product.product_id" class="border-b border-outline-variant/20 last:border-0 hover:bg-surface-container-low/60 transition">
              <td class="px-4 py-3 font-medium text-on-surface">{{ product.product_id }}</td>
              <td class="px-4 py-3 font-medium text-on-surface">{{ product.name }}</td>
              <td class="px-4 py-3 font-medium">${{ Number(product.price).toFixed(2) }}</td>
              <td class="px-4 py-3">
                <span :class="product.stock === 0 ? 'text-error font-bold' : 'text-on-surface'">{{ product.stock }}</span>
              </td>
              <td class="px-4 py-3">{{ getCategoryName(product.category_id) }}</td>
              <td class="px-4 py-3">
                <div class="flex justify-end gap-2">
                  <button @click="openProductModal(product)" class="rounded-lg border border-primary/20 bg-primary-fixed px-2.5 py-1.5 text-xs font-semibold text-on-primary-fixed hover:bg-primary-fixed-dim transition">Editar</button>
                  <button @click="deleteProduct(product.product_id)" class="rounded-lg border border-error/20 bg-error-container px-2.5 py-1.5 text-xs font-semibold text-on-error-container hover:opacity-80 transition">Eliminar</button>
                </div>
              </td>
            </tr>
            <tr v-if="!products.length">
              <td colspan="6" class="px-4 py-10 text-center text-on-surface-variant">No hay productos registrados en el catálogo.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- TABLA DE CATEGORÍAS -->
      <div v-if="currentTab === 'categories'" class="overflow-x-auto rounded-xl border border-outline-variant/40">
        <table class="w-full text-left text-sm text-on-surface-variant">
          <thead class="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface border-b border-outline-variant/40">
            <tr>
              <th class="px-4 py-3 font-semibold">ID</th>
              <th class="px-4 py-3 font-semibold">Nombre</th>
              <th class="px-4 py-3 font-semibold">Descripción</th>
              <th class="px-4 py-3 font-semibold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="cat in categories" :key="cat.category_id" class="border-b border-outline-variant/20 last:border-0 hover:bg-surface-container-low/60 transition">
              <td class="px-4 py-3 font-medium text-on-surface">{{ cat.category_id }}</td>
              <td class="px-4 py-3 font-medium text-on-surface">{{ cat.name }}</td>
              <td class="px-4 py-3">{{ cat.description || 'Sin descripción' }}</td>
              <td class="px-4 py-3">
                <div class="flex justify-end gap-2">
                  <button @click="openCategoryModal(cat)" class="rounded-lg border border-primary/20 bg-primary-fixed px-2.5 py-1.5 text-xs font-semibold text-on-primary-fixed hover:bg-primary-fixed-dim transition">Editar</button>
                  <button @click="deleteCategory(cat.category_id)" class="rounded-lg border border-error/20 bg-error-container px-2.5 py-1.5 text-xs font-semibold text-on-error-container hover:opacity-80 transition">Eliminar</button>
                </div>
              </td>
            </tr>
            <tr v-if="!categories.length">
              <td colspan="4" class="px-4 py-10 text-center text-on-surface-variant">No hay categorías registradas. Cree una nueva.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="currentTab === 'orders'" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="st in ['ALL', 'CREADO', 'PAGADO', 'EN_PREPARACION', 'EN_CAMINO', 'ENTREGADO', 'CANCELADO']"
              :key="st"
              @click="orderStatusFilter = st"
              :class="[
                'rounded-lg px-2.5 py-1.5 text-xs font-bold transition',
                orderStatusFilter === st ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high',
              ]"
            >
              {{ st === 'ALL' ? 'Todos' : st }}
            </button>
          </div>
          <input
            v-model="orderSearchQuery"
            type="text"
            placeholder="Buscar #ID, cliente, dirección..."
            class="w-full sm:w-64 rounded-xl border border-outline-variant bg-surface px-3 py-2 text-xs text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
          />
        </div>

        <div class="overflow-x-auto rounded-xl border border-outline-variant/40">
          <table class="w-full text-left text-sm text-on-surface-variant">
            <thead class="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface border-b border-outline-variant/40">
              <tr>
                <th class="px-4 py-3 font-semibold">ID</th>
                <th class="px-4 py-3 font-semibold">Cliente / Dirección</th>
                <th class="px-4 py-3 font-semibold">Fecha</th>
                <th class="px-4 py-3 font-semibold">Total (c/ IVA)</th>
                <th class="px-4 py-3 font-semibold">Estado</th>
                <th class="px-4 py-3 font-semibold">Transición RF-06</th>
                <th class="px-4 py-3 font-semibold text-right">Detalle</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="order in filteredOrders" :key="order.id" class="border-b border-outline-variant/20 last:border-0 hover:bg-surface-container-low/60 transition">
                <td class="px-4 py-3 font-bold text-on-surface">#{{ order.id }}</td>
                <td class="px-4 py-3">
                  <p class="font-medium text-on-surface">{{ order.customer_name || `Cliente #${order.customer_id || 'N/A'}` }}</p>
                  <p class="text-xs text-on-surface-variant truncate max-w-xs">{{ order.direccionEntrega || 'Sin dirección' }}</p>
                </td>
                <td class="px-4 py-3 text-xs">{{ new Date(order.created_at).toLocaleDateString() }}</td>
                <td class="px-4 py-3 font-bold text-on-surface">${{ Number(order.total).toFixed(2) }}</td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full border px-2.5 py-1 text-[11px] font-bold"
                    :class="{
                      'bg-tertiary-fixed text-on-tertiary-fixed-variant border-tertiary-fixed-dim': order.estado === 'CREADO',
                      'bg-secondary-container text-on-secondary-container border-secondary-fixed-dim': order.estado === 'PAGADO',
                      'bg-primary-fixed text-on-primary-fixed border-primary-fixed-dim': order.estado === 'EN_PREPARACION',
                      'bg-primary text-on-primary border-primary-container': order.estado === 'EN_CAMINO',
                      'bg-surface-container-high text-on-surface border-outline-variant': order.estado === 'ENTREGADO',
                      'bg-error-container text-on-error-container border-error/30': order.estado === 'CANCELADO',
                    }"
                  >
                    {{ order.estado }}
                  </span>
                </td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="nextSt in getAllowedNextStatuses(order.estado)"
                      :key="nextSt"
                      @click="changeOrderStatus(order.id, nextSt)"
                      class="rounded-lg border border-primary/20 bg-primary-fixed px-2 py-1 text-[11px] font-bold text-on-primary-fixed hover:bg-primary-fixed-dim transition"
                    >
                      → {{ nextSt }}
                    </button>
                    <span v-if="getAllowedNextStatuses(order.estado).length === 0" class="text-xs text-outline">
                      Final
                    </span>
                  </div>
                </td>
                <td class="px-4 py-3 text-right">
                  <button
                    @click="openOrderDetail(order.id)"
                    class="rounded-lg border border-outline-variant bg-surface px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary-fixed transition"
                  >
                    Ver
                  </button>
                </td>
              </tr>
              <tr v-if="!filteredOrders.length">
                <td colspan="7" class="px-4 py-10 text-center text-on-surface-variant">No hay pedidos que coincidan con el filtro.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-if="currentTab === 'users'" class="space-y-4">
        <div v-if="usersUsingFallback" class="flex items-start gap-2.5 rounded-xl border border-tertiary-container/30 bg-tertiary-fixed p-3.5 text-xs text-on-tertiary-fixed-variant">
          <span class="material-symbols-outlined text-base shrink-0">info</span>
          <div>
            <strong>Sin acceso directo a <code>GET /api/users</code>:</strong> Mostrando únicamente los usuarios reales vinculados a pedidos registrados en <code>/api/orders</code>.
          </div>
        </div>

        <div class="flex gap-2">
          <button
            v-for="rf in [
              { key: 'all', label: 'Todos' },
              { key: 'client', label: 'Clientes' },
              { key: 'repartidor', label: 'Repartidores' },
            ]"
            :key="rf.key"
            @click="userRoleFilter = rf.key"
            :class="[
              'rounded-lg px-3 py-1.5 text-xs font-bold transition',
              userRoleFilter === rf.key ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high',
            ]"
          >
            {{ rf.label }}
          </button>
        </div>

        <div class="overflow-x-auto rounded-xl border border-outline-variant/40">
          <table class="w-full text-left text-sm text-on-surface-variant">
            <thead class="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface border-b border-outline-variant/40">
              <tr>
                <th class="px-4 py-3 font-semibold">ID</th>
                <th class="px-4 py-3 font-semibold">Nombre</th>
                <th class="px-4 py-3 font-semibold">Correo</th>
                <th class="px-4 py-3 font-semibold">Teléfono</th>
                <th class="px-4 py-3 font-semibold">Rol</th>
                <th class="px-4 py-3 font-semibold">Pedidos / Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="u in filteredUsers" :key="`${u.role_id}-${u.user_id}`" class="border-b border-outline-variant/20 last:border-0 hover:bg-surface-container-low/60 transition">
                <td class="px-4 py-3 font-medium text-on-surface">#{{ u.user_id }}</td>
                <td class="px-4 py-3 font-semibold text-on-surface">{{ u.full_name }}</td>
                <td class="px-4 py-3 text-xs">{{ u.email }}</td>
                <td class="px-4 py-3 text-xs">{{ u.phone || 'N/A' }}</td>
                <td class="px-4 py-3">
                  <span
                    class="rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase"
                    :class="Number(u.role_id) === 3 ? 'bg-primary-fixed text-on-primary-fixed' : 'bg-secondary-container text-on-secondary-container'"
                  >
                    {{ u.role_name || (Number(u.role_id) === 3 ? 'repartidor' : 'cliente') }}
                  </span>
                </td>
                <td class="px-4 py-3 text-xs">
                  <span class="font-semibold text-on-surface">{{ u.ordersCount ?? 0 }} pedido(s)</span>
                  <span v-if="u.totalSpent" class="ml-1 text-on-surface-variant">(Total: ${{ Number(u.totalSpent).toFixed(2) }})</span>
                </td>
              </tr>
              <tr v-if="!filteredUsers.length">
                <td colspan="6" class="px-4 py-10 text-center text-on-surface-variant">No hay usuarios para mostrar.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div v-if="showOrderDetailModal" class="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 backdrop-blur-xs p-4">
      <div class="w-full max-w-lg rounded-2xl bg-surface-container-lowest p-6 shadow-xl border border-outline-variant/40">
        <div class="mb-4 flex items-center justify-between border-b border-outline-variant/30 pb-3">
          <h3 class="text-xl font-bold text-on-surface">
            Detalle del Pedido #{{ selectedOrderDetail?.id || '...' }}
          </h3>
          <button @click="showOrderDetailModal = false" class="text-outline hover:text-on-surface transition">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <div v-if="loadingOrderDetail" class="py-8 text-center text-sm text-on-surface-variant">Cargando detalle...</div>
        <div v-else-if="selectedOrderDetail" class="space-y-4 text-sm">
          <div class="grid grid-cols-2 gap-3 rounded-xl bg-surface-container-low p-3 text-xs">
            <div>
              <span class="text-on-surface-variant">Estado Actual:</span>
              <p class="font-bold text-primary">{{ selectedOrderDetail.estado }}</p>
            </div>
            <div>
              <span class="text-on-surface-variant">Total (c/ IVA):</span>
              <p class="font-bold text-on-surface">${{ Number(selectedOrderDetail.total || 0).toFixed(2) }}</p>
            </div>
            <div>
              <span class="text-on-surface-variant">Subtotal:</span>
              <p class="font-semibold text-on-surface">${{ Number(selectedOrderDetail.subtotal || 0).toFixed(2) }}</p>
            </div>
            <div>
              <span class="text-on-surface-variant">Fecha:</span>
              <p class="font-semibold text-on-surface">{{ new Date(selectedOrderDetail.created_at).toLocaleString() }}</p>
            </div>
          </div>

          <div>
            <h4 class="mb-2 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Ítems del Pedido</h4>
            <div class="rounded-xl border border-outline-variant/40 divide-y divide-outline-variant/20">
              <div
                v-for="(item, idx) in selectedOrderDetail.items"
                :key="idx"
                class="flex items-center justify-between px-3 py-2 text-xs"
              >
                <span class="font-medium text-on-surface">Producto #{{ item.product_id }} × {{ item.quantity }}</span>
                <span class="font-bold text-on-surface">${{ Number(item.subtotal || item.unit_price * item.quantity || 0).toFixed(2) }}</span>
              </div>
              <div v-if="!selectedOrderDetail.items?.length" class="p-3 text-xs text-on-surface-variant text-center">
                No se encontraron ítems asociados.
              </div>
            </div>
          </div>

          <div v-if="['PAGADO', 'EN_PREPARACION'].includes(selectedOrderDetail.estado)" class="space-y-2 border-t border-outline-variant/30 pt-4">
            <h4 class="text-xs font-bold uppercase tracking-wider text-on-surface-variant">Asignar Repartidor</h4>
            <div class="flex gap-2">
              <select v-model="selectedDriverId" class="min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface">
                <option value="">Selecciona un repartidor disponible</option>
                <option v-for="driver in drivers" :key="driver.id" :value="String(driver.id)">
                  {{ driver.name }} · {{ driver.phone }}
                </option>
              </select>
              <button
                type="button"
                :disabled="!selectedDriverId"
                @click="assignSelectedDriver"
                class="rounded-xl bg-secondary px-3 py-2 text-xs font-bold text-on-secondary disabled:cursor-not-allowed disabled:opacity-50"
              >
                Asignar
              </button>
            </div>
            <p v-if="selectedOrderDetail.driverId" class="text-xs text-on-surface-variant">
              Este pedido ya tiene un repartidor asignado.
            </p>
            <p v-else-if="drivers.length === 0" class="text-xs text-on-surface-variant">
              No hay repartidores disponibles en este momento.
            </p>
          </div>

          <div v-if="getAllowedNextStatuses(selectedOrderDetail.estado).length" class="pt-2">
            <h4 class="mb-2 text-xs font-bold uppercase tracking-wider text-on-surface-variant">Ejecutar Transición RF-06</h4>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="nextSt in getAllowedNextStatuses(selectedOrderDetail.estado)"
                :key="nextSt"
                @click="changeOrderStatus(selectedOrderDetail.id, nextSt)"
                class="rounded-xl bg-primary-fixed px-3 py-1.5 text-xs font-bold text-on-primary-fixed hover:bg-primary-fixed-dim transition"
              >
                → {{ nextSt }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- MODAL DE PRODUCTO -->
    <div v-if="showProductModal" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
      <div class="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
        <div class="mb-4 flex items-center justify-between">
          <h3 class="text-xl font-bold text-slate-800">{{ editingProduct?.product_id ? 'Editar Producto' : 'Nuevo Producto' }}</h3>
          <button @click="showProductModal = false" class="text-slate-400 hover:text-slate-600 transition"><span class="material-symbols-outlined">close</span></button>
        </div>

        <form @submit.prevent="saveProduct" class="space-y-4">
          <div>
            <label class="mb-1 block text-sm font-semibold text-slate-700">Nombre del Producto</label>
            <input v-model="productForm.name" required class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-semibold text-slate-700">Descripción</label>
            <textarea v-model="productForm.description" rows="3" class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition"></textarea>
          </div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label class="mb-1 block text-sm font-semibold text-slate-700">Precio (Sin IVA)</label>
              <input v-model.number="productForm.price" type="number" min="0.01" step="0.01" required class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition" />
            </div>
            <div>
              <label class="mb-1 block text-sm font-semibold text-slate-700">Stock Inicial</label>
              <input v-model.number="productForm.stock" type="number" min="0" required class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition" />
            </div>
          </div>
          <div>
            <label class="mb-1 block text-sm font-semibold text-slate-700">Categoría</label>
            <select v-model="productForm.category_id" required class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition">
              <option value="" disabled>Seleccione una categoría</option>
              <option v-for="cat in categories" :key="cat.category_id" :value="cat.category_id">{{ cat.name }}</option>
            </select>
            <p v-if="!categories.length" class="mt-1 text-xs text-red-500">Debe crear una categoría primero.</p>
          </div>
          <div>
            <label class="mb-1 block text-sm font-semibold text-slate-700">URL de Imagen (Opcional)</label>
            <input v-model="productForm.image_url" class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition" />
          </div>

          <div class="flex justify-end gap-2 pt-4">
            <button type="button" @click="showProductModal = false" class="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition">Cancelar</button>
            <button type="submit" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 transition">Guardar Producto</button>
          </div>
        </form>
      </div>
    </div>

    <!-- MODAL DE CATEGORÍA -->
    <div v-if="showCategoryModal" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
      <div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div class="mb-4 flex items-center justify-between">
          <h3 class="text-xl font-bold text-slate-800">{{ editingCategory?.category_id ? 'Editar Categoría' : 'Nueva Categoría' }}</h3>
          <button @click="showCategoryModal = false" class="text-slate-400 hover:text-slate-600 transition"><span class="material-symbols-outlined">close</span></button>
        </div>

        <form @submit.prevent="saveCategory" class="space-y-4">
          <div>
            <label class="mb-1 block text-sm font-semibold text-slate-700">Nombre de la Categoría</label>
            <input v-model="categoryForm.name" required class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-emerald-500 focus:bg-white transition" />
          </div>
          <div>
            <label class="mb-1 block text-sm font-semibold text-slate-700">Descripción</label>
            <textarea v-model="categoryForm.description" rows="3" class="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700 outline-none focus:border-emerald-500 focus:bg-white transition"></textarea>
          </div>

          <div class="flex justify-end gap-2 pt-4">
            <button type="button" @click="showCategoryModal = false" class="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition">Cancelar</button>
            <button type="submit" class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-700 transition">Guardar Categoría</button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>