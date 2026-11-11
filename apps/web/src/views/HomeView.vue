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

    <div class="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5">
      <DestinationCard
        :to="{ name: 'games' }"
        :eyebrow="t('home.gamesEyebrow')"
        :title="t('home.gamesTitle')"
        :body="t('home.gamesBody')"
        :cta="t('home.gamesCta')"
        glow="signal"
      />
      <DestinationCard
        :to="{ name: 'ebooks' }"
        :eyebrow="t('home.ebooksEyebrow')"
        :title="t('home.ebooksTitle')"
        :body="t('home.ebooksBody')"
        :cta="t('home.ebooksCta')"
        tone="light"
      />
      <DestinationCard
        :to="{ name: 'watchlist' }"
        :eyebrow="t('home.watchEyebrow')"
        :title="t('home.watchTitle')"
        :body="t('home.watchBody')"
        :cta="t('home.watchCta')"
        tone="ember"
        glow="ember"
      />
      <DestinationCard
        :to="{ name: 'supplies' }"
        :eyebrow="t('home.suppliesEyebrow')"
        :title="t('home.suppliesTitle')"
        :body="t('home.suppliesBody')"
        :cta="t('home.suppliesCta')"
        glow="mint"
      />
      <DestinationCard
        :to="{ name: 'pdf-split' }"
        :eyebrow="t('home.toolsEyebrow')"
        :title="t('home.pdfTitle')"
        :body="t('home.pdfBody')"
        :cta="t('home.pdfCta')"
      />
      <DestinationCard
        :to="{ name: 'discount' }"
        :eyebrow="t('home.billEyebrow')"
        :title="t('home.billTitle')"
        :body="t('home.billBody')"
        :cta="t('home.billCta')"
        tone="light"
        surface="panel"
        span
      />
    </div>
  </AppShell>
</template>
