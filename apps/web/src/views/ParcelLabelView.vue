<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, type ParcelAddressSuggestion, type ParcelContact } from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, EmptyState, PageHeader } from "../design-system";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { buildParcelDocx, docxFileName, type ParcelLabelText, type ParcelParty } from "../lib/parcel-docx";
import { errorMessage } from "../lib/optimistic";

type Role = "sender" | "recipient";
type PartyForm = ParcelParty & { contactId: number | null; isDefaultSender: boolean };

const DRAFT_KEY = "parcel_label_draft_v1";

const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap } = useAuth();
const { showError, showSuccess } = useAppToast();

function emptyParty(): PartyForm {
  return {
    contactId: null,
    isDefaultSender: false,
    name: "",
    address: "",
    subdistrict: "",
    district: "",
    province: "",
    postalCode: "",
    phone: "",
  };
}

const forms = reactive<Record<Role, PartyForm>>({
  sender: emptyParty(),
  recipient: emptyParty(),
});

const contacts = ref<ParcelContact[]>([]);
const totalContacts = ref(0);
const contactQuery = ref("");
const contactsLoading = ref(false);
const savingRole = ref<Role | null>(null);
const busyId = ref<number | null>(null);
const deleteTarget = ref<ParcelContact | null>(null);

const suggestions = reactive<Record<Role, ParcelAddressSuggestion[]>>({ sender: [], recipient: [] });
let suggestTimer: ReturnType<typeof setTimeout> | undefined;
let contactTimer: ReturnType<typeof setTimeout> | undefined;
let suggestSeq = 0;

const areaFields = ["subdistrict", "district", "province", "postalCode"] as const;
const textFields = ["name", "address", ...areaFields, "phone"] as const;

const labelText = computed<ParcelLabelText>(() => ({
  title: t("parcels.docTitle"),
  sender: t("parcels.sender"),
  recipient: t("parcels.recipient"),
  name: t("parcels.name"),
  address: t("parcels.address"),
  subdistrict: t("parcels.subdistrict"),
  district: t("parcels.district"),
  province: t("parcels.province"),
  postalCode: t("parcels.postalCode"),
  phone: t("parcels.phone"),
}));

function partyOf(role: Role): ParcelParty {
  const { name, address, subdistrict, district, province, postalCode, phone } = forms[role];
  return { name, address, subdistrict, district, province, postalCode, phone };
}

function applyContact(role: Role, c: ParcelContact) {
  Object.assign(forms[role], {
    contactId: c.id,
    isDefaultSender: role === "sender" ? c.isDefaultSender : false,
    name: c.name,
    address: c.address,
    subdistrict: c.subdistrict,
    district: c.district,
    province: c.province,
    postalCode: c.postalCode,
    phone: c.phone,
  });
  suggestions[role] = [];
}

function clearForm() {
  forms.sender = emptyParty();
  forms.recipient = emptyParty();
  suggestions.sender = [];
  suggestions.recipient = [];
}

function swapParties() {
  const a = { ...forms.sender, isDefaultSender: false };
  const b = { ...forms.recipient, isDefaultSender: false };
  forms.sender = b;
  forms.recipient = a;
}

// ---- address suggestions (server computes them from this account's saved contacts) ----
function onAreaInput(role: Role, field: (typeof areaFields)[number]) {
  clearTimeout(suggestTimer);
  const q = forms[role][field].trim();
  if (!q) {
    suggestions[role] = [];
    return;
  }
  const seq = ++suggestSeq;
  suggestTimer = setTimeout(async () => {
    try {
      const { suggestions: list } = await api.suggestParcelAddresses(q);
      if (seq === suggestSeq) suggestions[role] = list;
    } catch {
      if (seq === suggestSeq) suggestions[role] = [];
    }
  }, 250);
}

function applySuggestion(role: Role, s: ParcelAddressSuggestion) {
  forms[role].subdistrict = s.subdistrict;
  forms[role].district = s.district;
  forms[role].province = s.province;
  forms[role].postalCode = s.postalCode;
  suggestions[role] = [];
}

function suggestionLabel(s: ParcelAddressSuggestion): string {
  return [s.subdistrict, s.district, s.province, s.postalCode].filter(Boolean).join(" · ");
}

// ---- saved contacts ----
async function loadContacts() {
  contactsLoading.value = true;
  try {
    const data = await api.listParcelContacts(contactQuery.value);
    contacts.value = data.items;
    if (!contactQuery.value.trim()) totalContacts.value = data.totalCount;
  } catch (e) {
    showError(errorMessage(e, t("parcels.loadFailed")));
  } finally {
    contactsLoading.value = false;
  }
}

async function saveContact(role: Role) {
  const form = forms[role];
  if (!form.name.trim()) {
    showError(t("parcels.nameRequired"));
    return;
  }
  savingRole.value = role;
  try {
    const body = {
      ...partyOf(role),
      ...(role === "sender" ? { isDefaultSender: form.isDefaultSender } : {}),
    };
    const { item } = form.contactId
      ? await api.updateParcelContact(form.contactId, body)
      : await api.createParcelContact(body);
    form.contactId = item.id;
    showSuccess(t("parcels.saved", { name: item.name }));
    await loadContacts();
  } catch (e) {
    showError(errorMessage(e, t("parcels.saveFailed")));
  } finally {
    savingRole.value = null;
  }
}

async function toggleDefault(c: ParcelContact) {
  busyId.value = c.id;
  try {
    await api.updateParcelContact(c.id, { isDefaultSender: !c.isDefaultSender });
    await loadContacts();
  } catch (e) {
    showError(errorMessage(e, t("parcels.saveFailed")));
  } finally {
    busyId.value = null;
  }
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target) return;
  busyId.value = target.id;
  deleteTarget.value = null;
  try {
    await api.deleteParcelContact(target.id);
    for (const role of ["sender", "recipient"] as const) {
      if (forms[role].contactId === target.id) forms[role].contactId = null;
    }
    await loadContacts();
  } catch (e) {
    showError(errorMessage(e, t("parcels.deleteFailed")));
  } finally {
    busyId.value = null;
  }
}

watch(contactQuery, () => {
  clearTimeout(contactTimer);
  contactTimer = setTimeout(() => void loadContacts(), 250);
});

// ---- draft persistence (unsaved form state survives a reload) ----
watch(
  forms,
  () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(forms));
    } catch {
      /* storage unavailable */
    }
  },
  { deep: true },
);

function restoreDraft(): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as Record<Role, Partial<PartyForm>> | null;
    if (!raw) return false;
    let any = false;
    for (const role of ["sender", "recipient"] as const) {
      for (const f of textFields) {
        const v = raw[role]?.[f];
        if (typeof v === "string" && v) {
          forms[role][f] = v;
          any = true;
        }
      }
      if (typeof raw[role]?.contactId === "number") forms[role].contactId = raw[role]!.contactId!;
      if (role === "sender" && raw.sender?.isDefaultSender) forms.sender.isDefaultSender = true;
    }
    return any;
  } catch {
    return false;
  }
}

// ---- export / print ----
function exportWord() {
  try {
    const bytes = buildParcelDocx(partyOf("sender"), partyOf("recipient"), labelText.value);
    const blob = new Blob([bytes as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = docxFileName(forms.recipient.name);
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  } catch (e) {
    showError(errorMessage(e, t("parcels.exportFailed")));
  }
}

function printLabel() {
  window.print();
}

const previewRows = computed(() => (role: Role) => {
  const p = forms[role];
  return [
    { label: t("parcels.name"), value: p.name },
    { label: t("parcels.address"), value: p.address },
    { label: t("parcels.subdistrict"), value: p.subdistrict, label2: t("parcels.district"), value2: p.district },
    { label: t("parcels.province"), value: p.province, label2: t("parcels.postalCode"), value2: p.postalCode },
    { label: t("parcels.phone"), value: p.phone },
  ];
});

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  const restored = restoreDraft();
  await loadContacts();
  if (!restored && !forms.sender.name) {
    const def = contacts.value.find((c) => c.isDefaultSender);
    if (def) applyContact("sender", def);
  }
});

onUnmounted(() => {
  clearTimeout(suggestTimer);
  clearTimeout(contactTimer);
});
</script>

<template>
  <AppShell>
    <div class="parcel-screen">
      <PageHeader
        full-width
        class="w-full max-w-none sm:flex sm:items-end sm:justify-between"
        :eyebrow="t('parcels.eyebrow')"
        :title="t('parcels.title')"
        :subtitle="t('parcels.sub')"
      >
        <template #actions>
          <div class="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button type="button" :label="t('parcels.swap')" icon="pi pi-arrow-right-arrow-left" severity="secondary" outlined @click="swapParties" />
            <Button type="button" :label="t('parcels.clear')" icon="pi pi-eraser" severity="secondary" outlined @click="clearForm" />
          </div>
        </template>
      </PageHeader>

      <div class="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section
          v-for="role in (['sender', 'recipient'] as const)"
          :key="role"
          class="rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-4"
        >
          <h2 class="text-lg font-semibold text-[color:var(--color-foam)]">{{ t(`parcels.${role}`) }}</h2>
          <div class="mt-3 grid grid-cols-2 gap-3">
            <div class="col-span-2">
              <label class="parcel-label" :for="`${role}-name`">{{ t("parcels.name") }}</label>
              <InputText :id="`${role}-name`" v-model="forms[role].name" class="mt-1 w-full" maxlength="200" />
            </div>
            <div class="col-span-2">
              <label class="parcel-label" :for="`${role}-address`">{{ t("parcels.address") }}</label>
              <InputText
                :id="`${role}-address`"
                v-model="forms[role].address"
                class="mt-1 w-full"
                maxlength="400"
                :placeholder="t('parcels.addressPlaceholder')"
              />
            </div>
            <div v-for="field in areaFields" :key="field">
              <label class="parcel-label" :for="`${role}-${field}`">{{ t(`parcels.${field}`) }}</label>
              <InputText
                :id="`${role}-${field}`"
                v-model="forms[role][field]"
                class="mt-1 w-full"
                :maxlength="field === 'postalCode' ? 5 : 120"
                :inputmode="field === 'postalCode' ? 'numeric' : undefined"
                autocomplete="off"
                @input="onAreaInput(role, field)"
              />
            </div>
            <div v-if="suggestions[role].length" class="col-span-2">
              <p class="parcel-label">{{ t("parcels.areaSuggestions") }}</p>
              <div class="mt-1 flex flex-wrap gap-2">
                <button
                  v-for="s in suggestions[role]"
                  :key="suggestionLabel(s)"
                  type="button"
                  class="rounded-full border border-[color:var(--color-line)] px-3 py-1 text-sm text-[color:var(--color-foam)] hover:bg-[color:var(--color-panel)]"
                  @click="applySuggestion(role, s)"
                >
                  {{ suggestionLabel(s) }}
                </button>
              </div>
            </div>
            <div class="col-span-2">
              <label class="parcel-label" :for="`${role}-phone`">{{ t("parcels.phone") }}</label>
              <InputText :id="`${role}-phone`" v-model="forms[role].phone" class="mt-1 w-full" maxlength="32" inputmode="tel" />
            </div>
          </div>
          <div class="mt-3 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="small"
              icon="pi pi-bookmark"
              :label="t('parcels.saveContact')"
              :loading="savingRole === role"
              @click="saveContact(role)"
            />
            <label v-if="role === 'sender'" class="flex items-center gap-2 text-sm text-[color:var(--color-mist)]">
              <Checkbox v-model="forms.sender.isDefaultSender" binary input-id="sender-default" />
              {{ t("parcels.defaultSender") }}
            </label>
          </div>
        </section>
      </div>

      <section class="mt-6 rounded-2xl border border-[color:var(--color-line)] bg-[color:var(--color-panel)]/80 p-4">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 class="text-lg font-semibold text-[color:var(--color-foam)]">
            {{ t("parcels.contacts") }} ({{ totalContacts }})
          </h2>
          <InputText v-model="contactQuery" class="w-full sm:max-w-xs" :placeholder="t('parcels.searchSaved')" />
        </div>
        <LoadingBlock v-if="contactsLoading && !contacts.length" class="mt-4" :label="t('common.loading')" />
        <EmptyState v-else-if="!contacts.length" class="mt-4" :title="t('parcels.noSaved')" />
        <ul v-else class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <li
            v-for="c in contacts"
            :key="c.id"
            class="rounded-xl border border-[color:var(--color-line)] p-3"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <p class="truncate font-medium text-[color:var(--color-foam)]">{{ c.name }}</p>
                <p class="mt-1 line-clamp-2 text-xs text-[color:var(--color-mist)]">
                  {{ [c.address, c.subdistrict, c.district, c.province, c.postalCode].filter(Boolean).join(" ") }}
                </p>
                <p v-if="c.phone" class="text-xs text-[color:var(--color-mist)]">{{ c.phone }}</p>
              </div>
              <ctk-badge v-if="c.isDefaultSender" variant="accent">{{ t("parcels.defaultSenderOn") }}</ctk-badge>
            </div>
            <div class="mt-3 flex flex-wrap gap-2">
              <Button type="button" size="small" :label="t('parcels.useAsSender')" severity="secondary" outlined @click="applyContact('sender', c)" />
              <Button type="button" size="small" :label="t('parcels.useAsRecipient')" severity="secondary" outlined @click="applyContact('recipient', c)" />
              <Button
                type="button"
                size="small"
                :icon="c.isDefaultSender ? 'pi pi-star-fill' : 'pi pi-star'"
                severity="secondary"
                text
                :aria-label="t('parcels.setDefault')"
                :disabled="busyId === c.id"
                @click="toggleDefault(c)"
              />
              <Button
                type="button"
                size="small"
                icon="pi pi-trash"
                severity="danger"
                outlined
                :aria-label="t('common.delete')"
                :disabled="busyId === c.id"
                @click="deleteTarget = c"
              />
            </div>
          </li>
        </ul>
      </section>

      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button type="button" :label="t('parcels.exportWord')" icon="pi pi-file-word" @click="exportWord" />
        <Button type="button" :label="t('parcels.print')" icon="pi pi-print" severity="secondary" @click="printLabel" />
      </div>

      <h2 class="mt-8 text-center text-lg font-semibold text-[color:var(--color-foam)] print:hidden">
        {{ t("parcels.preview") }}
      </h2>
      <div id="parcel-preview" class="parcel-preview mx-auto mt-3 max-w-3xl">
        <table v-for="role in (['sender', 'recipient'] as const)" :key="role" :class="role">
          <tbody>
            <tr>
              <td class="lbl">{{ t(`parcels.${role}`) }}</td>
              <td>
                <div v-for="(row, i) in previewRows(role)" :key="i" class="line">
                  <b>{{ row.label }}:</b> {{ row.value }}
                  <template v-if="row.label2">&nbsp;&nbsp;&nbsp;<b>{{ row.label2 }}:</b> {{ row.value2 }}</template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-center text-xs text-[color:var(--color-mist)] print:hidden">{{ t("parcels.previewHint") }}</p>
    </div>

    <Dialog
      :visible="Boolean(deleteTarget)"
      modal
      :header="t('parcels.deleteTitle')"
      class="w-[min(100vw-1.5rem,24rem)]"
      :dismissable-mask="true"
      @update:visible="(value: boolean) => { if (!value) deleteTarget = null }"
    >
      <p class="text-sm text-[color:var(--color-mist)]">
        {{ t("parcels.deleteBody", { name: deleteTarget?.name ?? "" }) }}
      </p>
      <template #footer>
        <Button type="button" :label="t('common.cancel')" severity="secondary" text @click="deleteTarget = null" />
        <Button type="button" :label="t('common.delete')" severity="danger" icon="pi pi-trash" @click="confirmDelete" />
      </template>
    </Dialog>
  </AppShell>
</template>

<style>
.parcel-label {
  display: block;
  font-size: 0.75rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--color-mist);
}
.parcel-preview {
  background: #fff;
  color: #111;
  border: 1px solid #000;
  padding: 12px;
  font-family: "TH Sarabun New", "Sarabun", "Noto Sans Thai", sans-serif;
}
.parcel-preview table {
  width: 100%;
  border-collapse: collapse;
}
.parcel-preview table + table {
  margin-top: 14px;
}
.parcel-preview td {
  border: 1px solid #000;
  padding: 8px 10px;
  vertical-align: top;
}
.parcel-preview td.lbl {
  width: 90px;
  text-align: center;
  font-weight: bold;
  background: #f2f2f2;
  vertical-align: middle;
}
.parcel-preview .line {
  margin: 2px 0;
  font-size: 18px;
  min-height: 1.2em;
}
.parcel-preview table.recipient .line {
  font-size: 24px;
}
@media print {
  @page {
    size: A4;
    margin: 1cm;
  }
  body * {
    visibility: hidden;
  }
  #parcel-preview,
  #parcel-preview * {
    visibility: visible;
  }
  #parcel-preview {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    max-width: none;
    border: none;
    padding: 0;
  }
}
</style>
