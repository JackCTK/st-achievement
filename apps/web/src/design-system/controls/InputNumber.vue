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
    placeholder?: string;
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

const step = computed(() => {
  const digits = props.maxFractionDigits ?? 0;
  if (digits > 0) return 10 ** -digits;
  return 1;
});

const hideStepper = computed(() => (props.maxFractionDigits ?? 0) > 0);

function onValue(event: Event) {
  const value = (event as CustomEvent<{ value: number | null }>).detail?.value ?? null;
  emit("update:modelValue", value);
}
</script>

<template>
  <div class="flex w-full items-center gap-2" :class="attrs.class">
    <ctk-number-field
      v-bind="{ ...attrs, class: undefined }"
      class="min-w-0 flex-1"
      :value.prop="modelValue ?? null"
      :min.prop="min"
      :max.prop="max"
      :step.prop="step"
      :hide-stepper="hideStepper ? true : undefined"
      :disabled.prop="Boolean(disabled)"
      :placeholder="placeholder || ''"
      @ctk-input="onValue"
      @ctk-change="onValue"
    />
    <span v-if="suffix" class="shrink-0 text-sm text-[color:var(--color-ink-soft)]">{{ suffix }}</span>
  </div>
</template>
