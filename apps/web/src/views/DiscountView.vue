<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { getToken } from "../auth/token";
import { AppCard, AppShell, PageHeader, SectionTitle } from "../design-system";
import {
  calculateDiscount,
  formatBaht,
  summaryText,
  type FoodDiscount,
  type Person,
  type RoundMode,
  type ShipSplit,
} from "../lib/discount";
import { onEnter } from "../lib/enter-submit";

/** Number fields hold null while empty; the calculation reads that as 0 (or 1 for qty). */
type ItemRow = {
  id: string;
  name: string;
  price: number | null;
  qty: number | null;
  personIds: string[];
};
type DiscountRow = {
  id: string;
  kind: FoodDiscount["kind"];
  value: number | null;
  cap: number | null;
};

function uid(): string {
  return crypto.randomUUID();
}

const { t } = useI18n();

const people = ref<Person[]>([]);
const newPerson = ref("");
const items = ref<ItemRow[]>([newItem()]);
const discounts = ref<DiscountRow[]>([newDiscount()]);
const deliveryFee = ref<number | null>(null);
const deliveryDiscount = ref<number | null>(null);
const shipSplit = ref<ShipSplit>("proportional");
const round = ref<RoundMode>("baht");
const appTotal = ref<number | null>(null);
const copied = ref(false);

const kindOptions = computed(() => [
  { label: t("discount.typeBaht"), value: "fixed" as const },
  { label: t("discount.typePercent"), value: "percent" as const },
]);
const shipOptions = computed(() => [
  { label: t("discount.byPrice"), value: "proportional" as const },
  { label: t("discount.splitEqually"), value: "equal" as const },
]);
const roundOptions = computed(() => [
  { label: t("discount.wholeBaht"), value: "baht" as const },
  { label: t("discount.twoDecimals"), value: "satang" as const },
]);

const result = computed(() =>
  calculateDiscount({
    items: items.value.map((item, index) => ({
      id: item.id,
      name: itemLabel(item, index),
      price: item.price ?? 0,
      qty: item.qty ?? 1,
      personIds: item.personIds,
    })),
    deliveryFee: deliveryFee.value ?? 0,
    deliveryDiscount: deliveryDiscount.value ?? 0,
    discounts: discounts.value.map((row) =>
      row.kind === "percent"
        ? { id: row.id, kind: "percent", percent: row.value ?? 0, cap: row.cap }
        : { id: row.id, kind: "fixed", amount: row.value ?? 0 },
    ),
    shipSplit: shipSplit.value,
    round: round.value,
    appTotal: appTotal.value,
    people: people.value,
  }),
);

/** The other two codes have their own message in the result card. */
const warnings = computed(() =>
  result.value.warnings.filter((code) => code !== "unassigned" && code !== "appMismatch"),
);
const hasBill = computed(() => result.value.foodTotal > 0 || result.value.grandTotal > 0);
const payRows = computed(() =>
  result.value.people.length ? result.value.people : result.value.items,
);

const breakdownColumns = computed(() => [
  { key: "name", label: t("discount.item") },
  { key: "price", label: t("discount.price") },
  { key: "discount", label: t("discount.discount") },
  { key: "delivery", label: t("discount.delivery") },
  { key: "pay", label: t("discount.pay") },
]);
const breakdownRows = computed(() =>
  result.value.items.map((item) => ({
    name: item.name,
    price: baht(item.line),
    discount: baht(item.discount),
    delivery: baht(item.shipping),
    pay: baht(item.pay),
  })),
);

function baht(value: number): string {
  return formatBaht(value, round.value);
}

function itemLabel(item: ItemRow, index: number): string {
  return item.name.trim() || t("discount.itemN", { n: index + 1 });
}

/** New items start shared by everyone, so only the exceptions need a tap. */
function newItem(): ItemRow {
  return {
    id: uid(),
    name: "",
    price: null,
    qty: 1,
    personIds: people.value.map((person) => person.id),
  };
}

function newDiscount(): DiscountRow {
  return { id: uid(), kind: "fixed", value: null, cap: null };
}

function removeItem(id: string) {
  items.value = items.value.filter((item) => item.id !== id);
}

function removeDiscount(id: string) {
  discounts.value = discounts.value.filter((row) => row.id !== id);
}

function addPerson() {
  const name = newPerson.value.trim() || t("discount.personN", { n: people.value.length + 1 });
  const person = { id: uid(), name };
  // Join the items everyone shares; leave the ones someone was already taken off.
  for (const item of items.value) {
    if (people.value.every((other) => item.personIds.includes(other.id))) {
      item.personIds.push(person.id);
    }
  }
  people.value.push(person);
  newPerson.value = "";
}

function removePerson(id: string) {
  people.value = people.value.filter((person) => person.id !== id);
  for (const item of items.value) {
    item.personIds = item.personIds.filter((personId) => personId !== id);
  }
}

function toggleEater(item: ItemRow, personId: string) {
  item.personIds = item.personIds.includes(personId)
    ? item.personIds.filter((id) => id !== personId)
    : [...item.personIds, personId];
}

async function copySummary() {
  await navigator.clipboard.writeText(
    summaryText(result.value, round.value, {
      title: t("discount.title"),
      total: t("discount.total"),
      perPerson: t("discount.perPerson"),
      currency: t("discount.thb"),
    }),
  );
  copied.value = true;
  window.setTimeout(() => {
    copied.value = false;
  }, 1800);
}
</script>

<template>
  <AppShell :nav="Boolean(getToken())" class="bill-page">
    <div class="mx-auto max-w-2xl">
      <PageHeader
        tone="light"
        :eyebrow="t('discount.eyebrow')"
        :title="t('discount.title')"
        :subtitle="t('discount.sub')"
      />

      <AppCard variant="light" padding="sm" class="mt-6 !p-4">
        <SectionTitle tone="light">{{ t("discount.people") }}</SectionTitle>
        <p class="mt-1 text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.peopleHint") }}</p>
        <ul v-if="people.length" class="mt-3 flex flex-wrap gap-2">
          <li
            v-for="person in people"
            :key="person.id"
            class="inline-flex min-w-0 items-center rounded-full border border-[color:var(--color-paper-chip)] pl-4 text-sm"
          >
            <span class="min-w-0 break-words">{{ person.name }}</span>
            <button
              type="button"
              class="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full"
              :aria-label="t('discount.removePerson', { name: person.name })"
              @click="removePerson(person.id)"
            >
              <i class="pi pi-times text-xs" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <div class="mt-3 flex items-center gap-3">
          <InputText
            v-model="newPerson"
            class="min-w-0 flex-1"
            :aria-label="t('discount.personPlaceholder')"
            :placeholder="t('discount.personPlaceholder')"
            @keydown.enter="onEnter($event, addPerson)"
          />
          <Button :label="t('discount.addPerson')" icon="pi pi-plus" outlined class="shrink-0" @click="addPerson" />
        </div>
      </AppCard>

      <AppCard variant="light" padding="sm" class="mt-4 !p-4">
        <SectionTitle tone="light">{{ t("discount.items") }}</SectionTitle>
        <p v-if="people.length" class="mt-1 text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.eaters") }}</p>
        <ul class="divide-y divide-[color:var(--color-paper-line)]">
          <li v-for="(item, index) in items" :key="item.id" class="py-4">
            <div class="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
              <div>
                <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`bill-name-${item.id}`">{{ t("discount.itemName") }}</label>
                <InputText :id="`bill-name-${item.id}`" v-model="item.name" class="mt-1" :placeholder="t('discount.itemN', { n: index + 1 })" />
              </div>
              <div>
                <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`bill-price-${item.id}`">{{ t("discount.unitPrice") }}</label>
                <InputNumber :id="`bill-price-${item.id}`" v-model="item.price" :min="0" :maxFractionDigits="2" placeholder="0" class="mt-1" />
              </div>
            </div>
            <div class="mt-3 flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`bill-qty-${item.id}`">{{ t("discount.qty") }}</label>
                <InputNumber :id="`bill-qty-${item.id}`" v-model="item.qty" :min="1" class="!w-36" />
              </div>
              <Button
                v-if="items.length > 1"
                icon="pi pi-trash"
                text
                :aria-label="t('discount.removeItem', { name: itemLabel(item, index) })"
                @click="removeItem(item.id)"
              />
            </div>
            <div v-if="people.length" class="mt-3 flex flex-wrap gap-2" role="group" :aria-label="itemLabel(item, index)">
              <button
                v-for="person in people"
                :key="person.id"
                type="button"
                class="min-h-11 min-w-11 cursor-pointer rounded-full border px-4 text-sm"
                :class="
                  item.personIds.includes(person.id)
                    ? 'border-[color:var(--color-paper-ink)] bg-[color:var(--color-paper-ink)] text-[color:var(--color-bg)]'
                    : 'border-dashed border-[color:var(--color-paper-muted)] text-[color:var(--color-paper-muted)]'
                "
                :aria-pressed="item.personIds.includes(person.id)"
                @click="toggleEater(item, person.id)"
              >
                {{ person.name }}
              </button>
            </div>
          </li>
        </ul>
        <Button :label="t('discount.addItem')" icon="pi pi-plus" outlined class="w-full" @click="items.push(newItem())" />
      </AppCard>

      <AppCard variant="light" padding="sm" class="mt-4 !p-4">
        <SectionTitle tone="light">{{ t("discount.discountDelivery") }}</SectionTitle>
        <p class="mt-1 text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.discountHint") }}</p>
        <div v-for="row in discounts" :key="row.id" class="mt-3">
          <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`bill-discount-${row.id}`">{{ t("discount.foodDiscount") }}</label>
          <div class="mt-1 flex items-center gap-2">
            <InputNumber :id="`bill-discount-${row.id}`" v-model="row.value" :min="0" :maxFractionDigits="2" placeholder="0" class="min-w-0 flex-1" />
            <SelectButton v-model="row.kind" :aria-label="t('discount.discountType')" :options="kindOptions" :allowEmpty="false" class="shrink-0" />
            <Button v-if="discounts.length > 1" icon="pi pi-trash" text :aria-label="t('discount.removeDiscount')" @click="removeDiscount(row.id)" />
          </div>
          <div v-if="row.kind === 'percent'" class="mt-3">
            <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`bill-cap-${row.id}`">{{ t("discount.cap") }}</label>
            <InputNumber :id="`bill-cap-${row.id}`" v-model="row.cap" :min="0" :maxFractionDigits="2" :placeholder="t('discount.capPlaceholder')" class="mt-1" />
          </div>
        </div>
        <Button :label="t('discount.addDiscount')" icon="pi pi-plus" text class="mt-1 !px-0" @click="discounts.push(newDiscount())" />
        <div class="mt-2 grid grid-cols-2 gap-3">
          <div>
            <label class="text-sm text-[color:var(--color-paper-muted)]" for="bill-delivery-fee">{{ t("discount.deliveryFee") }}</label>
            <InputNumber id="bill-delivery-fee" v-model="deliveryFee" :min="0" :maxFractionDigits="2" placeholder="0" class="mt-1" />
          </div>
          <div>
            <label class="text-sm text-[color:var(--color-paper-muted)]" for="bill-delivery-discount">{{ t("discount.deliveryDiscount") }}</label>
            <InputNumber id="bill-delivery-discount" v-model="deliveryDiscount" :min="0" :maxFractionDigits="2" placeholder="0" class="mt-1" />
          </div>
        </div>
        <details class="mt-4 border-t border-[color:var(--color-paper-line)] pt-1">
          <summary class="min-h-11 cursor-pointer py-3 text-sm font-semibold">{{ t("discount.options") }}</summary>
          <p class="text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.splitNet") }}</p>
          <SelectButton v-model="shipSplit" :aria-label="t('discount.splitNet')" :options="shipOptions" :allowEmpty="false" class="mt-1" />
          <p class="mt-3 text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.rounding") }}</p>
          <SelectButton v-model="round" :aria-label="t('discount.rounding')" :options="roundOptions" :allowEmpty="false" class="mt-1" />
          <label class="mt-3 block text-sm text-[color:var(--color-paper-muted)]" for="bill-app-total">{{ t("discount.appTotal") }}</label>
          <InputNumber id="bill-app-total" v-model="appTotal" :min="0" :maxFractionDigits="2" class="mt-1" />
        </details>
      </AppCard>

      <Message v-for="code in warnings" :key="code" class="mt-4" severity="warn">
        {{ t(`discount.warnings.${code}`) }}
      </Message>

      <AppCard v-if="hasBill" variant="light" padding="sm" class="mt-4 !p-4">
        <SectionTitle tone="light">{{ people.length ? t("discount.perPerson") : t("discount.perItem") }}</SectionTitle>
        <ul class="mt-2 divide-y divide-[color:var(--color-paper-line)]">
          <li v-for="row in payRows" :key="row.id" class="flex items-baseline justify-between gap-3 py-2">
            <span class="min-w-0 break-words">{{ row.name }}</span>
            <span class="shrink-0 text-lg font-semibold tabular-nums">{{ baht(row.pay) }} {{ t("discount.thb") }}</span>
          </li>
        </ul>
        <Message v-if="people.length && result.unassigned > 0" class="mt-2" severity="warn">
          {{ t("discount.unassigned", { amount: baht(result.unassigned) }) }}
        </Message>
        <Message v-if="result.matchesApp !== null" class="mt-2" :severity="result.matchesApp ? 'success' : 'warn'">
          {{ result.matchesApp ? t("discount.matchesApp") : t("discount.mismatchApp", { amount: baht(result.appTotal ?? 0) }) }}
        </Message>
        <details class="mt-2">
          <summary class="min-h-11 cursor-pointer py-3 text-sm font-semibold">{{ t("discount.breakdown") }}</summary>
          <ctk-table class="block" :columns.prop="breakdownColumns" :rows.prop="breakdownRows" />
          <p class="mt-3 text-sm text-[color:var(--color-paper-muted)]">
            {{
              t("discount.summaryLine", {
                food: baht(result.foodTotal),
                discount: baht(result.foodDiscount),
                delivery: baht(result.netDelivery),
              })
            }}
          </p>
        </details>
      </AppCard>

      <div class="bill-bar">
        <p class="min-w-0">
          <span class="block text-xs">{{ t("discount.total") }}</span>
          <span class="text-2xl font-semibold tabular-nums">{{ baht(result.grandTotal) }}</span>
          <span class="ml-1 text-sm">{{ t("discount.thb") }}</span>
        </p>
        <Button
          icon="pi pi-copy"
          :label="copied ? t('discount.copied') : t('discount.copySummary')"
          :disabled="!hasBill"
          @click="copySummary"
        />
      </div>
    </div>
  </AppShell>
</template>

<style scoped>
/* Stays at the bottom of the screen while the form scrolls, so the total is always in view. */
.bill-bar {
  position: sticky;
  bottom: max(0.5rem, env(safe-area-inset-bottom, 0px));
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 1.5rem;
  padding: 0.5rem 1rem;
  border-radius: 6px;
  background: var(--color-panel-ink);
  color: var(--color-bg-soft);
}
</style>

<style>
/* Keep a focused field clear of the total bar. */
html:has(.bill-page) {
  scroll-padding-bottom: calc(6rem + env(safe-area-inset-bottom, 0px));
}
</style>
