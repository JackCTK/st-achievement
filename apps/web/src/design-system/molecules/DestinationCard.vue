<script setup lang="ts">
import type { RouteLocationRaw } from "vue-router";

withDefaults(
  defineProps<{
    to: RouteLocationRaw;
    eyebrow: string;
    title: string;
    body: string;
    cta: string;
    tone?: "dark" | "light" | "ember";
    /** Light-tone background: cream (default) or white panel */
    surface?: "cream" | "panel";
    span?: boolean;
    glow?: "signal" | "ember" | "mint" | "none";
  }>(),
  {
    tone: "dark",
    surface: "cream",
    span: false,
    glow: "none",
  },
);

const glowClass: Record<string, string> = {
  none: "",
  signal: "bg-[radial-gradient(circle,rgba(125,255,154,0.18),transparent_70%)]",
  ember: "bg-[radial-gradient(circle,rgba(255,180,0,0.16),transparent_70%)]",
  mint: "bg-[radial-gradient(circle,rgba(120,220,180,0.14),transparent_70%)]",
};
</script>

<template>
  <RouterLink
    :to="to"
    class="group relative overflow-hidden rounded-2xl p-5 transition sm:p-7"
    :class="[
      span ? 'sm:col-span-2' : '',
      tone === 'light'
        ? [
            'border border-[color:var(--color-paper-edge-strong)] text-[color:var(--color-paper-ink)] hover:border-[color:var(--color-paper-hover)]',
            surface === 'panel'
              ? 'bg-[color:var(--color-paper-panel)] shadow-[0_20px_50px_rgba(0,0,0,0.12)]'
              : 'bg-[color:var(--color-paper-cream)] shadow-[0_20px_50px_rgba(0,0,0,0.18)]',
          ]
        : tone === 'ember'
          ? 'border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 shadow-[0_20px_50px_rgba(0,0,0,0.28)] hover:border-[color:var(--color-ember)]/40'
          : 'border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 shadow-[0_20px_50px_rgba(0,0,0,0.28)] hover:border-[color:var(--color-signal)]/50',
    ]"
  >
    <div
      v-if="glow !== 'none'"
      class="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full"
      :class="glowClass[glow]"
    />
    <p
      class="text-xs font-medium uppercase tracking-[0.22em]"
      :class="
        tone === 'light'
          ? 'text-[color:var(--color-paper-subtle)]'
          : tone === 'ember'
            ? 'text-[color:var(--color-ember)]'
            : 'text-[color:var(--color-signal)]'
      "
    >
      {{ eyebrow }}
    </p>
    <h2
      class="mt-3 text-2xl tracking-tight sm:text-3xl"
      :class="
        tone === 'light'
          ? 'font-[family-name:var(--font-ebook)]'
          : 'font-[family-name:var(--font-display)] text-[color:var(--color-foam)]'
      "
    >
      {{ title }}
    </h2>
    <p
      class="mt-3 text-sm leading-relaxed"
      :class="
        tone === 'light'
          ? 'text-[color:var(--color-paper-muted)]'
          : 'text-[color:var(--color-mist)]'
      "
    >
      {{ body }}
    </p>
    <span
      class="mt-6 inline-flex items-center gap-2 text-sm font-medium"
      :class="
        tone === 'light'
          ? 'text-[color:var(--color-paper-ink)]'
          : tone === 'ember'
            ? 'text-[color:var(--color-ember)]'
            : 'text-[color:var(--color-signal)]'
      "
    >
      {{ cta }}
      <span class="transition group-hover:translate-x-0.5">→</span>
    </span>
  </RouterLink>
</template>
