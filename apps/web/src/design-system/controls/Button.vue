<script setup lang="ts">
import { computed, useAttrs } from "vue";
import { RouterLink } from "vue-router";

const props = withDefaults(
  defineProps<{
    label?: string;
    icon?: string;
    severity?: "primary" | "secondary" | "danger" | "success" | "info" | "warn";
    outlined?: boolean;
    text?: boolean;
    rounded?: boolean;
    size?: "small" | "large" | string;
    loading?: boolean;
    disabled?: boolean;
    type?: "button" | "submit" | "reset";
    as?: string;
    to?: unknown;
  }>(),
  {
    severity: "primary",
    type: "button",
  },
);

defineOptions({ inheritAttrs: false });
const attrs = useAttrs();

/** Never use :is="'button'" — Vue resolves that to this global Button component (infinite recurse / Aw Snap). */
const isLink = computed(() => Boolean(props.as === "router-link" || props.to));

const classes = computed(() => [
  "ctk-btn",
  props.severity === "secondary" || props.severity === "warn" ? "is-secondary" : "",
  props.severity === "danger" ? "is-danger" : "",
  props.severity === "success" ? "is-success" : "",
  props.severity === "info" ? "is-info" : "",
  props.outlined ? "is-outlined" : "",
  props.text ? "is-text" : "",
  props.rounded ? "is-rounded" : "",
  props.size === "small" || props.size === "sm" ? "is-sm" : "",
  props.size === "large" || props.size === "lg" ? "is-lg" : "",
  !props.label && props.icon ? "is-icon-only" : "",
]);
</script>

<template>
  <RouterLink
    v-if="isLink"
    v-bind="{ ...attrs, to: to as string | object }"
    :class="[classes, attrs.class]"
  >
    <i v-if="loading" class="pi pi-spin pi-spinner" aria-hidden="true" />
    <i v-else-if="icon" :class="icon" aria-hidden="true" />
    <span v-if="label">{{ label }}</span>
    <slot />
  </RouterLink>
  <button
    v-else
    v-bind="attrs"
    :type="type"
    :class="[classes, attrs.class]"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <i v-if="loading" class="pi pi-spin pi-spinner" aria-hidden="true" />
    <i v-else-if="icon" :class="icon" aria-hidden="true" />
    <span v-if="label">{{ label }}</span>
    <slot />
  </button>
</template>
