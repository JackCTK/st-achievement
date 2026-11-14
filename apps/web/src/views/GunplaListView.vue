<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, type GunplaKitSummary } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, EmptyState, PageHeader } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage } from "../lib/optimistic";

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap } = useAuth();
const { showError } = useAppToast();

const kits = ref<GunplaKitSummary[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);
const createOpen = ref(false);
const creating = ref(false);
const formName = ref("");
const formNotes = ref("");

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
    <p v-else-if="error" class="mt-8 text-[color:var(--color-watchlist)]">{{ error }}</p>

    <EmptyState v-else-if="!kits.length" class="mt-10" :title="t('gunpla.emptyTitle')">
      <p class="mb-4">{{ t("gunpla.emptyBody") }}</p>
      <Button type="button" :label="t('gunpla.newKit')" icon="pi pi-plus" @click="openCreate" />
    </EmptyState>

    <ul v-else class="mt-8 space-y-3">
      <li v-for="kit in kits" :key="kit.id">
        <RouterLink
          :to="{ name: 'gunpla-detail', params: { id: String(kit.id) } }"
          class="block rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-4 transition hover:-translate-y-0.5"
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
            <span
              class="shrink-0 rounded-full border-[2px] border-[color:var(--color-panel-ink)] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white"
              style="background: var(--color-gunpla)"
            >
              {{ kit.partCount ? Math.round((kit.cutCount / kit.partCount) * 100) : 0 }}%
            </span>
          </div>
          <div
            class="mt-3 h-2 overflow-hidden rounded-full border border-[color:var(--color-panel-ink)] bg-[color:var(--color-gunpla-soft)]"
          >
            <div
              class="h-full bg-[color:var(--color-gunpla)]"
              :style="{
                width: `${kit.partCount ? Math.min(100, (kit.cutCount / kit.partCount) * 100) : 0}%`,
              }"
            />
          </div>
        </RouterLink>
      </li>
    </ul>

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
        {{ t("gunpla.notes") }}
      </label>
      <Textarea id="gunpla-kit-notes" v-model="formNotes" class="w-full" rows="3" auto-resize />
      <p class="mt-3 text-xs text-[color:var(--color-mist)]">{{ t("gunpla.seedHint") }}</p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="createOpen = false" />
        <Button :label="t('common.add')" icon="pi pi-plus" :loading="creating" @click="createKit" />
      </template>
    </Dialog>
  </AppShell>
</template>
