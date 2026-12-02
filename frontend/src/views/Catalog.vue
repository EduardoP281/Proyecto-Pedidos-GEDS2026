<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import api from '../services/api';
import { useCartStore } from '../stores/cart';
import { useAuthStore } from '../stores/auth';
import { useNotificationsStore } from '../stores/notifications';

const router = useRouter();
const cart = useCartStore();
const authStore = useAuthStore();
const notifications = useNotificationsStore();

const products = ref([]);
const categories = ref([]);
const selectedCategory = ref('');
const searchTerm = ref('');
const loading = ref(true);
const feedbackMessage = ref('');
const feedbackType = ref('success');
let feedbackTimer = null;

const isGuest = computed(() => !authStore.isAuthenticated);
const isClient = computed(() => Number(authStore.userRole) === 1);

const showFeedback = (msg, type = 'success') => {
  feedbackMessage.value = msg;
  feedbackType.value = type;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    feedbackMessage.value = '';
  }, 3000);
};

const loadData = async () => {
  loading.value = true;
  try {
    const catRes = await api.getCategories();
    if (catRes?.data?.success) {
      categories.value = catRes.data.data || [];
    }
    await fetchProducts();
  } catch {
    categories.value = [];
    products.value = [];
  } finally {
    loading.value = false;
  }
};

const fetchProducts = async () => {
  try {
    const prodRes = await api.getProducts(selectedCategory.value);
    if (prodRes?.data?.success) {
      products.value = prodRes.data.data || [];
    } else {
      products.value = [];
    }
  } catch {
    products.value = [];
  }
};

const filteredProducts = computed(() => {
  const term = searchTerm.value.trim().toLowerCase();
  if (!term) return products.value;
  return products.value.filter((product) =>
    `${product.name || ''} ${product.description || ''}`.toLowerCase().includes(term)
  );
});

const getCartQty = (productId) => {
  const found = cart.items.find((i) => i.product?.product_id === productId);
  return found ? Number(found.quantity || 0) : 0;
};

const addToCart = (product) => {
  const ok = cart.addItem(product, 1);
  if (!ok) {
    showFeedback(`Stock máximo alcanzado para "${product.name}".`, 'error');
  } else {
    showFeedback(`"${product.name}" agregado al carrito.`, 'success');
  }
};

const priceWithVAT = (value) => Number((Number(value || 0) * 1.13).toFixed(2));

watch(
  () => notifications.lastOrderEvent,
  (event) => {
    if (event?.type === 'order:created' || event?.status === 'CANCELADO') {
      fetchProducts();
    }
  }
);

onMounted(() => {
  loadData();
});
</script>

<template>
  <div class="rounded-[28px] border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
    <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
      <div>
        <h2 class="text-2xl sm:text-3xl font-bold text-slate-800">Catálogo de Productos</h2>
        <p class="mt-1 text-sm text-slate-500">
          Explora los productos disponibles con stock actualizado y realiza tu pedido al instante.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-3">
        <div class="flex min-w-[240px] flex-1 sm:flex-none items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500">
          <span class="material-symbols-outlined text-base">search</span>
          <input
            v-model="searchTerm"
            placeholder="Buscar producto..."
            class="w-full border-0 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        <button
          v-if="isClient"
          @click="router.push('/cart')"
          class="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition shadow-xs cursor-pointer"
        >
          <span class="material-symbols-outlined text-lg">shopping_cart</span>
          <span>Carrito ({{ cart.totalItemsCount }})</span>
          <span v-if="cart.totalConIva > 0" class="rounded-lg bg-white/20 px-2 py-0.5 text-xs">
            ${{ cart.totalConIva.toFixed(2) }}
          </span>
        </button>
      </div>
    </div>

    <div
      v-if="feedbackMessage"
      :class="[
        'flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold',
        feedbackType === 'error'
          ? 'border-red-200 bg-red-50 text-red-700'
          : 'border-emerald-200 bg-emerald-50 text-emerald-700',
      ]"
    >
      <span>{{ feedbackMessage }}</span>
      <router-link v-if="feedbackType === 'success' && isClient" to="/cart" class="underline ml-3 shrink-0">
        Ir al carrito &rarr;
      </router-link>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
      <div class="flex flex-wrap gap-2">
        <button
          @click="selectedCategory = ''; fetchProducts()"
          :class="[
            'rounded-lg px-3 py-1.5 text-sm font-medium transition cursor-pointer',
            selectedCategory === '' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200',
          ]"
        >
          Todos
        </button>
        <button
          v-for="cat in categories"
          :key="cat.category_id"
          @click="selectedCategory = String(cat.category_id); fetchProducts()"
          :class="[
            'rounded-lg px-3 py-1.5 text-sm font-medium transition cursor-pointer',
            String(selectedCategory) === String(cat.category_id)
              ? 'bg-blue-600 text-white'
              : 'bg-white text-slate-600 border border-slate-200',
          ]"
        >
          {{ cat.name }}
        </button>
      </div>

      <div class="text-sm text-slate-500">Mostrando {{ filteredProducts.length }} productos</div>
    </div>

    <div v-if="loading" class="py-16 text-center text-sm text-slate-500">Cargando catálogo...</div>

    <div v-else-if="filteredProducts.length" class="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      <article
        v-for="product in filteredProducts"
        :key="product.product_id"
        class="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
      >
        <div>
          <div class="flex h-44 items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400">
            <img v-if="product.image_url" :src="product.image_url" alt="Imagen del producto" class="h-full w-full object-cover" />
            <span v-else class="material-symbols-outlined text-5xl">inventory_2</span>
          </div>

          <div class="space-y-3 p-4">
            <div class="flex items-start justify-between gap-2">
              <h3 class="text-lg font-bold text-slate-900">{{ product.name }}</h3>
              <span
                :class="product.stock > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'"
                class="rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0"
              >
                {{ product.stock > 0 ? 'Disponible' : 'Sin stock' }}
              </span>
            </div>

            <p class="text-sm text-slate-600 line-clamp-3">{{ product.description }}</p>

            <div class="space-y-1 text-sm text-slate-700">
              <div class="flex justify-between"><span>Sin IVA</span><strong>${{ Number(product.price).toFixed(2) }}</strong></div>
              <div class="flex justify-between"><span>Con IVA</span><strong>${{ priceWithVAT(product.price).toFixed(2) }}</strong></div>
              <div class="flex justify-between">
                <span>Stock</span>
                <span :class="product.stock === 0 ? 'text-red-600 font-semibold' : 'text-emerald-600 font-semibold'">
                  {{ product.stock }}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div class="p-4 pt-0">
          <button
            v-if="isClient"
            class="w-full rounded-xl bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 transition cursor-pointer"
            :disabled="product.stock === 0 || getCartQty(product.product_id) >= product.stock"
            @click="addToCart(product)"
          >
            {{
              product.stock === 0
                ? 'Agotado'
                : getCartQty(product.product_id) > 0
                  ? `Agregar otro (${getCartQty(product.product_id)} en carrito)`
                  : 'Agregar al carrito'
            }}
          </button>
          <button
            v-else-if="isGuest"
            class="w-full rounded-xl border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100 transition cursor-pointer"
            @click="router.push('/login')"
          >
            Iniciar sesión para comprar
          </button>
        </div>
      </article>
    </div>

    <div v-else class="mt-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-10 py-16 text-center text-slate-500">
      <div class="mb-4 flex justify-center">
        <span class="material-symbols-outlined text-5xl text-slate-400">shopping_cart</span>
      </div>
      <p class="text-lg font-semibold text-slate-700">No se encontraron productos</p>
      <button
        @click="selectedCategory = ''; searchTerm = ''; fetchProducts()"
        class="mt-4 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
      >
        Restablecer filtros
      </button>
    </div>
  </div>
</template>
