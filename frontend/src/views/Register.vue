<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import {
  validateAddress,
  validateEmail,
  validateFullName,
  validateLocationText,
  validateOptionalNotes,
  validatePassword,
  validatePhone,
} from '../utils/validators';

const router = useRouter();
const authStore = useAuthStore();

const fullname = ref('');
const email = ref('');
const phone = ref('');
const addressLine = ref('');
const city = ref('');
const referencePoint = ref('');
const roleId = ref(1);
const password = ref('');
const confirmPassword = ref('');
const showPassword = ref(false);
const showConfirmPassword = ref(false);
const errorMessage = ref('');

const touched = ref({
  fullname: false,
  email: false,
  phone: false,
  addressLine: false,
  city: false,
  referencePoint: false,
  password: false,
  confirmPassword: false,
});

const fieldErrors = computed(() => {
  const confirmErr =
    touched.value.confirmPassword && password.value !== confirmPassword.value
      ? 'Las contraseñas no coinciden.'
      : '';

  return {
    fullname: touched.value.fullname ? validateFullName(fullname.value) : '',
    email: touched.value.email ? validateEmail(email.value, { strict: true }) : '',
    phone: touched.value.phone ? validatePhone(phone.value) : '',
    addressLine: touched.value.addressLine ? validateAddress(addressLine.value) : '',
    city: touched.value.city ? validateLocationText(city.value, 'La ciudad o municipio', true) : '',
    referencePoint: touched.value.referencePoint ? validateOptionalNotes(referencePoint.value) : '',
    password: touched.value.password ? validatePassword(password.value, { isLogin: false }) : '',
    confirmPassword: confirmErr,
  };
});

const passwordStrength = computed(() => {
  const val = password.value || '';
  if (!val) return { label: '', color: 'bg-outline-variant', width: '0%' };
  let score = 0;
  if (val.length >= 8) score += 1;
  if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
  if (/\d/.test(val)) score += 1;
  if (/[^a-zA-Z0-9]/.test(val)) score += 1;

  if (score <= 1) return { label: 'Débil', color: 'bg-error', width: '25%' };
  if (score === 2) return { label: 'Media', color: 'bg-amber-500', width: '55%' };
  if (score === 3) return { label: 'Buena', color: 'bg-blue-500', width: '80%' };
  return { label: 'Fuerte', color: 'bg-emerald-500', width: '100%' };
});

const markAllTouched = () => {
  Object.keys(touched.value).forEach((key) => {
    touched.value[key] = true;
  });
};

const handleRegister = async () => {
  errorMessage.value = '';
  markAllTouched();

  const errs = [
    validateFullName(fullname.value),
    validateEmail(email.value, { strict: true }),
    validatePhone(phone.value),
    validateAddress(addressLine.value),
    validateLocationText(city.value, 'La ciudad o municipio', true),
    validateOptionalNotes(referencePoint.value),
    validatePassword(password.value, { isLogin: false }),
    password.value !== confirmPassword.value ? 'Las contraseñas no coinciden.' : '',
  ].filter(Boolean);

  if (errs.length > 0) {
    errorMessage.value = errs[0];
    return;
  }

  try {
    const cleanEmail = email.value.trim().toLowerCase();
    await authStore.register({
      full_name: fullname.value.trim(),
      username: cleanEmail,
      email: cleanEmail,
      phone: phone.value.trim(),
      address_line: addressLine.value.trim(),
      city: city.value.trim(),
      department: city.value.trim(),
      reference_point: referencePoint.value.trim(),
      role_id: Number(roleId.value),
      password: password.value,
    });

    router.push({
      path: '/login',
      query: { registered: '1', email: cleanEmail },
    });
  } catch (error) {
    errorMessage.value = error.message || 'No se pudo completar el registro.';
  }
};
</script>

<template>
  <div class="min-h-screen bg-gradient-to-br from-surface via-surface-container-low to-surface-container flex flex-col font-body-md antialiased">
    <header class="w-full border-b border-outline-variant/40 bg-surface-container-lowest/80 backdrop-blur-sm">
      <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <router-link to="/catalog" class="flex items-center gap-2.5 text-on-surface font-bold text-lg">
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-on-primary shadow-xs">
            <span class="material-symbols-outlined text-xl">local_shipping</span>
          </div>
          <span>Pedidos GEDS</span>
        </router-link>

        <router-link
          to="/login"
          class="rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-2 text-xs sm:text-sm font-bold text-primary hover:bg-primary-fixed transition"
        >
          Iniciar Sesión
        </router-link>
      </div>
    </header>

    <main class="flex-grow flex items-center justify-center p-4 sm:p-8">
      <div class="w-full max-w-xl bg-surface-container-lowest rounded-2xl shadow-lg border border-outline-variant/40 overflow-hidden">
        <div class="p-6 sm:p-9">
          <div class="text-center mb-7">
            <div class="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-fixed text-primary mb-3">
              <span class="material-symbols-outlined text-2xl">person_add</span>
            </div>
            <h1 class="text-2xl sm:text-3xl font-bold text-on-surface">
              Crear Cuenta
            </h1>
            <p class="text-sm text-on-surface-variant mt-1">
              Completa tus datos reales para realizar pedidos y recibir entregas a domicilio
            </p>
          </div>

          <div v-if="errorMessage" class="mb-5 flex items-center gap-2 rounded-xl border border-error/30 bg-error-container p-3 text-xs sm:text-sm font-medium text-on-error-container">
            <span class="material-symbols-outlined text-lg shrink-0">error</span>
            <span>{{ errorMessage }}</span>
          </div>

          <form @submit.prevent="handleRegister" novalidate class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div class="sm:col-span-2">
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="fullname">
                  Nombre Completo *
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">person</span>
                  <input
                    id="fullname"
                    v-model="fullname"
                    name="fullname"
                    type="text"
                    autocomplete="name"
                    placeholder="Nombre y apellido completos"
                    @blur="touched.fullname = true"
                    :class="[
                      'block w-full pl-10 pr-3 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.fullname
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                </div>
                <p v-if="fieldErrors.fullname" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.fullname }}</p>
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="email">
                  Correo Electrónico *
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">mail</span>
                  <input
                    id="email"
                    v-model="email"
                    name="email"
                    type="email"
                    autocomplete="email"
                    placeholder="nombre@dominio.com"
                    @blur="touched.email = true"
                    :class="[
                      'block w-full pl-10 pr-3 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.email
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                </div>
                <p v-if="fieldErrors.email" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.email }}</p>
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="phone">
                  Teléfono de Contacto *
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">phone</span>
                  <input
                    id="phone"
                    v-model="phone"
                    name="phone"
                    type="tel"
                    autocomplete="tel"
                    placeholder="Ej. +503 7412-8930"
                    @blur="touched.phone = true"
                    :class="[
                      'block w-full pl-10 pr-3 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.phone
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                </div>
                <p v-if="fieldErrors.phone" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.phone }}</p>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="address_line">
                Dirección Física *
              </label>
              <div class="relative">
                <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">location_on</span>
                <textarea
                  id="address_line"
                  v-model="addressLine"
                  name="address_line"
                  rows="2"
                  autocomplete="street-address"
                  placeholder="Colonia o residencial, calle/avenida y número de casa o local"
                  @blur="touched.addressLine = true"
                  :class="[
                    'block w-full pl-10 pr-3 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                    fieldErrors.addressLine
                      ? 'border-error focus:border-error focus:ring-error/20'
                      : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                  ]"
                ></textarea>
              </div>
              <p v-if="fieldErrors.addressLine" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.addressLine }}</p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="city">
                  Ciudad / Municipio *
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">apartment</span>
                  <input
                    id="city"
                    v-model="city"
                    name="city"
                    type="text"
                    placeholder="Ciudad o municipio de entrega"
                    @blur="touched.city = true"
                    :class="[
                      'block w-full pl-10 pr-3 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.city
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                </div>
                <p v-if="fieldErrors.city" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.city }}</p>
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="reference_point">
                  Punto de Referencia (Opcional)
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">signpost</span>
                  <input
                    id="reference_point"
                    v-model="referencePoint"
                    name="reference_point"
                    type="text"
                    placeholder="Frente a parque, portón verde..."
                    @blur="touched.referencePoint = true"
                    :class="[
                      'block w-full pl-10 pr-3 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.referencePoint
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                </div>
                <p v-if="fieldErrors.referencePoint" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.referencePoint }}</p>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1.5">
                Tipo de Cuenta
              </label>
              <div class="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  @click="roleId = 1"
                  :class="[
                    'flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-sm font-semibold transition cursor-pointer',
                    roleId === 1
                      ? 'border-primary bg-primary-fixed text-on-primary-fixed shadow-xs'
                      : 'border-outline-variant bg-surface text-on-surface-variant hover:bg-surface-container-low',
                  ]"
                >
                  <span class="material-symbols-outlined text-lg">person</span>
                  Cliente
                </button>
                <button
                  type="button"
                  @click="roleId = 3"
                  :class="[
                    'flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-sm font-semibold transition cursor-pointer',
                    roleId === 3
                      ? 'border-primary bg-primary-fixed text-on-primary-fixed shadow-xs'
                      : 'border-outline-variant bg-surface text-on-surface-variant hover:bg-surface-container-low',
                  ]"
                >
                  <span class="material-symbols-outlined text-lg">two_wheeler</span>
                  Moto / Repartidor
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="password">
                  Contraseña *
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">lock</span>
                  <input
                    id="password"
                    v-model="password"
                    name="password"
                    :type="showPassword ? 'text' : 'password'"
                    autocomplete="new-password"
                    placeholder="Mínimo 8 caracteres (letras y números)"
                    @blur="touched.password = true"
                    :class="[
                      'block w-full pl-10 pr-10 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.password
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                  <button
                    type="button"
                    @click="showPassword = !showPassword"
                    class="absolute right-3 top-2.5 text-outline hover:text-on-surface"
                  >
                    <span class="material-symbols-outlined text-xl">{{ showPassword ? 'visibility_off' : 'visibility' }}</span>
                  </button>
                </div>
                <div v-if="password" class="mt-1.5 flex items-center gap-2">
                  <div class="h-1.5 flex-1 rounded-full bg-surface-container overflow-hidden">
                    <div :class="passwordStrength.color" :style="{ width: passwordStrength.width }" class="h-full transition-all duration-300"></div>
                  </div>
                  <span class="text-[11px] font-semibold text-on-surface-variant">{{ passwordStrength.label }}</span>
                </div>
                <p v-if="fieldErrors.password" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.password }}</p>
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="confirm_password">
                  Confirmar Contraseña *
                </label>
                <div class="relative">
                  <span class="material-symbols-outlined absolute left-3 top-2.5 text-outline text-xl pointer-events-none">lock</span>
                  <input
                    id="confirm_password"
                    v-model="confirmPassword"
                    name="confirm_password"
                    :type="showConfirmPassword ? 'text' : 'password'"
                    autocomplete="new-password"
                    placeholder="Repite tu contraseña"
                    @blur="touched.confirmPassword = true"
                    :class="[
                      'block w-full pl-10 pr-10 py-2.5 border rounded-xl bg-surface text-sm text-on-surface placeholder-outline focus:outline-none focus:ring-2 transition-all',
                      fieldErrors.confirmPassword
                        ? 'border-error focus:border-error focus:ring-error/20'
                        : 'border-outline-variant focus:border-primary focus:ring-primary/20',
                    ]"
                  />
                  <button
                    type="button"
                    @click="showConfirmPassword = !showConfirmPassword"
                    class="absolute right-3 top-2.5 text-outline hover:text-on-surface"
                  >
                    <span class="material-symbols-outlined text-xl">{{ showConfirmPassword ? 'visibility_off' : 'visibility' }}</span>
                  </button>
                </div>
                <p v-if="fieldErrors.confirmPassword" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.confirmPassword }}</p>
              </div>
            </div>

            <div class="pt-2">
              <button
                type="submit"
                :disabled="authStore.loading"
                class="w-full flex justify-center items-center gap-2 py-3 px-4 rounded-xl shadow-sm text-sm font-bold text-on-primary bg-primary hover:bg-primary-container disabled:opacity-50 transition cursor-pointer"
              >
                <span class="material-symbols-outlined text-lg">how_to_reg</span>
                {{ authStore.loading ? 'Registrando cuenta...' : 'Crear Cuenta' }}
              </button>
            </div>
          </form>

          <div class="mt-6 text-center">
            <router-link
              to="/login"
              class="text-sm font-semibold text-primary hover:underline transition"
            >
              ¿Ya tienes cuenta? Inicia sesión
            </router-link>
          </div>
        </div>

        <div class="bg-surface-container-low py-3.5 px-6 border-t border-outline-variant/30 flex items-center justify-center gap-2 text-on-surface-variant">
          <span class="material-symbols-outlined text-base text-secondary">verified_user</span>
          <span class="text-xs font-medium">
            Validación estricta de datos reales y comunicación cifrada
          </span>
        </div>
      </div>
    </main>
  </div>
</template>
