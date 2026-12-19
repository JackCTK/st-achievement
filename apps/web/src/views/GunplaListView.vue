<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, type GunplaKitStatus, type GunplaKitSummary } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, EmptyState, PageHeader } from "../design-system";
import GunplaDeleteKitDialog from "../components/GunplaDeleteKitDialog.vue";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { matchesDeleteConfirm } from "../lib/delete-confirm";
import { errorMessage } from "../lib/optimistic";

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap } = useAuth();
const { showError, showSuccess } = useAppToast();

const kits = ref<GunplaKitSummary[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const createOpen = ref(false);
const creating = ref(false);
const formName = ref("");
const formNotes = ref("");
const statusFilter = ref<"all" | GunplaKitStatus>("building");
const deleteTarget = ref<GunplaKitSummary | null>(null);
const deleteKitConfirm = ref("");
const deletingId = ref<number | null>(null);
const canDeleteKit = computed(() =>
  matchesDeleteConfirm(deleteKitConfirm.value, deleteTarget.value?.name ?? ""),
);

const statusTabs = computed(() => {
  const count = (status: GunplaKitStatus) =>
    kits.value.filter((kit) => kit.status === status).length;
  return [
    { label: `${t("common.all")} (${kits.value.length})`, value: "all" as const },
    { label: `${t("gunpla.statusNotStarted")} (${count("not_started")})`, value: "not_started" as const },
    { label: `${t("gunpla.statusBuilding")} (${count("building")})`, value: "building" as const },
    { label: `${t("gunpla.statusBuilt")} (${count("built")})`, value: "built" as const },
  ];
});

const visibleKits = computed(() =>
  statusFilter.value === "all"
    ? kits.value
    : kits.value.filter((kit) => kit.status === statusFilter.value),
);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const data = await api.listGunplaKits();
    kits.value = data.kits;
  } catch (e) {
    error.value = errorMessage(e, t("gunpla.loadFailed"));
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  formName.value = "";
  formNotes.value = "";
  createOpen.value = true;
}

async function createKit() {
  const name = formName.value.trim();
  if (!name) {
    showError(t("gunpla.enterName"));
    return;
  }
  creating.value = true;
  try {
    const { kit } = await api.createGunplaKit({
      name,
      notes: formNotes.value.trim() || undefined,
      seedDefaultSections: true,
      sectionNames: [
        t("gunpla.sectionHead"),
        t("gunpla.sectionTorso"),
        t("gunpla.sectionLeftArm"),
        t("gunpla.sectionRightArm"),
        t("gunpla.sectionLeftLeg"),
        t("gunpla.sectionRightLeg"),
        t("gunpla.sectionExtras"),
      ],
    });
    createOpen.value = false;
    await router.push({ name: "gunpla-detail", params: { id: String(kit.id) } });
  } catch (e) {
    showError(errorMessage(e, t("gunpla.createFailed")));
  } finally {
    creating.value = false;
  }
}

function openDeleteKit(kit: GunplaKitSummary) {
  if (deletingId.value != null) return;
  deleteKitConfirm.value = "";
  deleteTarget.value = kit;
}

function closeDeleteKit() {
  deleteTarget.value = null;
  deleteKitConfirm.value = "";
}

async function confirmDeleteKit() {
  const target = deleteTarget.value;
  if (!target || deletingId.value != null) return;
  if (!canDeleteKit.value) return;
  deletingId.value = target.id;
  try {
    await api.deleteGunplaKit(target.id);
    kits.value = kits.value.filter((kit) => kit.id !== target.id);
    closeDeleteKit();
    showSuccess(t("gunpla.kitDeleted", { name: target.name }));
  } catch (e) {
    showError(errorMessage(e, t("gunpla.deleteKitFailed", { name: target.name })));
  } finally {
    deletingId.value = null;
  }
}

function progressLabel(kit: GunplaKitSummary) {
  if (kit.partCount === 0) return t("gunpla.noPartsYet");
  return t("gunpla.cutProgress", {
    cut: kit.cutCount,
    total: kit.partCount,
    sections: kit.completeSectionCount,
    sectionTotal: kit.sectionCount,
  });
}

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  await load();
});
</script>

<template>
  <AppShell>
    <PageHeader
      :eyebrow="t('gunpla.eyebrow')"
      :title="t('gunpla.title')"
      :subtitle="t('gunpla.subtitle')"
      full-width
    >
      <template #actions>
        <Button
          type="button"
          :label="t('gunpla.newKit')"
          icon="pi pi-plus"
          @click="openCreate"
        />
      </template>
    </PageHeader>

    <LoadingBlock v-if="loading" class="mt-8" :label="t('common.loading')" />
    <p v-else-if="error" class="mt-8 text-[color:var(--color-danger-ink)]">{{ error }}</p>

    <EmptyState v-else-if="!kits.length" class="mt-10" :title="t('gunpla.emptyTitle')">
      <p>{{ t("gunpla.emptyBody") }}</p>
      <template #action>
        <Button type="button" :label="t('gunpla.newKit')" icon="pi pi-plus" @click="openCreate" />
      </template>
    </EmptyState>

    <template v-else>
    <SelectButton
      v-model="statusFilter"
      :aria-label="t('common.filterByStatus')"
      :options="statusTabs"
      option-label="label"
      option-value="value"
      :allow-empty="false"
      class="mt-6 w-full"
    />

    <p v-if="!visibleKits.length" class="mt-8 text-center text-sm text-[color:var(--color-ink-soft)]">
      {{ t("gunpla.emptyFilter") }}
    </p>

    <ul v-else class="mt-5 space-y-3">
      <li v-for="kit in visibleKits" :key="kit.id">
        <div
          class="flex items-stretch gap-1 rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] transition hover:-translate-y-0.5"
        >
          <RouterLink
            :to="{ name: 'gunpla-detail', params: { id: String(kit.id) } }"
            class="block min-w-0 flex-1 p-4"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h2 class="m-0 truncate font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
                  {{ kit.name }}
                </h2>
                <p class="mt-1 text-sm text-[color:var(--color-ink-soft)]">
                  {{ progressLabel(kit) }}
                </p>
              </div>
              <ctk-badge variant="accent">
                {{ kit.partCount ? Math.round((kit.cutCount / kit.partCount) * 100) : 0 }}%
              </ctk-badge>
            </div>
            <ctk-progress
              class="mt-3 block"
              :value.prop="kit.partCount ? Math.min(100, (kit.cutCount / kit.partCount) * 100) : 0"
              :max.prop="100"
              :label="progressLabel(kit)"
            />
          </RouterLink>
          <Button
            type="button"
            icon="pi pi-trash"
            severity="danger"
            text
            rounded
            class="shrink-0 self-center me-1"
            :aria-label="t('gunpla.deleteKitAria', { name: kit.name })"
            :loading="deletingId === kit.id"
            :disabled="deletingId != null"
            @click="openDeleteKit(kit)"
          />
        </div>
      </li>
    </ul>
    </template>

    <Dialog
      v-model:visible="createOpen"
      modal
      :header="t('gunpla.newKitHeader')"
      class="w-full max-w-md"
    >
      <label class="mb-1 block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]" for="gunpla-kit-name">
        {{ t("gunpla.kitName") }}
      </label>
      <InputText id="gunpla-kit-name" v-model="formName" class="w-full" :placeholder="t('gunpla.kitNamePlaceholder')" />
      <label class="mb-1 mt-4 block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]" for="gunpla-kit-notes">
        {{ t("common.notes") }}
      </label>
      <Textarea id="gunpla-kit-notes" v-model="formNotes" class="w-full" rows="3" auto-resize />
      <p class="mt-3 text-xs text-[color:var(--color-mist)]">{{ t("gunpla.seedHint") }}</p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="createOpen = false" />
        <Button :label="t('common.add')" icon="pi pi-plus" :loading="creating" @click="createKit" />
      </template>
    </Dialog>

    <GunplaDeleteKitDialog
      :visible="Boolean(deleteTarget)"
      v-model:confirm-text="deleteKitConfirm"
      :kit-name="deleteTarget?.name ?? ''"
      :loading="deletingId != null"
      @update:visible="(value: boolean) => { if (!value) closeDeleteKit(); }"
      @confirm="confirmDeleteKit"
    />
  </AppShell>
</template>
