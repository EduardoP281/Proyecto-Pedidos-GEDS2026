import { createRouter, createWebHistory } from 'vue-router';
import Login from '../views/Login.vue';
import Register from '../views/Register.vue';
import Catalog from '../views/Catalog.vue';

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: Login,
    meta: { guestOnly: true },
  },
  {
    path: '/register',
    name: 'Register',
    component: Register,
    meta: { guestOnly: true },
  },
  {
    path: '/',
    name: 'CatalogHome',
    component: Catalog,
    meta: { requiresAuth: false },
  },
  {
    path: '/catalog',
    name: 'Catalog',
    component: Catalog,
    meta: { requiresAuth: false },
  },
  {
    path: '/cart',
    name: 'Cart',
    component: () => import('../views/CartView.vue'),
    meta: { requiresAuth: true, roles: [1] },
  },
  {
    path: '/checkout',
    name: 'Checkout',
    component: () => import('../views/CheckoutView.vue'),
    meta: { requiresAuth: true, roles: [1] },
  },
  {
    path: '/orders',
    name: 'Orders',
    component: () => import('../views/OrderList.vue'),
    meta: { requiresAuth: true, roles: [1] },
  },
  {
    path: '/order-confirmation',
    name: 'OrderConfirmation',
    component: () => import('../views/OrderConfirmation.vue'),
    meta: { requiresAuth: true, roles: [1] },
  },
  {
    path: '/profile',
    name: 'Profile',
    component: () => import('../views/ProfileView.vue'),
    meta: { requiresAuth: true, roles: [1, 2, 3] },
  },
  {
    path: '/admin',
    name: 'AdminPanel',
    component: () => import('../views/AdminPanel.vue'),
    meta: { requiresAuth: true, roles: [2] },
  },
  {
    path: '/admin/orders',
    name: 'OrderMonitoring',
    component: () => import('../views/OrderMonitoring.vue'),
    meta: { requiresAuth: true, roles: [2, 3] },
  },
  {
    path: '/repartidor',
    name: 'RepartidorPanel',
    component: () => import('../views/RepartidorPanel.vue'),
    meta: { requiresAuth: true, roles: [3] },
  },
  {
    path: '/home',
    name: 'Home',
    component: () => import('../views/Home.vue'),
    meta: { requiresAuth: true },
  },
];

const getCurrentUser = () => {
  try {
    const rawUser = localStorage.getItem('user');
    return rawUser ? JSON.parse(rawUser) : null;
  } catch {
    return null;
  }
};

const getUserRoleRedirect = () => {
  const user = getCurrentUser();
  const roleId = Number(user?.role_id);

  if (roleId === 2) return { name: 'AdminPanel' };
  if (roleId === 3) return { name: 'RepartidorPanel' };
  return { name: 'Catalog' };
};

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('token');
  const user = getCurrentUser();
  const roleId = Number(user?.role_id);

  if (to.path === '/' && token) {
    return next(getUserRoleRedirect());
  }

  if (to.meta.requiresAuth && !token) {
    return next({ name: 'Login' });
  }

  if (to.meta.guestOnly && token) {
    return next(getUserRoleRedirect());
  }

  if (to.meta.roles && Array.isArray(to.meta.roles) && to.meta.roles.length > 0) {
    if (!token || !to.meta.roles.includes(roleId)) {
      const target = getUserRoleRedirect();
      if (target.name !== to.name) {
        return next(target);
      }
      return next({ name: 'Catalog' });
    }
  }

  next();
});

export default router;
