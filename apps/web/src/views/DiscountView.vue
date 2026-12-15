<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { RouterLink } from "vue-router";
import { getToken } from "../auth/token";
import { AppCard, AppShell, PageHeader, SectionTitle } from "../design-system";
import {
  calculateDiscount,
  formatBaht,
  summaryText,
  type FoodDiscount,
  type MenuLine,
  type Person,
  type RoundMode,
  type ShipSplit,
} from "../lib/discount";

function uid(): string {
  return crypto.randomUUID();
}

const { t } = useI18n();

const items = ref<MenuLine[]>([
  { id: uid(), name: "Cocoa", price: 52, qty: 1, personIds: [] },
  { id: uid(), name: "Black Honey", price: 60, qty: 1, personIds: [] },
]);
const discounts = ref<FoodDiscount[]>([
  { id: uid(), kind: "percent", percent: 30, cap: 100 },
]);
const people = ref<Person[]>([]);
const deliveryFee = ref(9);
const deliveryDiscount = ref(5);
const shipSplit = ref<ShipSplit>("proportional");
const round = ref<RoundMode>("baht");
const appTotalText = ref("82");
const copied = ref(false);

const shipOptions = computed(() => [
  { label: t("discount.byPrice"), value: "proportional" as const },
  { label: t("discount.splitEqually"), value: "equal" as const },
]);
const roundOptions = computed(() => [
  { label: t("discount.wholeBaht"), value: "baht" as const },
  { label: t("discount.twoDecimals"), value: "satang" as const },
]);

const billColumns = computed(() => [
  { key: "name", label: t("discount.item"), sortable: true },
  { key: "price", label: t("discount.price") },
  { key: "discount", label: t("discount.discount") },
  { key: "delivery", label: t("discount.delivery") },
  { key: "pay", label: t("discount.pay") },
]);

const result = computed(() => {
  const appTotal = appTotalText.value.trim() === "" ? null : Number(appTotalText.value);
  return calculateDiscount({
    items: items.value,
    deliveryFee: Number(deliveryFee.value) || 0,
    deliveryDiscount: Number(deliveryDiscount.value) || 0,
    discounts: discounts.value,
    shipSplit: shipSplit.value,
    round: round.value,
    appTotal: appTotal !== null && Number.isFinite(appTotal) ? appTotal : null,
    people: people.value,
  });
});

function baht(value: number): string {
  return formatBaht(value, round.value);
}

const billRows = computed(() =>
  result.value.items.map((item) => ({
    name: item.name,
    price: baht(item.line),
    discount: baht(item.discount),
    delivery: baht(item.shipping),
    pay: baht(item.pay),
  })),
);

const peopleColumns = computed(() => [
  { key: "name", label: t("common.name") },
  { key: "pay", label: t("discount.pay") },
]);

const peopleRows = computed(() =>
  result.value.people.map((person) => ({
    name: person.name,
    pay: `${baht(person.pay)} ${t("discount.thb")}`,
  })),
);

function addItem() {
  items.value.push({ id: uid(), name: "", price: 0, qty: 1, personIds: [] });
}

function removeItem(id: string) {
  if (items.value.length === 1) return;
  items.value = items.value.filter((item) => item.id !== id);
}

function addPercentDiscount() {
  discounts.value.push({ id: uid(), kind: "percent", percent: 0, cap: null });
}

function addFixedDiscount() {
  discounts.value.push({ id: uid(), kind: "fixed", amount: 0 });
}

function removeDiscount(id: string) {
  discounts.value = discounts.value.filter((discount) => discount.id !== id);
}

function addPerson() {
  people.value.push({ id: uid(), name: "" });
}

function removePerson(id: string) {
  people.value = people.value.filter((person) => person.id !== id);
  for (const item of items.value) {
    item.personIds = item.personIds.filter((personId) => personId !== id);
  }
}

function toggleEater(item: MenuLine, personId: string) {
  if (item.personIds.includes(personId)) {
    item.personIds = item.personIds.filter((id) => id !== personId);
    return;
  }
  item.personIds = [...item.personIds, personId];
}

async function copySummary() {
  const text = summaryText(
    {
      items: items.value,
      deliveryFee: Number(deliveryFee.value) || 0,
      deliveryDiscount: Number(deliveryDiscount.value) || 0,
      discounts: discounts.value,
      shipSplit: shipSplit.value,
      round: round.value,
      appTotal: appTotalText.value.trim() === "" ? null : Number(appTotalText.value),
      people: people.value,
    },
    result.value,
  );
  await navigator.clipboard.writeText(text);
  copied.value = true;
  window.setTimeout(() => {
    copied.value = false;
  }, 1800);
}
</script>

<template>
  <AppShell :nav="Boolean(getToken())">
    <PageHeader
      class="w-full max-w-none"
      tone="light"
      :eyebrow="t('discount.eyebrow')"
      :title="t('discount.title')"
      :subtitle="t('discount.sub')"
    >
      <template #actions>
        <RouterLink
          v-if="getToken()"
          :to="{ name: 'home' }"
          class="shrink-0 rounded-full border border-[color:var(--color-paper-chip)] bg-[color:var(--color-paper-panel)] px-3 py-2 text-sm"
        >
          {{ t("discount.backToApp") }}
        </RouterLink>
      </template>
    </PageHeader>

    <AppCard variant="light" padding="sm" class="mt-6 !p-4">
      <div class="flex items-center justify-between gap-3">
        <SectionTitle tone="light">{{ t("discount.items") }}</SectionTitle>
        <Button type="button" :label="t('discount.addItem')" icon="pi pi-plus" size="small" @click="addItem" />
      </div>
      <ul class="mt-3 space-y-3">
        <li
          v-for="item in items"
          :key="item.id"
          class="rounded-xl border border-[color:var(--color-paper-edge)] bg-[color:var(--color-paper-wash)] p-3"
        >
          <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`discount-item-name-${item.id}`">{{ t("discount.itemName") }}</label>
          <InputText :id="`discount-item-name-${item.id}`" v-model="item.name" class="mt-1 text-base" fluid />
          <div class="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`discount-item-price-${item.id}`">{{ t("discount.paidPrice") }}</label>
              <InputNumber
                :id="`discount-item-price-${item.id}`"
                v-model="item.price"
                :min="0"
                :minFractionDigits="0"
                :maxFractionDigits="2"
                class="mt-1"
                inputClass="text-base"
                fluid
              />
            </div>
            <div>
              <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`discount-item-qty-${item.id}`">{{ t("discount.qty") }}</label>
              <InputNumber
                :id="`discount-item-qty-${item.id}`"
                v-model="item.qty"
                :min="1"
                :maxFractionDigits="0"
                class="mt-1"
                inputClass="text-base"
                fluid
              />
            </div>
          </div>
          <div v-if="people.length" class="mt-3 flex flex-wrap gap-2">
            <button
              v-for="person in people"
              :key="person.id"
              type="button"
              class="min-h-11 rounded-full border px-3 text-sm"
              :class="
                item.personIds.includes(person.id)
                  ? 'border-[color:var(--color-paper-ink)] bg-[color:var(--color-paper-ink)] text-[color:var(--color-bg)]'
                  : 'border-[color:var(--color-paper-chip)] bg-[color:var(--color-paper-panel)]'
              "
              @click="toggleEater(item, person.id)"
            >
              {{ person.name || t("discount.unnamed") }}
            </button>
          </div>
          <Button
            v-if="items.length > 1"
            type="button"
            :label="t('discount.removeItem')"
            icon="pi pi-trash"
            severity="danger"
            text
            class="mt-2"
            @click="removeItem(item.id)"
          />
        </li>
      </ul>
    </AppCard>

    <AppCard variant="light" padding="sm" class="mt-4 !p-4">
      <SectionTitle tone="light">{{ t("discount.delivery") }}</SectionTitle>
      <div class="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label class="text-sm text-[color:var(--color-paper-muted)]" for="discount-delivery-fee">{{ t("discount.deliveryFee") }}</label>
          <InputNumber id="discount-delivery-fee" v-model="deliveryFee" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="text-base" fluid />
        </div>
        <div>
          <label class="text-sm text-[color:var(--color-paper-muted)]" for="discount-delivery-discount">{{ t("discount.deliveryDiscount") }}</label>
          <InputNumber id="discount-delivery-discount" v-model="deliveryDiscount" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="text-base" fluid />
        </div>
      </div>
      <p class="mt-3 text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.splitNet") }}</p>
      <SelectButton v-model="shipSplit" :aria-label="t('discount.splitNet')" :options="shipOptions" optionLabel="label" optionValue="value" class="mt-2" :allowEmpty="false" />
    </AppCard>

    <AppCard variant="light" padding="sm" class="mt-4 !p-4">
      <SectionTitle tone="light">{{ t("discount.foodDiscounts") }}</SectionTitle>
      <div class="mt-3 flex flex-wrap gap-2">
        <Button type="button" :label="t('discount.addPercent')" icon="pi pi-percentage" size="small" outlined @click="addPercentDiscount" />
        <Button type="button" :label="t('discount.addAmount')" icon="pi pi-plus" size="small" outlined @click="addFixedDiscount" />
      </div>
      <ul class="mt-3 space-y-3">
        <li
          v-for="discount in discounts"
          :key="discount.id"
          class="rounded-xl border border-[color:var(--color-paper-edge)] bg-[color:var(--color-paper-wash)] p-3"
        >
          <template v-if="discount.kind === 'percent'">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`discount-percent-${discount.id}`">{{ t("discount.percent") }}</label>
                <InputNumber :id="`discount-percent-${discount.id}`" v-model="discount.percent" :min="0" :maxFractionDigits="2" suffix="%" class="mt-1" inputClass="text-base" fluid />
              </div>
              <div>
                <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`discount-cap-${discount.id}`">{{ t("discount.cap") }}</label>
                <InputNumber :id="`discount-cap-${discount.id}`" v-model="discount.cap" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="text-base" fluid />
              </div>
            </div>
          </template>
          <template v-else>
            <label class="text-sm text-[color:var(--color-paper-muted)]" :for="`discount-amount-${discount.id}`">{{ t("discount.fixedDiscount") }}</label>
            <InputNumber :id="`discount-amount-${discount.id}`" v-model="discount.amount" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="text-base" fluid />
          </template>
          <Button type="button" :label="t('discount.removeDiscount')" severity="danger" text class="mt-2" @click="removeDiscount(discount.id)" />
        </li>
      </ul>
    </AppCard>

    <AppCard variant="light" padding="sm" class="mt-4 !p-4">
      <div class="flex items-center justify-between gap-3">
        <SectionTitle tone="light">{{ t("discount.people") }}</SectionTitle>
        <Button type="button" :label="t('discount.addPerson')" icon="pi pi-user-plus" size="small" @click="addPerson" />
      </div>
      <p class="mt-1 text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.peopleHint") }}</p>
      <ul class="mt-3 space-y-2">
        <li v-for="(person, personIndex) in people" :key="person.id" class="flex items-center gap-2">
          <InputText v-model="person.name" :aria-label="t('common.personName', { n: personIndex + 1 })" :placeholder="t('common.name')" class="text-base" fluid />
          <Button type="button" icon="pi pi-times" severity="danger" outlined :aria-label="t('discount.removePerson')" @click="removePerson(person.id)" />
        </li>
      </ul>
    </AppCard>

    <AppCard variant="light" padding="sm" class="mt-4 !p-4">
      <SectionTitle tone="light">{{ t("discount.rounding") }}</SectionTitle>
      <SelectButton v-model="round" :aria-label="t('discount.rounding')" :options="roundOptions" optionLabel="label" optionValue="value" class="mt-3" :allowEmpty="false" />
      <label for="discount-app-total" class="mt-4 block text-sm text-[color:var(--color-paper-muted)]">{{ t("discount.appTotal") }}</label>
      <InputText id="discount-app-total" v-model="appTotalText" inputmode="decimal" class="mt-1 text-base" fluid :placeholder="t('discount.leaveBlank')" />
    </AppCard>

    <AppCard variant="ink" padding="sm" class="mt-4 !p-4">
      <div class="flex items-end justify-between gap-3">
        <div>
          <p class="text-sm text-[color:color-mix(in_oklab,var(--color-bg-soft)_78%,var(--color-panel-ink))]">{{ t("discount.amountToPay") }}</p>
          <p class="text-4xl font-semibold tracking-tight">{{ baht(result.grandTotal) }}</p>
        </div>
        <p class="text-right text-sm text-[color:color-mix(in_oklab,var(--color-bg-soft)_78%,var(--color-panel-ink))]">{{ t("discount.thb") }}</p>
      </div>
      <p v-if="result.matchesApp === true" class="mt-2 text-sm text-[color:color-mix(in_oklab,var(--color-bill)_45%,var(--color-bg-soft))]">{{ t("discount.matchesApp") }}</p>
      <p v-else-if="result.matchesApp === false" class="mt-2 text-sm text-[color:color-mix(in_oklab,var(--color-supplies)_45%,var(--color-bg-soft))]">
        {{ t("discount.mismatchApp", { amount: baht(result.appTotal ?? 0) }) }}
      </p>
    </AppCard>

    <Message v-for="warning in result.warnings" :key="warning" class="mt-3" severity="warn">
      {{ warning }}
    </Message>

    <AppCard variant="light" padding="none" class="mt-4 overflow-hidden">
      <SectionTitle tone="light" class="px-4 pt-4">{{ t("discount.perItem") }}</SectionTitle>
      <ctk-table class="mt-2 block" :columns.prop="billColumns" :rows.prop="billRows" />
      <p class="border-t border-[color:var(--color-paper-edge)] px-4 py-3 text-sm text-[color:var(--color-paper-muted)]">
        {{
          t("discount.summaryLine", {
            food: baht(result.foodTotal),
            discount: baht(result.foodDiscount),
            delivery: baht(result.netDelivery),
          })
        }}
      </p>
    </AppCard>

    <AppCard v-if="result.people.length" variant="light" padding="sm" class="mt-4 !p-4">
      <SectionTitle tone="light">{{ t("discount.perPerson") }}</SectionTitle>
      <ctk-table class="mt-3 block" :columns.prop="peopleColumns" :rows.prop="peopleRows" />
      <p v-if="result.unassigned > 0" class="mt-3 text-sm text-[color:var(--color-paper-muted)]">
        {{ t("discount.unassigned", { amount: baht(result.unassigned) }) }}
      </p>
    </AppCard>

    <Button
      type="button"
      class="mt-4 w-full"
      size="large"
      icon="pi pi-copy"
      :label="copied ? t('discount.copied') : t('discount.copySummary')"
      @click="copySummary"
    />
  </AppShell>
</template>
