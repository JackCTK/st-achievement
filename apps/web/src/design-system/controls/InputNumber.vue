<script setup lang="ts">
import { computed, useAttrs } from "vue";

const props = withDefaults(
  defineProps<{
    modelValue?: number | null;
    min?: number;
    max?: number;
    minFractionDigits?: number;
    maxFractionDigits?: number;
    suffix?: string;
    fluid?: boolean;
    disabled?: boolean;
    inputClass?: string;
  }>(),
  {
    maxFractionDigits: 0,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: number | null];
}>();

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();

const display = computed(() => {
  if (props.modelValue === null || props.modelValue === undefined || Number.isNaN(props.modelValue)) {
    return "";
  }
  return String(props.modelValue);
});

function onInput(raw: string) {
  const cleaned = raw.replace(/[^\d.-]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") {
    emit("update:modelValue", null);
    return;
  }
  let next = Number(cleaned);
  if (!Number.isFinite(next)) return;
  if (props.min !== undefined && next < props.min) next = props.min;
  if (props.max !== undefined && next > props.max) next = props.max;
  if (props.maxFractionDigits === 0) next = Math.trunc(next);
  else if (props.maxFractionDigits != null) {
    const f = 10 ** props.maxFractionDigits;
    next = Math.round(next * f) / f;
  }
  emit("update:modelValue", next);
}
</script>

<template>
  <div class="ctk-input-wrap relative w-full">
    <input
      class="ctk-field-input"
      :class="[inputClass, attrs.class]"
      type="text"
      inputmode="decimal"
      :value="display"
      :disabled="disabled"
      v-bind="{ ...attrs, class: undefined }"
      @input="onInput(($event.target as HTMLInputElement).value)"
    />
    <span
      v-if="suffix"
      class="pointer-events-none absolute right-3 top-1/2 z-[2] -translate-y-1/2 text-sm text-[color:var(--color-ink-soft)]"
    >
      {{ suffix }}
    </span>
  </div>
</template>
