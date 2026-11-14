<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router";

withDefaults(
  defineProps<{
    to: RouteLocationRaw;
    eyebrow: string;
    title: string;
    body: string;
    cta: string;
    image?: string;
    tone?: "dark" | "light" | "ember" | "games" | "ebooks" | "watchlist" | "supplies" | "gunpla" | "pdf" | "bill";
    surface?: "cream" | "panel";
    span?: boolean;
    glow?: "signal" | "ember" | "mint" | "none";
    tilt?: "a" | "b" | "none";
  }>(),
  {
    tone: "games",
    surface: "cream",
    span: false,
    glow: "none",
    tilt: "none",
  },
);

const accent: Record<string, { soft: string; solid: string }> = {
  dark: { soft: "var(--color-games-soft)", solid: "var(--color-games)" },
  light: { soft: "var(--color-ebooks-soft)", solid: "var(--color-ebooks)" },
  ember: { soft: "var(--color-supplies-soft)", solid: "var(--color-supplies)" },
  games: { soft: "var(--color-games-soft)", solid: "var(--color-games)" },
  ebooks: { soft: "var(--color-ebooks-soft)", solid: "var(--color-ebooks)" },
  watchlist: { soft: "var(--color-watchlist-soft)", solid: "var(--color-watchlist)" },
  supplies: { soft: "var(--color-supplies-soft)", solid: "var(--color-supplies)" },
  gunpla: { soft: "var(--color-gunpla-soft)", solid: "var(--color-gunpla)" },
  pdf: { soft: "var(--color-pdf-soft)", solid: "var(--color-pdf)" },
  bill: { soft: "var(--color-bill-soft)", solid: "var(--color-bill)" },
};
</script>

<template>
  <div
    class="group relative h-full"
    :class="[
      span ? 'sm:col-span-2' : '',
      tilt === 'a' ? 'rotate-[-1.1deg]' : tilt === 'b' ? 'rotate-[0.8deg]' : '',
    ]"
  >
    <div
      class="pointer-events-none absolute inset-0 translate-x-[10px] translate-y-[10px] rounded-[6px] transition group-hover:translate-x-[15px] group-hover:translate-y-[15px]"
      style="
        background-image: radial-gradient(var(--color-dot) 1.6px, transparent 1.8px);
        background-size: 8px 8px;
      "
    />
    <RouterLink
      :to="to"
      class="relative z-[1] flex h-full flex-col gap-3 rounded-[6px] border-[3.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-5 transition group-hover:-translate-x-[5px] group-hover:-translate-y-[7px] sm:p-7"
    >
      <div
        class="flex aspect-[3/2] shrink-0 items-center justify-center overflow-hidden rounded border-[2.5px] border-[color:var(--color-panel-ink)] bg-white"
        :style="image ? undefined : { background: accent[tone]?.soft }"
      >
        <img
          v-if="image"
          :src="image"
          :alt="title"
          class="h-full w-full object-cover"
        />
        <slot v-else name="mascot" />
      </div>
      <p
        class="text-xs font-bold uppercase tracking-[0.22em]"
        :style="{ color: accent[tone]?.solid }"
      >
        {{ eyebrow }}
      </p>
      <h2 class="m-0 line-clamp-2 min-h-[2.5em] font-[family-name:var(--font-display)] text-[1.3rem] font-black leading-tight text-[color:var(--color-ink)]">
        {{ title }}
      </h2>
      <p class="m-0 line-clamp-4 min-h-[6.5em] flex-1 text-[0.84rem] leading-relaxed text-[color:var(--color-ink-soft)]">
        {{ body }}
      </p>
      <span
        class="mt-auto inline-flex items-center gap-1.5 self-start rounded-full border-[2.5px] border-[color:var(--color-panel-ink)] px-3 py-1.5 text-[0.74rem] font-bold uppercase tracking-[0.04em] text-white"
        :style="{ background: accent[tone]?.solid }"
      >
        {{ cta }}
      </span>
    </RouterLink>
  </div>
</template>
