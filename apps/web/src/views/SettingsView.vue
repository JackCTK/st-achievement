<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { resolveApiAssetUrl } from "../api/base";
import { getToken } from "../auth/token";
import AppNav from "../components/AppNav.vue";
import { useAuth } from "../composables/useAuth";

const router = useRouter();
const {
  user,
  isAuthenticated,
  bootstrap,
  linkSteamId,
  changePassword,
  uploadAvatar,
  deleteAvatar,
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
});

async function saveSteamId() {
  steamError.value = null;
  steamSuccess.value = null;
  try {
    await linkSteamId(steamInput.value);
    steamSuccess.value = "Steam profile updated.";
    steamInput.value = user.value?.steamId ?? steamInput.value;
  } catch (err) {
    steamError.value = err instanceof Error ? err.message : "Failed to update Steam ID";
  }
}

async function savePassword() {
  passwordError.value = null;
  passwordSuccess.value = null;
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = "New password and confirmation do not match.";
    return;
  }
  try {
    await changePassword(currentPassword.value, newPassword.value);
    passwordSuccess.value = "Password changed.";
    currentPassword.value = "";
    newPassword.value = "";
    confirmPassword.value = "";
  } catch (err) {
    passwordError.value = err instanceof Error ? err.message : "Failed to change password";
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
    avatarError.value = err instanceof Error ? err.message : "Failed to upload image";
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
    avatarSuccess.value = "Profile image removed.";
  } catch (err) {
    avatarError.value = err instanceof Error ? err.message : "Failed to remove image";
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
        Account settings
      </h1>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Update your profile image, Steam ID, or password.
      </p>
    </header>

    <section class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        Profile image
      </h2>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Uploads are converted to WebP and resized before saving. Custom images are kept when you refresh Steam.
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
            label="Upload image"
            :loading="avatarBusy || loading"
            @click="avatarInput?.click()"
          />
          <Button
            v-if="hasCustomAvatar"
            type="button"
            severity="secondary"
            outlined
            icon="pi pi-trash"
            label="Remove"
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
        Steam ID
      </h2>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Current:
        <span class="text-[color:var(--color-foam)]">{{ user?.steamId || "Not linked" }}</span>
        <span v-if="user?.personaName"> · {{ user.personaName }}</span>
      </p>
      <p class="mt-2 text-sm text-[color:var(--color-mist)]">
        Game details on Steam must be <strong class="text-[color:var(--color-foam)]">Public</strong>
        or library search will fail.
      </p>

      <form class="mt-5 space-y-4" @submit.prevent="saveSteamId">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="settings-steam">
            SteamID64, profile URL, or vanity name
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
          :label="loading ? 'Saving…' : 'Save Steam ID'"
          :loading="loading"
        />
      </form>
    </section>

    <section class="mt-6 rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-5 sm:p-6">
      <h2 class="font-[family-name:var(--font-display)] text-xl text-[color:var(--color-foam)]">
        Change password
      </h2>
      <form class="mt-5 space-y-4" @submit.prevent="savePassword">
        <div>
          <label class="mb-2 block text-sm text-[color:var(--color-mist)]" for="current-password">
            Current password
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
            New password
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
            Confirm new password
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
          :label="loading ? 'Saving…' : 'Change password'"
          :loading="loading"
        />
      </form>
    </section>
  </div>
</template>
