<script setup lang="ts">
import { onMounted } from "vue";
import { useRouter } from "vue-router";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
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
        Home
      </p>
      <h1
        class="mt-3 font-[family-name:var(--font-display)] text-3xl tracking-tight text-[color:var(--color-foam)] sm:text-5xl"
      >
        {{ loading ? "Welcome back" : `Hi, ${user?.personaName || user?.username || "there"}` }}
      </h1>
      <p class="mt-3 text-sm text-[color:var(--color-mist)] sm:text-base">
        Pick an app to continue.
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
          Games
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          Steam Achievement Tracker
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          Track completion, rare unlocks, and playtime across your Steam library.
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-signal)]"
        >
          Open tracker
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'ebooks' }"
        class="group relative overflow-hidden rounded-2xl border border-[#e4dfd6] bg-[#f7f4ee] p-5 text-[#1c1917] shadow-[0_20px_50px_rgba(0,0,0,0.18)] transition hover:border-[#cfc8bb] sm:p-7"
      >
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#8a8174]">Reading</p>
        <h2 class="mt-3 font-[family-name:var(--font-ebook)] text-2xl tracking-tight sm:text-3xl">
          E-book Reader
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[#6b6560]">
        A calm library for PDFs and photo albums. Upload a book or images and pick up exactly where you left off.
        </p>
        <span class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#1c1917]">
          Open library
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
          Watch
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          Movie &amp; TV Watchlist
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          Queue movies and TV from TMDB — then tick them off when you finish.
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-ember)]"
        >
          Open watchlist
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
          Home
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          Home supplies
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          Track remaining stock, set a low threshold, and get a reminder when it’s time to restock.
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-signal)]"
        >
          Open list
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'pdf-split' }"
        class="group relative overflow-hidden rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/85 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] transition hover:border-[color:var(--color-signal)]/50 sm:p-7"
      >
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[color:var(--color-signal)]">
          Tools
        </p>
        <h2
          class="mt-3 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-3xl"
        >
          Split PDF
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[color:var(--color-mist)]">
          Chunk-upload a large PDF, split into part_1, part_2, … by pages, then download a ZIP.
        </p>
        <span
          class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[color:var(--color-signal)]"
        >
          Open splitter
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>

      <RouterLink
        :to="{ name: 'discount' }"
        class="group relative overflow-hidden rounded-2xl border border-[#e4dfd6] bg-white p-5 text-[#1c1917] shadow-[0_20px_50px_rgba(0,0,0,0.12)] transition hover:border-[#cfc8bb] sm:col-span-2 sm:p-7"
      >
        <p class="text-xs font-medium uppercase tracking-[0.22em] text-[#8a8174]">Food delivery</p>
        <h2 class="mt-3 font-[family-name:var(--font-ebook)] text-2xl tracking-tight sm:text-3xl">
          Bill split
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-[#6b6560]">
          Enter totals from Grab or LINE MAN and see what each item or person should pay.
        </p>
        <span class="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#1c1917]">
          Open calculator
          <span class="transition group-hover:translate-x-0.5">→</span>
        </span>
      </RouterLink>
    </div>
  </div>
</template>
