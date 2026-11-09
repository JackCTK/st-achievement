<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { api, type SupplyItem } from "../api/client";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage, runOptimistic } from "../lib/optimistic";
import { ensurePushSubscription } from "../lib/push";

type StatusFilter = "all" | "low" | "ok";

const router = useRouter();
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

const statusOptions = [
  { label: "Low", value: "low" as const },
  { label: "All", value: "all" as const },
  { label: "OK", value: "ok" as const },
];

const sortOptions = [
  { label: "Low first", value: "low-first" as const },
  { label: "Name", value: "name" as const },
  { label: "Recently updated", value: "recent" as const },
];

const emptyHint = computed(() => {
  if (totalCount.value === 0) return "Add household supplies like tissue, soap, or dish soap";
  if (statusFilter.value === "low") return "Nothing is running low — nice!";
  return "No items match this filter";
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
    showError("Enter a name first");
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
      showSuccess("Nothing is running low");
    } else if (result.sent) {
      showSuccess(`Sent a reminder for ${result.lowCount} item(s)`);
    } else {
      showError("Couldn’t send reminder — check browser notification permission");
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
  <div class="mx-auto min-h-screen max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div class="min-w-0">
        <p
          class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.28em] text-[color:var(--color-signal)]"
        >
          Home
        </p>
        <h1
          class="mt-2 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-4xl"
        >
          Home supplies
        </h1>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{ lowCount }} low · {{ okCount }} OK · {{ totalCount }} total
        </p>
      </div>
      <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <Button
          type="button"
          label="Remind low stock"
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
          label="Add"
          icon="pi pi-plus"
          class="w-full sm:w-auto"
          @click="openCreate"
        />
      </div>
    </header>

    <div class="mt-6 flex flex-col gap-3 sm:mt-8">
      <div class="flex flex-wrap gap-2">
        <Button
          v-for="opt in statusOptions"
          :key="opt.value"
          type="button"
          size="small"
          :severity="statusFilter !== opt.value ? 'outlined' : undefined"
          :label="statusLabel(opt)"
          @click="statusFilter = opt.value"
        />
      </div>
      <Select
        v-model="sort"
        class="w-full sm:max-w-xs"
        :options="sortOptions"
        option-label="label"
        option-value="value"
      />
    </div>

    <Message v-if="error" class="mt-4" severity="error" size="small">{{ error }}</Message>
    <Message v-else-if="authLoading || loading" class="mt-6" severity="info" size="small">
      Loading…
    </Message>

    <p
      v-else-if="!items.length"
      class="mt-10 rounded-2xl border border-dashed border-[color:var(--color-line)] px-4 py-10 text-center text-sm text-[color:var(--color-mist)]"
    >
      {{ emptyHint }}
    </p>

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
              Left
              <span class="font-semibold text-[color:var(--color-foam)]">{{ item.quantity }}</span>
              {{ item.unit }}
              · alert at ≤ {{ item.lowThreshold }} {{ item.unit }}
            </p>
          </div>
          <span
            class="shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wide"
            :class="
              item.isLow
                ? 'bg-[color:var(--color-ember)]/20 text-[color:var(--color-ember)]'
                : 'bg-[color:var(--color-signal)]/15 text-[color:var(--color-signal)]'
            "
          >
            {{ item.isLow ? "Low" : "OK" }}
          </span>
        </div>
        <p
          v-if="item.notes"
          class="mt-2 line-clamp-2 text-xs text-[color:var(--color-mist)]"
        >
          {{ item.notes }}
        </p>
        <div class="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            size="small"
            icon="pi pi-minus"
            severity="secondary"
            outlined
            :disabled="busyId === item.id || item.quantity <= 0"
            aria-label="Use 1"
            @click="adjustQuantity(item, -1)"
          />
          <Button
            type="button"
            size="small"
            icon="pi pi-plus"
            severity="secondary"
            outlined
            :disabled="busyId === item.id"
            aria-label="Add 1"
            @click="adjustQuantity(item, 1)"
          />
          <Button
            type="button"
            size="small"
            label="Edit"
            icon="pi pi-pencil"
            severity="secondary"
            outlined
            :disabled="busyId === item.id"
            @click="openEdit(item)"
          />
          <Button
            type="button"
            size="small"
            severity="danger"
            outlined
            icon="pi pi-trash"
            :disabled="busyId === item.id"
            aria-label="Delete"
            @click="deleteTarget = item"
          />
        </div>
      </li>
    </ul>

    <Dialog
      v-model:visible="editorOpen"
      modal
      :header="editorMode === 'create' ? 'Add supply' : 'Edit supply'"
      class="w-[min(100vw-1.5rem,28rem)]"
      :dismissable-mask="true"
    >
      <div class="flex flex-col gap-3">
        <div>
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]">Name</label>
          <InputText v-model="formName" class="mt-2 w-full" maxlength="120" placeholder="e.g. Toilet paper" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]"
              >Quantity left</label
            >
            <InputNumber v-model="formQuantity" class="mt-2 w-full" :min="0" :max-fraction-digits="2" />
          </div>
          <div>
            <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]"
              >Unit</label
            >
            <InputText v-model="formUnit" class="mt-2 w-full" maxlength="32" list="supply-units" />
            <datalist id="supply-units">
              <option v-for="unit in unitSuggestions" :key="unit" :value="unit" />
            </datalist>
          </div>
        </div>
        <div>
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]"
            >Alert when ≤</label
          >
          <InputNumber
            v-model="formLowThreshold"
            class="mt-2 w-full"
            :min="0"
            :max-fraction-digits="2"
          />
        </div>
        <div>
          <label class="text-xs uppercase tracking-[0.18em] text-[color:var(--color-mist)]">Notes</label>
          <Textarea v-model="formNotes" class="mt-2 w-full" rows="2" maxlength="2000" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button type="button" label="Cancel" severity="secondary" text @click="editorOpen = false" />
        <Button type="button" label="Save" icon="pi pi-check" :loading="saving" @click="saveEditor" />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteTarget)"
      modal
      header="Delete item?"
      class="w-[min(100vw-1.5rem,24rem)]"
      :dismissable-mask="true"
      @update:visible="(value: boolean) => { if (!value) deleteTarget = null }"
    >
      <p class="text-sm text-[color:var(--color-mist)]">
        Remove <span class="text-[color:var(--color-foam)]">{{ deleteTarget?.name }}</span> from the list?
      </p>
      <template #footer>
        <Button type="button" label="Cancel" severity="secondary" text @click="deleteTarget = null" />
        <Button
          type="button"
          label="Delete"
          severity="danger"
          icon="pi pi-trash"
          :loading="busyId === deleteTarget?.id"
          @click="confirmDelete"
        />
      </template>
    </Dialog>
  </div>
</template>
