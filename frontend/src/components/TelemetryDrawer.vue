<script setup>
import { ref, computed } from 'vue';
import { useTelemetryStore } from '../stores/telemetry';

defineProps({
  open: {
    type: Boolean,
    default: false,
  },
  isAdmin: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['close']);

const telemetry = useTelemetryStore();
const severityFilter = ref('all');
const searchQuery = ref('');
const copiedId = ref(null);

const filteredEvents = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return telemetry.events.filter((ev) => {
    if (severityFilter.value !== 'all' && ev.severity !== severityFilter.value) {
      return false;
    }
    if (!q) return true;
    return `${ev.endpoint || ''} ${ev.message || ''} ${ev.correlationId || ''} ${ev.type || ''}`
      .toLowerCase()
      .includes(q);
  });
});

const statusBadgeClass = computed(() => {
  if (telemetry.connectionStatus === 'online') return 'bg-secondary-container text-on-secondary-container';
  if (telemetry.connectionStatus === 'degraded') return 'bg-tertiary-fixed text-on-tertiary-fixed-variant';
  return 'bg-error-container text-on-error-container';
});

const copyCorrelationId = async (eventId, correlationId) => {
  if (!correlationId) return;
  try {
    await navigator.clipboard.writeText(correlationId);
    copiedId.value = eventId;
    setTimeout(() => {
      if (copiedId.value === eventId) copiedId.value = null;
    }, 1800);
  } catch {
  }
};

const formatTime = (iso) => {
  if (!iso) return '-';
  return new Date(iso).toLocaleTimeString();
};
</script>

<template>
  <transition
    enter-active-class="transition ease-out duration-200"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition ease-in duration-150"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <div v-if="open" class="fixed inset-0 z-50 flex justify-end bg-on-surface/35 backdrop-blur-xs">
      <div class="fixed inset-0" @click="emit('close')"></div>

      <aside class="relative z-10 flex h-full w-full max-w-xl flex-col bg-surface-container-lowest shadow-2xl border-l border-outline-variant/40">
        <div class="flex items-center justify-between border-b border-outline-variant/30 bg-surface-container-low px-6 py-4">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-fixed text-on-primary-fixed">
              <span class="material-symbols-outlined">monitoring</span>
            </div>
            <div>
              <h3 class="text-lg font-bold text-on-surface">Observabilidad y Telemetría</h3>
              <p class="text-xs text-on-surface-variant">
                {{ isAdmin ? 'Eventos, latencia HTTP y Correlation IDs del sistema' : 'Resumen de estado de red y errores recientes' }}
              </p>
            </div>
          </div>
          <button
            @click="emit('close')"
            class="rounded-full p-2 text-on-surface-variant hover:bg-surface-container transition"
            aria-label="Cerrar panel de telemetría"
          >
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-outline-variant/30 bg-surface px-6 py-4">
          <div class="rounded-xl bg-surface-container-lowest p-3 border border-outline-variant/30">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Estado</span>
            <div class="mt-1">
              <span :class="statusBadgeClass" class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase">
                {{ telemetry.connectionStatus }}
              </span>
            </div>
          </div>
          <div class="rounded-xl bg-surface-container-lowest p-3 border border-outline-variant/30">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Latencia</span>
            <p class="mt-1 text-base font-bold text-on-surface">
              {{ telemetry.lastLatencyMs !== null ? `${telemetry.lastLatencyMs} ms` : '—' }}
            </p>
            <p class="text-[10px] text-on-surface-variant">
              Prom: {{ telemetry.avgLatencyMs !== null ? `${telemetry.avgLatencyMs} ms` : '—' }}
            </p>
          </div>
          <div class="rounded-xl bg-surface-container-lowest p-3 border border-outline-variant/30">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Éxito</span>
            <p class="mt-1 text-base font-bold text-secondary">{{ telemetry.successRate }}%</p>
            <p class="text-[10px] text-on-surface-variant">{{ telemetry.successCount }}/{{ telemetry.totalRequests }} reqs</p>
          </div>
          <div class="rounded-xl bg-surface-container-lowest p-3 border border-outline-variant/30">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">Errores</span>
            <p class="mt-1 text-base font-bold" :class="telemetry.recentErrorsCount > 0 ? 'text-error' : 'text-on-surface'">
              {{ telemetry.recentErrorsCount }}
            </p>
            <p class="text-[10px] text-on-surface-variant">{{ telemetry.recentWarningsCount }} alertas</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/30 px-6 py-3 bg-surface-container-lowest">
          <div class="flex gap-1.5">
            <button
              v-for="sev in [
                { key: 'all', label: 'Todos' },
                { key: 'error', label: 'Errores' },
                { key: 'warn', label: 'Alertas' },
                { key: 'info', label: 'Eventos' },
              ]"
              :key="sev.key"
              @click="severityFilter = sev.key"
              :class="[
                'rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                severityFilter === sev.key
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high',
              ]"
            >
              {{ sev.label }}
            </button>
          </div>

          <div class="flex items-center gap-2">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="Filtrar endpoint o Correlation ID..."
              class="w-48 rounded-lg border border-outline-variant bg-surface px-2.5 py-1 text-xs text-on-surface placeholder:text-outline focus:border-primary focus:outline-none"
            />
            <button
              v-if="isAdmin && telemetry.events.length"
              @click="telemetry.clearEvents()"
              class="rounded-lg border border-outline-variant px-2.5 py-1 text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition"
              title="Limpiar historial"
            >
              Limpiar
            </button>
          </div>
        </div>

        <div class="flex-1 overflow-y-auto p-4 space-y-2.5 custom-scroll bg-surface">
          <div
            v-for="ev in filteredEvents"
            :key="ev.id"
            class="rounded-xl border bg-surface-container-lowest p-3.5 shadow-xs transition"
            :class="{
              'border-error/40': ev.severity === 'error',
              'border-tertiary-container/40': ev.severity === 'warn',
              'border-outline-variant/40': ev.severity === 'info',
            }"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span
                  class="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase"
                  :class="{
                    'bg-error-container text-on-error-container': ev.severity === 'error',
                    'bg-tertiary-fixed text-on-tertiary-fixed-variant': ev.severity === 'warn',
                    'bg-primary-fixed text-on-primary-fixed-variant': ev.severity === 'info',
                  }"
                >
                  {{ ev.type }}
                </span>
                <span class="font-mono text-xs font-semibold text-on-surface">
                  {{ ev.method }} {{ ev.endpoint }}
                </span>
                <span v-if="ev.status" class="text-[11px] font-bold text-on-surface-variant">
                  [{{ ev.status }}]
                </span>
                <span v-if="ev.latencyMs !== null" class="text-[11px] text-on-surface-variant">
                  {{ ev.latencyMs }} ms
                </span>
              </div>
              <span class="text-[11px] text-outline shrink-0">{{ formatTime(ev.timestamp) }}</span>
            </div>

            <p class="mt-1.5 text-xs text-on-surface">{{ ev.message }}</p>

            <div v-if="ev.correlationId" class="mt-2 flex items-center justify-between gap-2 rounded-lg bg-surface-container-low px-2.5 py-1.5">
              <span class="font-mono text-[11px] text-on-surface-variant truncate">
                Correlation ID: <strong class="text-on-surface">{{ ev.correlationId }}</strong>
              </span>
              <button
                @click="copyCorrelationId(ev.id, ev.correlationId)"
                class="inline-flex items-center gap-1 rounded-md bg-surface-container-lowest px-2 py-0.5 text-[11px] font-semibold text-primary border border-outline-variant/50 hover:bg-primary-fixed transition shrink-0"
              >
                <span class="material-symbols-outlined text-xs">
                  {{ copiedId === ev.id ? 'check' : 'content_copy' }}
                </span>
                {{ copiedId === ev.id ? 'Copiado' : 'Copiar' }}
              </button>
            </div>
          </div>

          <div v-if="!filteredEvents.length" class="flex flex-col items-center justify-center py-14 text-center">
            <span class="material-symbols-outlined text-4xl text-outline">verified_user</span>
            <p class="mt-2 text-sm font-semibold text-on-surface">Sin eventos registrados</p>
            <p class="text-xs text-on-surface-variant">Las peticiones HTTP y errores aparecerán aquí en tiempo real.</p>
          </div>
        </div>
      </aside>
    </div>
  </transition>
</template>
