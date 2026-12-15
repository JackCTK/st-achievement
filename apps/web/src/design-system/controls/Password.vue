<script setup lang="ts">
import { ref, useAttrs } from "vue";
import { useI18n } from "vue-i18n";
import Button from "./Button.vue";

const props = withDefaults(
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
const { t } = useI18n();
const revealed = ref(false);

function onInput(e: Event) {
  const detail = (e as CustomEvent<{ value: string }>).detail;
  emit("update:modelValue", detail?.value ?? "");
}
</script>

<template>
  <div class="flex w-full items-start gap-2" :class="attrs.class">
    <ctk-text-input
      class="block min-w-0 flex-1"
      :type="revealed ? 'text' : 'password'"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :id="inputId"
      :autocomplete="autocomplete"
      :required="props.required || undefined"
      :minlength="minlength"
      v-bind="{ ...attrs, class: undefined }"
      @ctk-input="onInput"
    />
    <!-- Name stays fixed; aria-pressed carries the on/off state (forms guide). -->
    <Button
      v-if="toggleMask"
      type="button"
      severity="secondary"
      outlined
      :icon="revealed ? 'pi pi-eye-slash' : 'pi pi-eye'"
      :aria-label="t('common.showPassword')"
      :aria-pressed="revealed"
      :disabled="disabled"
      @click="revealed = !revealed"
    />
  </div>
</template>
