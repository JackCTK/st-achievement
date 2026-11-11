<script setup lang="ts">
import { useAttrs } from "vue";

withDefaults(
  defineProps<{
    modelValue?: string | number | null;
    fluid?: boolean;
    invalid?: boolean;
  }>(),
  {
    modelValue: "",
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: string];
}>();

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();
</script>

<template>
  <div class="ctk-input-wrap" :class="fluid || attrs.class ? 'w-full' : undefined">
    <input
      class="ctk-field-input"
      :class="attrs.class"
      :value="modelValue ?? ''"
      v-bind="{ ...attrs, class: undefined }"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>
