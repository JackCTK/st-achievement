<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import {
  formatRunnerColors,
  GUNPLA_COLOR_PRESETS,
  parseRunnerColors,
} from "../../lib/gunpla-colors";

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

const selectedIds = ref<string[]>([]);
const customText = ref("");

function syncFromModel(value: string) {
  const parsed = parseRunnerColors(value);
  selectedIds.value = [...parsed.presetIds];
  customText.value = parsed.custom.join(" / ");
}

watch(
  () => props.modelValue,
  (value) => syncFromModel(value ?? ""),
  { immediate: true },
);

const serialized = computed(() =>
  formatRunnerColors(
    selectedIds.value,
    customText.value
      .split(/[/|,]+/)
      .map((part) => part.trim())
      .filter(Boolean),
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

function onCustomBlur() {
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
    <label class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
      {{ t("gunpla.runnerColorsOther") }}
      <InputText
        v-model="customText"
        class="mt-1 w-full"
        :disabled="disabled"
        :placeholder="t('gunpla.runnerColorsCustomPlaceholder')"
        @blur="onCustomBlur"
        @keyup.enter="onCustomBlur"
      />
    </label>
  </div>
</template>
