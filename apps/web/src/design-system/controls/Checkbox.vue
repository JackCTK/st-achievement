<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";

const props = defineProps<{
  modelValue?: boolean | unknown[];
  binary?: boolean;
  inputId?: string;
  disabled?: boolean;
  value?: unknown;
  label?: string;
  /** Partial selection (e.g. some but not all items cut). */
  indeterminate?: boolean;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean | unknown[]];
}>();

const host = ref<HTMLElement | null>(null);

const checked = computed(() => {
  if (props.binary || typeof props.modelValue === "boolean" || props.modelValue == null) {
    return Boolean(props.modelValue);
  }
  return Array.isArray(props.modelValue) && props.modelValue.includes(props.value);
});

function syncIndeterminate() {
  const input = host.value?.shadowRoot?.querySelector("input[type='checkbox']") as
    | HTMLInputElement
    | null
    | undefined;
  if (!input) return;
  input.indeterminate = Boolean(props.indeterminate) && !checked.value;
}

watch(
  () => [props.indeterminate, checked.value, host.value] as const,
  async () => {
    await nextTick();
    syncIndeterminate();
  },
  { immediate: true },
);

function onChange(e: Event) {
  const next = Boolean((e as CustomEvent<{ checked: boolean }>).detail?.checked);
  if (props.binary || typeof props.modelValue === "boolean" || props.modelValue == null) {
    emit("update:modelValue", next);
    return;
  }
  const list = Array.isArray(props.modelValue) ? [...props.modelValue] : [];
  if (next) {
    if (!list.includes(props.value)) list.push(props.value);
  } else {
    const idx = list.indexOf(props.value);
    if (idx >= 0) list.splice(idx, 1);
  }
  emit("update:modelValue", list);
}
</script>

<template>
  <ctk-checkbox
    ref="host"
    :id="inputId"
    :label="label || ''"
    :checked.prop="checked"
    :disabled="disabled"
    @ctk-change="onChange"
  />
</template>
