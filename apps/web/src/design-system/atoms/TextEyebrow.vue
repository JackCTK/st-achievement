<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: "signal" | "ember" | "mist" | "paper";
  }>(),
  { tone: "signal" },
);

const toneClass: Record<string, string> = {
  signal: "text-[color:var(--color-signal)]",
  ember: "text-[color:var(--color-ember)]",
  mist: "text-[color:var(--color-mist)]",
  paper: "text-[color:var(--color-paper-subtle)]",
};
</script>

<template>
  <p
    class="font-[family-name:var(--font-display)] text-[1.05rem] font-black uppercase tracking-[0.1em]"
    :class="toneClass[tone]"
  >
    <slot />
  </p>
</template>
