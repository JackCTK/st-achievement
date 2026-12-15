<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink, useRouter } from "vue-router";
import type { AppLocale } from "../api/client";
import { AppCard, AuthShell, TextEyebrow } from "../design-system";
import { useAuth } from "../composables/useAuth";
import { applyLocale, readStoredLocale } from "../i18n";

const router = useRouter();
const { t, locale } = useI18n();
const { bootstrap, isAuthenticated, login, register, loading } = useAuth();

const mode = ref<"login" | "register">("login");
const username = ref("");
const password = ref("");
const error = ref<string | null>(null);
const guestLocale = ref<AppLocale>(readStoredLocale("en"));
const authModes = computed(() => [
  { label: t("login.logIn"), value: "login" as const },
  { label: t("login.register"), value: "register" as const },
]);
const localeOptions = computed(() => [
  { label: t("common.english"), value: "en" as const },
  { label: t("common.thai"), value: "th" as const },
]);

function onGuestLocale(next: AppLocale) {
  guestLocale.value = next;
  applyLocale(next);
}

onMounted(async () => {
  await bootstrap();
  if (isAuthenticated.value) {
    await router.replace({ name: "home" });
  }
});

async function submit() {
  error.value = null;
  try {
    if (mode.value === "login") {
      await login(username.value, password.value);
    } else {
      await register(username.value, password.value);
    }
    await router.replace({ name: "home" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("login.authFailed");
  }
}
</script>

<template>
  <AuthShell>
    <AppCard
      variant="panel"
      padding="none"
      class="relative px-5 py-8 sm:px-8 sm:py-12 md:px-14"
    >
      <TextEyebrow class="sm:text-sm sm:tracking-[0.35em]">
        {{ t("login.eyebrow") }}
      </TextEyebrow>

      <h1
        class="mt-4 max-w-xl font-[family-name:var(--font-display)] text-3xl font-black leading-[1.05] tracking-tight text-[color:var(--color-foam)] sm:mt-5 sm:text-5xl sm:leading-[0.95] md:text-6xl"
      >
        {{ t("login.headline") }}
      </h1>

      <p class="mt-4 max-w-lg text-sm text-[color:var(--color-mist)] sm:mt-5 sm:text-base md:text-lg">
        {{ t("login.sub") }}
      </p>

      <div class="mt-6 sm:mt-8">
        <SelectButton
          v-model="mode"
          :aria-label="t('common.authMode')"
          :options="authModes"
          optionLabel="label"
          optionValue="value"
          :allowEmpty="false"
        />
      </div>

      <form class="mt-6 max-w-md space-y-4 sm:mt-8" @submit.prevent="submit">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="username">
            {{ t("login.username") }}
          </label>
          <InputText
            id="username"
            v-model="username"
            autocomplete="username"
            required
            fluid
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="password">
            {{ t("login.password") }}
          </label>
          <Password
            inputId="password"
            v-model="password"
            :feedback="false"
            toggleMask
            autocomplete="current-password"
            required
            fluid
          />
        </div>

        <Message v-if="error" severity="error" size="small">{{ error }}</Message>

        <Button
          type="submit"
          :label="
            loading
              ? t('common.pleaseWait')
              : mode === 'login'
                ? t('login.submitLogin')
                : t('login.submitRegister')
          "
          :loading="loading"
        />
      </form>
      <RouterLink :to="{ name: 'discount' }" class="mt-6 inline-flex text-sm text-[color:var(--color-mist)]">
        {{ t("login.guestBillSplit") }}
      </RouterLink>

      <div class="mt-6">
        <SelectButton
          :model-value="(locale as AppLocale) || guestLocale"
          :aria-label="t('settings.language')"
          :options="localeOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          @update:model-value="(value: AppLocale) => onGuestLocale(value)"
        />
      </div>
    </AppCard>
  </AuthShell>
</template>
