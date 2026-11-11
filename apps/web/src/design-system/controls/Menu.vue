<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from "vue";

export type MenuItem = {
  label?: string;
  icon?: string;
  command?: () => void;
  separator?: boolean;
};

defineProps<{
  model?: MenuItem[];
  popup?: boolean;
}>();

const open = ref(false);
const x = ref(0);
const y = ref(0);
const el = ref<HTMLElement | null>(null);

function onDoc(e: MouseEvent) {
  if (!el.value?.contains(e.target as Node)) close();
}

function close() {
  open.value = false;
  document.removeEventListener("click", onDoc);
}

async function toggle(event: Event) {
  const e = event as MouseEvent;
  e.stopPropagation();
  if (open.value) {
    close();
    return;
  }
  const target = (e.currentTarget || e.target) as HTMLElement;
  const rect = target.getBoundingClientRect();
  open.value = true;
  await nextTick();
  const menuW = el.value?.offsetWidth ?? 180;
  x.value = Math.min(rect.right - menuW, window.innerWidth - menuW - 8);
  y.value = Math.min(rect.bottom + 8, window.innerHeight - 8);
  setTimeout(() => document.addEventListener("click", onDoc), 0);
}

function run(item: MenuItem) {
  item.command?.();
  close();
}

defineExpose({ toggle, hide: close });

onBeforeUnmount(() => document.removeEventListener("click", onDoc));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="el"
      class="ctk-menu"
      :style="{ left: `${Math.max(8, x)}px`, top: `${y}px` }"
      role="menu"
    >
      <template v-for="(item, idx) in model || []" :key="idx">
        <div v-if="item.separator" class="ctk-menu-sep" />
        <button v-else type="button" role="menuitem" @click="run(item)">
          <i v-if="item.icon" :class="item.icon" aria-hidden="true" />
          <span>{{ item.label }}</span>
        </button>
      </template>
    </div>
  </Teleport>
</template>
