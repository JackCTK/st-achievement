<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, type AppLocale, type AppRelease, type AppTheme } from "../api/client";
import { resolveApiAssetUrl } from "../api/base";
import { getToken } from "../auth/token";
import { AppShell, PageHeader } from "../design-system";
import { useAuth } from "../composables/useAuth";
import { useTheme } from "../composables/useTheme";
import { isAppTheme } from "../lib/theme";
import { webVersion as bundledWebVersion } from "../version";

const router = useRouter();
const { t } = useI18n();
const {
  user,
  isAuthenticated,
  bootstrap,
  linkSteamId,
  changePassword,
  uploadAvatar,
  deleteAvatar,
  updateLocale,
  updateTheme,
  loading,
} = useAuth();
const { preference: themePreference } = useTheme();
const webVersion = String(import.meta.env.VITE_APP_VERSION || bundledWebVersion).trim();

const steamInput = ref("");
const steamError = ref<string | null>(null);
const steamSuccess = ref<string | null>(null);

const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const passwordError = ref<string | null>(null);
const passwordSuccess = ref<string | null>(null);

const avatarError = ref<string | null>(null);
const avatarSuccess = ref<string | null>(null);
const avatarBusy = ref(false);
const avatarInput = ref<HTMLInputElement | null>(null);

const localeBusy = ref(false);
const localeError = ref<string | null>(null);
const localeSuccess = ref<string | null>(null);
const selectedLocale = ref<AppLocale>("en");

const themeBusy = ref(false);
const themeError = ref<string | null>(null);
const themeSuccess = ref<string | null>(null);

const release = ref<AppRelease | null>(null);
const releaseLoading = ref(true);
const releaseBusy = ref(false);
const releaseError = ref<string | null>(null);

const localeOptions = computed(() => [
  { label: t("common.english"), value: "en" as const },
  { label: t("common.thai"), value: "th" as const },
]);

const themeOptions = computed(() => [
  { label: t("settings.themeSystem"), value: "system" as const },
  { label: t("settings.themeDark"), value: "dark" as const },
  { label: t("settings.themeLight"), value: "light" as const },
]);

const hasCustomAvatar = computed(() =>
  Boolean(user.value?.avatarUrl?.includes("/auth/avatars/")),
);
const avatarSrc = computed(() =>
  user.value?.avatarUrl ? resolveApiAssetUrl(user.value.avatarUrl) : "",
);

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  steamInput.value = user.value?.steamId ?? "";
  selectedLocale.value = user.value?.config?.locale === "th" ? "th" : "en";
  await loadRelease();
});

async function loadRelease() {
  releaseError.value = null;
  releaseLoading.value = true;
  try {
    release.value = await api.latestAppRelease();
  } catch {
    releaseError.value = t("settings.androidAppLoadFailed");
  } finally {
    releaseLoading.value = false;
  }
}

async function downloadApk() {
  if (!release.value) return;
  releaseError.value = null;
  releaseBusy.value = true;
  try {
    await api.downloadAppRelease(release.value.version);
  } catch {
    releaseError.value = t("settings.androidAppDownloadFailed");
  } finally {
    releaseBusy.value = false;
  }
}

async function onLocaleChange(locale: AppLocale) {
  if (locale === user.value?.config?.locale) return;
  localeError.value = null;
  localeSuccess.value = null;
  localeBusy.value = true;
  selectedLocale.value = locale;
  try {
    await updateLocale(locale);
    localeSuccess.value = t("settings.languageSaved");
  } catch (err) {
    selectedLocale.value = user.value?.config?.locale === "th" ? "th" : "en";
    localeError.value = err instanceof Error ? err.message : t("settings.languageFailed");
  } finally {
    localeBusy.value = false;
  }
}

async function onThemeChange(theme: AppTheme) {
  if (!isAppTheme(theme) || theme === themePreference.value) return;
  themeError.value = null;
  themeSuccess.value = null;
  themeBusy.value = true;
  try {
    await updateTheme(theme);
    themeSuccess.value = t("settings.themeSaved");
  } catch (err) {
    themeError.value = err instanceof Error ? err.message : t("settings.themeFailed");
  } finally {
    themeBusy.value = false;
  }
}

async function saveSteamId() {
  steamError.value = null;
  steamSuccess.value = null;
  try {
    await linkSteamId(steamInput.value);
    steamSuccess.value = t("settings.steamUpdated");
    steamInput.value = user.value?.steamId ?? steamInput.value;
  } catch (err) {
    steamError.value = err instanceof Error ? err.message : t("settings.steamFailed");
  }
}

async function savePassword() {
  passwordError.value = null;
  passwordSuccess.value = null;
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = t("settings.passwordMismatch");
    return;
  }
  try {
    await changePassword(currentPassword.value, newPassword.value);
    passwordSuccess.value = t("settings.passwordChanged");
    currentPassword.value = "";
    newPassword.value = "";
    confirmPassword.value = "";
  } catch (err) {
    passwordError.value = err instanceof Error ? err.message : t("settings.passwordFailed");
  }
}

function pickAvatar() {
  avatarInput.value?.click();
}

async function onAvatarChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  avatarError.value = null;
  avatarSuccess.value = null;
  if (!file) return;

  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|gif|webp)$/i.test(file.name)) {
    avatarError.value = "Choose a JPEG, PNG, GIF, or WebP image.";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    avatarError.value = "Image must be 5 MB or smaller.";
    return;
  }

  avatarBusy.value = true;
  try {
    await uploadAvatar(file);
    avatarSuccess.value = "Profile image updated.";
  } catch (err) {
    avatarError.value = err instanceof Error ? err.message : t("settings.avatarFailed");
  } finally {
    avatarBusy.value = false;
  }
}

async function onRemoveAvatar() {
  avatarError.value = null;
  avatarSuccess.value = null;
  avatarBusy.value = true;
  try {
    await deleteAvatar();
    avatarSuccess.value = t("settings.avatarRemoved");
  } catch (err) {
    avatarError.value = err instanceof Error ? err.message : t("settings.avatarRemoveFailed");
  } finally {
    avatarBusy.value = false;
  }
}
</script>

<template>
  <AppShell>
    <PageHeader class="mb-8" :title="t('settings.title')" :subtitle="t('settings.subtitle')" />

    <ctk-accordion class="[&>details]:mb-6">
      <details open>
        <summary>{{ t("settings.language") }}</summary>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{ t("settings.languageHint") }}
        </p>
      <SelectButton
        class="mt-5"
        :model-value="selectedLocale"
        :aria-label="t('settings.language')"
        :options="localeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        :disabled="localeBusy || loading"
        @update:model-value="(value: AppLocale) => void onLocaleChange(value)"
      />
      <Message v-if="localeError" class="mt-3" severity="error" size="small">{{ localeError }}</Message>
      <Message v-if="localeSuccess" class="mt-3" severity="success" size="small">{{ localeSuccess }}</Message>
      </details>

      <details open>
        <summary>{{ t("settings.theme") }}</summary>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{ t("settings.themeHint") }}
        </p>
      <SelectButton
        class="mt-5"
        :model-value="themePreference"
        :aria-label="t('settings.theme')"
        :options="themeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        :disabled="themeBusy || loading"
        @update:model-value="(value: AppTheme) => void onThemeChange(value)"
      />
      <Message v-if="themeError" class="mt-3" severity="error" size="small">{{ themeError }}</Message>
      <Message v-if="themeSuccess" class="mt-3" severity="success" size="small">{{ themeSuccess }}</Message>
      </details>

      <details open>
        <summary>{{ t("settings.profileImage") }}</summary>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{ t("settings.profileImageHint") }}
        </p>

      <div class="mt-5 flex flex-wrap items-center gap-4">
        <Avatar
          v-if="avatarSrc"
          :image="avatarSrc"
          shape="circle"
          size="xlarge"
        />
        <Avatar
          v-else-if="user"
          :label="(user.personaName || user.username).slice(0, 1).toUpperCase()"
          shape="circle"
          size="xlarge"
        />

        <div class="flex min-w-0 flex-1 flex-wrap items-center gap-3">
          <input
            ref="avatarInput"
            type="file"
            class="sr-only"
            tabindex="-1"
            aria-hidden="true"
            accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
            @change="onAvatarChange"
          />
          <Button
            type="button"
            icon="pi pi-upload"
            :label="t('settings.uploadImage')"
            :loading="avatarBusy"
            :disabled="avatarBusy || loading"
            @click="pickAvatar"
          />
          <Button
            v-if="hasCustomAvatar"
            type="button"
            severity="secondary"
            outlined
            icon="pi pi-trash"
            :label="t('settings.removeImage')"
            :disabled="avatarBusy || loading"
            @click="onRemoveAvatar"
          />
        </div>
      </div>
      <Message v-if="avatarError" class="mt-3" severity="error" size="small">{{ avatarError }}</Message>
      <Message v-if="avatarSuccess" class="mt-3" severity="success" size="small">{{ avatarSuccess }}</Message>
      </details>

      <details open>
        <summary>{{ t("settings.steamId") }}</summary>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        {{ t("settings.current") }}
        <span class="text-[color:var(--color-foam)]">{{ user?.steamId || t("common.notLinked") }}</span>
        <span v-if="user?.personaName"> · {{ user.personaName }}</span>
      </p>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        {{ t("settings.steamPublicHint") }}
      </p>

      <form class="mt-5 space-y-4" @submit.prevent="saveSteamId">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="settings-steam">
            {{ t("settings.steamInputLabel") }}
          </label>
          <InputText
            id="settings-steam"
            v-model="steamInput"
            required
            fluid
          />
        </div>
        <Message v-if="steamError" severity="error" size="small">{{ steamError }}</Message>
        <Message v-if="steamSuccess" severity="success" size="small">{{ steamSuccess }}</Message>
        <Button
          type="submit"
          :label="loading ? t('common.saving') : t('settings.saveSteamId')"
          :loading="loading"
        />
      </form>
      </details>

      <details open>
        <summary>{{ t("settings.androidApp") }}</summary>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{ t("settings.androidAppHint") }}
        </p>
        <p v-if="releaseLoading" class="mt-3 text-sm text-[color:var(--color-mist)]">
          {{ t("common.loading") }}
        </p>
        <div v-else-if="release" class="mt-5 flex flex-wrap items-center gap-4">
          <Button
            type="button"
            icon="pi pi-download"
            :label="releaseBusy ? t('settings.androidAppDownloading') : t('settings.androidAppDownload')"
            :loading="releaseBusy"
            @click="downloadApk"
          />
          <span class="text-sm text-[color:var(--color-foam)]">
            {{ t("settings.androidAppVersion", {
              version: release.version,
              mb: (release.sizeBytes / (1024 * 1024)).toFixed(1),
            }) }}
          </span>
        </div>
        <p v-else-if="!releaseError" class="mt-3 text-sm text-[color:var(--color-mist)]">
          {{ t("settings.androidAppNone") }}
        </p>
        <Message v-if="releaseError" class="mt-3" severity="error" size="small">{{ releaseError }}</Message>
      </details>

      <details open>
        <summary>{{ t("settings.changePassword") }}</summary>
        <form class="mt-5 space-y-4" @submit.prevent="savePassword">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="current-password">
            {{ t("settings.currentPassword") }}
          </label>
          <Password
            inputId="current-password"
            v-model="currentPassword"
            :feedback="false"
            toggleMask
            autocomplete="current-password"
            required
            fluid
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="new-password">
            {{ t("settings.newPassword") }}
          </label>
          <Password
            inputId="new-password"
            v-model="newPassword"
            :feedback="false"
            toggleMask
            autocomplete="new-password"
            required
            minlength="8"
            fluid
          />
        </div>
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="confirm-password">
            {{ t("settings.confirmPassword") }}
          </label>
          <Password
            inputId="confirm-password"
            v-model="confirmPassword"
            :feedback="false"
            toggleMask
            autocomplete="new-password"
            required
            minlength="8"
            fluid
          />
        </div>
        <Message v-if="passwordError" severity="error" size="small">{{ passwordError }}</Message>
        <Message v-if="passwordSuccess" severity="success" size="small">{{ passwordSuccess }}</Message>
        <Button
          type="submit"
          :label="loading ? t('common.saving') : t('settings.changePassword')"
          :loading="loading"
        />
      </form>
      </details>
    </ctk-accordion>

    <p class="mt-8 text-center text-xs text-[color:var(--color-mist)]">
      {{ t("settings.version", { version: webVersion }) }}
    </p>
  </AppShell>
</template>

<style scoped>
ctk-accordion > details {
  padding: 1rem 1.5rem 1.5rem;
}

ctk-accordion > details > summary {
  margin-inline: -1.5rem;
  padding-inline: 1.5rem;
}
</style>