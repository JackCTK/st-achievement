<script setup lang="ts">
import { onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { AppCard, AuthShell, LogoutDialog, TextEyebrow } from "../design-system";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated, hasSteamId, linkSteamId, loading, logout } = useAuth();

const steamInput = ref("");
const error = ref<string | null>(null);
const logoutOpen = ref(false);

onMounted(async () => {
  await bootstrap();
  if (!isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  if (hasSteamId.value) {
    await router.replace({ name: "games" });
  }
});

async function submit() {
  error.value = null;
  try {
    await linkSteamId(steamInput.value);
    await router.replace({ name: "games" });
  } catch (err) {
    error.value = err instanceof Error ? err.message : t("linkSteam.failed");
  }
}

function onLogout() {
  logout();
  void router.push({ name: "login" });
}
</script>

<template>
  <AuthShell :glow="false">
    <AppCard
      variant="panel"
      padding="none"
      class="px-5 py-8 sm:px-8 sm:py-10 md:px-12"
    >
      <TextEyebrow class="sm:text-sm sm:tracking-[0.35em]">
        {{ t("linkSteam.step") }}
      </TextEyebrow>
      <h1
        class="mt-3 font-[family-name:var(--font-display)] text-3xl font-black tracking-tight text-[color:var(--color-foam)] sm:mt-4 sm:text-4xl"
      >
        {{ t("linkSteam.title") }}
      </h1>
      <p class="mt-3 text-sm text-[color:var(--color-mist)] sm:text-base">
        {{ t("linkSteam.sub") }}
      </p>

      <form class="mt-6 space-y-4 sm:mt-8" @submit.prevent="submit">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="steam-id">
            {{ t("linkSteam.inputLabel") }}
          </label>
          <InputText
            id="steam-id"
            v-model="steamInput"
            required
            :placeholder="t('linkSteam.placeholder')"
            fluid
          />
        </div>

        <div
          class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-ink)]/60 px-4 py-4 text-sm text-[color:var(--color-mist)] sm:px-5"
        >
          <p class="font-[family-name:var(--font-display)] text-[color:var(--color-foam)]">
            {{ t("linkSteam.howTitle") }}
          </p>
          <ol class="mt-3 list-decimal space-y-2 pl-5">
            <li>{{ t("linkSteam.how1") }}</li>
            <li>{{ t("linkSteam.how2") }}</li>
            <li>{{ t("linkSteam.how3") }}</li>
            <li>{{ t("linkSteam.how4") }}</li>
          </ol>
        </div>

        <Message v-if="error" severity="error" size="small">{{ error }}</Message>

        <div class="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button
            type="submit"
            class="w-full sm:w-auto"
            :label="loading ? t('linkSteam.linking') : t('linkSteam.continue')"
            :loading="loading"
          />
          <Button
            as="router-link"
            :to="{ name: 'ebooks' }"
            class="w-full sm:w-auto"
            :label="t('linkSteam.skipEbooks')"
            severity="secondary"
            outlined
          />
          <Button
            type="button"
            class="w-full sm:w-auto"
            :label="t('common.logOut')"
            severity="secondary"
            outlined
            @click="logoutOpen = true"
          />
        </div>
      </form>

      <LogoutDialog v-model:visible="logoutOpen" @confirm="onLogout" />
    </AppCard>
  </AuthShell>
</template>
