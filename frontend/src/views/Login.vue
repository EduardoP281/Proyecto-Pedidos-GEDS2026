<script setup>
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { validateEmail, validatePassword } from '../utils/validators';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();

const email = ref('');
const password = ref('');
const rememberMe = ref(false);
const showPassword = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

const touched = ref({
  email: false,
  password: false,
});

const fieldErrors = computed(() => ({
  email: touched.value.email ? validateEmail(email.value, { strict: false }) : '',
  password: touched.value.password ? validatePassword(password.value, { isLogin: true }) : '',
}));

const passwordFieldType = computed(() => (showPassword.value ? 'text' : 'password'));
const passwordIcon = computed(() => (showPassword.value ? 'visibility_off' : 'visibility'));

const togglePassword = () => {
  showPassword.value = !showPassword.value;
};

onMounted(() => {
  const remembered = localStorage.getItem('remembered_email');
  if (remembered) {
    email.value = remembered;
    rememberMe.value = true;
  }
  if (route.query.registered === '1') {
    successMessage.value = 'Cuenta creada correctamente. Ahora puedes iniciar sesión.';
    if (typeof route.query.email === 'string' && route.query.email) {
      email.value = route.query.email;
    }
  }
});

const handleLogin = async () => {
  errorMessage.value = '';
  touched.value.email = true;
  touched.value.password = true;

  const emailErr = validateEmail(email.value, { strict: false });
  const passErr = validatePassword(password.value, { isLogin: true });

  if (emailErr || passErr) {
    errorMessage.value = emailErr || passErr;
    return;
  }

  try {
    await authStore.login({
      email: email.value.trim().toLowerCase(),
      password: password.value,
    });

    if (rememberMe.value) {
      localStorage.setItem('remembered_email', email.value.trim().toLowerCase());
    } else {
      localStorage.removeItem('remembered_email');
    }

    const roleId = Number(authStore.user?.role_id);
    const redirectPath =
      roleId === 2 ? '/admin' : roleId === 3 ? '/repartidor' : '/catalog';

    router.push(redirectPath);
  } catch (error) {
    errorMessage.value = error.message || 'No se pudo iniciar sesión. Verifica tus credenciales.';
  }
};
</script>

<template>
  <div class="min-h-screen bg-gradient-to-br from-surface via-surface-container-low to-surface-container flex flex-col font-body-md">
    <header class="w-full border-b border-outline-variant/40 bg-surface-container-lowest/80 backdrop-blur-sm">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <router-link to="/catalog" class="flex items-center gap-2.5 text-on-surface font-bold text-lg">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-on-primary shadow-xs">
            <span class="material-symbols-outlined text-xl">local_shipping</span>
          </div>
          <span>Pedidos GEDS</span>
        </router-link>

        <div class="flex items-center gap-3">
          <router-link
            to="/catalog"
            class="text-xs sm:text-sm font-semibold text-on-surface-variant hover:text-primary transition"
          >
            Ver catálogo
          </router-link>
          <router-link
            to="/register"
            class="rounded-xl bg-primary-fixed px-3.5 py-2 text-xs sm:text-sm font-bold text-on-primary-fixed hover:bg-primary-fixed-dim transition"
          >
            Crear cuenta
          </router-link>
        </div>
      </div>
    </header>

    <main class="flex-grow flex items-center justify-center p-4 sm:p-8">
      <div class="w-full max-w-[460px] bg-surface-container-lowest rounded-2xl border border-outline-variant/50 p-7 sm:p-10 shadow-lg">
        <div class="text-center mb-7 flex flex-col items-center">
          <div class="w-14 h-14 bg-primary-fixed text-primary rounded-2xl flex items-center justify-center mb-4">
            <span class="material-symbols-outlined text-3xl" style="font-variation-settings: 'FILL' 1;">
              lock_open
            </span>
          </div>
          <h1 class="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Iniciar Sesión
          </h1>
          <p class="text-sm text-on-surface-variant mt-1.5">
            Accede para realizar pedidos y seguir tus entregas en tiempo real
          </p>
        </div>

        <div v-if="successMessage" class="mb-4 flex items-center gap-2 rounded-xl border border-secondary/30 bg-secondary-container/70 p-3 text-xs sm:text-sm font-medium text-on-secondary-container">
          <span class="material-symbols-outlined text-lg shrink-0">check_circle</span>
          <span>{{ successMessage }}</span>
        </div>

        <div v-if="errorMessage" class="mb-4 flex items-center gap-2 rounded-xl border border-error/30 bg-error-container p-3 text-xs sm:text-sm font-medium text-on-error-container">
          <span class="material-symbols-outlined text-lg shrink-0">error</span>
          <span>{{ errorMessage }}</span>
        </div>

        <form @submit.prevent="handleLogin" novalidate class="space-y-5">
          <div>
            <label class="text-xs font-semibold uppercase tracking-wide text-on-surface-variant block mb-1.5" for="email">
              Correo Electrónico
            </label>
            <div class="relative">
              <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <span class="material-symbols-outlined text-outline text-xl">mail</span>
              </div>
              <input
                id="email"
                v-model="email"
                name="email"
                type="email"
                autocomplete="email"
                placeholder="nombre@dominio.com"
                @blur="touched.email = true"
                :class="[
                  'block w-full pl-11 pr-4 py-3 bg-surface border rounded-xl text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 transition-all',
                  fieldErrors.email
                    ? 'border-error focus:border-error focus:ring-error/20'
                    : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                ]"
              />
            </div>
            <p v-if="fieldErrors.email" class="mt-1.5 text-xs font-medium text-error">
              {{ fieldErrors.email }}
            </p>
          </div>

          <div>
            <label class="text-xs font-semibold uppercase tracking-wide text-on-surface-variant block mb-1.5" for="password">
              Contraseña
            </label>
            <div class="relative">
              <div class="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <span class="material-symbols-outlined text-outline text-xl">lock</span>
              </div>
              <input
                id="password"
                v-model="password"
                name="password"
                :type="passwordFieldType"
                autocomplete="current-password"
                placeholder="Ingresa tu contraseña"
                @blur="touched.password = true"
                :class="[
                  'block w-full pl-11 pr-11 py-3 bg-surface border rounded-xl text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 transition-all',
                  fieldErrors.password
                    ? 'border-error focus:border-error focus:ring-error/20'
                    : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                ]"
              />
              <button
                type="button"
                aria-label="Mostrar u ocultar contraseña"
                @click="togglePassword"
                class="absolute inset-y-0 right-0 pr-3.5 flex items-center text-outline hover:text-on-surface transition-colors cursor-pointer"
              >
                <span class="material-symbols-outlined text-xl">{{ passwordIcon }}</span>
              </button>
            </div>
            <p v-if="fieldErrors.password" class="mt-1.5 text-xs font-medium text-error">
              {{ fieldErrors.password }}
            </p>
          </div>

          <div class="flex items-center justify-between">
            <label class="inline-flex items-center gap-2 text-xs sm:text-sm text-on-surface-variant cursor-pointer">
              <input
                v-model="rememberMe"
                type="checkbox"
                class="h-4 w-4 rounded border-outline-variant text-primary focus:ring-primary"
              />
              Recordar mi correo
            </label>
          </div>

          <button
            type="submit"
            :disabled="authStore.loading"
            class="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl shadow-sm text-sm font-bold text-on-primary bg-primary hover:bg-primary-container disabled:opacity-50 transition cursor-pointer"
          >
            <span class="material-symbols-outlined text-lg">login</span>
            {{ authStore.loading ? 'Validando acceso...' : 'Iniciar Sesión' }}
          </button>
        </form>

        <div class="mt-7 pt-5 border-t border-outline-variant/30 text-center">
          <p class="text-sm text-on-surface-variant">
            ¿Aún no tienes cuenta?
            <router-link
              to="/register"
              class="font-bold text-primary hover:underline ml-1"
            >
              Regístrate aquí
            </router-link>
          </p>
        </div>
      </div>
    </main>
  </div>
</template>
