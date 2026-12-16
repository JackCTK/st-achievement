<script setup lang="ts">
import { computed, onMounted, ref, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { onEnter } from "../../lib/enter-submit";
import {
  type CustomColor,
  formatCustomColor,
  formatRunnerColors,
  GUNPLA_COLOR_PRESETS,
  parseRunnerColors,
  splitCustomColor,
} from "../../lib/gunpla-colors";
import { useSavedColors } from "../../lib/gunpla-saved-colors";

const uid = useId();
const nameId = `${uid}-name`;
const hexId = `${uid}-hex`;

const props = withDefaults(
  defineProps<{
    modelValue?: string;
    disabled?: boolean;
  }>(),
  {
    modelValue: "",
    disabled: false,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

const { t, te } = useI18n();

const DEFAULT_DRAFT_HEX = "#B8B8B8";

const selectedIds = ref<string[]>([]);
const customs = ref<CustomColor[]>([]);
const draftName = ref("");
const draftHex = ref(DEFAULT_DRAFT_HEX);

function syncFromModel(value: string) {
  const parsed = parseRunnerColors(value);
  selectedIds.value = [...parsed.presetIds];
  customs.value = parsed.custom.map(splitCustomColor);
}

watch(
  () => props.modelValue,
  (value) => syncFromModel(value ?? ""),
  { immediate: true },
);

const serialized = computed(() =>
  formatRunnerColors(
    selectedIds.value,
    customs.value.map((custom) => formatCustomColor(custom.name, custom.hex)),
  ),
);

function emitIfChanged() {
  if (serialized.value !== (props.modelValue ?? "")) {
    emit("update:modelValue", serialized.value);
  }
}

function removePreset(id: string) {
  if (props.disabled) return;
  selectedIds.value = selectedIds.value.filter((item) => item !== id);
  emitIfChanged();
}

const savedStore = useSavedColors();
const savedColors = savedStore.colors;
const presetUsage = savedStore.presetUsage;
const saveError = ref("");

onMounted(() => {
  savedStore.load().catch(() => {
    // Saved colors are optional; the picker still works without them.
  });
});

function sameColor(a: CustomColor, b: { name: string; hex: string | null }): boolean {
  return a.hex === b.hex && a.name === b.name;
}

function isSavedSelected(saved: { name: string; hex: string }): boolean {
  return customs.value.some((custom) => sameColor(custom, saved));
}

/**
 * Existing colors (presets and saved ones) that are not on the runner yet, most used first.
 * Ties keep the presets' fixed order, then saved colors by name.
 */
const availableOptions = computed(() => {
  const entries = [
    ...GUNPLA_COLOR_PRESETS.filter((preset) => !selectedIds.value.includes(preset.id)).map((preset) => ({
      value: `p:${preset.id}`,
      name: presetLabel(preset.id),
      count: presetUsage.value[preset.id] ?? 0,
    })),
    ...savedColors.value
      .filter((saved) => !isSavedSelected(saved))
      .map((saved) => ({ value: `s:${saved.id}`, name: saved.name, count: saved.useCount ?? 0 })),
  ];
  // Array.sort is stable, so equal counts keep the order built above.
  return entries
    .sort((a, b) => b.count - a.count)
    .map((entry) => ({
      value: entry.value,
      label: entry.count > 0 ? `${entry.name} · ${t("gunpla.runnerColorsUsed", { count: entry.count })}` : entry.name,
    }));
});

// The dropdown only adds; bumping the key resets it to the placeholder after each pick.
const pickerKey = ref(0);

function onPick(value: unknown) {
  if (props.disabled || typeof value !== "string" || !value) return;
  if (value.startsWith("p:")) {
    const id = value.slice(2);
    if (!selectedIds.value.includes(id)) selectedIds.value = [...selectedIds.value, id];
  } else if (value.startsWith("s:")) {
    const saved = savedColors.value.find((item) => item.id === Number(value.slice(2)));
    if (saved && !isSavedSelected(saved)) {
      customs.value = [...customs.value, { name: saved.name, hex: saved.hex }];
    }
  }
  pickerKey.value += 1;
  emitIfChanged();
}

const presetChips = computed(() =>
  selectedIds.value
    .map((id) => GUNPLA_COLOR_PRESETS.find((preset) => preset.id === id))
    .filter((preset): preset is (typeof GUNPLA_COLOR_PRESETS)[number] => preset !== undefined),
);

async function addCustom() {
  if (props.disabled) return;
  const name = draftName.value.trim();
  const hex = draftHex.value.toUpperCase();
  customs.value = [...customs.value, { name, hex }];
  draftName.value = "";
  emitIfChanged();

  // Keep the color on the account so it appears in the saved row next time.
  const alreadySaved = savedColors.value.some((saved) => sameColor({ name: saved.name, hex: saved.hex }, { name: name || hex, hex }));
  if (!alreadySaved) {
    saveError.value = "";
    try {
      await savedStore.create(name || hex, hex);
    } catch (error) {
      saveError.value = error instanceof Error ? error.message : "";
    }
  }
}

function removeCustom(index: number) {
  if (props.disabled) return;
  customs.value = customs.value.filter((_, i) => i !== index);
  emitIfChanged();
}

function presetLabel(id: string) {
  const key = `gunpla.color.${id}`;
  return te(key) ? t(key) : id;
}
</script>

<template>
  <div class="space-y-2">
    <Select
      :key="pickerKey"
      :model-value="''"
      :aria-label="t('gunpla.runnerColorsSelect')"
      :options="availableOptions"
      :placeholder="availableOptions.length ? t('gunpla.runnerColorsSelect') : t('gunpla.runnerColorsNoMore')"
      :disabled="disabled || !availableOptions.length"
      class="w-full"
      @update:model-value="onPick"
    />

    <div v-if="presetChips.length || customs.length" class="flex flex-wrap gap-2">
      <span
        v-for="preset in presetChips"
        :key="`preset-${preset.id}`"
        class="inline-flex items-center gap-1.5 rounded-full border-[2px] border-[color:var(--color-gunpla)] bg-[color:var(--color-gunpla-soft)] py-1 pl-2.5 pr-1 text-xs font-semibold text-[color:var(--color-ink)]"
      >
        <span
          class="inline-block h-2.5 w-2.5 rounded-full"
          :class="preset.bordered ? 'border border-[color:var(--color-panel-ink)]' : ''"
          :style="{ background: preset.hex }"
          aria-hidden="true"
        />
        {{ presetLabel(preset.id) }}
        <button
          type="button"
          class="rounded-full px-1.5 text-[color:var(--color-mist)] hover:text-[color:var(--color-ink)]"
          :disabled="disabled"
          :aria-label="t('gunpla.runnerColorsRemove')"
          @click="removePreset(preset.id)"
        >
          ×
        </button>
      </span>
      <span
        v-for="(custom, index) in customs"
        :key="`${index}-${custom.name}-${custom.hex}`"
        class="inline-flex items-center gap-1.5 rounded-full border-[2px] border-[color:var(--color-gunpla)] bg-[color:var(--color-gunpla-soft)] py-1 pl-2.5 pr-1 text-xs font-semibold text-[color:var(--color-ink)]"
      >
        <span
          class="inline-block h-2.5 w-2.5 rounded-full border border-[color:var(--color-panel-ink)]"
          :style="{ background: custom.hex ?? '#A8A29E' }"
          aria-hidden="true"
        />
        {{ custom.name || custom.hex }}
        <button
          type="button"
          class="rounded-full px-1.5 text-[color:var(--color-mist)] hover:text-[color:var(--color-ink)]"
          :disabled="disabled"
          :aria-label="t('gunpla.runnerColorsRemove')"
          @click="removeCustom(index)"
        >
          ×
        </button>
      </span>
    </div>

    <div class="flex flex-wrap items-end gap-2">
      <label :for="nameId" class="block min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
        {{ t("gunpla.runnerColorsOther") }}
        <InputText
          :id="nameId"
          v-model="draftName"
          class="mt-1 w-full"
          :disabled="disabled"
          :placeholder="t('gunpla.runnerColorsCustomPlaceholder')"
          @keydown.enter="onEnter($event, addCustom)"
        />
      </label>
      <label :for="hexId" class="flex flex-col text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
        {{ t("gunpla.runnerColorsPickColor") }}
        <input
          :id="hexId"
          v-model="draftHex"
          type="color"
          class="mt-1 h-9 w-12 cursor-pointer rounded border border-[color:var(--color-panel-ink)] bg-transparent p-0.5 disabled:cursor-not-allowed"
          :disabled="disabled"
        />
      </label>
      <button
        type="button"
        class="rounded-full border-[2px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] px-3 py-1.5 text-xs font-semibold text-[color:var(--color-ink)] disabled:opacity-50"
        :disabled="disabled"
        @click="addCustom"
      >
        {{ t("gunpla.runnerColorsAdd") }}
      </button>
    </div>
    <p v-if="saveError" class="text-xs text-[color:var(--color-danger-ink)]">
      {{ t("savedColors.saveFailed") }}
    </p>
  </div>
</template>
