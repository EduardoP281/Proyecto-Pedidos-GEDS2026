import { defineStore } from 'pinia';

const getStorageKey = (explicitUserId = null) => {
  if (explicitUserId !== null && explicitUserId !== undefined) {
    return `cart_items_user_${explicitUserId}`;
  }
  try {
    const rawUser = localStorage.getItem('user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      const uid = parsed?.user_id ?? parsed?.id;
      if (uid) return `cart_items_user_${uid}`;
    }
  } catch {
    // Ignorar error de lectura de localStorage
  }
  return 'cart_items_guest';
};

const readCart = (explicitUserId = null) => {
  try {
    const key = getStorageKey(explicitUserId);
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const useCartStore = defineStore('cart', {
  state: () => ({
    items: readCart(),
    activeKey: getStorageKey(),
  }),
  getters: {
    itemCount: (state) => state.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    totalItemsCount: (state) => state.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    subtotalSinIva: (state) => state.items.reduce(
      (sum, item) => sum + Number(item.product?.price || 0) * Number(item.quantity || 0),
      0
    ),
    montoIva: (state) => Number((state.items.reduce(
      (sum, item) => sum + Number(item.product?.price || 0) * Number(item.quantity || 0),
      0
    ) * 0.13).toFixed(2)),
    totalConIva: (state) => Number((state.subtotalSinIva * 1.13).toFixed(2)),
    subtotal: (state) => state.subtotalSinIva,
    tax: (state) => state.montoIva,
    total: (state) => state.totalConIva,
    itemsWithPriceWithVAT: (state) => state.items.map((item) => ({
      ...item,
      priceWithVAT: Number((Number(item.product?.price || 0) * 1.13).toFixed(2)),
      priceWithoutVAT: Number(Number(item.product?.price || 0).toFixed(2)),
    })),
  },
  actions: {
    syncForUser(userId = null) {
      const nextKey = getStorageKey(userId);
      this.activeKey = nextKey;
      this.items = readCart(userId);
    },
    persist() {
      const key = getStorageKey();
      this.activeKey = key;
      localStorage.setItem(key, JSON.stringify(this.items));
    },
    addItem(product, quantity = 1) {
      if (!product) return false;

      // Garantizar que leemos el carrito del usuario activo antes de modificar
      const currentKey = getStorageKey();
      if (this.activeKey !== currentKey) {
        this.syncForUser();
      }

      const existing = this.items.find((item) => item.product.product_id === product.product_id);
      const qtyToAdd = Number(quantity) || 1;
      const stockLimit = Number(product.stock || 0);

      if (existing) {
        const newQty = existing.quantity + qtyToAdd;
        if (newQty > stockLimit) return false;
        existing.quantity = newQty;
      } else {
        if (qtyToAdd > stockLimit) return false;
        this.items.push({ product, quantity: qtyToAdd });
      }

      this.persist();
      return true;
    },
    removeItem(productId) {
      this.items = this.items.filter((item) => item.product.product_id !== productId);
      this.persist();
    },
    updateQuantity(productId, quantity) {
      const item = this.items.find((entry) => entry.product.product_id === productId);
      if (!item) return false;

      const q = Number(quantity);
      if (!Number.isInteger(q) || q < 1) return false;
      if (q > Number(item.product.stock || 0)) return false;

      item.quantity = q;
      this.persist();
      return true;
    },
    clear() {
      this.items = [];
      this.persist();
    },
  },
});