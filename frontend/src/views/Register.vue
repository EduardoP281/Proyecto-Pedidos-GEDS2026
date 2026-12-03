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
const exteriorNumber = ref('');
const neighborhood = ref('');
const city = ref('');
const state = ref('');
const postalCode = ref('');
const referencePoint = ref('');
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
  exteriorNumber: false,
  neighborhood: false,
  city: false,
  state: false,
  postalCode: false,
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
    exteriorNumber:
      touched.value.exteriorNumber && exteriorNumber.value.trim().length < 1
        ? 'El número exterior es obligatorio.'
        : '',
    neighborhood: touched.value.neighborhood
      ? validateLocationText(neighborhood.value, 'La colonia', true)
      : '',
    city: touched.value.city ? validateLocationText(city.value, 'La ciudad o municipio', true) : '',
    state: touched.value.state
      ? validateLocationText(state.value, 'El estado o departamento', true)
      : '',
    postalCode:
      touched.value.postalCode && !/^\d{5}$/.test(postalCode.value.trim())
        ? 'El código postal debe contener cinco dígitos.'
        : '',
    referencePoint: touched.value.referencePoint ? validateOptionalNotes(referencePoint.value) : '',
    password: touched.value.password ? validatePassword(password.value, { isLogin: false }) : '',
    confirmPassword: confirmErr,
  };
});

const passwordStrength = computed(() => {
  const val = password.value || '';
  if (!val) return { label: '', color: 'bg-outline-variant', width: '0%' };
  let score = 0;
  if (val.length >= 10) score += 1;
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
    exteriorNumber.value.trim() ? '' : 'El número exterior es obligatorio.',
    validateLocationText(neighborhood.value, 'La colonia', true),
    validateLocationText(city.value, 'La ciudad o municipio', true),
    validateLocationText(state.value, 'El estado o departamento', true),
    /^\d{5}$/.test(postalCode.value.trim()) ? '' : 'El código postal debe contener cinco dígitos.',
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
    const cleanFullName = fullname.value.trim();
    const fullStreet = [
      addressLine.value.trim(),
      exteriorNumber.value.trim() ? `#${exteriorNumber.value.trim()}` : '',
      neighborhood.value.trim(),
    ]
      .filter(Boolean)
      .join(', ');

    await authStore.register({
      full_name: cleanFullName,
      name: cleanFullName,
      email: cleanEmail,
      phone: phone.value.trim(),
      password: password.value,
      address_line: fullStreet,
      city: city.value.trim(),
      department: state.value.trim(),
      postal_code: postalCode.value.trim(),
      reference_point: referencePoint.value.trim(),
      address: {
        street: addressLine.value.trim(),
        exteriorNumber: exteriorNumber.value.trim(),
        neighborhood: neighborhood.value.trim(),
        city: city.value.trim(),
        state: state.value.trim(),
        postalCode: postalCode.value.trim(),
        reference_point: referencePoint.value.trim(),
      },
    });

    router.push({
      path: '/login',
      query: { registered: '1', email: cleanEmail },
    });
  } catch (error) {
    errorMessage.value =
      error.response?.data?.error?.message ||
      error.message ||
      'No se pudo completar el registro.';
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
                Calle o avenida *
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
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="exterior_number">
                  Número Exterior *
                </label>
                <input
                  id="exterior_number"
                  v-model="exteriorNumber"
                  required
                  @blur="touched.exteriorNumber = true"
                  class="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2.5 text-sm"
                />
                <p v-if="fieldErrors.exteriorNumber" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.exteriorNumber }}</p>
              </div>
              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="neighborhood">
                  Colonia *
                </label>
                <input
                  id="neighborhood"
                  v-model="neighborhood"
                  required
                  @blur="touched.neighborhood = true"
                  class="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2.5 text-sm"
                />
                <p v-if="fieldErrors.neighborhood" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.neighborhood }}</p>
              </div>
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
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="state">
                  Estado o Departamento *
                </label>
                <input
                  id="state"
                  v-model="state"
                  required
                  @blur="touched.state = true"
                  class="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2.5 text-sm"
                />
                <p v-if="fieldErrors.state" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.state }}</p>
              </div>

              <div>
                <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="postal_code">
                  Código Postal (5 dígitos) *
                </label>
                <input
                  id="postal_code"
                  v-model="postalCode"
                  inputmode="numeric"
                  pattern="[0-9]{5}"
                  required
                  @blur="touched.postalCode = true"
                  class="w-full rounded-xl border border-outline-variant bg-surface px-3 py-2.5 text-sm"
                />
                <p v-if="fieldErrors.postalCode" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.postalCode }}</p>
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