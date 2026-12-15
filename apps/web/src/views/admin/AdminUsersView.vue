<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { api, ApiError, type AdminUser } from "../../api/client";
import { AppCard, AppShell, PageHeader } from "../../design-system";
import AdminTabs from "./AdminTabs.vue";

const PAGE_SIZE = 25;

const { t } = useI18n();

const query = ref("");
const page = ref(0);
const users = ref<AdminUser[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)));

function message(err: unknown) {
  return err instanceof ApiError || err instanceof Error ? err.message : t("admin.genericError");
}

let requestSeq = 0;
async function load() {
  const seq = ++requestSeq;
  loading.value = true;
  error.value = null;
  try {
    const res = await api.adminListUsers(query.value, PAGE_SIZE, page.value * PAGE_SIZE);
    if (seq !== requestSeq) return;
    users.value = res.users;
    total.value = res.total;
  } catch (err) {
    if (seq === requestSeq) error.value = message(err);
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
watch(query, () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    page.value = 0;
    void load();
  }, 300);
});
onMounted(load);
onUnmounted(() => clearTimeout(timer));

function goto(next: number) {
  page.value = Math.min(Math.max(next, 0), pageCount.value - 1);
  void load();
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString();
</script>

<template>
  <AppShell>
    <PageHeader class="mb-6" :title="t('admin.title')" :subtitle="t('admin.usersSubtitle')" />
    <AdminTabs />

    <AppCard>
      <InputText v-model="query" type="search" fluid :aria-label="t('admin.searchUsers')" :placeholder="t('admin.searchUsers')" class="mb-4" />
      <Message v-if="error" class="mb-3" severity="error" size="small">{{ error }}</Message>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr class="border-b-2 border-[color:var(--color-panel-ink)]">
              <th class="py-2 pr-3">{{ t("admin.colUser") }}</th>
              <th class="py-2 pr-3">{{ t("admin.colRole") }}</th>
              <th class="py-2 pr-3">{{ t("admin.colStatus") }}</th>
              <th class="py-2 pr-3">{{ t("admin.colJoined") }}</th>
              <th class="py-2 text-right"><span class="sr-only">{{ t("admin.colActions") }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in users" :key="u.id" class="border-b border-[color:var(--color-panel-ink)]/20">
              <td class="py-2 pr-3">
                <div class="font-semibold">{{ u.username }}</div>
                <div v-if="u.personaName" class="text-xs text-[color:var(--color-mist)]">{{ u.personaName }}</div>
              </td>
              <td class="py-2 pr-3">
                <ctk-badge :variant="u.role === 'admin' ? 'accent' : 'neutral'">{{ u.role }}</ctk-badge>
              </td>
              <td class="py-2 pr-3">
                <ctk-badge :variant="u.disabled ? 'danger' : 'neutral'">
                  {{ u.disabled ? t("admin.suspended") : t("admin.active") }}
                </ctk-badge>
              </td>
              <td class="py-2 pr-3">{{ fmtDate(u.createdAt) }}</td>
              <td class="py-2 text-right">
                <RouterLink
                  v-slot="{ navigate }"
                  custom
                  :to="{ name: 'admin-user-detail', params: { id: u.id } }"
                >
                  <Button
                    size="small"
                    severity="secondary"
                    outlined
                    :label="t('admin.view')"
                    :aria-label="t('admin.viewUser', { username: u.username })"
                    @click="navigate"
                  />
                </RouterLink>
              </td>
            </tr>
            <tr v-if="!loading && !users.length">
              <td colspan="5" class="py-6 text-center text-[color:var(--color-mist)]">{{ t("admin.noUsers") }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="mt-4 flex items-center justify-between text-sm">
        <span>{{ t("admin.pageOf", { page: page + 1, pages: pageCount, total }) }}</span>
        <div class="flex gap-2">
          <Button size="small" severity="secondary" outlined icon="pi pi-chevron-left" :aria-label="t('admin.prevPage')" :disabled="page === 0 || loading" @click="goto(page - 1)" />
          <Button size="small" severity="secondary" outlined icon="pi pi-chevron-right" :aria-label="t('admin.nextPage')" :disabled="page + 1 >= pageCount || loading" @click="goto(page + 1)" />
        </div>
      </div>
    </AppCard>
  </AppShell>
</template>
