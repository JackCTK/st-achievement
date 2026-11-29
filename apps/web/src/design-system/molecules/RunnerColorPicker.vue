<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  type CustomColor,
  formatCustomColor,
  formatRunnerColors,
  GUNPLA_COLOR_PRESETS,
  parseRunnerColors,
  splitCustomColor,
} from "../../lib/gunpla-colors";
import { useSavedColors } from "../../lib/gunpla-saved-colors";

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

function togglePreset(id: string) {
  if (props.disabled) return;
  const index = selectedIds.value.indexOf(id);
  if (index >= 0) {
    selectedIds.value = selectedIds.value.filter((item) => item !== id);
  } else {
    selectedIds.value = [...selectedIds.value, id];
  }
  emitIfChanged();
}

const savedStore = useSavedColors();
const savedColors = savedStore.colors;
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

function toggleSaved(saved: { name: string; hex: string }) {
  if (props.disabled) return;
  const index = customs.value.findIndex((custom) => sameColor(custom, saved));
  if (index >= 0) {
    customs.value = customs.value.filter((_, i) => i !== index);
  } else {
    customs.value = [...customs.value, { name: saved.name, hex: saved.hex }];
  }
  emitIfChanged();
}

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
    <div class="flex flex-wrap gap-2">
      <button
        v-for="preset in GUNPLA_COLOR_PRESETS"
        :key="preset.id"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full border-[2px] px-2.5 py-1 text-xs font-semibold"
        :class="
          selectedIds.includes(preset.id)
            ? 'border-[color:var(--color-gunpla)] bg-[color:var(--color-gunpla-soft)] text-[color:var(--color-ink)]'
            : 'border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] text-[color:var(--color-ink-soft)]'
        "
        :disabled="disabled"
        :aria-pressed="selectedIds.includes(preset.id)"
        @click="togglePreset(preset.id)"
      >
        <span
          class="inline-block h-2.5 w-2.5 rounded-full"
          :class="preset.bordered ? 'border border-[color:var(--color-panel-ink)]' : ''"
          :style="{ background: preset.hex }"
          aria-hidden="true"
        />
        {{ presetLabel(preset.id) }}
      </button>
    </div>

    <div v-if="savedColors.length" class="flex flex-wrap gap-2">
      <button
        v-for="saved in savedColors"
        :key="`saved-${saved.id}`"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full border-[2px] px-2.5 py-1 text-xs font-semibold"
        :class="
          isSavedSelected(saved)
            ? 'border-[color:var(--color-gunpla)] bg-[color:var(--color-gunpla-soft)] text-[color:var(--color-ink)]'
            : 'border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] text-[color:var(--color-ink-soft)]'
        "
        :disabled="disabled"
        :aria-pressed="isSavedSelected(saved)"
        @click="toggleSaved(saved)"
      >
        <span
          class="inline-block h-2.5 w-2.5 rounded-full border border-[color:var(--color-panel-ink)]"
          :style="{ background: saved.hex }"
          aria-hidden="true"
        />
        {{ saved.name }}
      </button>
    </div>

    <div v-if="customs.length" class="flex flex-wrap gap-2">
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
      <label class="block min-w-0 flex-1 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
        {{ t("gunpla.runnerColorsOther") }}
        <InputText
          v-model="draftName"
          class="mt-1 w-full"
          :disabled="disabled"
          :placeholder="t('gunpla.runnerColorsCustomPlaceholder')"
          @keyup.enter="addCustom"
        />
      </label>
      <label class="flex flex-col text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
        {{ t("gunpla.runnerColorsPickColor") }}
        <input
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
    <p v-if="saveError" class="text-xs text-[color:var(--color-watchlist)]">
      {{ t("savedColors.saveFailed") }}
    </p>
  </div>
</template>
