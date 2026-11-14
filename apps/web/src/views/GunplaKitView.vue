<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { api, type GunplaKitDetail, type GunplaPart, type GunplaSection } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, PageHeader } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage } from "../lib/optimistic";

type KitTab = "overview" | "runners" | "sections";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap } = useAuth();
const { showError, showSuccess } = useAppToast();

const kit = ref<GunplaKitDetail | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);
const busy = ref(false);
const activeSectionId = ref<number | null>(null);

const runnerCode = ref("");
const runnerColors = ref("");
const runnerCount = ref(0);

const sectionName = ref("");
const partRunnerId = ref<number | null>(null);
const partNumber = ref("");

const deleteKitOpen = ref(false);
const deletePartTarget = ref<GunplaPart | null>(null);
const deleteSectionTarget = ref<GunplaSection | null>(null);
const deleteRunnerId = ref<number | null>(null);

const kitId = computed(() => Number(route.params.id));

const tabOptions = computed(() => [
  { label: t("gunpla.tabOverview"), value: "overview" as const },
  { label: t("gunpla.tabRunners"), value: "runners" as const },
  { label: t("gunpla.tabSections"), value: "sections" as const },
]);

const activeTab = computed<KitTab>({
  get() {
    const raw = String(route.query.tab ?? "overview");
    if (raw === "runners" || raw === "sections" || raw === "overview") return raw;
    return "overview";
  },
  set(tab) {
    void router.replace({
      name: "gunpla-detail",
      params: { id: String(kitId.value) },
      query: tab === "overview" ? {} : { tab },
    });
  },
});

const activeSection = computed(
  () => kit.value?.sections.find((section) => section.id === activeSectionId.value) ?? null,
);

const overviewLabel = computed(() => {
  if (!kit.value) return "";
  if (!kit.value.partCount) return t("gunpla.noPartsYet");
  return t("gunpla.cutProgress", {
    cut: kit.value.cutCount,
    total: kit.value.partCount,
    sections: kit.value.completeSectionCount,
    sectionTotal: kit.value.sectionCount,
  });
});

function applyKit(next: GunplaKitDetail) {
  kit.value = next;
  if (
    activeSectionId.value == null ||
    !next.sections.some((section) => section.id === activeSectionId.value)
  ) {
    activeSectionId.value = next.sections[0]?.id ?? null;
  }
  if (
    partRunnerId.value == null ||
    !next.runners.some((runner) => runner.id === partRunnerId.value)
  ) {
    partRunnerId.value = next.runners[0]?.id ?? null;
  }
}

function openSection(sectionId: number) {
  activeSectionId.value = sectionId;
  activeTab.value = "sections";
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const { kit: next } = await api.getGunplaKit(kitId.value);
    applyKit(next);
  } catch (e) {
    error.value = errorMessage(e, t("gunpla.loadFailed"));
    kit.value = null;
  } finally {
    loading.value = false;
  }
}

async function addRunner() {
  const code = runnerCode.value.trim();
  if (!code) {
    showError(t("gunpla.enterRunnerCode"));
    return;
  }
  busy.value = true;
  try {
    const { kit: next } = await api.addGunplaRunner(kitId.value, {
      code,
      colors: runnerColors.value.trim() || undefined,
      pieceCountEstimate: Math.max(0, Number(runnerCount.value) || 0),
    });
    applyKit(next);
    runnerCode.value = "";
    runnerColors.value = "";
    runnerCount.value = 0;
    showSuccess(t("gunpla.runnerAdded"));
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function addSection() {
  const name = sectionName.value.trim();
  if (!name) {
    showError(t("gunpla.enterSectionName"));
    return;
  }
  busy.value = true;
  try {
    const { kit: next, sectionId } = await api.addGunplaSection(kitId.value, name);
    applyKit(next);
    activeSectionId.value = sectionId;
    sectionName.value = "";
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function addPart() {
  if (!activeSectionId.value || !partRunnerId.value) {
    showError(t("gunpla.needRunnerAndSection"));
    return;
  }
  const number = partNumber.value.trim();
  if (!number) {
    showError(t("gunpla.enterPartNumber"));
    return;
  }
  busy.value = true;
  try {
    const { kit: next } = await api.addGunplaPart(activeSectionId.value, {
      runnerId: Number(partRunnerId.value),
      partNumber: number,
    });
    applyKit(next);
    partNumber.value = "";
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function setCut(part: GunplaPart, isCut: boolean) {
  if (part.isCut === isCut) return;
  busy.value = true;
  try {
    const { kit: next } = await api.setGunplaPartCut(part.id, isCut);
    applyKit(next);
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDeletePart() {
  const target = deletePartTarget.value;
  if (!target) return;
  if (target.isCut && !window.confirm(t("gunpla.deleteCutPartWarn"))) {
    return;
  }
  busy.value = true;
  try {
    await api.deleteGunplaPart(target.id);
    deletePartTarget.value = null;
    await load();
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDeleteSection() {
  const target = deleteSectionTarget.value;
  if (!target) return;
  if (target.cutCount > 0 && !window.confirm(t("gunpla.deleteSectionWarn"))) {
    return;
  }
  busy.value = true;
  try {
    await api.deleteGunplaSection(target.id);
    deleteSectionTarget.value = null;
    await load();
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDeleteRunner() {
  const id = deleteRunnerId.value;
  if (id == null) return;
  const runner = kit.value?.runners.find((item) => item.id === id);
  const linkedCuts =
    kit.value?.sections
      .flatMap((section) => section.parts)
      .filter((part) => part.runnerId === id && part.isCut).length ?? 0;
  if (linkedCuts > 0 && !window.confirm(t("gunpla.deleteRunnerWarn", { code: runner?.code ?? "" }))) {
    return;
  }
  busy.value = true;
  try {
    await api.deleteGunplaRunner(id);
    deleteRunnerId.value = null;
    await load();
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDeleteKit() {
  busy.value = true;
  try {
    await api.deleteGunplaKit(kitId.value);
    await router.replace({ name: "gunpla" });
  } catch (e) {
    showError(errorMessage(e, t("gunpla.saveFailed")));
  } finally {
    busy.value = false;
    deleteKitOpen.value = false;
  }
}

watch(
  () => route.params.id,
  async () => {
    if (Number.isFinite(kitId.value) && kitId.value > 0) await load();
  },
);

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
    <div class="mb-4">
      <RouterLink
        :to="{ name: 'gunpla' }"
        class="text-sm font-medium text-[color:var(--color-gunpla)]"
      >
        ← {{ t("gunpla.backToList") }}
      </RouterLink>
    </div>

    <PageHeader
      v-if="kit"
      :eyebrow="t('gunpla.eyebrow')"
      :title="kit.name"
      :subtitle="overviewLabel"
    >
      <template #actions>
        <Button
          type="button"
          severity="danger"
          outlined
          icon="pi pi-trash"
          :aria-label="t('common.delete')"
          @click="deleteKitOpen = true"
        />
      </template>
    </PageHeader>

    <p v-if="loading" class="mt-8 text-[color:var(--color-mist)]">{{ t("common.loading") }}</p>
    <p v-else-if="error" class="mt-8 text-[color:var(--color-watchlist)]">{{ error }}</p>

    <template v-else-if="kit">
      <SelectButton
        v-model="activeTab"
        :options="tabOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="mt-6 w-full"
      />

      <!-- Overview -->
      <section
        v-if="activeTab === 'overview'"
        class="mt-5 rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-4"
      >
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.18em] text-[color:var(--color-gunpla)]">
              {{ t("gunpla.overview") }}
            </p>
            <p class="mt-1 text-2xl font-black text-[color:var(--color-ink)]">
              {{ kit.partCount ? Math.round((kit.cutCount / kit.partCount) * 100) : 0 }}%
            </p>
          </div>
          <p class="text-right text-sm text-[color:var(--color-ink-soft)]">
            {{ kit.completeSectionCount }}/{{ kit.sectionCount }}
            {{ t("gunpla.sectionsDone") }}
          </p>
        </div>
        <div
          class="mt-3 h-2.5 overflow-hidden rounded-full border border-[color:var(--color-panel-ink)] bg-[color:var(--color-gunpla-soft)]"
        >
          <div
            class="h-full bg-[color:var(--color-gunpla)]"
            :style="{
              width: `${kit.partCount ? Math.min(100, (kit.cutCount / kit.partCount) * 100) : 0}%`,
            }"
          />
        </div>

        <div class="mt-5 flex flex-wrap gap-2">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="`${t('gunpla.tabRunners')} (${kit.runners.length})`"
            @click="activeTab = 'runners'"
          />
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="`${t('gunpla.tabSections')} (${kit.sections.length})`"
            @click="activeTab = 'sections'"
          />
        </div>

        <h3 class="mb-0 mt-6 text-sm font-bold uppercase tracking-wide text-[color:var(--color-mist)]">
          {{ t("gunpla.sections") }}
        </h3>
        <ul class="mt-3 space-y-2">
          <li
            v-for="section in kit.sections"
            :key="section.id"
            class="flex items-center justify-between gap-2 text-sm"
          >
            <button
              type="button"
              class="min-w-0 truncate text-left font-medium"
              :class="
                section.isComplete
                  ? 'text-[color:var(--color-gunpla)]'
                  : 'text-[color:var(--color-ink)]'
              "
              @click="openSection(section.id)"
            >
              {{ section.name }}
            </button>
            <span class="shrink-0 text-[color:var(--color-ink-soft)]">
              {{ section.cutCount }}/{{ section.partCount }}
            </span>
          </li>
          <li v-if="!kit.sections.length" class="text-sm text-[color:var(--color-mist)]">
            {{ t("gunpla.overviewNoSections") }}
          </li>
        </ul>
      </section>

      <!-- Runners -->
      <section v-else-if="activeTab === 'runners'" class="mt-5">
        <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
          {{ t("gunpla.runners") }}
        </h2>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">{{ t("gunpla.runnersHint") }}</p>

        <ul class="mt-4 space-y-2">
          <li
            v-for="runner in kit.runners"
            :key="runner.id"
            class="flex items-center justify-between gap-2 rounded border-[2px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] px-3 py-2"
          >
            <div class="min-w-0">
              <p class="m-0 font-bold text-[color:var(--color-ink)]">{{ runner.code }}</p>
              <p class="m-0 truncate text-xs text-[color:var(--color-ink-soft)]">
                {{ runner.colors || t("gunpla.noColors") }}
                <span v-if="runner.pieceCountEstimate"> · ~{{ runner.pieceCountEstimate }}</span>
              </p>
            </div>
            <Button
              type="button"
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              :disabled="busy"
              @click="deleteRunnerId = runner.id"
            />
          </li>
          <li v-if="!kit.runners.length" class="text-sm text-[color:var(--color-mist)]">
            {{ t("gunpla.runnersEmpty") }}
          </li>
        </ul>

        <div class="mt-4 space-y-2 rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-4">
          <p class="m-0 text-sm font-semibold text-[color:var(--color-ink)]">{{ t("gunpla.addRunner") }}</p>
          <InputText v-model="runnerCode" class="w-full" :placeholder="t('gunpla.runnerCodePlaceholder')" />
          <InputText v-model="runnerColors" class="w-full" :placeholder="t('gunpla.runnerColorsPlaceholder')" />
          <InputNumber
            v-model="runnerCount"
            :min="0"
            class="w-full"
            :placeholder="t('gunpla.runnerCountPlaceholder')"
          />
          <Button
            type="button"
            class="w-full"
            :label="t('common.add')"
            :loading="busy"
            @click="addRunner"
          />
        </div>
      </section>

      <!-- Body sections -->
      <section v-else class="mt-5">
        <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
          {{ t("gunpla.sections") }}
        </h2>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">{{ t("gunpla.sectionsHint") }}</p>

        <div class="mt-4 flex flex-wrap gap-2">
          <button
            v-for="section in kit.sections"
            :key="section.id"
            type="button"
            class="rounded-full border-[2px] border-[color:var(--color-panel-ink)] px-3 py-1.5 text-xs font-bold uppercase tracking-wide"
            :class="
              section.id === activeSectionId
                ? 'bg-[color:var(--color-gunpla)] text-white'
                : 'bg-[color:var(--color-bg-soft)] text-[color:var(--color-ink)]'
            "
            @click="activeSectionId = section.id"
          >
            {{ section.name }}
            <span class="opacity-80"> {{ section.cutCount }}/{{ section.partCount }}</span>
          </button>
        </div>

        <div class="mt-3 flex gap-2">
          <InputText
            v-model="sectionName"
            class="min-w-0 flex-1"
            :placeholder="t('gunpla.sectionNamePlaceholder')"
          />
          <Button type="button" :label="t('common.add')" :loading="busy" @click="addSection" />
        </div>

        <div
          v-if="activeSection"
          class="mt-4 rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-4"
        >
          <div class="flex items-center justify-between gap-2">
            <h3 class="m-0 text-lg font-bold text-[color:var(--color-ink)]">
              {{ activeSection.name }}
            </h3>
            <Button
              type="button"
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              :disabled="busy"
              @click="deleteSectionTarget = activeSection"
            />
          </div>
          <p
            v-if="activeSection.isComplete"
            class="mt-1 text-sm font-medium text-[color:var(--color-gunpla)]"
          >
            {{ t("gunpla.sectionComplete") }}
          </p>

          <ul class="mt-4 space-y-2">
            <li
              v-for="part in activeSection.parts"
              :key="part.id"
              class="flex items-center gap-3 rounded border border-[color:var(--color-line)] px-3 py-2"
            >
              <Checkbox
                binary
                :model-value="part.isCut"
                :disabled="busy"
                @update:model-value="(value: boolean) => setCut(part, value)"
              />
              <span
                class="min-w-0 flex-1 font-medium"
                :class="part.isCut ? 'text-[color:var(--color-mist)] line-through' : 'text-[color:var(--color-ink)]'"
              >
                {{ part.label }}
              </span>
              <Button
                type="button"
                icon="pi pi-times"
                severity="secondary"
                text
                rounded
                :disabled="busy"
                @click="deletePartTarget = part"
              />
            </li>
            <li v-if="!activeSection.parts.length" class="text-sm text-[color:var(--color-mist)]">
              {{ t("gunpla.sectionEmpty") }}
            </li>
          </ul>

          <div class="mt-4 space-y-2">
            <Select
              v-model="partRunnerId"
              :options="kit.runners"
              option-label="code"
              option-value="id"
              :placeholder="t('gunpla.pickRunner')"
              class="w-full"
              :disabled="!kit.runners.length"
            />
            <div class="flex gap-2">
              <InputText
                v-model="partNumber"
                class="min-w-0 flex-1"
                :placeholder="t('gunpla.partNumberPlaceholder')"
              />
              <Button
                type="button"
                :label="t('gunpla.linkPart')"
                :loading="busy"
                :disabled="!kit.runners.length"
                @click="addPart"
              />
            </div>
            <p v-if="!kit.runners.length" class="m-0 text-xs text-[color:var(--color-mist)]">
              {{ t("gunpla.needRunnersFirst") }}
              <button
                type="button"
                class="font-semibold text-[color:var(--color-gunpla)]"
                @click="activeTab = 'runners'"
              >
                {{ t("gunpla.tabRunners") }}
              </button>
            </p>
          </div>
        </div>
      </section>
    </template>

    <Dialog v-model:visible="deleteKitOpen" modal :header="t('gunpla.deleteKitHeader')">
      <p class="m-0 text-sm">{{ t("gunpla.deleteKitBody") }}</p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteKitOpen = false" />
        <Button :label="t('common.delete')" severity="danger" :loading="busy" @click="confirmDeleteKit" />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deletePartTarget)"
      modal
      :header="t('gunpla.deletePartHeader')"
      @update:visible="(value: boolean) => { if (!value) deletePartTarget = null }"
    >
      <p class="m-0 text-sm">
        {{ t("gunpla.deletePartBody", { label: deletePartTarget?.label }) }}
      </p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deletePartTarget = null" />
        <Button :label="t('common.delete')" severity="danger" :loading="busy" @click="confirmDeletePart" />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(deleteSectionTarget)"
      modal
      :header="t('gunpla.deleteSectionHeader')"
      @update:visible="(value: boolean) => { if (!value) deleteSectionTarget = null }"
    >
      <p class="m-0 text-sm">
        {{ t("gunpla.deleteSectionBody", { name: deleteSectionTarget?.name }) }}
      </p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteSectionTarget = null" />
        <Button :label="t('common.delete')" severity="danger" :loading="busy" @click="confirmDeleteSection" />
      </template>
    </Dialog>

    <Dialog
      :visible="deleteRunnerId != null"
      modal
      :header="t('gunpla.deleteRunnerHeader')"
      @update:visible="(value: boolean) => { if (!value) deleteRunnerId = null }"
    >
      <p class="m-0 text-sm">{{ t("gunpla.deleteRunnerBody") }}</p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteRunnerId = null" />
        <Button :label="t('common.delete')" severity="danger" :loading="busy" @click="confirmDeleteRunner" />
      </template>
    </Dialog>
  </AppShell>
</template>
