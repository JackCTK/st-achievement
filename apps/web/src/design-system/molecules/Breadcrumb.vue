<script setup lang="ts">
import { computed } from "vue";
import { useRouter, type RouteLocationRaw } from "vue-router";

const props = defineProps<{
  items: { label: string; to?: RouteLocationRaw }[];
}>();

const router = useRouter();

const model = computed(() =>
  props.items.map((item, index) => ({
    label: item.label,
    href: item.to ? router.resolve(item.to).href : undefined,
    current: index === props.items.length - 1,
  })),
);

function onClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event
    .composedPath()
    .find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
  if (!anchor) return;
  const href = anchor.getAttribute("href");
  if (!href || /^https?:/i.test(href)) return;
  event.preventDefault();
  void router.push(href);
}
</script>

<template>
  <ctk-breadcrumb label="Breadcrumb" :items.prop="model" @click="onClick" />
</template>
