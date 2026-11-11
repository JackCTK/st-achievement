<script setup lang="ts">
type Option = Record<string, unknown> | string | number;

const props = withDefaults(
  defineProps<{
    modelValue?: unknown;
    options?: Option[];
    optionLabel?: string;
    optionValue?: string;
    allowEmpty?: boolean;
    disabled?: boolean;
  }>(),
  {
    options: () => [],
    optionLabel: "label",
    optionValue: "value",
    allowEmpty: true,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: unknown];
}>();

function labelOf(opt: Option): string {
  if (typeof opt === "string" || typeof opt === "number") return String(opt);
  return String(opt[props.optionLabel] ?? "");
}

function valueOf(opt: Option): unknown {
  if (typeof opt === "string" || typeof opt === "number") return opt;
  return opt[props.optionValue];
}

function pick(opt: Option) {
  if (props.disabled) return;
  const value = valueOf(opt);
  if (!props.allowEmpty && value === props.modelValue) return;
  if (props.allowEmpty && value === props.modelValue) {
    emit("update:modelValue", null);
    return;
  }
  emit("update:modelValue", value);
}
</script>

<template>
  <div class="ctk-segtabs" role="group">
    <button
      v-for="(opt, idx) in options"
      :key="idx"
      type="button"
      class="ctk-segbtn"
      :class="valueOf(opt) === modelValue ? 'is-active' : ''"
      :disabled="disabled"
      @click="pick(opt)"
    >
      {{ labelOf(opt) }}
    </button>
  </div>
</template>
