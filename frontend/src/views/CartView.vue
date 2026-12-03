<script setup>
import { useCartStore } from '../stores/cart';
import { useRouter } from 'vue-router';

const cart = useCartStore();
const router = useRouter();

const irAlCheckout = () => {
  if (cart.items.length > 0) {
    router.push('/checkout');
  }
};
</script>

<template>
  <div class="max-w-6xl mx-auto p-2 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <h1 class="text-2xl sm:text-3xl font-bold text-slate-800">Carrito de Compras</h1>
        <p class="text-xs sm:text-sm text-slate-500">Revisa tus productos antes de confirmar el pedido.</p>
      </div>
      <div class="flex items-center gap-4">
        <button
          v-if="cart.items.length > 0"
          @click="cart.clear()"
          class="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
        >
          Vaciar carrito
        </button>
        <router-link to="/catalog" class="text-blue-600 text-sm font-semibold hover:underline">
          &larr; Seguir comprando
        </router-link>
      </div>
    </div>

    <div v-if="cart.items.length === 0" class="text-center py-16 bg-white rounded-2xl shadow-sm border border-slate-200">
      <span class="material-symbols-outlined text-6xl text-slate-400 mb-3">shopping_cart</span>
      <p class="text-slate-600 mb-4 text-lg font-medium">Tu carrito está vacío.</p>
      <router-link to="/catalog" class="inline-block bg-blue-600 text-white px-5 py-2.5 rounded-xl font-semibold hover:bg-blue-700 transition">
        Explorar catálogo
      </router-link>
    </div>

    <div v-else class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div class="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 overflow-x-auto">
        <table class="w-full text-left text-sm text-slate-600">
          <thead class="bg-slate-50 text-slate-700 uppercase font-semibold text-xs border-b border-slate-200">
            <tr>
              <th class="p-4">Producto</th>
              <th class="p-4 text-center">Cant.</th>
              <th class="p-4 text-right">P. Sin IVA</th>
              <th class="p-4 text-right">P. Con IVA (13%)</th>
              <th class="p-4 text-right">Subtotal Neto</th>
              <th class="p-4 text-center">Acción</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="item in cart.items" :key="item.product.product_id">
              <td class="p-4">
                <p class="font-semibold text-slate-900">{{ item.product.name }}</p>
                <p class="text-xs text-slate-400">Stock disponible: {{ item.product.stock }}</p>
              </td>
              <td class="p-4 text-center">
                <div class="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                  <button
                    @click="cart.updateQuantity(item.product.product_id, item.quantity - 1)"
                    class="px-3 py-1 text-slate-600 hover:bg-slate-200 rounded-l cursor-pointer"
                  >-</button>
                  <span class="px-3 py-1 font-bold text-slate-800">{{ item.quantity }}</span>
                  <button
                    @click="cart.updateQuantity(item.product.product_id, item.quantity + 1)"
                    :disabled="item.quantity >= Number(item.product.stock || 0)"
                    class="px-3 py-1 text-slate-600 hover:bg-slate-200 rounded-r cursor-pointer disabled:opacity-40"
                  >+</button>
                </div>
              </td>
              <td class="p-4 text-right">${{ Number(item.product.price || 0).toFixed(2) }}</td>
              <td class="p-4 text-right text-blue-600 font-medium">${{ Number((Number(item.product.price || 0) * 1.13).toFixed(2)) }}</td>
              <td class="p-4 text-right font-bold text-slate-900">
                ${{ (Number(item.product.price || 0) * item.quantity).toFixed(2) }}
              </td>
              <td class="p-4 text-center">
                <button @click="cart.removeItem(item.product.product_id)" class="text-red-500 hover:text-red-700 font-medium cursor-pointer">
                  Eliminar
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 h-fit space-y-4">
        <h2 class="text-xl font-bold text-slate-800 border-b border-slate-100 pb-3">Resumen de la Orden</h2>
        <div class="flex justify-between text-slate-600 text-sm">
          <span>Subtotal Neto:</span>
          <span>${{ cart.subtotalSinIva.toFixed(2) }}</span>
        </div>
        <div class="flex justify-between text-slate-600 text-sm">
          <span>IVA Calculado (13%):</span>
          <span>${{ cart.montoIva.toFixed(2) }}</span>
        </div>
        <div class="border-t border-slate-100 pt-3 flex justify-between font-bold text-lg text-slate-900">
          <span>Total a Pagar:</span>
          <span class="text-emerald-600">${{ cart.totalConIva.toFixed(2) }}</span>
        </div>
        <button
          @click="irAlCheckout"
          class="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-xl transition cursor-pointer shadow-sm"
        >
          Continuar con el Pedido
        </button>
      </div>
    </div>
  </div>
</template>
