<script setup lang="ts">
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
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
  <div class="mx-auto min-h-screen max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="max-w-2xl">
      <p
        class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.28em] text-[color:var(--color-signal)]"
      >
        {{ t("home.eyebrow") }}
      </p>
      <h1
        class="mt-3 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-5xl"
      >
        {{
          loading
            ? t("home.welcomeBack")
            : t("home.hi", { name: user?.personaName || user?.username || t("home.there") })
        }}
      </h1>
      <p class="mt-3 text-sm text-[color:var(--color-mist)] sm:text-base">
        {{ t("home.pickApp") }}
      </p>
    </header>

    <div class="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5">
      <RouterLink
        :to="{ name: 'games' }"
        class="group relative overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] transition hover:border-[color:var(--color-signal)]/50 sm:p-7"
      >
        <div
          class="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-[radial-gradient(circle,rgba(125,255,154,0.18),transparent_70%)]"
        />
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[color:var(--color-signal)]">
          {{ t("home.gamesEyebrow") }}
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          {{ t("home.gamesTitle") }}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          {{ t("home.gamesBody") }}
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-signal)]"
        >
          {{ t("home.gamesCta") }}
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'ebooks' }"
        class="group relative overflow-hidden rounded-2xl border border-[#e4dfd6] bg-[#f7f4ee] p-5 text-[#1c1917] shadow-[0_20px_50px_rgba(0,0,0,0.18)] transition hover:border-[#cfc8bb] sm:p-7"
      >
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#8a8174]">{{ t("home.ebooksEyebrow") }}</p>
        <h2 class="mt-3 font-[family-name:var(--font-ebook)] text-2xl tracking-tight sm:text-3xl">
          {{ t("home.ebooksTitle") }}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[#6b6560]">
          {{ t("home.ebooksBody") }}
        </p>
        <span class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#1c1917]">
          {{ t("home.ebooksCta") }}
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'watchlist' }"
        class="group relative overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] transition hover:border-[color:var(--color-ember)]/40 sm:p-7"
      >
        <div
          class="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-[radial-gradient(circle,rgba(255,180,0,0.16),transparent_70%)]"
        />
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[color:var(--color-ember)]">
          {{ t("home.watchEyebrow") }}
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          {{ t("home.watchTitle") }}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          {{ t("home.watchBody") }}
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-ember)]"
        >
          {{ t("home.watchCta") }}
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'supplies' }"
        class="group relative overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] transition hover:border-[color:var(--color-signal)]/50 sm:p-7"
      >
        <div
          class="pointer-events-none absolute -right-6 -bottom-8 h-32 w-32 rounded-full bg-[radial-gradient(circle,rgba(120,220,180,0.14),transparent_70%)]"
        />
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[color:var(--color-signal)]">
          {{ t("home.suppliesEyebrow") }}
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          {{ t("home.suppliesTitle") }}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          {{ t("home.suppliesBody") }}
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-signal)]"
        >
          {{ t("home.suppliesCta") }}
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'pdf-split' }"
        class="group relative overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] transition hover:border-[color:var(--color-signal)]/50 sm:p-7"
      >
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[color:var(--color-signal)]">
          {{ t("home.toolsEyebrow") }}
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          {{ t("home.pdfTitle") }}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          {{ t("home.pdfBody") }}
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-signal)]"
        >
          {{ t("home.pdfCta") }}
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'discount' }"
        class="group relative overflow-hidden rounded-2xl border border-[#e4dfd6] bg-white p-5 text-[#1c1917] shadow-[0_20px_50px_rgba(0,0,0,0.12)] transition hover:border-[#cfc8bb] sm:col-span-2 sm:p-7"
      >
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#8a8174]">{{ t("home.billEyebrow") }}</p>
        <h2 class="mt-3 font-[family-name:var(--font-ebook)] text-2xl tracking-tight sm:text-3xl">
          {{ t("home.billTitle") }}
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[#6b6560]">
          {{ t("home.billBody") }}
        </p>
        <span class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#1c1917]">
          {{ t("home.billCta") }}
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>
    </div>
  </div>
</template>
