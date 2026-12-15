<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import type { AchievementItem, TrackedGame } from "../api/client";
import { MAX_ACHIEVEMENT_ICON_BYTES } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, Breadcrumb, EmptyState } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { errorMessage } from "../lib/optimistic";
import { useGamesStore } from "../stores/games";

type Draft = { displayName: string; description: string; iconUrl: string };

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { bootstrap, isAuthenticated } = useAuth();
const { showError } = useAppToast();
const gamesStore = useGamesStore();
const { gamesById } = storeToRefs(gamesStore);

const appId = computed(() => Number(route.params.appId));

const game = computed<TrackedGame | null>(() => {
  if (!Number.isFinite(appId.value) || appId.value <= 0) return null;
  return gamesById.value[appId.value] ?? null;
});

const searchQuery = ref("");

function onEditSearch(event: Event) {
  searchQuery.value = (event as CustomEvent<{ value: string }>).detail?.value ?? "";
}
const loading = ref(true);
const error = ref<string | null>(null);
const saving = ref<Record<string, true>>({});
const drafts = reactive<Record<string, Draft>>({});

const achievements = computed(() =>
  gamesStore.getFilteredAchievements(appId.value, {
    q: searchQuery.value,
  }),
);

function isSaving(apiName: string) {
  return Boolean(saving.value[apiName]);
}

function isUsableImageUrl(value: string) {
  if (value.startsWith("/api/games/icons/")) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function draftFor(item: AchievementItem): Draft {
  if (!drafts[item.apiName]) {
    drafts[item.apiName] = {
      displayName: item.displayName,
      description: item.description,
      iconUrl: item.iconUrl,
    };
  }
  return drafts[item.apiName]!;
}

function isDirty(item: AchievementItem) {
  const draft = drafts[item.apiName];
  if (!draft) return false;
  return (
    draft.displayName !== item.displayName ||
    draft.description !== item.description ||
    draft.iconUrl.trim() !== item.iconUrl
  );
}

function syncDraft(item: AchievementItem) {
  drafts[item.apiName] = {
    displayName: item.displayName,
    description: item.description,
    iconUrl: item.iconUrl,
  };
}

async function withSaving(item: AchievementItem, work: () => Promise<void>) {
  saving.value = { ...saving.value, [item.apiName]: true };
  error.value = null;
  try {
    await work();
  } catch (err) {
    const message = errorMessage(err, t("common.saveFailed"));
    error.value = message;
    showError(message);
  } finally {
    const { [item.apiName]: _done, ...rest } = saving.value;
    saving.value = rest;
  }
}

async function saveText(item: AchievementItem) {
  const draft = draftFor(item);
  const nextIconUrl = draft.iconUrl.trim();
  if (nextIconUrl && !isUsableImageUrl(nextIconUrl)) {
    error.value = "Image URL must be a valid http(s) link";
    return;
  }
  await withSaving(item, async () => {
    const data = await gamesStore.patchAchievement(appId.value, {
      apiName: item.apiName,
      displayName: draft.displayName,
      description: draft.description,
      iconUrl: nextIconUrl === item.iconUrl ? undefined : nextIconUrl,
    });
    syncDraft(data.achievement);
  });
}

async function resetToSteam(item: AchievementItem) {
  await withSaving(item, async () => {
    const data = await gamesStore.patchAchievement(appId.value, {
      apiName: item.apiName,
      followSteam: true,
    });
    syncDraft(data.achievement);
  });
}

async function onIconFile(item: AchievementItem, event: Event) {
  const file = (event as CustomEvent<{ files?: File[] }>).detail?.files?.[0];
  if (!file) return;
  if (file.size > MAX_ACHIEVEMENT_ICON_BYTES) {
    error.value = "Image must be 2 MB or smaller";
    return;
  }
  await withSaving(item, async () => {
    const data = await gamesStore.uploadAchievementIcon(
      appId.value,
      item.apiName,
      "unlocked",
      file,
    );
    draftFor(item).iconUrl = data.achievement.iconUrl;
  });
}

async function loadAll() {
  loading.value = true;
  error.value = null;
  try {
    const [, list] = await Promise.all([
      gamesStore.ensureGameDetail(appId.value),
      gamesStore.ensureAchievements(appId.value, { force: true }),
    ]);
    for (const item of list) {
      drafts[item.apiName] = {
        displayName: item.displayName,
        description: item.description,
        iconUrl: item.iconUrl,
      };
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Failed to load game";
  } finally {
    loading.value = false;
  }
}

watch(appId, async (id) => {
  if (!Number.isFinite(id) || id <= 0) return;
  await loadAll();
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  if (!Number.isFinite(appId.value) || appId.value <= 0) {
    error.value = "Invalid game id";
    loading.value = false;
    return;
  }
  await loadAll();
});
</script>

<template>
  <AppShell>

    <Breadcrumb
      class="pb-4 sm:pb-6"
      :items="[
        { label: t('nav.games'), to: { name: 'games' } },
        {
          label: game?.name || t('gameDetail.eyebrow'),
          to: game ? { name: 'game-detail', params: { appId: game.appId } } : { name: 'games' },
        },
        { label: t('achievementEdit.eyebrow') },
      ]"
    />

    <LoadingBlock v-if="loading" :label="t('common.loading')" />
    <Message v-else-if="error && !game" severity="error">{{ error }}</Message>

    <template v-else-if="game">
      <header class="mb-6 sm:mb-8">
        <p
          class="font-[family-name:var(--font-display)] text-xs uppercase tracking-[0.25em] text-[color:var(--color-signal)]"
        >
          {{ t("achievementEdit.eyebrow") }}
        </p>
        <h1
          class="mt-2 font-[family-name:var(--font-display)] text-2xl text-[color:var(--color-foam)] sm:text-4xl"
        >
          {{ game.name }}
        </h1>
        <p class="mt-2 text-sm text-[color:var(--color-mist)]">
          {{ t("achievementEdit.subtitle") }}
        </p>
      </header>

      <Message v-if="error" class="mb-4" severity="error" size="small">{{ error }}</Message>

      <ctk-input-search
        class="block w-full"
        :value="searchQuery"
        :placeholder="t('achievementEdit.searchPlaceholder')"
        :label="t('achievementEdit.searchPlaceholder')"
        @ctk-input="onEditSearch"
      />

      <ul v-if="achievements.length" class="mt-5 space-y-4 sm:mt-6">
        <li
          v-for="item in achievements"
          :key="item.apiName"
          class="rounded-lg border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/60 p-3 sm:p-5"
        >
          <div class="flex flex-wrap items-start justify-between gap-2">
            <p class="text-xs text-[color:var(--color-mist)]">{{ item.apiName }}</p>
            <span
              v-if="item.manualOverride"
            >
              <ctk-badge variant="danger">Local edit</ctk-badge>
            </span>
          </div>

          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <label class="block cursor-pointer" :for="`icon-file-${item.apiName}`">
              <span class="mb-2 block text-xs uppercase tracking-wide text-[color:var(--color-mist)]">
                Unlocked image
              </span>
              <img
                :src="draftFor(item).iconUrl || item.iconUrl"
                :alt="`${item.displayName} unlocked`"
                width="64"
                height="64"
                loading="lazy"
                class="mb-3 h-14 w-14 rounded-lg object-cover"
              />
              <ctk-file-upload
                :id="`icon-file-${item.apiName}`"
                class="mt-2 block"
                accept="image/png,image/jpeg,image/webp,image/gif"
                :label="isSaving(item.apiName) ? t('common.saving') : t('achievementEdit.uploadIcon')"
                :disabled.prop="isSaving(item.apiName)"
                @ctk-files="onIconFile(item, $event)"
              />
            </label>

            <div>
              <span class="mb-2 block text-xs uppercase tracking-wide text-[color:var(--color-mist)]">
                Locked image
              </span>
              <span
                class="flex items-center gap-3 rounded-lg border border-[color:var(--color-line)] bg-black/20 p-3"
              >
                <img
                  :src="draftFor(item).iconUrl || item.iconUrl"
                  :alt="`${item.displayName} locked`"
                  width="64"
                  height="64"
                  loading="lazy"
                  class="h-14 w-14 shrink-0 rounded-lg object-cover grayscale"
                />
                <span class="text-sm text-[color:var(--color-mist)]">
                  Grayscale of the unlocked image
                </span>
              </span>
            </div>
          </div>

          <div class="mt-4 space-y-3">
            <div>
              <label
                class="mb-2 block text-sm text-[color:var(--color-mist)]"
                :for="`icon-${item.apiName}`"
              >
                {{ t("achievementEdit.iconUrl") }}
              </label>
              <InputText
                :id="`icon-${item.apiName}`"
                v-model="draftFor(item).iconUrl"
                placeholder="https://example.com/icon.png"
                fluid
                :disabled="isSaving(item.apiName)"
              />
            </div>
            <div>
              <label
                class="mb-2 block text-sm text-[color:var(--color-mist)]"
                :for="`name-${item.apiName}`"
              >
                {{ t("achievementEdit.displayName") }}
              </label>
              <InputText
                :id="`name-${item.apiName}`"
                v-model="draftFor(item).displayName"
                fluid
                :disabled="isSaving(item.apiName)"
              />
            </div>
            <div>
              <label
                class="mb-2 block text-sm text-[color:var(--color-mist)]"
                :for="`desc-${item.apiName}`"
              >
                {{ t("achievementEdit.description") }}
              </label>
              <Textarea
                :id="`desc-${item.apiName}`"
                v-model="draftFor(item).description"
                rows="3"
                autoResize
                fluid
                :disabled="isSaving(item.apiName)"
              />
            </div>
          </div>

          <div class="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              v-if="item.manualOverride"
              type="button"
              size="small"
              severity="secondary"
              outlined
              :label="t('achievementEdit.reset')"
              :loading="isSaving(item.apiName)"
              @click="resetToSteam(item)"
            />
            <Button
              type="button"
              size="small"
              :label="t('common.save')"
              :disabled="!isDirty(item)"
              :loading="isSaving(item.apiName)"
              @click="saveText(item)"
            />
          </div>
        </li>
      </ul>

      <EmptyState v-else class="mt-8 sm:mt-10" :title="t('achievementEdit.noMatch')" />
    </template>
  </AppShell>
</template>