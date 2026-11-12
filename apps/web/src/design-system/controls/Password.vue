<script setup lang="ts">
import { useAttrs } from "vue";

withDefaults(
  defineProps<{
    modelValue?: string;
    feedback?: boolean;
    toggleMask?: boolean;
    inputId?: string;
    fluid?: boolean;
    disabled?: boolean;
    required?: boolean;
    autocomplete?: string;
    minlength?: number | string;
    placeholder?: string;
  }>(),
  {
    modelValue: "",
    toggleMask: false,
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
  <ctk-text-input
    class="block w-full"
    :class="attrs.class"
    type="password"
    :value="modelValue"
    :placeholder="placeholder"
    :disabled="disabled"
    :id="inputId"
    v-bind="{ ...attrs, class: undefined }"
    @ctk-input="onInput"
  />
</template>
