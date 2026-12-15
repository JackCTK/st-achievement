<script setup lang="ts">
import { computed, useAttrs } from "vue";

defineOptions({ inheritAttrs: false });

type Option = Record<string, unknown> | string | number;

const props = withDefaults(
  defineProps<{
    modelValue?: unknown;
    options?: Option[];
    optionLabel?: string;
    optionValue?: string;
    allowEmpty?: boolean;
    disabled?: boolean;
    /** "segmented" (radio group) for filters and switches; "tabs" when it drives tab panels. */
    mode?: "segmented" | "tabs";
  }>(),
  {
    mode: "segmented",
    options: () => [],
    optionLabel: "label",
    optionValue: "value",
    allowEmpty: true,
  },
);

const attrs = useAttrs();
const groupLabel = computed(() => (attrs["aria-label"] as string | undefined) ?? "");
const wrapperAttrs = computed(() => ({ ...attrs, "aria-label": undefined }));

const emit = defineEmits<{
  "update:modelValue": [value: unknown];
}>();

function labelOf(opt: Option): string {
  if (typeof opt === "string" || typeof opt === "number") return String(opt);
  return String(opt[props.optionLabel] ?? "");
}

function valueOf(opt: Option): unknown {
  if (typeof opt === "string" || typeof opt === "number") return opt;
  return opt[props.optionValue];
}

const tabs = computed(() =>
  props.options.map((opt) => ({
    value: String(valueOf(opt) ?? ""),
    label: labelOf(opt),
    disabled: props.disabled,
  })),
);

const stringValue = computed(() => {
  if (props.modelValue == null || props.modelValue === "") return "";
  return String(props.modelValue);
});

function onChange(e: Event) {
  const raw = (e as CustomEvent<{ value: string }>).detail?.value ?? "";
  const hit = props.options.find((opt) => String(valueOf(opt) ?? "") === raw);
  const next = hit === undefined ? raw : valueOf(hit);
  if (!props.allowEmpty && next === props.modelValue) return;
  if (props.allowEmpty && next === props.modelValue) {
    emit("update:modelValue", null);
    return;
  }
  emit("update:modelValue", next);
}
</script>

<template>
  <div class="ctk-tabs-scroll" v-bind="wrapperAttrs">
    <ctk-tabs :tabs.prop="tabs" :value="stringValue" :mode="mode" :label="groupLabel" @ctk-change="onChange" />
  </div>
</template>
