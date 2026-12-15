<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, type SupplyItem } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, EmptyState, PageHeader } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage, runOptimistic } from "../lib/optimistic";
import { ensurePushSubscription } from "../lib/push";

type StatusFilter = "all" | "low" | "ok";

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap, loading: authLoading } = useAuth();
const { showError, showSuccess } = useAppToast();

const items = ref<SupplyItem[]>([]);
const totalCount = ref(0);
const lowCount = ref(0);
const okCount = ref(0);

const statusFilter = ref<StatusFilter>("low");
const sort = ref<"low-first" | "name" | "recent">("low-first");

const loading = ref(true);
const error = ref<string | null>(null);
const busyId = ref<number | null>(null);
const reminding = ref(false);

const editorOpen = ref(false);
const editorMode = ref<"create" | "edit">("create");
const editorTarget = ref<SupplyItem | null>(null);
const formName = ref("");
const formQuantity = ref(1);
const formUnit = ref("pcs");
const formLowThreshold = ref(1);
const formNotes = ref("");
const saving = ref(false);

const deleteTarget = ref<SupplyItem | null>(null);

const unitSuggestions = ["pcs", "bottle", "roll", "box", "bag", "ml", "g", "pack"];

const statusOptions = computed(() => [
  { label: t("supplies.filterLow"), value: "low" as const },
  { label: t("common.all"), value: "all" as const },
  { label: t("supplies.filterOk"), value: "ok" as const },
]);

const sortOptions = computed(() => [
  { label: t("supplies.sortLowFirst"), value: "low-first" as const },
  { label: t("common.name"), value: "name" as const },
  { label: t("supplies.sortRecent"), value: "recent" as const },
]);

const emptyHint = computed(() => {
  if (totalCount.value === 0) return t("supplies.emptyAdd");
  if (statusFilter.value === "low") return t("supplies.emptyLow");
  return t("supplies.emptyFilter");
});

async function loadList() {
  loading.value = true;
  error.value = null;
  try {
    const data = await api.listSupplies({
      status: statusFilter.value,
      sort: sort.value,
    });
    items.value = data.items;
    totalCount.value = data.totalCount;
    lowCount.value = data.lowCount;
    okCount.value = data.okCount;
  } catch (e) {
    error.value = errorMessage(e, "Failed to load supplies");
  } finally {
    loading.value = false;
  }
}

function statusLabel(opt: { label: string; value: StatusFilter }): string {
  if (opt.value === "low") return `${opt.label} (${lowCount.value})`;
  if (opt.value === "ok") return `${opt.label} (${okCount.value})`;
  return `${opt.label} (${totalCount.value})`;
}

const statusTabOptions = computed(() =>
  statusOptions.value.map((opt) => ({ label: statusLabel(opt), value: opt.value })),
);

function openCreate() {
  editorMode.value = "create";
  editorTarget.value = null;
  formName.value = "";
  formQuantity.value = 1;
  formUnit.value = "pcs";
  formLowThreshold.value = 1;
  formNotes.value = "";
  editorOpen.value = true;
}

function openEdit(item: SupplyItem) {
  editorMode.value = "edit";
  editorTarget.value = item;
  formName.value = item.name;
  formQuantity.value = item.quantity;
  formUnit.value = item.unit;
  formLowThreshold.value = item.lowThreshold;
  formNotes.value = item.notes;
  editorOpen.value = true;
}

async function saveEditor() {
  const name = formName.value.trim();
  if (!name) {
    showError(t("supplies.enterName"));
    return;
  }
  const quantity = Math.max(0, Number(formQuantity.value) || 0);
  const lowThreshold = Math.max(0, Number(formLowThreshold.value) || 0);
  saving.value = true;
  try {
    if (editorMode.value === "create") {
      await api.createSupply({
        name,
        quantity,
        unit: formUnit.value.trim() || "pcs",
        lowThreshold,
        notes: formNotes.value.trim(),
      });
      void ensurePushSubscription();
    } else if (editorTarget.value) {
      await api.updateSupply(editorTarget.value.id, {
        name,
        quantity,
        unit: formUnit.value.trim() || "pcs",
        lowThreshold,
        notes: formNotes.value.trim(),
      });
    }
    editorOpen.value = false;
    await loadList();
  } catch (e) {
    showError(errorMessage(e, "Failed to save"));
  } finally {
    saving.value = false;
  }
}

function onSupplyStep(item: SupplyItem, event: Event) {
  const next = (event as CustomEvent<{ value: number }>).detail?.value;
  if (!Number.isFinite(next)) return;
  const delta = Math.round((next - item.quantity) * 100) / 100;
  if (delta === 0) return;
  void adjustQuantity(item, delta);
}

async function adjustQuantity(item: SupplyItem, delta: number) {
  if (busyId.value === item.id) return;
  const nextQty = Math.max(0, Math.round((item.quantity + delta) * 100) / 100);
  const snapshot = {
    items: items.value.slice(),
    lowCount: lowCount.value,
    okCount: okCount.value,
  };
  const wasLow = item.isLow;
  const nextLow = nextQty <= item.lowThreshold;
  busyId.value = item.id;
  try {
    await runOptimistic({
      apply: () => {
        items.value = items.value.map((row) =>
          row.id === item.id
            ? { ...row, quantity: nextQty, isLow: nextLow }
            : row,
        );
        if (!wasLow && nextLow) {
          lowCount.value += 1;
          okCount.value = Math.max(0, okCount.value - 1);
        } else if (wasLow && !nextLow) {
          okCount.value += 1;
          lowCount.value = Math.max(0, lowCount.value - 1);
        }
        if (statusFilter.value === "low" && !nextLow) {
          items.value = items.value.filter((row) => row.id !== item.id);
        } else if (statusFilter.value === "ok" && nextLow) {
          items.value = items.value.filter((row) => row.id !== item.id);
        }
      },
      rollback: () => {
        items.value = snapshot.items;
        lowCount.value = snapshot.lowCount;
        okCount.value = snapshot.okCount;
      },
      request: () => api.updateSupply(item.id, { delta }),
      onSuccess: ({ item: updated }) => {
        if (
          (statusFilter.value === "low" && !updated.isLow) ||
          (statusFilter.value === "ok" && updated.isLow)
        ) {
          items.value = items.value.filter((row) => row.id !== updated.id);
          return;
        }
        items.value = items.value.map((row) => (row.id === updated.id ? updated : row));
      },
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to update quantity"));
  } finally {
    if (busyId.value === item.id) busyId.value = null;
  }
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target) return;
  const snapshot = {
    items: items.value.slice(),
    totalCount: totalCount.value,
    lowCount: lowCount.value,
    okCount: okCount.value,
  };
  busyId.value = target.id;
  deleteTarget.value = null;
  try {
    await runOptimistic({
      apply: () => {
        items.value = items.value.filter((row) => row.id !== target.id);
        totalCount.value = Math.max(0, totalCount.value - 1);
        if (target.isLow) lowCount.value = Math.max(0, lowCount.value - 1);
        else okCount.value = Math.max(0, okCount.value - 1);
      },
      rollback: () => {
        items.value = snapshot.items;
        totalCount.value = snapshot.totalCount;
        lowCount.value = snapshot.lowCount;
        okCount.value = snapshot.okCount;
        deleteTarget.value = target;
      },
      request: () => api.deleteSupply(target.id),
    });
  } catch (e) {
    showError(errorMessage(e, "Failed to delete"));
  } finally {
    if (busyId.value === target.id) busyId.value = null;
  }
}

async function remindLow() {
  if (reminding.value) return;
  reminding.value = true;
  try {
    void ensurePushSubscription();
    const result = await api.remindLowSupplies();
    if (!result.lowCount) {
      showSuccess(t("supplies.nothingLow"));
    } else if (result.sent) {
      showSuccess(t("supplies.remindSent", { count: result.lowCount }));
    } else {
      showError(t("supplies.remindFailed"));
    }
  } catch (e) {
    showError(errorMessage(e, "Failed to send reminder"));
  } finally {
    reminding.value = false;
  }
}

watch([statusFilter, sort], () => {
  void loadList();
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  void ensurePushSubscription();
  await loadList();
});
</script>

<template>
  <AppShell>
    <PageHeader
      full-width
      class="w-full max-w-none sm:flex sm:items-end sm:justify-between"
      :eyebrow="t('supplies.eyebrow')"
      :title="t('supplies.title')"
      :subtitle="t('supplies.counts', { low: lowCount, ok: okCount, total: totalCount })"
    >
      <template #actions>
        <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Button
            type="button"
            :label="t('supplies.remindLow')"
            icon="pi pi-bell"
            severity="secondary"
            outlined
            class="w-full sm:w-auto"
            :loading="reminding"
            :disabled="reminding || lowCount === 0"
            @click="remindLow"
          />
          <Button
            type="button"
            :label="t('common.add')"
            icon="pi pi-plus"
            class="w-full sm:w-auto"
            @click="openCreate"
          />
        </div>
      </template>
    </PageHeader>

    <div class="mt-6 flex flex-col gap-3 sm:mt-8">
      <SelectButton
        v-model="statusFilter"
        :aria-label="t('common.filterByStatus')"
        :options="statusTabOptions"
        optionLabel="label"
        optionValue="value"
        :allowEmpty="false"
      />
      <Select
        v-model="sort"
        :aria-label="t('common.sortBy')"
        class="w-full sm:max-w-xs"
        :options="sortOptions"
        option-label="label"
        option-value="value"
      />
    </div>

    <Message v-if="error" class="mt-4" severity="error" size="small">{{ error }}</Message>
    <LoadingBlock v-else-if="authLoading || loading" class="mt-6" :label="t('common.loading')" />

    <EmptyState v-else-if="!items.length" class="mt-10" :title="emptyHint" />

    <ul v-else class="mt-6 grid grid-cols-1 gap-3 sm:mt-8 sm:grid-cols-2">
      <li
        v-for="item in items"
        :key="item.id"
        class="rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-4"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="truncate font-medium text-[color:var(--color-foam)]">{{ item.name }}</p>
            <p class="mt-1 text-sm text-[color:var(--color-mist)]">
              {{ t("supplies.left") }}
              <span class="font-semibold text-[color:var(--color-foam)]">{{ item.quantity }}</span>
              {{ item.unit }}
              · {{ t("supplies.alertAt", { threshold: item.lowThreshold, unit: item.unit }) }}
            </p>
          </div>
          <ctk-badge :variant="item.isLow ? 'danger' : 'accent'">
            {{ item.isLow ? t("supplies.low") : t("supplies.ok") }}
          </ctk-badge>
        </div>
        <p
          v-if="item.notes"
          class="mt-2 line-clamp-2 text-xs text-[color:var(--color-mist)]"
        >
          {{ item.notes }}
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <ctk-stepper
            :value.prop="item.quantity"
            :min.prop="0"
            :max.prop="99999"
            :step.prop="1"
            :disabled.prop="busyId === item.id"
            :label="t('supplies.quantityLeft')"
            @ctk-change="onSupplyStep(item, $event)"
          />
          <ctk-tooltip :text="t('common.edit')">
            <Button
              type="button"
              size="small"
              :label="t('common.edit')"
              icon="pi pi-pencil"
              severity="secondary"
              outlined
              :disabled="busyId === item.id"
              @click="openEdit(item)"
            />
          </ctk-tooltip>
          <ctk-tooltip :text="t('common.delete')">
            <Button
              type="button"
              size="small"
              severity="danger"
              outlined
              icon="pi pi-trash"
              :disabled="busyId === item.id"
              :aria-label="t('common.delete')"
              @click="deleteTarget = item"
            />
          </ctk-tooltip>
        </div>
      </li>
    </ul>

    <Dialog
      v-model:visible="editorOpen"
      modal
      :header="editorMode === 'create' ? t('supplies.addSupply') : t('supplies.editSupply')"
      class="w-[min(100vw-1.5rem,28rem)]"
      :dismissable-mask="true"
    >
      <div class="flex flex-col gap-3">
        <div>
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]" for="supply-name">{{ t("common.name") }}</label>
          <InputText id="supply-name" v-model="formName" class="mt-2 w-full" maxlength="120" :placeholder="t('supplies.namePlaceholder')" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]" for="supply-quantity"
              >{{ t("supplies.quantityLeft") }}</label
            >
            <InputNumber id="supply-quantity" v-model="formQuantity" class="mt-2 w-full" :min="0" :max-fraction-digits="2" />
          </div>
          <div>
            <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]" for="supply-unit"
              >{{ t("supplies.unit") }}</label
            >
            <InputText id="supply-unit" v-model="formUnit" class="mt-2 w-full" maxlength="32" list="supply-units" />
            <datalist id="supply-units">
              <option v-for="unit in unitSuggestions" :key="unit" :value="unit" />
            </datalist>
          </div>
        </div>
        <div>
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]" for="supply-low-threshold"
            >{{ t("supplies.alertWhen") }}</label
          >
          <InputNumber
            id="supply-low-threshold"
            v-model="formLowThreshold"
            class="mt-2 w-full"
            :min="0"
            :max-fraction-digits="2"
          />
        </div>
        <div>
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]" for="supply-notes">{{ t("common.notes") }}</label>
          <Textarea id="supply-notes" v-model="formNotes" class="mt-2 w-full" rows="2" maxlength="2000" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button type="button" :label="t('common.cancel')" severity="secondary" text @click="editorOpen = false" />
        <Button type="button" :label="t('common.save')" icon="pi pi-check" :loading="saving" @click="saveEditor" />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteTarget)"
      modal
      :header="t('supplies.deleteTitle')"
      class="w-[min(100vw-1.5rem,24rem)]"
      :dismissable-mask="true"
      @update:visible="(value: boolean) => { if (!value) deleteTarget = null }"
    >
      <p class="text-sm text-[color:var(--color-mist)]">
        {{ t("supplies.deleteBody", { name: deleteTarget?.name ?? "" }) }}
      </p>
      <template #footer>
        <Button type="button" :label="t('common.cancel')" severity="secondary" text @click="deleteTarget = null" />
        <Button
          type="button"
          :label="t('common.delete')"
          severity="danger"
          icon="pi pi-trash"
          :loading="busyId === deleteTarget?.id"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </AppShell>
</template>