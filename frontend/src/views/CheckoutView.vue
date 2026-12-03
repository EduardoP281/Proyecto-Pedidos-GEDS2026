<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useCartStore } from '../stores/cart';
import { useAuthStore } from '../stores/auth';
import { ordersService } from '../services/orders';
import {
  validateAddress,
  validateFullName,
  validateLocationText,
  validateOptionalNotes,
  validatePhone,
} from '../utils/validators';

const cart = useCartStore();
const authStore = useAuthStore();
const router = useRouter();

const loading = ref(false);
const errorMessage = ref('');

const form = ref({
  nombre: '',
  direccion: '',
  ciudad: '',
  referencia: '',
  telefono: '',
  metodoPago: 'Efectivo contra entrega',
  notas: '',
});

const touched = ref({
  nombre: false,
  direccion: false,
  ciudad: false,
  referencia: false,
  telefono: false,
  notas: false,
});

const fieldErrors = computed(() => ({
  nombre: touched.value.nombre ? validateFullName(form.value.nombre) : '',
  direccion: touched.value.direccion ? validateAddress(form.value.direccion) : '',
  ciudad: touched.value.ciudad ? validateLocationText(form.value.ciudad, 'La ciudad o municipio', true) : '',
  referencia: touched.value.referencia ? validateOptionalNotes(form.value.referencia) : '',
  telefono: touched.value.telefono ? validatePhone(form.value.telefono) : '',
  notas: touched.value.notas ? validateOptionalNotes(form.value.notas) : '',
}));

const hydrateFromProfile = (user) => {
  if (!user) return;
  if (!form.value.nombre) form.value.nombre = user.full_name || '';
  if (!form.value.telefono) form.value.telefono = user.phone || '';
  if (!form.value.direccion) form.value.direccion = user.address?.street || user.default_address?.street || '';
  if (!form.value.ciudad) form.value.ciudad = user.address?.city || user.default_address?.city || '';
  if (!form.value.referencia) form.value.referencia = user.address?.reference_point || user.default_address?.reference_point || '';
};

onMounted(async () => {
  hydrateFromProfile(authStore.user);
  const freshUser = await authStore.fetchProfile();
  hydrateFromProfile(freshUser);
});

const procesarPedido = async () => {
  if (cart.items.length === 0) return;
  errorMessage.value = '';

  Object.keys(touched.value).forEach((key) => {
    touched.value[key] = true;
  });

  const errs = [
    validateFullName(form.value.nombre),
    validateAddress(form.value.direccion),
    validateLocationText(form.value.ciudad, 'La ciudad o municipio', true),
    validateOptionalNotes(form.value.referencia),
    validatePhone(form.value.telefono),
    validateOptionalNotes(form.value.notas),
  ].filter(Boolean);

  if (errs.length > 0) {
    errorMessage.value = errs[0];
    return;
  }

  loading.value = true;

  const direccionCompleta = [
    form.value.direccion.trim(),
    form.value.ciudad.trim(),
    form.value.referencia ? `Ref: ${form.value.referencia.trim()}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const payload = {
    direccionEntrega: direccionCompleta,
    telefonoContacto: form.value.telefono.trim(),
    nombreDestinatario: form.value.nombre.trim(),
    metodoPago: form.value.metodoPago,
    notas: form.value.notas.trim(),
    deliveryAddress: {
      ...(authStore.user?.address || {}),
      street: form.value.direccion.trim(),
      city: form.value.ciudad.trim(),
      reference_point: form.value.referencia.trim(),
    },
    deliveryPhone: form.value.telefono.trim(),
    items: cart.items.map((item) => ({
      productId: item.product.product_id,
      quantity: item.quantity,
    })),
  };

  try {
    const res = await ordersService.createOrder(payload);
    const orderId = res.data?.id || res.data?.order_id || res.data?.data?.id || res.data?.data?.order_id || '';
    cart.clear();
    router.push({ name: 'OrderConfirmation', query: { orderId } });
  } catch (error) {
    errorMessage.value =
      error.response?.data?.error?.message ||
      error.response?.data?.message ||
      error.message ||
      'Error al procesar el pedido.';
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div class="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-5 gap-6 py-2">
    <div class="lg:col-span-3 p-6 bg-white rounded-2xl shadow-sm border border-slate-200">
      <div class="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
        <div>
          <h1 class="text-2xl font-bold text-slate-800">Confirmar Pedido</h1>
          <p class="text-xs text-slate-500 mt-1">Verifica tus datos reales de contacto y entrega.</p>
        </div>
        <router-link to="/cart" class="text-xs font-semibold text-blue-600 hover:underline">
          &larr; Editar carrito
        </router-link>
      </div>

      <div v-if="errorMessage" class="mb-5 flex items-center gap-2 p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">
        <span class="material-symbols-outlined text-lg shrink-0">error</span>
        <span>{{ errorMessage }}</span>
      </div>

      <div v-if="cart.items.length === 0" class="py-10 text-center space-y-3">
        <p class="text-sm text-slate-600">No tienes productos en tu carrito para realizar un pedido.</p>
        <router-link to="/catalog" class="inline-block rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700">
          Ir al catálogo
        </router-link>
      </div>

      <form v-else @submit.prevent="procesarPedido" novalidate class="space-y-4">
        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_name">
            Nombre del Destinatario *
          </label>
          <input
            id="checkout_name"
            v-model="form.nombre"
            type="text"
            placeholder="Nombre y apellido de quien recibe"
            @blur="touched.nombre = true"
            :class="[
              'w-full border rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none',
              fieldErrors.nombre ? 'border-red-500 focus:ring-red-200' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-200',
            ]"
          />
          <p v-if="fieldErrors.nombre" class="mt-1 text-xs font-medium text-red-600">{{ fieldErrors.nombre }}</p>
        </div>

        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_address">
            Dirección Física de Entrega *
          </label>
          <textarea
            id="checkout_address"
            v-model="form.direccion"
            rows="2"
            placeholder="Colonia o residencial, calle/avenida, número de casa o local"
            @blur="touched.direccion = true"
            :class="[
              'w-full border rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none',
              fieldErrors.direccion ? 'border-red-500 focus:ring-red-200' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-200',
            ]"
          ></textarea>
          <p v-if="fieldErrors.direccion" class="mt-1 text-xs font-medium text-red-600">{{ fieldErrors.direccion }}</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_city">
              Ciudad / Municipio *
            </label>
            <input
              id="checkout_city"
              v-model="form.ciudad"
              type="text"
              placeholder="Ciudad o municipio"
              @blur="touched.ciudad = true"
              :class="[
                'w-full border rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none',
                fieldErrors.ciudad ? 'border-red-500 focus:ring-red-200' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-200',
              ]"
            />
            <p v-if="fieldErrors.ciudad" class="mt-1 text-xs font-medium text-red-600">{{ fieldErrors.ciudad }}</p>
          </div>

          <div>
            <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_phone">
              Teléfono de Contacto *
            </label>
            <input
              id="checkout_phone"
              v-model="form.telefono"
              type="tel"
              placeholder="Ej. +503 7412-8930"
              @blur="touched.telefono = true"
              :class="[
                'w-full border rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none',
                fieldErrors.telefono ? 'border-red-500 focus:ring-red-200' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-200',
              ]"
            />
            <p v-if="fieldErrors.telefono" class="mt-1 text-xs font-medium text-red-600">{{ fieldErrors.telefono }}</p>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_ref">
              Punto de Referencia (Opcional)
            </label>
            <input
              id="checkout_ref"
              v-model="form.referencia"
              type="text"
              placeholder="Frente a parque, portón..."
              @blur="touched.referencia = true"
              :class="[
                'w-full border rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none',
                fieldErrors.referencia ? 'border-red-500 focus:ring-red-200' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-200',
              ]"
            />
            <p v-if="fieldErrors.referencia" class="mt-1 text-xs font-medium text-red-600">{{ fieldErrors.referencia }}</p>
          </div>

          <div>
            <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_payment">
              Método de Pago
            </label>
            <select
              id="checkout_payment"
              v-model="form.metodoPago"
              class="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:border-blue-500 focus:ring-blue-200 focus:outline-none"
            >
              <option value="Efectivo contra entrega">Efectivo contra entrega</option>
            </select>
          </div>
        </div>

        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1" for="checkout_notes">
            Indicaciones para el Repartidor (Opcional)
          </label>
          <input
            id="checkout_notes"
            v-model="form.notas"
            type="text"
            placeholder="Horario sugerido o indicación para la entrega"
            @blur="touched.notas = true"
            :class="[
              'w-full border rounded-xl px-3.5 py-2.5 text-sm focus:ring-2 focus:outline-none',
              fieldErrors.notas ? 'border-red-500 focus:ring-red-200' : 'border-slate-300 focus:border-blue-500 focus:ring-blue-200',
            ]"
          />
          <p v-if="fieldErrors.notas" class="mt-1 text-xs font-medium text-red-600">{{ fieldErrors.notas }}</p>
        </div>

        <button
          type="submit"
          :disabled="loading || cart.items.length === 0"
          class="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3.5 rounded-xl transition duration-200 disabled:opacity-50 cursor-pointer shadow-sm"
        >
          {{ loading ? 'Registrando pedido...' : 'Confirmar y Enviar Pedido' }}
        </button>
      </form>
    </div>

    <div class="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 h-fit space-y-4">
      <h2 class="text-lg font-bold text-slate-800 border-b border-slate-100 pb-3">Detalle de Productos</h2>

      <ul class="divide-y divide-slate-100 text-sm max-h-64 overflow-y-auto">
        <li v-for="item in cart.items" :key="item.product.product_id" class="py-2.5 flex justify-between gap-2">
          <div>
            <p class="font-semibold text-slate-800">{{ item.product.name }}</p>
            <p class="text-xs text-slate-500">{{ item.quantity }} &times; ${{ Number(item.product.price || 0).toFixed(2) }}</p>
          </div>
          <span class="font-bold text-slate-900">
            ${{ (Number(item.product.price || 0) * item.quantity).toFixed(2) }}
          </span>
        </li>
      </ul>

      <div class="bg-slate-50 p-4 rounded-xl space-y-2 text-sm text-slate-700 border border-slate-200">
        <div class="flex justify-between"><span>Subtotal (Neto):</span><span>${{ cart.subtotalSinIva.toFixed(2) }}</span></div>
        <div class="flex justify-between"><span>IVA (13%):</span><span>${{ cart.montoIva.toFixed(2) }}</span></div>
        <div class="flex justify-between font-bold text-base text-slate-900 border-t border-slate-200 pt-2">
          <span>Total a Pagar:</span><span class="text-emerald-600">${{ cart.totalConIva.toFixed(2) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>