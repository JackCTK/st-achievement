<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, ApiError, type AppLocale, type CopyPlatform } from "../../api/client";
import { flatten, groupKeys, missingPlaceholders } from "../../admin/copy-utils";
import { AppCard, AppShell, PageHeader } from "../../design-system";
import { bundledMessages } from "../../i18n";
import { refreshCopyNow } from "../../i18n/copy-overrides";
import AdminTabs from "./AdminTabs.vue";

const LOCALES: AppLocale[] = ["en", "th"];

const { t } = useI18n();

const platform = ref<CopyPlatform>("web");
const search = ref("");
const onlyOverridden = ref(false);
const openGroups = reactive<Record<string, boolean>>({});
const loading = ref(false);
const error = ref<string | null>(null);
const busyCell = ref<string | null>(null);

const bundled = reactive<Record<AppLocale, Record<string, string>>>({ en: {}, th: {} });
const overrides = reactive<Record<AppLocale, Record<string, string>>>({ en: {}, th: {} });
const drafts = reactive<Record<string, string>>({});

const platformOptions = computed(() => [
  { label: t("admin.platformWeb"), value: "web" as const },
  { label: t("admin.platformAndroid"), value: "android" as const },
]);

const cell = (locale: AppLocale, key: string) => `${locale}:${key}`;
const effective = (locale: AppLocale, key: string) =>
  overrides[locale][key] ?? bundled[locale][key] ?? "";
const current = (locale: AppLocale, key: string) => drafts[cell(locale, key)] ?? effective(locale, key);
const isDirty = (locale: AppLocale, key: string) => current(locale, key) !== effective(locale, key);

const allKeys = computed(() => {
  const keys = new Set([...Object.keys(bundled.en), ...Object.keys(bundled.th)]);
  for (const locale of LOCALES) for (const key of Object.keys(overrides[locale])) keys.add(key);
  return [...keys].sort();
});

const filtered = computed(() => {
  const needle = search.value.trim().toLowerCase();
  return allKeys.value.filter((key) => {
    if (onlyOverridden.value && !LOCALES.some((l) => key in overrides[l])) return false;
    if (!needle) return true;
    return (
      key.toLowerCase().includes(needle) ||
      LOCALES.some((l) => effective(l, key).toLowerCase().includes(needle))
    );
  });
});

const groups = computed(() => groupKeys(platform.value, filtered.value));
/** While searching, every matching section is open so results are never hidden. */
const searching = computed(() => search.value.trim() !== "");
const isOpen = (id: string) => searching.value || openGroups[id] === true;
const editedCount = (keys: string[]) =>
  keys.filter((key) => LOCALES.some((l) => key in overrides[l])).length;

function toggleGroup(id: string) {
  openGroups[id] = !isOpen(id);
}
function setAllGroups(open: boolean) {
  for (const g of groups.value) openGroups[g.id] = open;
}
function groupLabel(id: string) {
  const key = `admin.groups.${id}`;
  const label = t(key);
  return label === key ? id : label;
}

function message(err: unknown) {
  return err instanceof ApiError || err instanceof Error ? err.message : t("admin.genericError");
}

async function load() {
  loading.value = true;
  error.value = null;
  for (const k of Object.keys(drafts)) delete drafts[k];
  for (const k of Object.keys(openGroups)) delete openGroups[k];
  try {
    if (platform.value === "web") {
      bundled.en = flatten(bundledMessages.en);
      bundled.th = flatten(bundledMessages.th);
    } else {
      const [en, th] = await Promise.all([
        import("../../admin/android-copy.en.json"),
        import("../../admin/android-copy.th.json"),
      ]);
      bundled.en = { ...en.default } as Record<string, string>;
      bundled.th = { ...th.default } as Record<string, string>;
    }
    const [en, th] = await Promise.all(
      LOCALES.map((l) => api.adminListCopy(platform.value, l)),
    );
    overrides.en = en!.messages;
    overrides.th = th!.messages;
  } catch (err) {
    error.value = message(err);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
watch(platform, load);

function missing(locale: AppLocale, key: string) {
  const base = bundled[locale][key];
  return base ? missingPlaceholders(platform.value, base, current(locale, key)) : [];
}

async function save(locale: AppLocale, key: string) {
  const id = cell(locale, key);
  busyCell.value = id;
  error.value = null;
  try {
    const value = current(locale, key);
    if (value === bundled[locale][key]) {
      // Same as bundled text: drop the override rather than store a duplicate.
      await api.adminRevertCopy(platform.value, locale, key);
      delete overrides[locale][key];
    } else {
      await api.adminSetCopy(platform.value, locale, key, value);
      overrides[locale][key] = value;
    }
    delete drafts[id];
    if (platform.value === "web") await refreshCopyNow(locale);
  } catch (err) {
    error.value = message(err);
  } finally {
    busyCell.value = null;
  }
}

async function revert(locale: AppLocale, key: string) {
  const id = cell(locale, key);
  busyCell.value = id;
  error.value = null;
  try {
    await api.adminRevertCopy(platform.value, locale, key);
    delete overrides[locale][key];
    delete drafts[id];
    if (platform.value === "web") await refreshCopyNow(locale);
  } catch (err) {
    error.value = message(err);
  } finally {
    busyCell.value = null;
  }
}
</script>

<template>
  <AppShell>
    <PageHeader class="mb-6" :title="t('admin.title')" :subtitle="t('admin.copySubtitle')" />
    <AdminTabs />

    <AppCard>
      <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <SelectButton
          v-model="platform"
          :aria-label="t('common.platform')"
          :options="platformOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
        />
        <InputText v-model="search" type="search" fluid :aria-label="t('admin.searchCopy')" :placeholder="t('admin.searchCopy')" class="sm:flex-1" />
        <label class="flex items-center gap-2 text-sm whitespace-nowrap">
          <input v-model="onlyOverridden" type="checkbox" />
          {{ t("admin.onlyEdited") }}
        </label>
      </div>

      <Message v-if="error" class="mb-3" severity="error" size="small">{{ error }}</Message>
      <LoadingBlock v-if="loading" />

      <div v-else class="flex flex-col gap-3">
        <div v-if="groups.length && !searching" class="flex justify-end gap-2">
          <Button size="small" severity="secondary" text :label="t('admin.expandAll')" @click="setAllGroups(true)" />
          <Button size="small" severity="secondary" text :label="t('admin.collapseAll')" @click="setAllGroups(false)" />
        </div>
        <p v-if="!groups.length" class="py-6 text-center text-[color:var(--color-mist)]">
          {{ t("admin.noKeys") }}
        </p>
        <section
          v-for="group in groups"
          :key="group.id"
          class="rounded-xl border border-[color:var(--color-panel-ink)]/20"
        >
          <button
            type="button"
            class="flex w-full items-center gap-3 px-4 py-3 text-left"
            :aria-expanded="isOpen(group.id)"
            @click="toggleGroup(group.id)"
          >
            <i
              class="pi text-xs transition-transform"
              :class="isOpen(group.id) ? 'pi-chevron-down' : 'pi-chevron-right'"
              aria-hidden="true"
            />
            <span class="font-semibold">{{ groupLabel(group.id) }}</span>
            <code class="text-xs text-[color:var(--color-mist)]">{{ group.id }}</code>
            <span class="ml-auto flex items-center gap-2 text-xs text-[color:var(--color-mist)]">
              <ctk-badge v-if="editedCount(group.keys)" variant="accent">
                {{ t("admin.groupEdited", { count: editedCount(group.keys) }) }}
              </ctk-badge>
              {{ t("admin.groupKeys", { count: group.keys.length }) }}
            </span>
          </button>
          <div v-if="isOpen(group.id)" class="flex flex-col gap-4 border-t border-[color:var(--color-panel-ink)]/20 px-4 py-4">
        <article
          v-for="key in group.keys"
          :key="key"
          class="border-b border-[color:var(--color-panel-ink)]/20 pb-4 last:border-b-0 last:pb-0"
        >
          <code class="text-xs font-semibold break-all">{{ key }}</code>
          <div class="mt-2 grid gap-3 md:grid-cols-2">
            <div v-for="locale in LOCALES" :key="locale">
              <div class="mb-1 flex items-center gap-2 text-xs uppercase">
                {{ locale }}
                <ctk-badge v-if="locale && key in overrides[locale]" variant="accent">{{ t("admin.edited") }}</ctk-badge>
              </div>
              <Textarea
                fluid
                auto-resize
                rows="2"
                :aria-label="t('common.textFor', { key, locale })"
                :maxlength="4000"
                :model-value="current(locale, key)"
                @update:model-value="(v: string) => (drafts[cell(locale, key)] = v)"
              />
              <Message v-if="missing(locale, key).length" class="mt-1" severity="warn" size="small">
                {{ t("admin.missingPlaceholders", { list: missing(locale, key).join(" ") }) }}
              </Message>
              <p v-if="key in overrides[locale] || bundled[locale][key] !== undefined" class="mt-1 text-xs text-[color:var(--color-mist)]">
                {{ t("admin.original") }}: {{ bundled[locale][key] ?? "—" }}
              </p>
              <div class="mt-2 flex gap-2">
                <Button
                  size="small"
                  :label="t('common.save')"
                  :disabled="!isDirty(locale, key) || busyCell === cell(locale, key)"
                  @click="save(locale, key)"
                />
                <Button
                  v-if="key in overrides[locale]"
                  size="small"
                  severity="secondary"
                  outlined
                  :label="t('admin.revert')"
                  :disabled="busyCell === cell(locale, key)"
                  @click="revert(locale, key)"
                />
              </div>
            </div>
          </div>
        </article>
          </div>
        </section>
      </div>
    </AppCard>
  </AppShell>
</template>
