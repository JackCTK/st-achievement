<script setup lang="ts">
import { ref, useAttrs } from "vue";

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
const visible = ref(false);
</script>

<template>
  <div class="ctk-input-wrap relative w-full">
    <input
      :id="inputId"
      class="ctk-field-input pr-11"
      :class="attrs.class"
      :type="visible ? 'text' : 'password'"
      :value="modelValue"
      :disabled="disabled"
      :required="required"
      :autocomplete="autocomplete"
      :minlength="minlength"
      v-bind="{ ...attrs, class: undefined }"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <button
      v-if="toggleMask"
      type="button"
      class="absolute right-2 top-1/2 z-[2] -translate-y-1/2 rounded px-1 text-sm text-[color:var(--color-ink-soft)]"
      :aria-label="visible ? 'Hide password' : 'Show password'"
      @click="visible = !visible"
    >
      <i :class="visible ? 'pi pi-eye-slash' : 'pi pi-eye'" />
    </button>
  </div>
</template>
