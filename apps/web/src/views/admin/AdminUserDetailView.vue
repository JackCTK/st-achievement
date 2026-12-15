<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { api, ApiError, type AdminUser, type AppKey } from "../../api/client";
import { AppCard, AppShell, Breadcrumb, PageHeader } from "../../design-system";
import { useAuth } from "../../composables/useAuth";
import { useAppToast } from "../../composables/useAppToast";
import { APP_KEYS } from "../../lib/app-access";
import AdminTabs from "./AdminTabs.vue";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { user: me } = useAuth();
const { showSuccess } = useAppToast();

const userId = computed(() => Number(route.params.id));
const target = ref<AdminUser | null>(null);
const loading = ref(false);
const notFound = ref(false);
const error = ref<string | null>(null);
const busy = ref(false);

const apps = ref<AppKey[]>([]);
const savedApps = ref<AppKey[]>([]);
const appsSaving = ref(false);
const appsDirty = computed(
  () => [...apps.value].sort().join(",") !== [...savedApps.value].sort().join(","),
);

const resetResult = ref<string | null>(null);
const copied = ref(false);
const deleteOpen = ref(false);
const deleteConfirm = ref("");

const isSelf = computed(() => target.value?.id === me.value?.id);
const isAdmin = computed(() => target.value?.role === "admin");

function message(err: unknown) {
  return err instanceof ApiError || err instanceof Error ? err.message : t("admin.genericError");
}

async function load() {
  if (!Number.isFinite(userId.value)) {
    notFound.value = true;
    return;
  }
  loading.value = true;
  error.value = null;
  notFound.value = false;
  try {
    const { user } = await api.adminGetUser(userId.value);
    target.value = user;
    if (user.role !== "admin") {
      const granted = (await api.adminGetUserApps(user.id)).apps;
      apps.value = [...granted];
      savedApps.value = [...granted];
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound.value = true;
    else error.value = message(err);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(userId, load);

async function run(action: () => Promise<void>) {
  busy.value = true;
  error.value = null;
  try {
    await action();
  } catch (err) {
    error.value = message(err);
  } finally {
    busy.value = false;
  }
}

const toggleRole = () =>
  run(async () => {
    if (!target.value) return;
    const { user } = await api.adminPatchUser(target.value.id, {
      role: target.value.role === "admin" ? "user" : "admin",
    });
    target.value = user;
    // Demoted admins start with whatever was granted before.
    if (user.role !== "admin") {
      const granted = (await api.adminGetUserApps(user.id)).apps;
      apps.value = [...granted];
      savedApps.value = [...granted];
    }
  });

const toggleDisabled = () =>
  run(async () => {
    if (!target.value) return;
    const { user } = await api.adminPatchUser(target.value.id, {
      disabled: !target.value.disabled,
    });
    target.value = user;
  });

const resetPassword = () =>
  run(async () => {
    if (!target.value) return;
    const { temporaryPassword } = await api.adminResetPassword(target.value.id);
    copied.value = false;
    resetResult.value = temporaryPassword;
  });

async function copyPassword() {
  if (!resetResult.value) return;
  await navigator.clipboard?.writeText(resetResult.value);
  copied.value = true;
}

async function saveApps() {
  if (!target.value) return;
  appsSaving.value = true;
  error.value = null;
  try {
    const res = await api.adminSetUserApps(target.value.id, apps.value);
    apps.value = [...res.apps];
    savedApps.value = [...res.apps];
    showSuccess(t("admin.appsSaved"));
  } catch (err) {
    error.value = message(err);
  } finally {
    appsSaving.value = false;
  }
}

function openDelete() {
  deleteConfirm.value = "";
  deleteOpen.value = true;
}

async function confirmDelete() {
  const current = target.value;
  if (!current || deleteConfirm.value !== current.username) return;
  await run(async () => {
    await api.adminDeleteUser(current.id, deleteConfirm.value);
    deleteOpen.value = false;
    await router.replace({ name: "admin-users" });
  });
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString();
</script>

<template>
  <AppShell>
    <PageHeader class="mb-6" :title="t('admin.title')" :subtitle="t('admin.usersSubtitle')" />
    <AdminTabs />

    <Breadcrumb
      class="mb-4"
      :items="[
        { label: t('admin.tabUsers'), to: { name: 'admin-users' } },
        { label: target?.username ?? '…' },
      ]"
    />

    <Message v-if="error" class="mb-3" severity="error" size="small">{{ error }}</Message>

    <AppCard v-if="notFound">
      <p class="m-0 text-sm">{{ t("admin.userNotFound") }}</p>
    </AppCard>

    <AppCard v-else-if="loading && !target">
      <p class="m-0 text-sm text-[color:var(--color-mist)]">{{ t("common.loading") }}</p>
    </AppCard>

    <div v-else-if="target" class="flex flex-col gap-6">
      <AppCard>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="m-0 truncate text-xl font-bold">{{ target.username }}</h2>
            <p v-if="target.personaName" class="m-0 mt-1 text-sm text-[color:var(--color-mist)]">
              {{ target.personaName }}
            </p>
          </div>
          <div class="flex gap-2">
            <ctk-badge :variant="target.role === 'admin' ? 'accent' : 'neutral'">{{ target.role }}</ctk-badge>
            <ctk-badge :variant="target.disabled ? 'danger' : 'neutral'">
              {{ target.disabled ? t("admin.suspended") : t("admin.active") }}
            </ctk-badge>
          </div>
        </div>
        <dl class="m-0 mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt class="text-[color:var(--color-mist)]">{{ t("admin.colJoined") }}</dt>
          <dd class="m-0">{{ fmtDate(target.createdAt) }}</dd>
          <dt class="text-[color:var(--color-mist)]">Steam ID</dt>
          <dd class="m-0 break-all">{{ target.steamId ?? "—" }}</dd>
        </dl>
      </AppCard>

      <AppCard>
        <h3 class="m-0 text-base font-bold">{{ t("admin.appsTitle") }}</h3>
        <p v-if="isAdmin" class="m-0 mt-2 text-sm text-[color:var(--color-mist)]">
          {{ t("admin.appsAdminNote") }}
        </p>
        <template v-else>
          <p class="m-0 mt-2 text-sm text-[color:var(--color-mist)]">{{ t("access.manageAppsBody") }}</p>
          <ul class="mt-3 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
            <li v-for="app in APP_KEYS" :key="app" class="flex items-center gap-2">
              <Checkbox v-model="apps" :inputId="`app-${app}`" :value="app" :disabled="appsSaving" />
              <label :for="`app-${app}`">{{ t(`access.apps.${app}`) }}</label>
            </li>
          </ul>
          <div class="mt-4 flex justify-end gap-2">
            <Button
              severity="secondary"
              outlined
              :label="t('admin.appsReset')"
              :disabled="!appsDirty || appsSaving"
              @click="apps = [...savedApps]"
            />
            <Button :label="t('common.save')" :disabled="!appsDirty || appsSaving" @click="saveApps" />
          </div>
        </template>
      </AppCard>

      <AppCard>
        <h3 class="m-0 text-base font-bold">{{ t("admin.accountTitle") }}</h3>
        <p v-if="isSelf" class="m-0 mt-2 text-sm text-[color:var(--color-mist)]">{{ t("admin.selfNote") }}</p>
        <div class="mt-4 flex flex-wrap gap-2">
          <Button
            severity="secondary"
            outlined
            :label="target.role === 'admin' ? t('admin.makeUser') : t('admin.makeAdmin')"
            :disabled="busy || isSelf"
            @click="toggleRole"
          />
          <Button
            severity="secondary"
            outlined
            :label="target.disabled ? t('admin.resume') : t('admin.suspend')"
            :disabled="busy || isSelf"
            @click="toggleDisabled"
          />
          <Button
            severity="secondary"
            outlined
            :label="t('admin.resetPassword')"
            :disabled="busy"
            @click="resetPassword"
          />
          <Button
            severity="danger"
            outlined
            icon="pi pi-trash"
            :label="t('admin.deleteTitle')"
            :disabled="busy || isSelf"
            @click="openDelete"
          />
        </div>
      </AppCard>
    </div>

    <Dialog :visible="Boolean(resetResult)" modal :header="t('admin.resetDoneTitle')" @update:visible="resetResult = null">
      <template v-if="resetResult && target">
        <p class="text-sm">{{ t("admin.resetDoneBody", { username: target.username }) }}</p>
        <code class="my-4 block select-all rounded-[6px] border-2 border-[color:var(--color-panel-ink)] p-3 text-lg">{{ resetResult }}</code>
        <p class="text-xs text-[color:var(--color-mist)]">{{ t("admin.resetShownOnce") }}</p>
      </template>
      <template #footer>
        <Button severity="secondary" outlined :label="copied ? t('admin.copied') : t('admin.copy')" icon="pi pi-copy" @click="copyPassword" />
        <Button :label="t('admin.close')" @click="resetResult = null" />
      </template>
    </Dialog>

    <Dialog :visible="deleteOpen" modal :header="t('admin.deleteTitle')" @update:visible="deleteOpen = false">
      <template v-if="target">
        <p class="text-sm">{{ t("admin.deleteBody", { username: target.username }) }}</p>
        <InputText v-model="deleteConfirm" fluid class="mt-4" :aria-label="t('common.deleteConfirmLabel')" autocomplete="off" :placeholder="target.username" />
      </template>
      <template #footer>
        <Button severity="secondary" outlined :label="t('common.cancel')" @click="deleteOpen = false" />
        <Button
          severity="danger"
          :label="t('admin.deleteConfirm')"
          :disabled="!target || deleteConfirm !== target.username || busy"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </AppShell>
</template>
