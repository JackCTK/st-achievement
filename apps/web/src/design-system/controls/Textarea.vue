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
</script>

<template>
  <div class="ctk-input-wrap w-full">
    <textarea
      class="ctk-field-input min-h-[4.5rem] resize-y"
      :class="attrs.class"
      :rows="rows"
      :value="modelValue"
      :disabled="disabled"
      :maxlength="maxlength"
      v-bind="{ ...attrs, class: undefined }"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
  </div>
</template>
