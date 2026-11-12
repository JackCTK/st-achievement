<script setup lang="ts">
import { computed, useAttrs } from "vue";

type Option = Record<string, unknown> | string | number;

const props = withDefaults(
  defineProps<{
    modelValue?: unknown;
    options?: Option[];
    optionLabel?: string;
    optionValue?: string;
    placeholder?: string;
    disabled?: boolean;
    showClear?: boolean;
    inputId?: string;
    size?: string;
    label?: string;
  }>(),
  {
    options: () => [],
    optionLabel: "label",
    optionValue: "value",
  },
);

const emit = defineEmits<{
  "update:modelValue": [value: unknown];
}>();

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();

function labelOf(opt: Option): string {
  if (opt == null) return "";
  if (typeof opt === "string" || typeof opt === "number") return String(opt);
  return String(opt[props.optionLabel] ?? "");
}

function valueOf(opt: Option): unknown {
  if (typeof opt === "string" || typeof opt === "number") return opt;
  return opt[props.optionValue];
}

const ctkOptions = computed(() =>
  props.options.map((opt) => ({
    value: String(valueOf(opt) ?? ""),
    label: labelOf(opt),
  })),
);

const stringValue = computed(() => {
  if (props.modelValue == null || props.modelValue === "") return "";
  return String(props.modelValue);
});

function onChange(e: Event) {
  const raw = (e as CustomEvent<{ value: string }>).detail?.value ?? "";
  const hit = props.options.find((opt) => String(valueOf(opt) ?? "") === raw);
  emit("update:modelValue", hit === undefined ? (raw === "" ? null : raw) : valueOf(hit));
}
</script>

<template>
  <ctk-select
    class="block w-full"
    :class="attrs.class"
    :id="inputId"
    :label="label || ''"
    :value="stringValue"
    :placeholder="placeholder || 'Select'"
    :options.prop="ctkOptions"
    :disabled="disabled"
    v-bind="{ ...attrs, class: undefined }"
    @ctk-change="onChange"
  />
</template>
