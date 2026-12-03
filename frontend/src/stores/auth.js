import { defineStore } from 'pinia';
import api from '../services/api';
import { useNotificationsStore } from './notifications';
import { useCartStore } from './cart';

const ROLE_IDS = { CLIENT: 1, ADMIN: 2, DRIVER: 3 };
const unwrapResponse = (response) => response.data?.data ?? response.data;

const normalizeUser = (user, profile = user?.profile) => {
  if (!user) return null;

  const rawAddress = profile?.address ?? user.address ?? null;
  const defaultAddrObj = user.default_address ?? null;

  const addressLine =
    typeof rawAddress === 'string'
      ? rawAddress
      : rawAddress && typeof rawAddress === 'object'
        ? [rawAddress.street, rawAddress.exteriorNumber, rawAddress.interiorNumber, rawAddress.neighborhood]
            .filter(Boolean)
            .join(', ')
        : defaultAddrObj?.address_line ?? user.address_line ?? '';

  const city =
    defaultAddrObj?.city ??
    (typeof rawAddress === 'object' ? rawAddress?.city : null) ??
    user.city ??
    '';

  const department =
    defaultAddrObj?.department ??
    (typeof rawAddress === 'object' ? rawAddress?.state || rawAddress?.department : null) ??
    user.department ??
    '';

  const referencePoint =
    defaultAddrObj?.reference_point ??
    (typeof rawAddress === 'object' ? rawAddress?.reference_point || rawAddress?.referencePoint : null) ??
    user.reference_point ??
    '';

  return {
    ...user,
    user_id: user.user_id ?? user.id,
    full_name: user.full_name ?? user.name ?? '',
    role_id: Number(user.role_id) || ROLE_IDS[user.role] || 1,
    phone: profile?.phone ?? user.phone ?? '',
    address: addressLine,
    address_line: addressLine,
    city,
    department,
    reference_point: referencePoint,
    default_address: {
      ...(defaultAddrObj || {}),
      address_line: addressLine,
      city,
      department,
      reference_point: referencePoint,
    },
  };
};

const readStoredUser = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('token') || null,
    user: readStoredUser(),
    loading: false,
    error: null,
  }),
  getters: {
    isAuthenticated: (state) => !!state.token,
    userRole: (state) => state.user?.role_id || null,
  },
  actions: {
    async login(credentials) {
      this.loading = true;
      this.error = null;
      try {
        const response = await api.post('/auth/login', credentials);
        const payload = unwrapResponse(response);
        const { token } = payload;
        const user = normalizeUser(payload.user, payload.profile);

        this.token = token;
        this.user = user;
        localStorage.setItem('token', token);
        localStorage.setItem('user', JSON.stringify(user));

        const cartStore = useCartStore();
        cartStore.syncForUser(user.user_id);

        const notifications = useNotificationsStore();
        notifications.initRealtime(token, user);

        await this.fetchProfile();

        return payload;
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async register(userData) {
      this.loading = true;
      this.error = null;
      try {
        const response = await api.post('/auth/register', userData);
        return unwrapResponse(response);
      } catch (err) {
        this.error = err.message;
        throw err;
      } finally {
        this.loading = false;
      }
    },

    async fetchProfile() {
      if (!this.token) return null;
      try {
        const response = await api.get('/auth/profile');
        const current = unwrapResponse(response);
        if (current && (current.user_id || current.id)) {
          this.user = normalizeUser({ ...(this.user || {}), ...current }, current.profile);
          localStorage.setItem('user', JSON.stringify(this.user));
          const cartStore = useCartStore();
          cartStore.syncForUser(this.user.user_id);
        }
        return this.user;
      } catch {
        return this.user;
      }
    },

    async updateProfile(profileData) {
      this.loading = true;
      this.error = null;
      try {
        const response = await api.put('/auth/profile', {
          full_name: profileData.full_name ?? profileData.name ?? this.user?.full_name,
          phone: profileData.phone ?? this.user?.phone,
          address_line: profileData.address_line ?? profileData.address ?? this.user?.address_line,
          city: profileData.city ?? this.user?.city ?? 'San Miguel',
          department: profileData.department ?? this.user?.department ?? 'San Miguel',
          reference_point: profileData.reference_point ?? this.user?.reference_point ?? '',
        });
        const updated = unwrapResponse(response);
        if (updated) {
          this.user = normalizeUser({ ...(this.user || {}), ...updated });
          localStorage.setItem('user', JSON.stringify(this.user));
        }
        return this.user;
      } catch (err) {
        this.error =
          err.response?.data?.error?.message ||
          err.message ||
          'No se pudo actualizar el perfil.';
        throw err;
      } finally {
        this.loading = false;
      }
    },

    logout() {
      const notifications = useNotificationsStore();
      notifications.disconnect();
      this.token = null;
      this.user = null;
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      localStorage.removeItem('cart_items');

      const cartStore = useCartStore();
      cartStore.syncForUser(null);

      window.location.href = '/login';
    },
  },
});