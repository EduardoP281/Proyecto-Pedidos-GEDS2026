import { defineStore } from 'pinia';
import api from '../services/api';
import { useNotificationsStore } from './notifications';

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
        const payload = response.data && response.data.data ? response.data.data : response.data;
        const { token, user } = payload;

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
        const payload = response.data && response.data.data ? response.data.data : response.data;
        return payload;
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
        const response = await api.get('/auth/perfil');
        const profile = response.data?.data || response.data;
        if (profile && profile.user_id) {
          this.user = {
            ...(this.user || {}),
            ...profile,
          };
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
        const response = await api.put('/auth/perfil', profileData);
        const updated = response.data?.data || response.data;
        if (updated) {
          this.user = {
            ...(this.user || {}),
            ...updated,
          };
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
