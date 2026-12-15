<script setup lang="ts">
import { useAttrs } from "vue";

withDefaults(
  defineProps<{
    modelValue?: string | number | null;
    fluid?: boolean;
    invalid?: boolean;
    disabled?: boolean;
    placeholder?: string;
    type?: "text" | "email" | "password" | "number" | "search" | "tel" | "url";
  }>(),
  {
    modelValue: "",
    type: "text",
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
    :value="modelValue == null ? '' : String(modelValue)"
    :placeholder="placeholder"
    :type="type"
    :disabled="disabled"
    :error="invalid ? ' ' : ''"
    v-bind="{ ...attrs, class: undefined }"
    @ctk-input="onInput"
  />
</template>
