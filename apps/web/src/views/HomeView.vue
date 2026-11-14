<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { getToken } from "../auth/token";
import { AppShell, DestinationCard, PageHeader } from "../design-system";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated, user, loading } = useAuth();

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
  }
});
</script>

<template>
  <AppShell>
    <PageHeader
      :eyebrow="t('home.eyebrow')"
      :title="
        loading
          ? t('home.welcomeBack')
          : t('home.hi', { name: user?.personaName || user?.username || t('home.there') })
      "
      :subtitle="t('home.pickApp')"
      size="hero"
    />

    <div class="mt-8 grid grid-cols-1 items-stretch gap-6 sm:mt-10 sm:grid-cols-2 sm:gap-7">
      <DestinationCard
        :to="{ name: 'games' }"
        :eyebrow="t('home.gamesEyebrow')"
        :title="t('home.gamesTitle')"
        :body="t('home.gamesBody')"
        :cta="t('home.gamesCta')"
        image="/landing/steam.png"
        tone="games"
      />
      <DestinationCard
        :to="{ name: 'ebooks' }"
        :eyebrow="t('home.ebooksEyebrow')"
        :title="t('home.ebooksTitle')"
        :body="t('home.ebooksBody')"
        :cta="t('home.ebooksCta')"
        image="/landing/ebook.png"
        tone="ebooks"
      />
      <DestinationCard
        :to="{ name: 'watchlist' }"
        :eyebrow="t('home.watchEyebrow')"
        :title="t('home.watchTitle')"
        :body="t('home.watchBody')"
        :cta="t('home.watchCta')"
        image="/landing/watchlist.png"
        tone="watchlist"
      />
      <DestinationCard
        :to="{ name: 'supplies' }"
        :eyebrow="t('home.suppliesEyebrow')"
        :title="t('home.suppliesTitle')"
        :body="t('home.suppliesBody')"
        :cta="t('home.suppliesCta')"
        image="/landing/stock.png"
        tone="supplies"
      />
      <DestinationCard
        :to="{ name: 'gunpla' }"
        :eyebrow="t('home.gunplaEyebrow')"
        :title="t('home.gunplaTitle')"
        :body="t('home.gunplaBody')"
        :cta="t('home.gunplaCta')"
        image="/landing/kit.png"
        tone="gunpla"
      />
      <DestinationCard
        :to="{ name: 'pdf-split' }"
        :eyebrow="t('home.toolsEyebrow')"
        :title="t('home.pdfTitle')"
        :body="t('home.pdfBody')"
        :cta="t('home.pdfCta')"
        image="/landing/splitpdf.png"
        tone="pdf"
      />
      <DestinationCard
        :to="{ name: 'discount' }"
        :eyebrow="t('home.billEyebrow')"
        :title="t('home.billTitle')"
        :body="t('home.billBody')"
        :cta="t('home.billCta')"
        image="/landing/food.png"
        tone="bill"
      />
    </div>
  </AppShell>
</template>
