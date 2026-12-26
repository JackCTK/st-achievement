<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { getToken } from "../auth/token";
import { AppShell, DestinationCard, PageHeader } from "../design-system";
import { useAuth } from "../composables/useAuth";
import { useLenis } from "../composables/useLenis";
import { useAppToast } from "../composables/useAppToast";
import { appAccessState } from "../lib/app-access";
import type { AppKey } from "../api/client";
import { landingImage } from "../assets/landing";

const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated, user, loading, refreshUser, requestApp } = useAuth();
const { showError, showSuccess } = useAppToast();
const requesting = ref<AppKey | null>(null);

useLenis();

const baseDestinations = computed(() => [
  {
    name: "games" as const,
    app: "games" as AppKey | null,
    eyebrow: t("home.gamesEyebrow"),
    title: t("home.gamesTitle"),
    body: t("home.gamesBody"),
    cta: t("home.gamesCta"),
    image: landingImage("steam"),
    tone: "games" as const,
  },
  {
    name: "ebooks" as const,
    app: "ebooks" as AppKey | null,
    eyebrow: t("home.ebooksEyebrow"),
    title: t("home.ebooksTitle"),
    body: t("home.ebooksBody"),
    cta: t("home.ebooksCta"),
    image: landingImage("ebook"),
    tone: "ebooks" as const,
  },
  {
    name: "watchlist" as const,
    app: "watchlist" as AppKey | null,
    eyebrow: t("home.watchEyebrow"),
    title: t("home.watchTitle"),
    body: t("home.watchBody"),
    cta: t("home.watchCta"),
    image: landingImage("watchlist"),
    tone: "watchlist" as const,
  },
  {
    name: "supplies" as const,
    app: "supplies" as AppKey | null,
    eyebrow: t("home.suppliesEyebrow"),
    title: t("home.suppliesTitle"),
    body: t("home.suppliesBody"),
    cta: t("home.suppliesCta"),
    image: landingImage("stock"),
    tone: "supplies" as const,
  },
  {
    name: "gunpla" as const,
    app: "gunpla" as AppKey | null,
    eyebrow: t("home.gunplaEyebrow"),
    title: t("home.gunplaTitle"),
    body: t("home.gunplaBody"),
    cta: t("home.gunplaCta"),
    image: landingImage("kit"),
    tone: "gunpla" as const,
  },
  {
    name: "parcels" as const,
    app: "parcels" as AppKey | null,
    eyebrow: t("home.parcelsEyebrow"),
    title: t("home.parcelsTitle"),
    body: t("home.parcelsBody"),
    cta: t("home.parcelsCta"),
    image: landingImage("parcel"),
    tone: "ember" as const,
  },
  {
    name: "pdf-split" as const,
    app: "pdf-split" as AppKey | null,
    eyebrow: t("home.toolsEyebrow"),
    title: t("home.pdfTitle"),
    body: t("home.pdfBody"),
    cta: t("home.pdfCta"),
    image: landingImage("splitpdf"),
    tone: "pdf" as const,
  },
  {
    name: "discount" as const,
    app: null as AppKey | null,
    eyebrow: t("home.billEyebrow"),
    title: t("home.billTitle"),
    body: t("home.billBody"),
    cta: t("home.billCta"),
    image: landingImage("food"),
    tone: "bill" as const,
  },
]);

/** Every app is listed; ones the user cannot open offer "Request access". */
const destinations = computed(() =>
  baseDestinations.value.map((item) => {
    const access = item.app ? appAccessState(user.value, item.app) : ("open" as const);
    return {
      ...item,
      access,
      cta:
        access === "open"
          ? item.cta
          : access === "pending"
            ? t("access.pending")
            : t("access.request"),
      note: access === "pending" ? t("access.pendingNote") : t("access.lockedNote"),
    };
  }),
);

async function onRequest(app: AppKey | null) {
  if (!app || requesting.value) return;
  requesting.value = app;
  try {
    await requestApp(app);
    showSuccess(t("access.sent"));
  } catch (error) {
    showError(error instanceof Error ? error.message : t("access.failed"));
  } finally {
    requesting.value = null;
  }
}

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
  } else {
    // Pick up apps an admin granted since the user was last loaded; skipped right
    // after startup, when the router has just fetched it.
    void refreshUser({ maxAgeMs: 10_000 }).catch(() => undefined);
  }
});
</script>

<template>
  <AppShell class="relative">
    <div class="home-atmosphere" aria-hidden="true">
      <span class="home-atmosphere__blob home-atmosphere__blob--a" />
      <span class="home-atmosphere__blob home-atmosphere__blob--b" />
    </div>

    <PageHeader
      class="home-header-enter relative z-[1]"
      :eyebrow="t('home.eyebrow')"
      :title="
        loading
          ? t('home.welcomeBack')
          : t('home.hi', { name: user?.personaName || user?.username || t('home.there') })
      "
      :subtitle="t('home.pickApp')"
      size="hero"
    />

    <div class="relative z-[1] mt-8 grid grid-cols-1 items-stretch gap-6 sm:mt-10 sm:grid-cols-2 sm:gap-7">
      <DestinationCard
        v-for="(app, i) in destinations"
        :key="app.name"
        :to="{ name: app.name }"
        :eyebrow="app.eyebrow"
        :title="app.title"
        :body="app.body"
        :cta="app.cta"
        :image="app.image.src"
        :image-srcset="app.image.srcset"
        image-sizes="(min-width: 640px) min(50vw, 36rem), 100vw"
        :image-priority="i === 0 ? 'high' : i < 4 ? undefined : 'lazy'"
        :tone="app.tone"
        :tilt="i % 2 === 0 ? 'a' : 'b'"
        :enter="i"
        :access="app.access"
        :note="app.note"
        :busy="app.app !== null && requesting === app.app"
        @request="onRequest(app.app)"
      />
    </div>
  </AppShell>
</template>
