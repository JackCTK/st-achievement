<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { ApiError, type GunplaSavedColor } from "../api/client";
import { AppShell, EmptyState, LoadingBlock, PageHeader } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useSavedColors } from "../lib/gunpla-saved-colors";

const { t } = useI18n();
const { showError, showSuccess } = useAppToast();
const store = useSavedColors();

const loading = ref(true);
const loadError = ref<string | null>(null);
const saving = ref(false);

const newName = ref("");
const newHex = ref("#B8B8B8");

/** Per-row drafts so edits do not overwrite each other until saved. */
const drafts = ref<Record<number, { name: string; hex: string }>>({});

const colors = computed(() => store.colors.value);

watch(
  colors,
  (list) => {
    const next: Record<number, { name: string; hex: string }> = {};
    for (const color of list) {
      next[color.id] = drafts.value[color.id] ?? { name: color.name, hex: color.hex };
    }
    drafts.value = next;
  },
  { immediate: true },
);

function isDirty(id: number, name: string, hex: string): boolean {
  const draft = drafts.value[id];
  return !!draft && (draft.name !== name || draft.hex.toUpperCase() !== hex.toUpperCase());
}

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.status === 409) return t("savedColors.duplicate");
  if (error instanceof ApiError && error.status === 400) return t("savedColors.invalid");
  return fallback;
}

async function load() {
  loading.value = true;
  loadError.value = null;
  try {
    await store.load(true);
  } catch {
    loadError.value = t("savedColors.loadFailed");
  } finally {
    loading.value = false;
  }
}

async function addColor() {
  saving.value = true;
  try {
    await store.create(newName.value.trim(), newHex.value);
    newName.value = "";
    showSuccess(t("savedColors.saved"));
  } catch (e) {
    showError(messageFor(e, t("savedColors.saveFailed")));
  } finally {
    saving.value = false;
  }
}

async function saveRow(id: number) {
  const draft = drafts.value[id];
  if (!draft) return;
  saving.value = true;
  try {
    await store.update(id, { name: draft.name.trim(), hex: draft.hex });
    showSuccess(t("savedColors.updated"));
  } catch (e) {
    showError(messageFor(e, t("savedColors.saveFailed")));
  } finally {
    saving.value = false;
  }
}

/** Color waiting for the delete confirmation dialog. */
const pendingDelete = ref<GunplaSavedColor | null>(null);

function requestDelete(color: GunplaSavedColor) {
  pendingDelete.value = color;
}

async function confirmDelete() {
  const target = pendingDelete.value;
  if (!target) return;
  saving.value = true;
  try {
    await store.remove(target.id);
    pendingDelete.value = null;
    showSuccess(t("savedColors.deleted"));
  } catch (e) {
    showError(messageFor(e, t("savedColors.saveFailed")));
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <AppShell>
    <PageHeader
      :eyebrow="t('savedColors.eyebrow')"
      :title="t('savedColors.title')"
      :subtitle="t('savedColors.subtitle')"
      full-width
    />

    <form
      class="mt-6 flex flex-wrap items-end gap-3 rounded-xl border border-[color:var(--color-line)] p-4"
      @submit.prevent="addColor"
    >
      <label class="block min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]" for="saved-color-new-name">
        {{ t("savedColors.name") }}
        <InputText id="saved-color-new-name" v-model="newName" class="mt-1 w-full" :placeholder="t('gunpla.runnerColorsCustomPlaceholder')" />
      </label>
      <label class="m-auto flex flex-col text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]" for="saved-color-new-hex">
        {{ t("savedColors.hex") }}
        <input
          id="saved-color-new-hex"
          v-model="newHex"
          type="color"
          class="mt-1 h-9 w-12 cursor-pointer rounded border border-[color:var(--color-panel-ink)] bg-transparent p-0.5"
        />
      </label>
      <Button type="submit" :label="t('savedColors.add')" icon="pi pi-plus" :disabled="saving" />
    </form>

    <LoadingBlock v-if="loading" class="mt-8" :label="t('common.loading')" />
    <p v-else-if="loadError" class="mt-8 text-[color:var(--color-watchlist)]">{{ loadError }}</p>

    <EmptyState v-else-if="!colors.length" class="mt-10" :title="t('savedColors.empty')" />

    <ul v-else class="mt-6 space-y-3">
      <li
        v-for="color in colors"
        :key="color.id"
        class="flex flex-wrap items-end gap-3 rounded-xl border border-[color:var(--color-line)] p-4"
      >
        <span
          class="m-auto inline-block h-8 w-8 shrink-0 rounded-full border border-[color:var(--color-panel-ink)]"
          :style="{ background: drafts[color.id]?.hex ?? color.hex }"
          aria-hidden="true"
        />
        <label class="block min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]" :for="`saved-color-name-${color.id}`">
          {{ t("savedColors.name") }}
          <InputText v-if="drafts[color.id]" :id="`saved-color-name-${color.id}`" v-model="drafts[color.id]!.name" class="mt-1 w-full" />
        </label>
        <label class="m-auto flex flex-col text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]" :for="`saved-color-hex-${color.id}`">
          {{ t("savedColors.hex") }}
          <input
            v-if="drafts[color.id]"
            :id="`saved-color-hex-${color.id}`"
            v-model="drafts[color.id]!.hex"
            type="color"
            class="mt-1 h-9 w-12 cursor-pointer rounded border border-[color:var(--color-panel-ink)] bg-transparent p-0.5"
          />
        </label>
        <div class="flex gap-2">
          <Button
            type="button"
            :label="t('savedColors.save')"
            size="small"
            :disabled="saving || !isDirty(color.id, color.name, color.hex)"
            @click="saveRow(color.id)"
          />
          <Button
            type="button"
            :label="t('savedColors.delete')"
            severity="danger"
            size="small"
            outlined
            :disabled="saving"
            @click="requestDelete(color)"
          />
        </div>
      </li>
    </ul>

    <Dialog
      :visible="pendingDelete !== null"
      modal
      :closable="!saving"
      :dismissableMask="!saving"
      :closeOnEscape="!saving"
      :header="t('savedColors.deleteTitle')"
      @update:visible="(value: boolean) => { if (!value) pendingDelete = null; }"
    >
      <div v-if="pendingDelete" class="flex items-center gap-3">
        <span
          class="inline-block h-8 w-8 shrink-0 rounded-full border border-[color:var(--color-panel-ink)]"
          :style="{ background: pendingDelete.hex }"
          aria-hidden="true"
        />
        <span class="font-[family-name:var(--font-display)] text-xl font-black text-[color:var(--color-foam)]">
          {{ pendingDelete.name }}
        </span>
      </div>
      <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
        {{ t("savedColors.deleteConfirm") }}
      </p>

      <template #footer>
        <Button
          :label="t('savedColors.cancel')"
          severity="secondary"
          outlined
          :disabled="saving"
          @click="pendingDelete = null"
        />
        <Button
          :label="t('savedColors.delete')"
          severity="danger"
          :loading="saving"
          :disabled="saving"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </AppShell>
</template>
