<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, type AccessRequest } from "../../api/client";
import { useAppToast } from "../../composables/useAppToast";
import {
  connectAdminAccessLive,
  connectWhileVisible,
  type AdminAccessLiveHandle,
} from "../../lib/admin-access-live";

const { t, locale } = useI18n();
const { showError } = useAppToast();

const count = ref(0);
const open = ref(false);
const loading = ref(false);
const requests = ref<AccessRequest[]>([]);
const busyId = ref<number | null>(null);
let live: AdminAccessLiveHandle | null = null;

const badge = computed(() => (count.value > 99 ? "99+" : String(count.value)));

async function load() {
  loading.value = true;
  try {
    const res = await api.adminListAccessRequests();
    requests.value = res.requests;
    count.value = res.total;
  } catch (error) {
    showError(error instanceof Error ? error.message : t("access.loadFailed"));
  } finally {
    loading.value = false;
  }
}

function toggle() {
  open.value = !open.value;
  if (open.value) void load();
}

async function decide(request: AccessRequest, decision: "approve" | "reject") {
  busyId.value = request.id;
  try {
    await api.adminDecideAccessRequest(request.id, decision);
    requests.value = requests.value.filter((r) => r.id !== request.id);
    // The socket also pushes the new count; read it from the server rather than
    // adjusting locally, which raced with that push.
    count.value = (await api.adminAccessPendingCount()).pending;
  } catch (error) {
    showError(error instanceof Error ? error.message : t("access.decideFailed"));
    // Someone else may have decided it already; show the current list.
    void load();
  } finally {
    busyId.value = null;
  }
}

function requestedAt(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString(locale.value === "th" ? "th-TH" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

// A new request arriving while the popup is open shows up right away.
watch(count, (next, prev) => {
  if (open.value && next > prev && !loading.value) void load();
});

onMounted(() => {
  live = connectWhileVisible(() =>
    connectAdminAccessLive((next) => {
      count.value = next;
    }),
  );
});

onUnmounted(() => {
  live?.close();
  live = null;
});
</script>

<template>
  <div class="relative">
    <button
      type="button"
      class="access-bell"
      :aria-label="t('access.bellLabel', { count })"
      :aria-expanded="open"
      @click="toggle"
    >
      <i class="pi pi-bell" aria-hidden="true" />
      <span v-if="count > 0" class="access-bell__badge">{{ badge }}</span>
    </button>

    <Dialog
      :visible="open"
      modal
      :header="t('access.requestsTitle')"
      :style="{ width: 'min(32rem, 94vw)' }"
      @update:visible="open = $event"
    >
      <p v-if="loading && requests.length === 0" class="text-sm text-[color:var(--color-mist)]">
        {{ t("common.loading") }}
      </p>
      <p v-else-if="requests.length === 0" class="text-sm text-[color:var(--color-mist)]">
        {{ t("access.noRequests") }}
      </p>
      <ul v-else class="m-0 flex list-none flex-col gap-3 p-0">
        <li
          v-for="request in requests"
          :key="request.id"
          class="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[color:var(--color-line)] p-3"
        >
          <div class="min-w-0">
            <p class="m-0 truncate font-semibold">
              {{ request.personaName || request.username }}
              <span class="font-normal text-[color:var(--color-mist)]">@{{ request.username }}</span>
            </p>
            <p class="m-0 mt-1 text-sm">
              {{ t("access.wants", { app: t(`access.apps.${request.app}`) }) }}
            </p>
            <p class="m-0 mt-1 text-xs text-[color:var(--color-mist)]">
              {{ requestedAt(request.createdAt) }}
            </p>
          </div>
          <div class="flex shrink-0 gap-2">
            <Button
              size="small"
              severity="secondary"
              outlined
              :label="t('access.reject')"
              :disabled="busyId !== null"
              @click="decide(request, 'reject')"
            />
            <Button
              size="small"
              :label="t('access.approve')"
              :disabled="busyId !== null"
              @click="decide(request, 'approve')"
            />
          </div>
        </li>
      </ul>
    </Dialog>
  </div>
</template>

<style scoped>
.access-bell {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: 1px solid var(--color-line);
  border-radius: 999px;
  background: var(--color-panel);
  color: var(--color-foam);
  cursor: pointer;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.access-bell:hover,
.access-bell:focus-visible {
  color: var(--color-signal);
  border-color: var(--color-signal);
}

.access-bell__badge {
  position: absolute;
  top: -0.35rem;
  right: -0.35rem;
  min-width: 1.2rem;
  height: 1.2rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: var(--color-games-strong);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  line-height: 1.2rem;
  text-align: center;
}
</style>
