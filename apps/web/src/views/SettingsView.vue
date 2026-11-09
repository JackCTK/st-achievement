<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import type { AppLocale } from "../api/client";
import { resolveApiAssetUrl } from "../api/base";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";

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
  loading,
} = useAuth();

const steamInput = ref("");
const steamError = ref<string | null>(null);
const steamSuccess = ref<string | null>(null);

const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const passwordError = ref<string | null>(null);
const passwordSuccess = ref<string | null>(null);

const avatarInput = ref<HTMLInputElement | null>(null);
const avatarError = ref<string | null>(null);
const avatarSuccess = ref<string | null>(null);
const avatarBusy = ref(false);

const localeBusy = ref(false);
const localeError = ref<string | null>(null);
const localeSuccess = ref<string | null>(null);
const selectedLocale = ref<AppLocale>("en");

const localeOptions = computed(() => [
  { label: t("common.english"), value: "en" as const },
  { label: t("common.thai"), value: "th" as const },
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
});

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

async function onAvatarChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  avatarError.value = null;
  avatarSuccess.value = null;
  if (!file) return;

  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|gif|webp)$/i.test(file.name)) {
    avatarError.value = "Choose a JPEG, PNG, GIF, or WebP image.";
    input.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    avatarError.value = "Image must be 5 MB or smaller.";
    input.value = "";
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
    input.value = "";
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
  <div class="mx-auto min-h-screen max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
    <AppNav />

    <header class="mb-8">
      <h1 class="font-[family-name:var(--font-display)] text-3xl text-[color:var(--color-foam)] sm:text-4xl">
        {{ t("settings.title") }}
      </h1>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        {{ t("settings.subtitle") }}
      </p>
    </header>

    <section class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        {{ t("settings.language") }}
      </h2>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        {{ t("settings.languageHint") }}
      </p>
      <SelectButton
        class="mt-5"
        :model-value="selectedLocale"
        :options="localeOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        :disabled="localeBusy || loading"
        @update:model-value="(value: AppLocale) => void onLocaleChange(value)"
      />
      <Message v-if="localeError" class="mt-3" severity="error" size="small">{{ localeError }}</Message>
      <Message v-if="localeSuccess" class="mt-3" severity="success" size="small">{{ localeSuccess }}</Message>
    </section>

    <section class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        {{ t("settings.profileImage") }}
      </h2>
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

        <div class="flex flex-wrap items-center gap-2">
          <input
            ref="avatarInput"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
            class="hidden"
            @change="onAvatarChange"
          />
          <Button
            type="button"
            icon="pi pi-upload"
            :label="t('settings.uploadImage')"
            :loading="avatarBusy || loading"
            @click="avatarInput?.click()"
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
    </section>

    <section class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        {{ t("settings.steamId") }}
      </h2>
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
    </section>

    <section class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        {{ t("settings.changePassword") }}
      </h2>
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
    </section>
  </div>
</template>
