import { defineStore } from 'pinia';
import api from '../services/api';
import { useNotificationsStore } from './notifications';

const ROLE_IDS = { CLIENT: 1, ADMIN: 2, DRIVER: 3 };
const unwrapResponse = (response) => response.data?.data ?? response.data;

const normalizeUser = (user, profile = user?.profile) => {
  if (!user) return null;
  const address = profile?.address ?? user.address ?? null;
  const addressLine = address
    ? [address.street, address.exteriorNumber, address.interiorNumber, address.neighborhood]
      .filter(Boolean)
      .join(', ')
    : user.default_address?.address_line ?? user.address_line ?? '';

  return {
    ...user,
    user_id: user.user_id ?? user.id,
    full_name: user.full_name ?? user.name ?? '',
    role_id: Number(user.role_id) || ROLE_IDS[user.role] || null,
    phone: profile?.phone ?? user.phone ?? '',
    client_id: profile?.id ?? user.client_id,
    driver_id: profile?.id ?? user.driver_id,
    address,
    default_address: address
      ? {
        address_line: addressLine,
        city: address.city,
        reference_point: address.referencePoint ?? '',
      }
      : user.default_address,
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

        const notifications = useNotificationsStore();
        notifications.initRealtime(token, user);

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
        const response = await api.get('/auth/me');
        const current = unwrapResponse(response);
        if (current?.id) {
          this.user = normalizeUser({ ...(this.user || {}), ...current }, current.profile);
          localStorage.setItem('user', JSON.stringify(this.user));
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
        const clientId = this.user?.client_id;
        if (!clientId) throw new Error('No se encontró el perfil de cliente para actualizar.');
        const address = profileData.address ?? this.user.address;
        if (!address) throw new Error('La dirección del perfil está incompleta.');
        const response = await api.put(`/clients/${encodeURIComponent(clientId)}`, {
          name: profileData.name ?? profileData.full_name ?? this.user.full_name,
          email: this.user.email,
          phone: profileData.phone ?? this.user.phone,
          address,
        });
        const updated = unwrapResponse(response);
        if (updated) {
          this.user = normalizeUser({ ...(this.user || {}), ...updated }, updated);
          localStorage.setItem('user', JSON.stringify(this.user));
        }
        return this.user;
      } catch (err) {
        this.error = err.message;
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
      window.location.href = '/login';
    },
  },
});
