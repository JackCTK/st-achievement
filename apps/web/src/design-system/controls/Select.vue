<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useAttrs } from "vue";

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
const open = ref(false);
const root = ref<HTMLElement | null>(null);

function labelOf(opt: Option): string {
  if (opt == null) return "";
  if (typeof opt === "string" || typeof opt === "number") return String(opt);
  return String(opt[props.optionLabel] ?? "");
}

function valueOf(opt: Option): unknown {
  if (typeof opt === "string" || typeof opt === "number") return opt;
  return opt[props.optionValue];
}

const selectedLabel = computed(() => {
  const hit = props.options.find((o) => valueOf(o) === props.modelValue);
  if (hit) return labelOf(hit);
  return props.placeholder || "Select";
});

function choose(opt: Option) {
  emit("update:modelValue", valueOf(opt));
  open.value = false;
}

function onDoc(e: MouseEvent) {
  if (!root.value?.contains(e.target as Node)) open.value = false;
}

onMounted(() => document.addEventListener("click", onDoc));
onBeforeUnmount(() => document.removeEventListener("click", onDoc));
</script>

<template>
  <div ref="root" class="relative w-full" :class="attrs.class">
    <div class="ctk-input-wrap w-full">
      <button
        :id="inputId"
        type="button"
        class="ctk-field-input flex w-full items-center justify-between gap-2 text-left"
        :disabled="disabled"
        :aria-expanded="open"
        @click.stop="open = !open"
      >
        <span :class="modelValue == null || modelValue === '' ? 'italic text-[color:var(--color-ink-soft)]' : ''">
          {{ selectedLabel }}
        </span>
        <span class="flex items-center gap-1">
          <span
            v-if="showClear && modelValue != null && modelValue !== ''"
            class="text-[color:var(--color-ink-soft)]"
            role="button"
            tabindex="0"
            aria-label="Clear"
            @click.stop="emit('update:modelValue', null)"
            @keydown.enter.stop="emit('update:modelValue', null)"
          >
            <i class="pi pi-times text-xs" />
          </span>
          <i class="pi pi-chevron-down text-xs" />
        </span>
      </button>
    </div>
    <ul
      v-if="open"
      class="absolute left-0 right-0 z-30 mt-2 max-h-64 overflow-auto rounded border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-1.5 shadow-[5px_5px_0_0_color-mix(in_srgb,var(--color-dot)_40%,transparent)]"
      role="listbox"
    >
      <li
        v-for="(opt, idx) in options"
        :key="idx"
        role="option"
        class="cursor-pointer rounded px-2.5 py-2 text-sm hover:bg-[color:var(--color-games-soft)]"
        :class="valueOf(opt) === modelValue ? 'font-bold' : ''"
        @click="choose(opt)"
      >
        {{ labelOf(opt) }}
      </li>
    </ul>
  </div>
</template>
