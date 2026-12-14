<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, ApiError, type AdminUser, type AppKey } from "../../api/client";
import { APP_KEYS } from "../../lib/app-access";
import { AppCard, AppShell, PageHeader } from "../../design-system";
import { useAuth } from "../../composables/useAuth";
import AdminTabs from "./AdminTabs.vue";

const PAGE_SIZE = 25;

const { t } = useI18n();
const { user: me } = useAuth();

const query = ref("");
const page = ref(0);
const users = ref<AdminUser[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref<string | null>(null);
const busyId = ref<number | null>(null);

const resetResult = ref<{ username: string; password: string } | null>(null);
const copied = ref(false);
const deleteTarget = ref<AdminUser | null>(null);
const deleteConfirm = ref("");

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

async function run(target: AdminUser, action: () => Promise<void>) {
  busyId.value = target.id;
  error.value = null;
  try {
    await action();
  } catch (err) {
    error.value = message(err);
  } finally {
    busyId.value = null;
  }
}

function replaceUser(updated: AdminUser) {
  users.value = users.value.map((u) => (u.id === updated.id ? updated : u));
}

const toggleRole = (target: AdminUser) =>
  run(target, async () => {
    const { user } = await api.adminPatchUser(target.id, {
      role: target.role === "admin" ? "user" : "admin",
    });
    replaceUser(user);
  });

const toggleDisabled = (target: AdminUser) =>
  run(target, async () => {
    const { user } = await api.adminPatchUser(target.id, { disabled: !target.disabled });
    replaceUser(user);
  });

const resetPassword = (target: AdminUser) =>
  run(target, async () => {
    const { temporaryPassword } = await api.adminResetPassword(target.id);
    copied.value = false;
    resetResult.value = { username: target.username, password: temporaryPassword };
  });

async function copyPassword() {
  if (!resetResult.value) return;
  await navigator.clipboard?.writeText(resetResult.value.password);
  copied.value = true;
}

function askDelete(target: AdminUser) {
  deleteConfirm.value = "";
  deleteTarget.value = target;
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target || deleteConfirm.value !== target.username) return;
  await run(target, async () => {
    await api.adminDeleteUser(target.id, deleteConfirm.value);
    deleteTarget.value = null;
    await load();
  });
}

const appsTarget = ref<AdminUser | null>(null);
const appsSelected = ref<AppKey[]>([]);
const appsLoading = ref(false);
const appsSaving = ref(false);

async function openApps(target: AdminUser) {
  appsTarget.value = target;
  appsSelected.value = [];
  appsLoading.value = true;
  try {
    appsSelected.value = (await api.adminGetUserApps(target.id)).apps;
  } catch (err) {
    error.value = message(err);
    appsTarget.value = null;
  } finally {
    appsLoading.value = false;
  }
}

async function saveApps() {
  const target = appsTarget.value;
  if (!target) return;
  appsSaving.value = true;
  try {
    await api.adminSetUserApps(target.id, appsSelected.value);
    appsTarget.value = null;
  } catch (err) {
    error.value = message(err);
  } finally {
    appsSaving.value = false;
  }
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString();
</script>

<template>
  <AppShell>
    <PageHeader class="mb-6" :title="t('admin.title')" :subtitle="t('admin.usersSubtitle')" />
    <AdminTabs />

    <AppCard>
      <InputText v-model="query" fluid :placeholder="t('admin.searchUsers')" class="mb-4" />
      <Message v-if="error" class="mb-3" severity="error" size="small">{{ error }}</Message>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr class="border-b-2 border-[color:var(--color-panel-ink)]">
              <th class="py-2 pr-3">{{ t("admin.colUser") }}</th>
              <th class="py-2 pr-3">{{ t("admin.colRole") }}</th>
              <th class="py-2 pr-3">{{ t("admin.colStatus") }}</th>
              <th class="py-2 pr-3">{{ t("admin.colJoined") }}</th>
              <th class="py-2 text-right">{{ t("admin.colActions") }}</th>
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
              <td class="py-2">
                <div class="flex flex-wrap justify-end gap-1">
                  <Button
                    size="small" severity="secondary" outlined
                    :label="u.role === 'admin' ? t('admin.makeUser') : t('admin.makeAdmin')"
                    :disabled="busyId === u.id || u.id === me?.id"
                    @click="toggleRole(u)"
                  />
                  <Button
                    size="small" severity="secondary" outlined
                    :label="u.disabled ? t('admin.resume') : t('admin.suspend')"
                    :disabled="busyId === u.id || u.id === me?.id"
                    @click="toggleDisabled(u)"
                  />
                  <Button
                    v-if="u.role !== 'admin'"
                    size="small" severity="secondary" outlined
                    :label="t('access.manageApps')"
                    :disabled="busyId === u.id"
                    @click="openApps(u)"
                  />
                  <Button
                    size="small" severity="secondary" outlined
                    :label="t('admin.resetPassword')"
                    :disabled="busyId === u.id"
                    @click="resetPassword(u)"
                  />
                  <Button
                    size="small" severity="danger" outlined icon="pi pi-trash"
                    :aria-label="t('common.delete')"
                    :disabled="busyId === u.id || u.id === me?.id"
                    @click="askDelete(u)"
                  />
                </div>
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
          <Button size="small" severity="secondary" outlined icon="pi pi-chevron-left" :disabled="page === 0 || loading" @click="goto(page - 1)" />
          <Button size="small" severity="secondary" outlined icon="pi pi-chevron-right" :disabled="page + 1 >= pageCount || loading" @click="goto(page + 1)" />
        </div>
      </div>
    </AppCard>

    <Dialog :visible="Boolean(resetResult)" modal :header="t('admin.resetDoneTitle')" @update:visible="resetResult = null">
      <template v-if="resetResult">
        <p class="text-sm">{{ t("admin.resetDoneBody", { username: resetResult.username }) }}</p>
        <code class="my-4 block select-all rounded-[6px] border-2 border-[color:var(--color-panel-ink)] p-3 text-lg">{{ resetResult.password }}</code>
        <p class="text-xs text-[color:var(--color-mist)]">{{ t("admin.resetShownOnce") }}</p>
      </template>
      <template #footer>
        <Button severity="secondary" outlined :label="copied ? t('admin.copied') : t('admin.copy')" icon="pi pi-copy" @click="copyPassword" />
        <Button :label="t('admin.close')" @click="resetResult = null" />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(appsTarget)"
      modal
      :header="t('access.manageAppsTitle', { username: appsTarget?.username ?? '' })"
      @update:visible="appsTarget = null"
    >
      <p class="text-sm text-[color:var(--color-mist)]">{{ t("access.manageAppsBody") }}</p>
      <p v-if="appsLoading" class="mt-3 text-sm">{{ t("common.loading") }}</p>
      <ul v-else class="mt-3 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
        <li v-for="app in APP_KEYS" :key="app" class="flex items-center gap-2">
          <Checkbox v-model="appsSelected" :inputId="`app-${app}`" :value="app" />
          <label :for="`app-${app}`">{{ t(`access.apps.${app}`) }}</label>
        </li>
      </ul>
      <template #footer>
        <Button severity="secondary" outlined :label="t('common.cancel')" @click="appsTarget = null" />
        <Button :label="t('common.save')" :disabled="appsLoading || appsSaving" @click="saveApps" />
      </template>
    </Dialog>

    <Dialog :visible="Boolean(deleteTarget)" modal :header="t('admin.deleteTitle')" @update:visible="deleteTarget = null">
      <template v-if="deleteTarget">
        <p class="text-sm">{{ t("admin.deleteBody", { username: deleteTarget.username }) }}</p>
        <InputText v-model="deleteConfirm" fluid class="mt-4" :placeholder="deleteTarget.username" />
      </template>
      <template #footer>
        <Button severity="secondary" outlined :label="t('common.cancel')" @click="deleteTarget = null" />
        <Button severity="danger" :label="t('admin.deleteConfirm')" :disabled="!deleteTarget || deleteConfirm !== deleteTarget.username || busyId !== null" @click="confirmDelete" />
      </template>
    </Dialog>
  </AppShell>
</template>
