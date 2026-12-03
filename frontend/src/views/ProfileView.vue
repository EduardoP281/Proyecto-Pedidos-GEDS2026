<script setup>
import { ref, computed, onMounted } from 'vue';
import { useAuthStore } from '../stores/auth';
import {
  validateAddress,
  validateFullName,
  validateLocationText,
  validateOptionalNotes,
  validatePhone,
} from '../utils/validators';

const authStore = useAuthStore();

const fullName = ref('');
const phone = ref('');
const addressLine = ref('');
const city = ref('');
const referencePoint = ref('');

const saving = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

const touched = ref({
  fullName: false,
  phone: false,
  addressLine: false,
  city: false,
  referencePoint: false,
});

const fieldErrors = computed(() => ({
  fullName: touched.value.fullName ? validateFullName(fullName.value) : '',
  phone: touched.value.phone ? validatePhone(phone.value) : '',
  addressLine: touched.value.addressLine ? validateAddress(addressLine.value) : '',
  city: touched.value.city ? validateLocationText(city.value, 'La ciudad o municipio', true) : '',
  referencePoint: touched.value.referencePoint ? validateOptionalNotes(referencePoint.value) : '',
}));

const populateFromUser = (user) => {
  if (!user) return;
  fullName.value = user.full_name || '';
  phone.value = user.phone || '';
  addressLine.value =
    user.default_address?.address_line ||
    user.address_line ||
    (typeof user.address === 'string' ? user.address : user.address?.street || '');
  city.value = user.default_address?.city || user.city || '';
  referencePoint.value = user.default_address?.reference_point || user.reference_point || '';
};

onMounted(async () => {
  populateFromUser(authStore.user);
  const freshUser = await authStore.fetchProfile();
  populateFromUser(freshUser);
});

const saveProfile = async () => {
  errorMessage.value = '';
  successMessage.value = '';

  Object.keys(touched.value).forEach((k) => {
    touched.value[k] = true;
  });

  const errs = [
    validateFullName(fullName.value),
    validatePhone(phone.value),
    validateAddress(addressLine.value),
    validateLocationText(city.value, 'La ciudad o municipio', true),
    validateOptionalNotes(referencePoint.value),
  ].filter(Boolean);

  if (errs.length) {
    errorMessage.value = errs[0];
    return;
  }

  saving.value = true;
  try {
    await authStore.updateProfile({
      full_name: fullName.value.trim(),
      phone: phone.value.trim(),
      address_line: addressLine.value.trim(),
      city: city.value.trim(),
      department: authStore.user?.department || city.value.trim() || 'San Miguel',
      reference_point: referencePoint.value.trim(),
    });
    successMessage.value = 'Tus datos personales y dirección de entrega fueron actualizados.';
  } catch (err) {
    errorMessage.value =
      err.response?.data?.error?.message ||
      err.message ||
      'No se pudo actualizar el perfil.';
  } finally {
    saving.value = false;
  }
};
</script>

<template>
  <div class="max-w-2xl mx-auto space-y-6">
    <div class="rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-6 shadow-sm">
      <div class="flex items-center gap-3 pb-4 border-b border-outline-variant/30 mb-6">
        <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-fixed text-primary">
          <span class="material-symbols-outlined text-2xl">manage_accounts</span>
        </div>
        <div>
          <h1 class="text-2xl font-bold text-on-surface">Mi Perfil y Dirección</h1>
          <p class="text-xs sm:text-sm text-on-surface-variant">
            Estos datos reales se usan automáticamente al realizar tus pedidos.
          </p>
        </div>
      </div>

      <div v-if="errorMessage" class="mb-4 flex items-center gap-2 rounded-xl border border-error/30 bg-error-container p-3 text-sm text-on-error-container">
        <span class="material-symbols-outlined text-lg shrink-0">error</span>
        <span>{{ errorMessage }}</span>
      </div>
      <div v-if="successMessage" class="mb-4 flex items-center gap-2 rounded-xl border border-secondary/30 bg-secondary-container p-3 text-sm text-on-secondary-container">
        <span class="material-symbols-outlined text-lg shrink-0">check_circle</span>
        <span>{{ successMessage }}</span>
      </div>

      <form @submit.prevent="saveProfile" novalidate class="space-y-4">
        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1">Correo Electrónico</label>
          <input
            :value="authStore.user?.email || ''"
            disabled
            class="w-full rounded-xl border border-outline-variant/60 bg-surface-container-low px-3.5 py-2.5 text-sm text-on-surface-variant cursor-not-allowed"
          />
        </div>

        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="profile_name">
            Nombre Completo *
          </label>
          <input
            id="profile_name"
            v-model="fullName"
            type="text"
            placeholder="Nombre y apellido completos"
            @blur="touched.fullName = true"
            :class="[
              'w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2',
              fieldErrors.fullName ? 'border-error focus:ring-error/20' : 'border-outline-variant focus:border-primary focus:ring-primary/20',
            ]"
          />
          <p v-if="fieldErrors.fullName" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.fullName }}</p>
        </div>

        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="profile_phone">
            Teléfono *
          </label>
          <input
            id="profile_phone"
            v-model="phone"
            type="tel"
            placeholder="Ej. +503 7412-8930"
            @blur="touched.phone = true"
            :class="[
              'w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2',
              fieldErrors.phone ? 'border-error focus:ring-error/20' : 'border-outline-variant focus:border-primary focus:ring-primary/20',
            ]"
          />
          <p v-if="fieldErrors.phone" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.phone }}</p>
        </div>

        <div>
          <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="profile_address">
            Dirección Física *
          </label>
          <textarea
            id="profile_address"
            v-model="addressLine"
            rows="2"
            placeholder="Colonia o residencial, calle/avenida y número de casa"
            @blur="touched.addressLine = true"
            :class="[
              'w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2',
              fieldErrors.addressLine ? 'border-error focus:ring-error/20' : 'border-outline-variant focus:border-primary focus:ring-primary/20',
            ]"
          ></textarea>
          <p v-if="fieldErrors.addressLine" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.addressLine }}</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="profile_city">
              Ciudad / Municipio *
            </label>
            <input
              id="profile_city"
              v-model="city"
              type="text"
              placeholder="Ciudad o municipio"
              @blur="touched.city = true"
              :class="[
                'w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2',
                fieldErrors.city ? 'border-error focus:ring-error/20' : 'border-outline-variant focus:border-primary focus:ring-primary/20',
              ]"
            />
            <p v-if="fieldErrors.city" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.city }}</p>
          </div>

          <div>
            <label class="block text-xs font-semibold uppercase tracking-wide text-on-surface-variant mb-1" for="profile_ref">
              Punto de Referencia (Opcional)
            </label>
            <input
              id="profile_ref"
              v-model="referencePoint"
              type="text"
              placeholder="Frente a parque, portón..."
              @blur="touched.referencePoint = true"
              :class="[
                'w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2',
                fieldErrors.referencePoint ? 'border-error focus:ring-error/20' : 'border-outline-variant focus:border-primary focus:ring-primary/20',
              ]"
            />
            <p v-if="fieldErrors.referencePoint" class="mt-1 text-xs font-medium text-error">{{ fieldErrors.referencePoint }}</p>
          </div>
        </div>

        <div class="pt-2 flex justify-end">
          <button
            type="submit"
            :disabled="saving"
            class="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-on-primary hover:bg-primary-container disabled:opacity-50 transition cursor-pointer"
          >
            <span class="material-symbols-outlined text-lg">save</span>
            {{ saving ? 'Guardando...' : 'Guardar Cambios' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>