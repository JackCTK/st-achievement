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
    imageSrcset?: string;
    imageSizes?: string;
    /** high: the LCP image (fetchpriority=high). lazy: below the fold (loading=lazy). */
    imagePriority?: "high" | "lazy";
    tone?: "dark" | "light" | "ember" | "games" | "ebooks" | "watchlist" | "supplies" | "gunpla" | "pdf" | "bill";
    surface?: "cream" | "panel";
    span?: boolean;
    glow?: "signal" | "ember" | "mint" | "none";
    tilt?: "a" | "b" | "none";
    /** Stagger index for entrance (0-based). Omit to skip enter motion. */
    enter?: number;
    /**
     * open: navigates. locked: the CTA emits `request` instead. pending: the CTA
     * is disabled. Locked and pending cards show `note` under the body.
     */
    access?: "open" | "locked" | "pending";
    note?: string;
    /** Disable the CTA while a request is being sent. */
    busy?: boolean;
  }>(),
  {
    access: "open",
    busy: false,
    tone: "games",
    surface: "cream",
    span: false,
    glow: "none",
    tilt: "none",
  },
);

const emit = defineEmits<{ request: [] }>();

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
const href = computed(() => (props.access === "open" ? router.resolve(props.to).href : undefined));

function open(event?: Event) {
  if (props.access !== "open") {
    event?.preventDefault();
    return;
  }
  if (event instanceof MouseEvent) {
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  }
  void router.push(props.to);
}

function onCta(event: Event) {
  if (props.access === "open") {
    open(event);
    return;
  }
  event.preventDefault();
  if (props.access === "locked" && !props.busy) emit("request");
}
</script>

<template>
  <div
    class="h-full"
    :class="[
      access !== 'open' ? 'destination-card--locked' : '',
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
      :cardTitle.prop="title"
      :href="href"
      :tilt.prop="tiltDeg"
      :tile-color="accent[tone]?.soft"
      @click="open"
    >
      <img
        v-if="image"
        slot="illustration"
        :src="image"
        :srcset="imageSrcset"
        :sizes="imageSrcset ? imageSizes : undefined"
        :fetchpriority="imagePriority === 'high' ? 'high' : undefined"
        :loading="imagePriority === 'lazy' ? 'lazy' : undefined"
        width="1200"
        height="800"
        alt=""
        style="width: 100%; height: 100%; object-fit: cover"
      />
      <div slot="body">
        <p
          class="m-0 text-xs font-bold uppercase tracking-[0.22em]"
          :style="{ color: `color-mix(in oklab, ${accent[tone]?.solid ?? 'var(--color-games)'} 55%, var(--color-ink))` }"
        >
          {{ eyebrow }}
        </p>
        <p class="m-0 mt-2">{{ body }}</p>
        <p v-if="access !== 'open' && note" class="destination-card__note m-0 mt-3">
          <i class="pi pi-lock" aria-hidden="true" />
          {{ note }}
        </p>
      </div>
      <ctk-button
        slot="cta"
        :label="cta"
        :disabled="access === 'pending' || busy"
        :noArrow.prop="access !== 'open'"
        @click.stop="onCta"
      />
    </ctk-card>
  </div>
</template>

<style scoped>
.destination-card--locked :deep(img) {
  filter: grayscale(0.85);
  opacity: 0.55;
}

.destination-card__note {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-mist);
}
</style>
