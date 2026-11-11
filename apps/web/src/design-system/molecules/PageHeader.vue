<script setup lang="ts">
import TextEyebrow from "../atoms/TextEyebrow.vue";

withDefaults(
  defineProps<{
    eyebrow?: string;
    title: string;
    subtitle?: string;
    tone?: "dark" | "light";
    size?: "md" | "lg" | "hero";
    class?: string;
  }>(),
  {
    tone: "dark",
    size: "lg",
  },
);

const titleSizeClass: Record<string, string> = {
  md: "text-2xl sm:text-3xl",
  lg: "text-3xl sm:text-4xl",
  hero: "text-3xl sm:text-5xl",
};
</script>

<template>
  <header :class="['max-w-2xl', $props.class]">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
      <div class="min-w-0 flex-1">
        <TextEyebrow
          v-if="eyebrow"
          :tone="tone === 'light' ? 'paper' : 'signal'"
          :class="tone === 'light' ? 'font-semibold tracking-[0.18em]' : undefined"
        >
          {{ eyebrow }}
        </TextEyebrow>
        <h1
          class="tracking-tight"
          :class="[
            eyebrow ? (tone === 'light' ? 'mt-1' : 'mt-2 sm:mt-3') : '',
            tone === 'light'
              ? 'font-[family-name:var(--font-ebook)] font-semibold text-[color:var(--color-paper-ink)]'
              : 'font-[family-name:var(--font-display)] text-[color:var(--color-foam)]',
            titleSizeClass[size],
          ]"
        >
          {{ title }}
        </h1>
        <p
          v-if="subtitle || $slots.subtitle"
          class="mt-2 text-sm leading-relaxed sm:mt-3 sm:text-base"
          :class="
            tone === 'light'
              ? 'text-[color:var(--color-paper-muted)]'
              : 'text-[color:var(--color-mist)]'
          "
        >
          <slot name="subtitle">{{ subtitle }}</slot>
        </p>
      </div>
      <div v-if="$slots.actions" class="shrink-0">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>
