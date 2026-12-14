<script setup lang="ts">
import { computed, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { getToken } from "../auth/token";
import { AppShell, DestinationCard, PageHeader } from "../design-system";
import { useAuth } from "../composables/useAuth";
import { useLenis } from "../composables/useLenis";

const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated, user, loading } = useAuth();

useLenis();

const destinations = computed(() => [
  {
    name: "games" as const,
    eyebrow: t("home.gamesEyebrow"),
    title: t("home.gamesTitle"),
    body: t("home.gamesBody"),
    cta: t("home.gamesCta"),
    image: "/landing/steam.png",
    tone: "games" as const,
  },
  {
    name: "ebooks" as const,
    eyebrow: t("home.ebooksEyebrow"),
    title: t("home.ebooksTitle"),
    body: t("home.ebooksBody"),
    cta: t("home.ebooksCta"),
    image: "/landing/ebook.png",
    tone: "ebooks" as const,
  },
  {
    name: "watchlist" as const,
    eyebrow: t("home.watchEyebrow"),
    title: t("home.watchTitle"),
    body: t("home.watchBody"),
    cta: t("home.watchCta"),
    image: "/landing/watchlist.png",
    tone: "watchlist" as const,
  },
  {
    name: "supplies" as const,
    eyebrow: t("home.suppliesEyebrow"),
    title: t("home.suppliesTitle"),
    body: t("home.suppliesBody"),
    cta: t("home.suppliesCta"),
    image: "/landing/stock.png",
    tone: "supplies" as const,
  },
  {
    name: "gunpla" as const,
    eyebrow: t("home.gunplaEyebrow"),
    title: t("home.gunplaTitle"),
    body: t("home.gunplaBody"),
    cta: t("home.gunplaCta"),
    image: "/landing/kit.png",
    tone: "gunpla" as const,
  },
  {
    name: "parcels" as const,
    eyebrow: t("home.parcelsEyebrow"),
    title: t("home.parcelsTitle"),
    body: t("home.parcelsBody"),
    cta: t("home.parcelsCta"),
    image: "/landing/parcel.png",
    tone: "ember" as const,
  },
  {
    name: "pdf-split" as const,
    eyebrow: t("home.toolsEyebrow"),
    title: t("home.pdfTitle"),
    body: t("home.pdfBody"),
    cta: t("home.pdfCta"),
    image: "/landing/splitpdf.png",
    tone: "pdf" as const,
  },
  {
    name: "discount" as const,
    eyebrow: t("home.billEyebrow"),
    title: t("home.billTitle"),
    body: t("home.billBody"),
    cta: t("home.billCta"),
    image: "/landing/food.png",
    tone: "bill" as const,
  },
]);

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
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
        :image="app.image"
        :tone="app.tone"
        :tilt="i % 2 === 0 ? 'a' : 'b'"
        :enter="i"
      />
    </div>
  </AppShell>
</template>
