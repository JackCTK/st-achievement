<script setup lang="ts">
import { computed } from "vue";
import { useRouter, type RouteLocationRaw } from "vue-router";

const props = withDefaults(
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
    /** Stagger index for entrance (0-based). Omit to skip enter motion. */
    enter?: number;
  }>(),
  {
    tone: "games",
    surface: "cream",
    span: false,
    glow: "none",
    tilt: "none",
  },
);

const router = useRouter();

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

const tiltDeg = props.tilt === "a" ? -1.1 : props.tilt === "b" ? 0.8 : 0;
const href = computed(() => router.resolve(props.to).href);

function open(event?: Event) {
  if (event instanceof MouseEvent) {
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  }
  void router.push(props.to);
}
</script>

<template>
  <div
    class="h-full"
    :class="[
      span ? 'sm:col-span-2' : '',
      enter !== undefined ? 'home-card-enter' : '',
    ]"
    :style="
      enter !== undefined
        ? { '--home-enter-delay': `${80 + enter * 70}ms` }
        : undefined
    "
  >
    <ctk-card
      class="h-full"
      :card-title="title"
      :href="href"
      :tilt.prop="tiltDeg"
      :tile-color="accent[tone]?.soft"
      @click="open"
    >
      <img
        v-if="image"
        slot="illustration"
        :src="image"
        :alt="title"
        style="width: 100%; height: 100%; object-fit: cover"
      />
      <div slot="body">
        <p
          class="m-0 text-xs font-bold uppercase tracking-[0.22em]"
          :style="{ color: accent[tone]?.solid }"
        >
          {{ eyebrow }}
        </p>
        <p class="m-0 mt-2">{{ body }}</p>
      </div>
      <ctk-button slot="cta" :label="cta" @click.stop="open" />
    </ctk-card>
  </div>
</template>
