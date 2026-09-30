<script setup lang="ts">
import { computed, ref } from "vue";
import { RouterLink } from "vue-router";
import { getToken } from "../auth/token";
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

const shipOptions = [
  { label: "ตามราคา", value: "proportional" as const },
  { label: "หารเท่ากัน", value: "equal" as const },
];
const roundOptions = [
  { label: "บาทเต็ม", value: "baht" as const },
  { label: "ทศนิยม 2 ตำแหน่ง", value: "satang" as const },
];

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
  <div class="mx-auto min-h-screen max-w-lg px-4 py-5 pb-16 text-[#1c1917] sm:max-w-2xl sm:px-6">
    <header class="flex items-start justify-between gap-3">
      <div>
        <p class="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a8174]">บิลสั่งอาหาร</p>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">หารส่วนลด</h1>
        <p class="mt-2 text-sm leading-relaxed text-[#6b6560]">
          กรอกยอดจากใบสรุป แล้วดูว่าแต่ละเมนูหรือแต่ละคนต้องจ่ายเท่าไหร่
        </p>
      </div>
      <RouterLink
        v-if="getToken()"
        :to="{ name: 'home' }"
        class="shrink-0 rounded-full border border-[#ddd6cb] bg-white px-3 py-2 text-sm"
      >
        กลับแอป
      </RouterLink>
    </header>

    <section class="mt-6 rounded-2xl border border-[#e6e1d8] bg-white p-4 shadow-sm">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">เมนู</h2>
        <Button type="button" label="เพิ่มเมนู" icon="pi pi-plus" size="small" @click="addItem" />
      </div>
      <ul class="mt-3 space-y-3">
        <li
          v-for="item in items"
          :key="item.id"
          class="rounded-xl border border-[#efebe4] bg-[#faf8f5] p-3"
        >
          <label class="text-sm text-[#6b6560]">ชื่อเมนู</label>
          <InputText v-model="item.name" class="mt-1 min-h-12 text-base" fluid />
          <div class="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label class="text-sm text-[#6b6560]">ราคาที่จ่าย (บาท)</label>
              <InputNumber
                v-model="item.price"
                :min="0"
                :minFractionDigits="0"
                :maxFractionDigits="2"
                class="mt-1"
                inputClass="min-h-12 text-base"
                fluid
              />
            </div>
            <div>
              <label class="text-sm text-[#6b6560]">จำนวน</label>
              <InputNumber
                v-model="item.qty"
                :min="1"
                :maxFractionDigits="0"
                class="mt-1"
                inputClass="min-h-12 text-base"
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
                  ? 'border-[#1c1917] bg-[#1c1917] text-white'
                  : 'border-[#ddd6cb] bg-white'
              "
              @click="toggleEater(item, person.id)"
            >
              {{ person.name || "ไม่มีชื่อ" }}
            </button>
          </div>
          <Button
            v-if="items.length > 1"
            type="button"
            label="ลบเมนู"
            icon="pi pi-trash"
            severity="danger"
            text
            class="mt-2"
            @click="removeItem(item.id)"
          />
        </li>
      </ul>
    </section>

    <section class="mt-4 rounded-2xl border border-[#e6e1d8] bg-white p-4 shadow-sm">
      <h2 class="text-lg font-semibold">ค่าส่ง</h2>
      <div class="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label class="text-sm text-[#6b6560]">ค่าจัดส่ง</label>
          <InputNumber v-model="deliveryFee" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="min-h-12 text-base" fluid />
        </div>
        <div>
          <label class="text-sm text-[#6b6560]">ส่วนลดค่าส่ง</label>
          <InputNumber v-model="deliveryDiscount" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="min-h-12 text-base" fluid />
        </div>
      </div>
      <p class="mt-3 text-sm text-[#6b6560]">แบ่งค่าส่งสุทธิ</p>
      <SelectButton v-model="shipSplit" :options="shipOptions" optionLabel="label" optionValue="value" class="mt-2" :allowEmpty="false" />
    </section>

    <section class="mt-4 rounded-2xl border border-[#e6e1d8] bg-white p-4 shadow-sm">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">ส่วนลดอาหาร</h2>
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <Button type="button" label="เพิ่ม %" icon="pi pi-percentage" size="small" outlined @click="addPercentDiscount" />
        <Button type="button" label="เพิ่มจำนวนเงิน" icon="pi pi-plus" size="small" outlined @click="addFixedDiscount" />
      </div>
      <ul class="mt-3 space-y-3">
        <li
          v-for="discount in discounts"
          :key="discount.id"
          class="rounded-xl border border-[#efebe4] bg-[#faf8f5] p-3"
        >
          <template v-if="discount.kind === 'percent'">
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="text-sm text-[#6b6560]">เปอร์เซ็นต์</label>
                <InputNumber v-model="discount.percent" :min="0" :maxFractionDigits="2" suffix="%" class="mt-1" inputClass="min-h-12 text-base" fluid />
              </div>
              <div>
                <label class="text-sm text-[#6b6560]">เพดาน (เว้นว่าง = ไม่จำกัด)</label>
                <InputNumber v-model="discount.cap" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="min-h-12 text-base" fluid />
              </div>
            </div>
          </template>
          <template v-else>
            <label class="text-sm text-[#6b6560]">ส่วนลดคงที่ (บาท)</label>
            <InputNumber v-model="discount.amount" :min="0" :maxFractionDigits="2" class="mt-1" inputClass="min-h-12 text-base" fluid />
          </template>
          <Button type="button" label="ลบส่วนลด" severity="danger" text class="mt-2" @click="removeDiscount(discount.id)" />
        </li>
      </ul>
    </section>

    <section class="mt-4 rounded-2xl border border-[#e6e1d8] bg-white p-4 shadow-sm">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-lg font-semibold">คนกิน</h2>
        <Button type="button" label="เพิ่มคน" icon="pi pi-user-plus" size="small" @click="addPerson" />
      </div>
      <p class="mt-1 text-sm text-[#6b6560]">แตะชื่อใต้เมนูเพื่อระบุว่าใครกิน เมนูเดียวหารกันได้</p>
      <ul class="mt-3 space-y-2">
        <li v-for="person in people" :key="person.id" class="flex items-center gap-2">
          <InputText v-model="person.name" placeholder="ชื่อ" class="min-h-12 text-base" fluid />
          <Button type="button" icon="pi pi-times" severity="danger" outlined aria-label="ลบคน" @click="removePerson(person.id)" />
        </li>
      </ul>
    </section>

    <section class="mt-4 rounded-2xl border border-[#e6e1d8] bg-white p-4 shadow-sm">
      <h2 class="text-lg font-semibold">การปัดเศษ</h2>
      <SelectButton v-model="round" :options="roundOptions" optionLabel="label" optionValue="value" class="mt-3" :allowEmpty="false" />
      <label class="mt-4 block text-sm text-[#6b6560]">ยอดรวมในแอป (ไม่บังคับ)</label>
      <InputText v-model="appTotalText" inputmode="decimal" class="mt-1 min-h-12 text-base" fluid placeholder="เว้นว่างได้" />
    </section>

    <section class="mt-4 rounded-2xl border border-[#1c1917] bg-[#1c1917] p-4 text-white">
      <div class="flex items-end justify-between gap-3">
        <div>
          <p class="text-sm text-white/70">ยอดที่ต้องจ่าย</p>
          <p class="text-4xl font-semibold tracking-tight">{{ baht(result.grandTotal) }}</p>
        </div>
        <p class="text-right text-sm text-white/70">บาท</p>
      </div>
      <p v-if="result.matchesApp === true" class="mt-2 text-sm text-[#b7f7c4]">ตรงกับยอดในแอป</p>
      <p v-else-if="result.matchesApp === false" class="mt-2 text-sm text-[#ffd29a]">
        ไม่ตรงกับยอดในแอป {{ baht(result.appTotal ?? 0) }} บาท
      </p>
    </section>

    <Message v-for="warning in result.warnings" :key="warning" class="mt-3" severity="warn">
      {{ warning }}
    </Message>

    <section class="mt-4 overflow-hidden rounded-2xl border border-[#e6e1d8] bg-white">
      <h2 class="px-4 pt-4 text-lg font-semibold">รายเมนู</h2>
      <div class="mt-2 overflow-x-auto">
        <table class="w-full min-w-[28rem] text-left text-sm">
          <thead class="text-[#6b6560]">
            <tr>
              <th class="px-4 py-2 font-medium">เมนู</th>
              <th class="px-2 py-2 font-medium">ราคา</th>
              <th class="px-2 py-2 font-medium">ส่วนลด</th>
              <th class="px-2 py-2 font-medium">ค่าส่ง</th>
              <th class="px-4 py-2 font-medium">จ่าย</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in result.items" :key="item.id" class="border-t border-[#efebe4]">
              <td class="px-4 py-3 font-medium">{{ item.name }}</td>
              <td class="px-2 py-3">{{ baht(item.line) }}</td>
              <td class="px-2 py-3">{{ baht(item.discount) }}</td>
              <td class="px-2 py-3">{{ baht(item.shipping) }}</td>
              <td class="px-4 py-3 font-semibold">{{ baht(item.pay) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="border-t border-[#efebe4] px-4 py-3 text-sm text-[#6b6560]">
        อาหาร {{ baht(result.foodTotal) }} · ส่วนลด {{ baht(result.foodDiscount) }} · ค่าส่งสุทธิ
        {{ baht(result.netDelivery) }}
      </p>
    </section>

    <section v-if="result.people.length" class="mt-4 rounded-2xl border border-[#e6e1d8] bg-white p-4">
      <h2 class="text-lg font-semibold">แต่ละคน</h2>
      <ul class="mt-3 space-y-2">
        <li v-for="person in result.people" :key="person.id" class="flex items-center justify-between gap-3 text-base">
          <span>{{ person.name }}</span>
          <span class="font-semibold">{{ baht(person.pay) }} บาท</span>
        </li>
      </ul>
      <p v-if="result.unassigned > 0" class="mt-3 text-sm text-[#6b6560]">
        ยังไม่ระบุคน {{ baht(result.unassigned) }} บาท
      </p>
    </section>

    <Button
      type="button"
      class="mt-4 w-full"
      size="large"
      icon="pi pi-copy"
      :label="copied ? 'คัดลอกแล้ว' : 'คัดลอกสรุป'"
      @click="copySummary"
    />
  </div>
</template>
