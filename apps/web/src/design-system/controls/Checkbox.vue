<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  modelValue?: boolean | unknown[];
  binary?: boolean;
  inputId?: string;
  disabled?: boolean;
  value?: unknown;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: boolean | unknown[]];
}>();

const checked = computed(() => {
  if (props.binary || typeof props.modelValue === "boolean" || props.modelValue == null) {
    return Boolean(props.modelValue);
  }
  return Array.isArray(props.modelValue) && props.modelValue.includes(props.value);
});

function onChange(next: boolean) {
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
  <label class="inline-flex cursor-pointer items-center gap-2">
    <input
      :id="inputId"
      type="checkbox"
      class="sr-only"
      :checked="checked"
      :disabled="disabled"
      @change="onChange(($event.target as HTMLInputElement).checked)"
    />
    <span
      class="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[5px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)]"
      :class="checked ? 'bg-[color:var(--color-games)]' : ''"
    >
      <i v-if="checked" class="pi pi-check text-[10px] font-bold text-white" />
    </span>
  </label>
</template>
