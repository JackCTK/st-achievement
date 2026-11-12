<script setup lang="ts">
import { useAttrs } from "vue";

withDefaults(
  defineProps<{
    modelValue?: string;
    rows?: number | string;
    autoResize?: boolean;
    fluid?: boolean;
    disabled?: boolean;
    maxlength?: number | string;
    placeholder?: string;
  }>(),
  {
    modelValue: "",
    rows: 3,
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();

function onInput(e: Event) {
  const detail = (e as CustomEvent<{ value: string }>).detail;
  emit("update:modelValue", detail?.value ?? "");
}
</script>

<template>
  <ctk-textarea
    class="block w-full"
    :class="attrs.class"
    :value="modelValue"
    :placeholder="placeholder"
    :rows="Number(rows) || 3"
    :disabled="disabled"
    v-bind="{ ...attrs, class: undefined }"
    @ctk-input="onInput"
  />
</template>
