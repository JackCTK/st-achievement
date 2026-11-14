<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { runnerColorSwatches } from "../../lib/gunpla-colors";

const props = withDefaults(
  defineProps<{
    colors?: string | null;
    /** Show text labels after the dots */
    showLabels?: boolean;
  }>(),
  {
    colors: "",
    showLabels: true,
  },
);

const { t, te } = useI18n();

const swatches = computed(() => runnerColorSwatches(props.colors));

function labelFor(swatch: { labelKey?: string; label?: string }) {
  if (swatch.label) return swatch.label;
  if (swatch.labelKey && te(swatch.labelKey)) return t(swatch.labelKey);
  return swatch.labelKey?.replace(/^gunpla\.color\./, "") ?? "";
}

const labelText = computed(() => {
  if (!swatches.value.length) return "";
  return swatches.value.map(labelFor).join(" / ");
});
</script>

<template>
  <span v-if="!swatches.length" class="text-[color:var(--color-mist)]">
    <slot name="empty">{{ t("gunpla.noColors") }}</slot>
  </span>
  <span v-else class="inline-flex max-w-full items-center gap-1.5">
    <span class="inline-flex shrink-0 items-center gap-1" aria-hidden="true">
      <span
        v-for="swatch in swatches"
        :key="swatch.key"
        class="inline-block h-2.5 w-2.5 rounded-full"
        :class="swatch.bordered ? 'border border-[color:var(--color-panel-ink)]' : ''"
        :style="{ background: swatch.hex }"
        :title="labelFor(swatch)"
      />
    </span>
    <span v-if="showLabels" class="min-w-0 truncate text-[color:var(--color-ink-soft)]">
      {{ labelText }}
    </span>
  </span>
</template>
