<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { onEnter } from "../lib/enter-submit";
import {
  api,
  type GunplaKitDetail,
  type GunplaKitStatus,
  type GunplaPart,
  type GunplaRunner,
  type GunplaSection,
} from "../api/client";
import { getToken } from "../auth/token";
import { AppShell, Breadcrumb, PageHeader, RunnerColorDots, RunnerColorPicker } from "../design-system";
import GunplaDeleteKitDialog from "../components/GunplaDeleteKitDialog.vue";
import { useAppToast } from "../composables/useAppToast";
import { useAuth } from "../composables/useAuth";
import { matchesDeleteConfirm } from "../lib/delete-confirm";
import { useSavedColors } from "../lib/gunpla-saved-colors";
import {
  comparePartsByNumber,
  moveInOrder,
  partNumberWithPlate,
  splitByDone,
  withPatchedParts,
  withSectionMembership,
} from "../lib/gunpla-kit";
import { errorMessage, runOptimistic } from "../lib/optimistic";

type KitTab = "overview" | "runners" | "sections" | "summary";
type SectionStep = "list" | "pick-runner" | "link";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { isAuthenticated, bootstrap } = useAuth();
const { showError, showSuccess } = useAppToast();

const kit = ref<GunplaKitDetail | null>(null);
const loading = ref(true);
const error = ref<string | null>(null);
const busy = ref(false);
/** Each list folds its finished items into a "Done" group, closed by default. */
const showDoneSections = ref(false);
const showDoneRunners = ref(false);
const showDoneSummary = ref(false);

const activeSectionId = ref<number | null>(null);
const sectionStep = ref<SectionStep>("list");
const linkRunnerId = ref<number | null>(null);
const partSearch = ref("");

function onPartSearch(event: Event) {
  partSearch.value = (event as CustomEvent<{ value: string }>).detail?.value ?? "";
}

const sectionSteps = computed(() => [
  t("gunpla.sections"),
  t("gunpla.chooseRunner"),
  t("gunpla.searchPartsLabel"),
]);

const sectionStepIndex = computed(() =>
  sectionStep.value === "pick-runner" ? 1 : sectionStep.value === "link" ? 2 : 0,
);
const expandedRunnerId = ref<number | null>(null);
const editingPartId = ref<number | null>(null);
const editingPartNumber = ref("");

const runnerCode = ref("");
const runnerColors = ref("");
const runnerPlateCount = ref(1);
const runnerCount = ref(0);
const sectionName = ref("");

const deleteKitOpen = ref(false);
const deleteKitConfirm = ref("");
const canDeleteKit = computed(() =>
  matchesDeleteConfirm(deleteKitConfirm.value, kit.value?.name ?? ""),
);
const deleteSectionTarget = ref<GunplaSection | null>(null);
const deleteRunnerId = ref<number | null>(null);
const duplicateSectionTarget = ref<GunplaSection | null>(null);
const duplicateSectionName = ref("");

const kitId = computed(() => Number(route.params.id));

const tabOptions = computed(() => [
  { label: t("gunpla.tabOverview"), value: "overview" as const },
  { label: t("gunpla.tabRunners"), value: "runners" as const },
  { label: t("gunpla.tabSections"), value: "sections" as const },
  { label: t("gunpla.tabSummary"), value: "summary" as const },
]);

const activeTab = computed<KitTab>({
  get() {
    const raw = String(route.query.tab ?? "overview");
    if (raw === "runners" || raw === "sections" || raw === "summary" || raw === "overview") {
      return raw;
    }
    return "overview";
  },
  set(tab) {
    void router.replace({
      name: "gunpla-detail",
      params: { id: String(kitId.value) },
      query: tab === "overview" ? {} : { tab },
    });
  },
});

const activeSection = computed(
  () => kit.value?.sections.find((section) => section.id === activeSectionId.value) ?? null,
);

const linkRunner = computed(
  () => kit.value?.runners.find((runner) => runner.id === linkRunnerId.value) ?? null,
);

const linkParts = computed(() => {
  if (!kit.value || linkRunnerId.value == null) return [] as GunplaPart[];
  const q = partSearch.value.trim().toUpperCase();
  return kit.value.parts
    .filter((part) => part.runnerId === linkRunnerId.value)
    .filter((part) => {
      if (!q) return true;
      return (
        part.partNumber.toUpperCase().includes(q) ||
        part.label.toUpperCase().includes(q) ||
        part.sectionNames.some((name) => name.toUpperCase().includes(q))
      );
    })
    .toSorted(comparePartsByNumber);
});

const overviewLabel = computed(() => {
  if (!kit.value) return "";
  if (!kit.value.partCount) return t("gunpla.noPartsYet");
  return t("gunpla.cutProgress", {
    cut: kit.value.cutCount,
    total: kit.value.partCount,
    sections: kit.value.completeSectionCount,
    sectionTotal: kit.value.sectionCount,
  });
});

const summaryBySection = computed(() => {
  if (!kit.value) return [];
  return kit.value.sections.map((section) => {
    const byRunner = new Map<
      number,
      {
        runnerId: number;
        code: string;
        colors: string;
        plateCount: number;
        partIds: number[];
        parts: GunplaPart[];
        cutCount: number;
      }
    >();
    for (const part of section.parts) {
      const runner = kit.value?.runners.find((item) => item.id === part.runnerId);
      const entry = byRunner.get(part.runnerId) ?? {
        runnerId: part.runnerId,
        code: part.runnerCode,
        colors: part.runnerColors,
        plateCount: runner?.plateCount ?? 1,
        partIds: [],
        parts: [],
        cutCount: 0,
      };
      entry.partIds.push(part.id);
      entry.parts.push(part);
      if (part.isCut) entry.cutCount += 1;
      byRunner.set(part.runnerId, entry);
    }
    return {
      section,
      runners: [...byRunner.values()]
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { sensitivity: "base" }))
        .map((entry) => {
          const partCount = entry.partIds.length;
          return {
            ...entry,
            parts: entry.parts.toSorted(comparePartsByNumber),
            allCut: partCount > 0 && entry.cutCount === partCount,
            someCut: entry.cutCount > 0 && entry.cutCount < partCount,
          };
        }),
    };
  });
});

const summaryRows = computed(() =>
  splitByDone(summaryBySection.value, (block) => block.section.isComplete, showDoneSummary.value),
);

const sectionRows = computed(() =>
  splitByDone(kit.value?.sections ?? [], (section) => section.isComplete, showDoneSections.value),
);

/** A runner is done once it has parts and every one of them is cut. */
function runnerCutCount(runnerId: number) {
  return runnerParts(runnerId).filter((part) => part.isCut).length;
}

function isRunnerDone(runner: GunplaRunner) {
  const total = runnerParts(runner.id).length;
  return total > 0 && runnerCutCount(runner.id) === total;
}

const runnerRows = computed(() =>
  splitByDone(kit.value?.runners ?? [], isRunnerDone, showDoneRunners.value),
);

function rowKey(row: { kind: string; item?: { id?: number; section?: { id: number } } }) {
  if (row.kind !== "item") return row.kind;
  return `item-${row.item?.id ?? row.item?.section?.id}`;
}

const kitStatusOptions = computed(() => [
  { label: t("gunpla.statusNotStarted"), value: "not_started" as const },
  { label: t("gunpla.statusBuilding"), value: "building" as const },
  { label: t("gunpla.statusBuilt"), value: "built" as const },
]);

async function onKitStatusChange(status: GunplaKitStatus) {
  const current = kit.value;
  if (!current || current.status === status) return;
  const previous = current.status;
  try {
    await runOptimistic({
      apply: () => {
        if (kit.value) kit.value = { ...kit.value, status };
      },
      rollback: () => {
        if (kit.value) kit.value = { ...kit.value, status: previous };
      },
      request: () => api.updateGunplaKit(current.id, { status }),
    });
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  }
}

function applyKit(next: GunplaKitDetail) {
  kit.value = next;
  if (
    activeSectionId.value == null ||
    !next.sections.some((section) => section.id === activeSectionId.value)
  ) {
    activeSectionId.value = null;
    sectionStep.value = "list";
  }
  if (
    linkRunnerId.value != null &&
    !next.runners.some((runner) => runner.id === linkRunnerId.value)
  ) {
    linkRunnerId.value = null;
    if (sectionStep.value === "link") sectionStep.value = "pick-runner";
  }
}

function openSection(sectionId: number) {
  activeSectionId.value = sectionId;
  // Skip linked-parts detail — go straight into link flow (pick a runner).
  sectionStep.value = "pick-runner";
  linkRunnerId.value = null;
  partSearch.value = "";
  activeTab.value = "sections";
}

function backToSectionList() {
  sectionStep.value = "list";
  activeSectionId.value = null;
  linkRunnerId.value = null;
  partSearch.value = "";
}

function otherSectionNames(part: GunplaPart, currentSectionId: number): string[] {
  return part.sectionIds
    .map((id, index) => ({ id, name: part.sectionNames[index] ?? null }))
    .filter((row) => row.id !== currentSectionId && row.name)
    .map((row) => row.name as string);
}

function pickRunnerForLink(runnerId: number) {
  linkRunnerId.value = runnerId;
  partSearch.value = "";
  sectionStep.value = "link";
}

function runnerParts(runnerId: number) {
  return (kit.value?.parts ?? [])
    .filter((part) => part.runnerId === runnerId)
    .toSorted(comparePartsByNumber);
}

function sectionMeta(section: GunplaSection) {
  const runners = section.runnerCodes.length
    ? section.runnerCodes.join(", ")
    : t("gunpla.noRunnersLinked");
  return t("gunpla.sectionMeta", {
    count: section.partCount,
    runners,
  });
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const { kit: next } = await api.getGunplaKit(kitId.value);
    applyKit(next);
  } catch (e) {
    error.value = errorMessage(e, t("gunpla.loadFailed"));
    kit.value = null;
  } finally {
    loading.value = false;
  }
}

async function addRunner() {
  const code = runnerCode.value.trim();
  if (!code) {
    showError(t("gunpla.enterRunnerCode"));
    return;
  }
  busy.value = true;
  try {
    const { kit: next } = await api.addGunplaRunner(kitId.value, {
      code,
      colors: runnerColors.value.trim() || undefined,
      plateCount: Math.max(1, Number(runnerPlateCount.value) || 1),
      pieceCountEstimate: Math.max(0, Number(runnerCount.value) || 0),
    });
    applyKit(next);
    runnerCode.value = "";
    runnerColors.value = "";
    runnerPlateCount.value = 1;
    runnerCount.value = 0;
    showSuccess(t("gunpla.runnerAdded"));
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function updateRunnerCount(runner: GunplaRunner, value: number | null) {
  const count = Math.max(0, Number(value) || 0);
  if (count === runner.pieceCountEstimate) return;
  busy.value = true;
  try {
    const { kit: next } = await api.updateGunplaRunner(runner.id, {
      pieceCountEstimate: count,
    });
    applyKit(next);
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function updateRunnerPlateCount(runner: GunplaRunner, value: number | null) {
  const count = Math.max(1, Number(value) || 1);
  if (count === runner.plateCount) return;
  busy.value = true;
  try {
    const { kit: next } = await api.updateGunplaRunner(runner.id, {
      plateCount: count,
    });
    applyKit(next);
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function updateRunnerColors(runner: GunplaRunner, colors: string) {
  if (colors === runner.colors) return;
  busy.value = true;
  try {
    const { kit: next } = await api.updateGunplaRunner(runner.id, { colors });
    applyKit(next);
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

function runnerTitle(runner: Pick<GunplaRunner, "code" | "plateCount">) {
  if (runner.plateCount <= 1) return runner.code;
  return t("gunpla.runnerWithPlates", { code: runner.code, count: runner.plateCount });
}

async function addSection() {
  const name = sectionName.value.trim();
  if (!name) {
    showError(t("gunpla.enterSectionName"));
    return;
  }
  busy.value = true;
  try {
    const { kit: next, sectionId } = await api.addGunplaSection(kitId.value, name);
    applyKit(next);
    openSection(sectionId);
    sectionName.value = "";
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function setCut(part: GunplaPart, isCut: boolean) {
  if (part.isCut === isCut || !kit.value) return;
  const partId = part.id;
  const previousCut = part.isCut;
  const previousCutAt = part.cutAt;
  try {
    await runOptimistic({
      apply: () => {
        if (!kit.value) return;
        kit.value = withPatchedParts(kit.value, (row) =>
          row.id === partId
            ? {
                ...row,
                isCut,
                cutAt: isCut ? new Date().toISOString() : null,
              }
            : row,
        );
      },
      rollback: () => {
        if (!kit.value) return;
        kit.value = withPatchedParts(kit.value, (row) =>
          row.id === partId
            ? { ...row, isCut: previousCut, cutAt: previousCutAt }
            : row,
        );
      },
      request: () => api.setGunplaPartCut(partId, isCut),
      onSuccess: ({ kit: next }) => applyKit(next),
    });
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  }
}

async function setSectionRunnerCut(
  sectionId: number,
  runnerId: number,
  partIds: number[],
  isCut: boolean,
) {
  if (!kit.value || !partIds.length) return;
  const idSet = new Set(partIds);
  const previous = kit.value.parts
    .filter((part) => idSet.has(part.id))
    .map((part) => ({ id: part.id, isCut: part.isCut, cutAt: part.cutAt }));
  const already =
    isCut
      ? previous.every((part) => part.isCut)
      : previous.every((part) => !part.isCut);
  if (already) return;

  const cutAt = isCut ? new Date().toISOString() : null;
  try {
    await runOptimistic({
      apply: () => {
        if (!kit.value) return;
        kit.value = withPatchedParts(kit.value, (row) =>
          idSet.has(row.id) ? { ...row, isCut, cutAt } : row,
        );
      },
      rollback: () => {
        if (!kit.value) return;
        const byId = new Map(previous.map((row) => [row.id, row]));
        kit.value = withPatchedParts(kit.value, (row) => {
          const prior = byId.get(row.id);
          return prior
            ? { ...row, isCut: prior.isCut, cutAt: prior.cutAt }
            : row;
        });
      },
      request: () => api.setGunplaSectionRunnerCut(sectionId, runnerId, isCut),
      onSuccess: ({ kit: next }) => applyKit(next),
    });
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  }
}

async function setPartLinked(part: GunplaPart, linked: boolean) {
  if (!activeSectionId.value || !kit.value) return;
  const sectionId = activeSectionId.value;
  const already = part.sectionIds.includes(sectionId);
  if (linked === already) return;

  const partId = part.id;
  const membershipName =
    kit.value.sections.find((section) => section.id === sectionId)?.name ?? null;
  const previousIds = part.sectionIds.slice();
  const previousNames = part.sectionNames.slice();

  try {
    await runOptimistic({
      apply: () => {
        if (!kit.value) return;
        kit.value = withPatchedParts(kit.value, (row) =>
          row.id === partId
            ? withSectionMembership(row, sectionId, membershipName, linked)
            : row,
        );
      },
      rollback: () => {
        if (!kit.value) return;
        kit.value = withPatchedParts(kit.value, (row) =>
          row.id === partId
            ? { ...row, sectionIds: previousIds, sectionNames: previousNames }
            : row,
        );
      },
      request: () =>
        api.updateGunplaPart(
          partId,
          linked ? { linkSectionId: sectionId } : { unlinkSectionId: sectionId },
        ),
      onSuccess: ({ kit: next }) => applyKit(next),
    });
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  }
}

function openDuplicateSection(section: GunplaSection) {
  duplicateSectionTarget.value = section;
  duplicateSectionName.value = section.name;
}

function closeDuplicateSection() {
  duplicateSectionTarget.value = null;
  duplicateSectionName.value = "";
}

async function confirmDuplicateSection() {
  const source = duplicateSectionTarget.value;
  if (!source) return;
  const name = duplicateSectionName.value.trim();
  if (!name) {
    showError(t("gunpla.enterSectionName"));
    return;
  }
  busy.value = true;
  try {
    const { kit: next, sectionId } = await api.duplicateGunplaSection(source.id, name);
    closeDuplicateSection();
    applyKit(next);
    openSection(sectionId);
    showSuccess(t("gunpla.sectionDuplicated"));
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

// ---- Rename section ----
const renameSectionTarget = ref<GunplaSection | null>(null);
const renameSectionName = ref("");

function openRenameSection(section: GunplaSection) {
  renameSectionTarget.value = section;
  renameSectionName.value = section.name;
}

function closeRenameSection() {
  renameSectionTarget.value = null;
  renameSectionName.value = "";
}

async function confirmRenameSection() {
  const section = renameSectionTarget.value;
  if (!section) return;
  const name = renameSectionName.value.trim();
  if (!name) {
    showError(t("gunpla.enterSectionName"));
    return;
  }
  if (name === section.name) {
    closeRenameSection();
    return;
  }
  busy.value = true;
  try {
    const { kit: next } = await api.updateGunplaSection(section.id, name);
    closeRenameSection();
    applyKit(next);
    showSuccess(t("gunpla.sectionRenamed"));
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

// ---- Reorder sections ----
// The draft order stays local until Save, so one request writes the whole list.
const reorderIds = ref<number[] | null>(null);
const reorderListEl = ref<{ $el: HTMLElement } | null>(null);
const reorderStatus = ref("");
const draggingId = ref<number | null>(null);
const dragDy = ref(0);
/** Insert position in reorderIds for the active drag; null hides the marker. */
const dropIndex = ref<number | null>(null);
const dropMarkerY = ref(0);
let dragPointerId: number | null = null;
let dragHandle: HTMLElement | null = null;
let dragStartY = 0;
let dragStartScroll = 0;
let lastPointerY = 0;
let scrollFrame = 0;
let lastFrameTime = 0;
let statusTimer: ReturnType<typeof setTimeout> | undefined;

const sectionsById = computed(
  () => new Map((kit.value?.sections ?? []).map((section) => [section.id, section])),
);

watch(activeTab, () => cancelReorder());

function startReorder() {
  reorderIds.value = (kit.value?.sections ?? []).map((section) => section.id);
  reorderStatus.value = "";
}

function cancelReorder() {
  endDrag();
  reorderIds.value = null;
}

async function saveReorder() {
  const ids = reorderIds.value;
  if (!ids || !kit.value) return;
  if (ids.join(",") === kit.value.sections.map((section) => section.id).join(",")) {
    reorderIds.value = null;
    return;
  }
  busy.value = true;
  try {
    const { kit: next } = await api.reorderGunplaSections(kit.value.id, ids);
    applyKit(next);
    reorderIds.value = null;
    showSuccess(t("gunpla.orderSaved"));
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

/** One polite announcement per move, delayed past the focus re-announcement. */
function announce(message: string) {
  clearTimeout(statusTimer);
  reorderStatus.value = "";
  statusTimer = setTimeout(() => {
    reorderStatus.value = message;
  }, 500);
}

function announceMove(id: number) {
  const ids = reorderIds.value ?? [];
  announce(
    t("gunpla.sectionMoved", {
      name: sectionsById.value.get(id)?.name ?? "",
      position: ids.indexOf(id) + 1,
      total: ids.length,
    }),
  );
}

function reorderItems(): HTMLElement[] {
  const list = reorderListEl.value?.$el;
  return list ? (Array.from(list.children) as HTMLElement[]) : [];
}

function scrollItemIntoView(id: number) {
  const item = reorderItems().find((el) => el.dataset.id === String(id));
  item?.scrollIntoView({ block: "nearest", inline: "nearest" });
  return item;
}

async function moveSectionBy(index: number, delta: -1 | 1) {
  const ids = reorderIds.value;
  if (!ids) return;
  const id = ids[index];
  const next = moveInOrder(ids, index, index + delta);
  if (next === ids || id == null) return;
  reorderIds.value = next;
  await nextTick();
  // Moving the row re-inserts it, which drops focus: put it back on the same
  // button, or on its sibling when the row reached the end of the list.
  const item = scrollItemIntoView(id);
  const newIndex = next.indexOf(id);
  const atEdge = delta < 0 ? newIndex === 0 : newIndex === next.length - 1;
  const same = delta < 0 ? "up" : "down";
  const other = delta < 0 ? "down" : "up";
  const target = item?.querySelector<HTMLElement>(`[data-move="${atEdge ? other : same}"]`);
  target?.focus({ preventScroll: true });
  announceMove(id);
}

function onHandlePointerDown(event: PointerEvent, id: number) {
  if (event.button !== 0 || draggingId.value != null || busy.value) return;
  event.preventDefault();
  dragHandle = event.currentTarget as HTMLElement;
  dragHandle.setPointerCapture(event.pointerId);
  dragPointerId = event.pointerId;
  dragStartY = event.clientY;
  lastPointerY = event.clientY;
  dragStartScroll = window.scrollY;
  draggingId.value = id;
  dragDy.value = 0;
  dropIndex.value = null;
  document.documentElement.classList.add("is-reordering");
  dragHandle.addEventListener("pointermove", onDragMove);
  dragHandle.addEventListener("pointerup", onDragUp);
  dragHandle.addEventListener("pointercancel", onDragCancel);
  dragHandle.addEventListener("lostpointercapture", onDragCancel);
  document.addEventListener("keydown", onDragKey);
  lastFrameTime = performance.now();
  scrollFrame = requestAnimationFrame(autoScroll);
}

function updateDropSpot() {
  const list = reorderListEl.value?.$el;
  const ids = reorderIds.value;
  if (!list || !ids || draggingId.value == null) return;
  dragDy.value = lastPointerY - dragStartY + (window.scrollY - dragStartScroll);
  // Find the drop spot from layout midpoints, which ignore the lifted item's translate.
  const rect = list.getBoundingClientRect();
  const y = Math.min(Math.max(lastPointerY, rect.top), rect.bottom) - rect.top - list.clientTop;
  const items = reorderItems();
  let spot = items.findIndex((item) => item.offsetTop + item.offsetHeight / 2 > y);
  if (spot === -1) spot = items.length;
  const from = ids.indexOf(draggingId.value);
  if (spot === from || spot === from + 1) {
    dropIndex.value = null;
    return;
  }
  dropIndex.value = spot;
  const before = items[spot - 1];
  const after = items[spot];
  dropMarkerY.value = after
    ? before
      ? (before.offsetTop + before.offsetHeight + after.offsetTop) / 2
      : after.offsetTop - 4
    : (before?.offsetTop ?? 0) + (before?.offsetHeight ?? 0) + 4;
}

function onDragMove(event: PointerEvent) {
  if (event.pointerId !== dragPointerId) return;
  lastPointerY = event.clientY;
  updateDropSpot();
}

/** Scroll the page while the pointer sits near the top or bottom edge. */
function autoScroll(now: number) {
  if (draggingId.value == null) return;
  const elapsed = Math.min(now - lastFrameTime, 50);
  lastFrameTime = now;
  const zone = Math.min(96, window.innerHeight / 3);
  let depth = 0;
  if (lastPointerY < zone) depth = -(zone - lastPointerY) / zone;
  else if (lastPointerY > window.innerHeight - zone) {
    depth = (lastPointerY - (window.innerHeight - zone)) / zone;
  }
  if (depth) {
    const speed = Math.max(-1.5, Math.min(1.5, depth)) * 0.6; // px per ms
    window.scrollBy(0, speed * elapsed);
    updateDropSpot();
  }
  scrollFrame = requestAnimationFrame(autoScroll);
}

function onDragUp(event: PointerEvent) {
  if (event.pointerId !== dragPointerId) return;
  const id = draggingId.value;
  const spot = dropIndex.value;
  const ids = reorderIds.value;
  endDrag();
  if (id == null || spot == null || !ids) return;
  const from = ids.indexOf(id);
  reorderIds.value = moveInOrder(ids, from, spot > from ? spot - 1 : spot);
  void nextTick(() => scrollItemIntoView(id));
  announceMove(id);
}

function onDragCancel(event: Event) {
  if (event instanceof PointerEvent && event.pointerId !== dragPointerId) return;
  if (draggingId.value == null) return;
  endDrag();
}

function onDragKey(event: KeyboardEvent) {
  if (event.key !== "Escape" || draggingId.value == null) return;
  event.preventDefault();
  endDrag();
  announce(t("gunpla.reorderCancelled"));
}

function endDrag() {
  cancelAnimationFrame(scrollFrame);
  document.removeEventListener("keydown", onDragKey);
  if (dragHandle) {
    dragHandle.removeEventListener("pointermove", onDragMove);
    dragHandle.removeEventListener("pointerup", onDragUp);
    dragHandle.removeEventListener("pointercancel", onDragCancel);
    dragHandle.removeEventListener("lostpointercapture", onDragCancel);
    if (dragPointerId != null && dragHandle.hasPointerCapture(dragPointerId)) {
      dragHandle.releasePointerCapture(dragPointerId);
    }
  }
  document.documentElement.classList.remove("is-reordering");
  dragHandle = null;
  dragPointerId = null;
  draggingId.value = null;
  dragDy.value = 0;
  dropIndex.value = null;
}

onBeforeUnmount(() => {
  endDrag();
  clearTimeout(statusTimer);
});

function startEditPart(part: GunplaPart) {
  editingPartId.value = part.id;
  editingPartNumber.value = part.partNumber;
}

async function savePartNumber(part: GunplaPart) {
  const nextNumber = editingPartNumber.value.trim();
  if (!nextNumber) {
    showError(t("gunpla.enterPartNumber"));
    return;
  }
  if (nextNumber === part.partNumber) {
    editingPartId.value = null;
    return;
  }
  busy.value = true;
  try {
    const { kit: next } = await api.updateGunplaPart(part.id, { partNumber: nextNumber });
    applyKit(next);
    editingPartId.value = null;
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDeleteSection() {
  const target = deleteSectionTarget.value;
  if (!target) return;
  busy.value = true;
  try {
    await api.deleteGunplaSection(target.id);
    deleteSectionTarget.value = null;
    if (activeSectionId.value === target.id) backToSectionList();
    await load();
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

async function confirmDeleteRunner() {
  const id = deleteRunnerId.value;
  if (id == null) return;
  busy.value = true;
  try {
    await api.deleteGunplaRunner(id);
    deleteRunnerId.value = null;
    if (expandedRunnerId.value === id) expandedRunnerId.value = null;
    await load();
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

function openDeleteKit() {
  deleteKitConfirm.value = "";
  deleteKitOpen.value = true;
}

function closeDeleteKit() {
  deleteKitOpen.value = false;
  deleteKitConfirm.value = "";
}

async function confirmDeleteKit() {
  if (!canDeleteKit.value || busy.value) return;
  busy.value = true;
  try {
    await api.deleteGunplaKit(kitId.value);
    closeDeleteKit();
    await router.replace({ name: "gunpla" });
  } catch (e) {
    showError(errorMessage(e, t("common.saveFailed")));
  } finally {
    busy.value = false;
  }
}

watch(
  () => route.params.id,
  async () => {
    if (Number.isFinite(kitId.value) && kitId.value > 0) await load();
  },
);

onMounted(async () => {
  await bootstrap();
  if (!getToken() || !isAuthenticated.value) {
    await router.replace({ name: "login" });
    return;
  }
  // Fresh usage counts, so the runner color dropdown lists the most used colors first.
  useSavedColors()
    .load(true)
    .catch(() => {});
  await load();
});
</script>

<template>
  <AppShell>
    <Breadcrumb
      class="mb-4"
      :items="[
        { label: t('nav.gunpla'), to: { name: 'gunpla' } },
        { label: kit?.name || t('gunpla.eyebrow') },
      ]"
    />

    <PageHeader
      v-if="kit"
      :eyebrow="t('gunpla.eyebrow')"
      :title="kit.name"
      :subtitle="overviewLabel"
      full-width
    >
      <template #actions>
        <Button
          type="button"
          severity="danger"
          outlined
          icon="pi pi-trash"
          :aria-label="t('common.delete')"
          @click="openDeleteKit"
        />
      </template>
    </PageHeader>

    <LoadingBlock v-if="loading" class="mt-8" :label="t('common.loading')" />
    <p v-else-if="error" class="mt-8 text-[color:var(--color-danger-ink)]">{{ error }}</p>

    <template v-else-if="kit">
      <SelectButton
        v-model="activeTab"
        mode="tabs"
        :options="tabOptions"
        option-label="label"
        option-value="value"
        :allow-empty="false"
        class="mt-6 w-full"
      />

      <!-- Overview -->
      <section
        v-if="activeTab === 'overview'"
        class="mt-5 rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-4"
      >
        <div class="flex items-end justify-between gap-3">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.18em] text-[color:var(--color-gunpla-ink)]">
              {{ t("gunpla.overview") }}
            </p>
            <p class="mt-1 text-2xl font-black text-[color:var(--color-ink)]">
              {{ kit.partCount ? Math.round((kit.cutCount / kit.partCount) * 100) : 0 }}%
            </p>
          </div>
          <p class="text-right text-sm text-[color:var(--color-ink-soft)]">
            {{ kit.completeSectionCount }}/{{ kit.sectionCount }}
            {{ t("gunpla.sectionsDone") }}
          </p>
        </div>
        <div
          class="mt-3 h-2.5 overflow-hidden rounded-full border border-[color:var(--color-panel-ink)] bg-[color:var(--color-gunpla-soft)]"
        >
          <div
            class="h-full bg-[color:var(--color-gunpla)]"
            :style="{
              width: `${kit.partCount ? Math.min(100, (kit.cutCount / kit.partCount) * 100) : 0}%`,
            }"
          />
        </div>

        <div class="mt-4 flex flex-col gap-1">
          <label
            for="kit-status"
            class="text-xs font-bold uppercase tracking-[0.18em] text-[color:var(--color-gunpla-ink)]"
          >
            {{ t("gunpla.status") }}
          </label>
          <Select
            inputId="kit-status"
            :modelValue="kit.status"
            :options="kitStatusOptions"
            optionLabel="label"
            optionValue="value"
            class="w-full sm:w-56"
            @update:modelValue="onKitStatusChange"
          />
        </div>

        <div class="mt-5 flex flex-wrap gap-2">
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="`${t('gunpla.tabRunners')} (${kit.runners.length})`"
            @click="activeTab = 'runners'"
          />
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="`${t('gunpla.tabSections')} (${kit.sections.length})`"
            @click="activeTab = 'sections'"
          />
          <Button
            type="button"
            size="small"
            severity="secondary"
            outlined
            :label="t('gunpla.tabSummary')"
            @click="activeTab = 'summary'"
          />
        </div>

        <h2 class="mb-0 mt-6 text-sm font-bold uppercase tracking-wide text-[color:var(--color-mist)]">
          {{ t("gunpla.sections") }}
        </h2>
        <ul class="mt-3 space-y-2">
          <li
            v-for="section in kit.sections"
            :key="section.id"
            class="flex items-center justify-between gap-2 text-sm"
          >
            <button
              type="button"
              class="min-w-0 truncate text-left font-medium"
              :class="
                section.isComplete
                  ? 'text-[color:var(--color-gunpla-ink)]'
                  : 'text-[color:var(--color-ink)]'
              "
              @click="openSection(section.id)"
            >
              {{ section.name }}
            </button>
            <span class="shrink-0 text-[color:var(--color-ink-soft)]">
              {{ section.cutCount }}/{{ section.partCount }}
            </span>
          </li>
          <li v-if="!kit.sections.length" class="text-sm text-[color:var(--color-mist)]">
            {{ t("gunpla.overviewNoSections") }}
          </li>
        </ul>
      </section>

      <!-- Runners -->
      <section v-else-if="activeTab === 'runners'" class="mt-5">
        <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
          {{ t("gunpla.runners") }}
        </h2>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">{{ t("gunpla.runnersHint") }}</p>

        <ul class="mt-4 space-y-2">
          <template v-for="row in runnerRows" :key="rowKey(row)">
          <li v-if="row.kind === 'open-heading'" class="gunpla-group-heading">
            <h3>{{ t("gunpla.groupOpen", { count: row.count }) }}</h3>
          </li>
          <li v-else-if="row.kind === 'done-heading'" class="gunpla-group-heading">
            <h3>
              <button
                type="button"
                :aria-expanded="showDoneRunners"
                @click="showDoneRunners = !showDoneRunners"
              >
                <span>{{ t("gunpla.groupDone", { count: row.count }) }}</span>
                <span class="gunpla-group-toggle">
                  <i :class="showDoneRunners ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" aria-hidden="true" />
                  {{ showDoneRunners ? t("gunpla.groupHide") : t("gunpla.groupShow") }}
                </span>
              </button>
            </h3>
          </li>
          <template v-else>
          <!-- One-item loop names the row's runner for the card below. -->
          <li
            v-for="runner in [row.item]"
            :key="runner.id"
            class="rounded border-[2px] bg-[color:var(--color-bg-soft)]"
            :class="row.done ? 'border-[#3ecf8e]' : 'border-[color:var(--color-panel-ink)]'"
          >
            <div class="flex items-center justify-between gap-2 px-3 py-2">
              <button
                type="button"
                class="min-w-0 flex-1 text-left"
                :aria-expanded="expandedRunnerId === runner.id"
                @click="expandedRunnerId = expandedRunnerId === runner.id ? null : runner.id"
              >
                <p class="m-0 font-bold text-[color:var(--color-ink)]">
                  <i v-if="row.done" class="pi pi-check-circle mr-1 text-[#3ecf8e]" aria-hidden="true" />
                  {{ runnerTitle(runner) }}
                </p>
                <p class="m-0 flex min-w-0 items-center gap-1.5 truncate text-xs text-[color:var(--color-ink-soft)]">
                  <RunnerColorDots :colors="runner.colors" class="min-w-0" />
                  <span class="shrink-0">
                    · {{ t("gunpla.runnerPartStats", { count: runner.partCount, linked: runner.linkedCount }) }}
                  </span>
                </p>
                <ctk-progress
                  v-if="runnerParts(runner.id).length"
                  class="mt-2 block"
                  :value.prop="(runnerCutCount(runner.id) / runnerParts(runner.id).length) * 100"
                  :max.prop="100"
                  :label="t('gunpla.summaryCutCount', { cut: runnerCutCount(runner.id), total: runnerParts(runner.id).length })"
                />
              </button>
              <Button
                type="button"
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                :aria-label="t('common.deleteRunner', { name: runnerTitle(runner) })"
                :disabled="busy || runner.linkedCount > 0"
                :title="runner.linkedCount > 0 ? t('gunpla.deleteRunnerBlocked') : undefined"
                @click="deleteRunnerId = runner.id"
              />
            </div>

            <div
              v-if="expandedRunnerId === runner.id"
              class="space-y-3 border-t border-[color:var(--color-line)] px-3 py-3"
            >
              <div>
                <p class="m-0 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
                  {{ t("gunpla.runnerColors") }}
                </p>
                <RunnerColorPicker
                  class="mt-2"
                  :model-value="runner.colors"
                  :disabled="busy"
                  @update:model-value="(value: string) => updateRunnerColors(runner, value)"
                />
              </div>
              <label :for="`runner-plate-count-${runner.id}`" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
                {{ t("gunpla.plateCount") }}
                <InputNumber
                  :id="`runner-plate-count-${runner.id}`"
                  class="mt-1 w-full"
                  :model-value="runner.plateCount"
                  :min="1"
                  :disabled="busy"
                  @update:model-value="(value: number | null) => updateRunnerPlateCount(runner, value)"
                />
              </label>
              <label :for="`runner-piece-count-${runner.id}`" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
                {{ t("gunpla.pieceCount") }}
                <InputNumber
                  :id="`runner-piece-count-${runner.id}`"
                  class="mt-1 w-full"
                  :model-value="runner.pieceCountEstimate"
                  :min="0"
                  :disabled="busy"
                  @update:model-value="(value: number | null) => updateRunnerCount(runner, value)"
                />
              </label>

              <ul class="space-y-2">
                <li
                  v-for="part in runnerParts(runner.id)"
                  :key="part.id"
                  class="flex items-center gap-2 rounded border border-[color:var(--color-line)] px-2 py-2"
                >
                  <Checkbox
                    binary
                    :aria-label="t('common.markCut', { part: part.label })"
                    :model-value="part.isCut"
                    @update:model-value="(value: boolean) => setCut(part, value)"
                  />
                  <template v-if="editingPartId === part.id">
                    <label :for="`runner-part-number-${part.id}`" class="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
                      {{ t("gunpla.partNumber") }}
                      <span class="flex gap-2">
                        <InputText
                          :id="`runner-part-number-${part.id}`"
                          v-model="editingPartNumber"
                          class="min-w-0 flex-1"
                          :placeholder="t('gunpla.partNumberPlaceholder')"
                          @keydown.enter="onEnter($event, () => savePartNumber(part))"
                        />
                        <Button
                          type="button"
                          size="small"
                          :label="t('common.save')"
                          :loading="busy"
                          @click="savePartNumber(part)"
                        />
                      </span>
                    </label>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      class="min-w-0 flex-1 text-left text-sm font-medium text-[color:var(--color-ink)]"
                      @click="startEditPart(part)"
                    >
                      {{ part.label }}
                      <span
                        v-if="part.sectionNames.length"
                        class="ml-1 text-xs font-normal text-[color:var(--color-mist)]"
                      >
                        · {{ part.sectionNames.join(", ") }}
                      </span>
                    </button>
                  </template>
                </li>
                <li v-if="!runner.partCount" class="text-sm text-[color:var(--color-mist)]">
                  {{ t("gunpla.runnerNoParts") }}
                </li>
              </ul>
            </div>
          </li>
          </template>
          </template>
          <li v-if="!kit.runners.length" class="text-sm text-[color:var(--color-mist)]">
            {{ t("gunpla.runnersEmpty") }}
          </li>
        </ul>

        <div class="mt-4 space-y-3 rounded-[6px] border-[2.5px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] p-4">
          <p class="m-0 text-sm font-semibold text-[color:var(--color-ink)]">{{ t("gunpla.addRunner") }}</p>
          <label for="add-runner-code" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
            {{ t("gunpla.runnerCode") }}
            <InputText
              id="add-runner-code"
              v-model="runnerCode"
              class="mt-1 w-full"
              :placeholder="t('gunpla.runnerCodePlaceholder')"
            />
          </label>
          <div>
            <p class="m-0 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("gunpla.runnerColors") }}
            </p>
            <RunnerColorPicker v-model="runnerColors" class="mt-1" :disabled="busy" />
          </div>
          <label for="add-runner-plate-count" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
            {{ t("gunpla.plateCount") }}
            <InputNumber
              id="add-runner-plate-count"
              v-model="runnerPlateCount"
              :min="1"
              class="mt-1 w-full"
              :placeholder="t('gunpla.plateCountPlaceholder')"
            />
          </label>
          <label for="add-runner-piece-count" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
            {{ t("gunpla.pieceCount") }}
            <InputNumber
              id="add-runner-piece-count"
              v-model="runnerCount"
              :min="0"
              class="mt-1 w-full"
              :placeholder="t('gunpla.runnerCountPlaceholder')"
            />
          </label>
          <Button
            type="button"
            class="w-full"
            :label="t('common.add')"
            :loading="busy"
            @click="addRunner"
          />
        </div>
      </section>

      <!-- Sections -->
      <section v-else-if="activeTab === 'sections'" class="mt-5">
        <ctk-step-progress
          class="mb-4 block"
          :steps.prop="sectionSteps"
          :current.prop="sectionStepIndex"
        />
        <!-- List -->
        <template v-if="sectionStep === 'list' && reorderIds">
          <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
            {{ t("gunpla.sections") }}
          </h2>
          <div class="mt-3 flex items-center justify-between gap-2">
            <Button
              type="button"
              :label="t('common.cancel')"
              severity="secondary"
              outlined
              :disabled="busy"
              @click="cancelReorder"
            />
            <h3 class="m-0 text-base font-bold text-[color:var(--color-ink)]">
              {{ t("gunpla.reorderSections") }}
            </h3>
            <Button type="button" :label="t('common.save')" :loading="busy" @click="saveReorder" />
          </div>
          <p class="mt-2 text-sm text-[color:var(--color-mist)]">{{ t("gunpla.reorderHint") }}</p>

          <TransitionGroup
            ref="reorderListEl"
            tag="ol"
            name="gunpla-reorder"
            class="gunpla-reorder-list mt-3 space-y-2"
            :data-drop="dropIndex != null ? '' : undefined"
            :style="{ '--drop-y': `${dropMarkerY}px` }"
          >
            <li
              v-for="(id, index) in reorderIds"
              :key="id"
              :data-id="id"
              class="gunpla-reorder-item flex items-center gap-1 rounded-[6px] border-[2px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] py-1 pe-1"
              :class="{ 'is-dragging': draggingId === id }"
              :style="draggingId === id ? { translate: `0 ${dragDy}px` } : undefined"
            >
              <!-- Pointer-only handle: the up/down buttons are the keyboard path. -->
              <span
                class="gunpla-reorder-handle"
                aria-hidden="true"
                @pointerdown="onHandlePointerDown($event, id)"
              >
                <i class="pi pi-bars" />
              </span>
              <span class="min-w-0 flex-1 truncate font-bold text-[color:var(--color-ink)]">
                {{ sectionsById.get(id)?.name }}
              </span>
              <Button
                type="button"
                icon="pi pi-arrow-up"
                severity="secondary"
                text
                rounded
                data-move="up"
                :aria-label="t('gunpla.moveSectionUp', { name: sectionsById.get(id)?.name })"
                :disabled="busy || index === 0"
                @click="moveSectionBy(index, -1)"
              />
              <Button
                type="button"
                icon="pi pi-arrow-down"
                severity="secondary"
                text
                rounded
                data-move="down"
                :aria-label="t('gunpla.moveSectionDown', { name: sectionsById.get(id)?.name })"
                :disabled="busy || index === reorderIds.length - 1"
                @click="moveSectionBy(index, 1)"
              />
            </li>
          </TransitionGroup>
          <p role="status" class="sr-only">{{ reorderStatus }}</p>
        </template>

        <template v-else-if="sectionStep === 'list'">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
                {{ t("gunpla.sections") }}
              </h2>
              <p class="mt-1 text-sm text-[color:var(--color-mist)]">{{ t("gunpla.sectionsHint") }}</p>
            </div>
            <Button
              v-if="kit.sections.length > 1"
              type="button"
              icon="pi pi-sort"
              :label="t('gunpla.reorderSections')"
              severity="secondary"
              outlined
              class="shrink-0"
              :disabled="busy"
              @click="startReorder"
            />
          </div>

          <ul class="mt-4 space-y-2">
            <template v-for="row in sectionRows" :key="rowKey(row)">
              <li v-if="row.kind === 'open-heading'" class="gunpla-group-heading">
                <h3>{{ t("gunpla.groupOpen", { count: row.count }) }}</h3>
              </li>
              <li v-else-if="row.kind === 'done-heading'" class="gunpla-group-heading">
                <h3>
                  <button
                    type="button"
                    :aria-expanded="showDoneSections"
                    @click="showDoneSections = !showDoneSections"
                  >
                    <span>{{ t("gunpla.groupDone", { count: row.count }) }}</span>
                    <span class="gunpla-group-toggle">
                      <i :class="showDoneSections ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" aria-hidden="true" />
                      {{ showDoneSections ? t("gunpla.groupHide") : t("gunpla.groupShow") }}
                    </span>
                  </button>
                </h3>
              </li>
              <li
                v-else
                class="flex items-stretch gap-1 rounded-[6px] border-[2px] bg-[color:var(--color-bg-soft)]"
                :class="row.done ? 'border-[#3ecf8e]' : 'border-[color:var(--color-panel-ink)]'"
              >
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-start justify-between gap-3 px-3 py-3 text-left"
                  @click="openSection(row.item.id)"
                >
                  <span class="min-w-0 flex-1">
                    <span class="block font-bold text-[color:var(--color-ink)]">
                      <i v-if="row.done" class="pi pi-check-circle mr-1 text-[#3ecf8e]" aria-hidden="true" />
                      {{ row.item.name }}
                    </span>
                    <span class="mt-0.5 block text-xs text-[color:var(--color-ink-soft)]">
                      {{ sectionMeta(row.item) }}
                    </span>
                    <ctk-progress
                      v-if="row.item.partCount"
                      class="mt-2 block"
                      :value.prop="(row.item.cutCount / row.item.partCount) * 100"
                      :max.prop="100"
                      :label="t('gunpla.summaryCutCount', { cut: row.item.cutCount, total: row.item.partCount })"
                    />
                  </span>
                  <span class="shrink-0 text-xs font-semibold text-[color:var(--color-mist)]">
                    {{ row.item.cutCount }}/{{ row.item.partCount }}
                  </span>
                </button>
                <Button
                  type="button"
                  icon="pi pi-copy"
                  severity="secondary"
                  text
                  rounded
                  class="shrink-0 self-center"
                  :aria-label="t('gunpla.duplicateSection')"
                  :disabled="busy"
                  @click.stop="openDuplicateSection(row.item)"
                />
              </li>
            </template>
            <li v-if="!kit.sections.length" class="text-sm text-[color:var(--color-mist)]">
              {{ t("gunpla.overviewNoSections") }}
            </li>
          </ul>

          <div class="mt-4 space-y-2">
            <label for="add-section-name" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
              {{ t("gunpla.sectionName") }}
              <span class="mt-1 flex gap-2">
                <InputText
                  id="add-section-name"
                  v-model="sectionName"
                  class="min-w-0 flex-1"
                  :placeholder="t('gunpla.sectionNamePlaceholder')"
                />
                <Button type="button" :label="t('common.add')" :loading="busy" @click="addSection" />
              </span>
            </label>
          </div>
        </template>

        <!-- Pick runner (link flow starts here when a section is opened) -->
        <template v-else-if="sectionStep === 'pick-runner' && activeSection">
          <button
            type="button"
            class="mb-3 text-sm font-medium text-[color:var(--color-gunpla-ink)]"
            @click="backToSectionList"
          >
            ← {{ t("gunpla.backToSections") }}
          </button>
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
                {{ activeSection.name }}
              </h2>
              <p class="mt-1 text-sm text-[color:var(--color-mist)]">
                {{ t("gunpla.chooseRunnerHint") }}
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                icon="pi pi-pencil"
                severity="secondary"
                text
                rounded
                :aria-label="t('gunpla.renameSection')"
                :disabled="busy"
                @click="openRenameSection(activeSection)"
              />
              <Button
                type="button"
                icon="pi pi-copy"
                severity="secondary"
                text
                rounded
                :aria-label="t('gunpla.duplicateSection')"
                :disabled="busy"
                @click="openDuplicateSection(activeSection)"
              />
              <Button
                type="button"
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                :aria-label="t('gunpla.deleteSection')"
                :disabled="busy"
                @click="deleteSectionTarget = activeSection"
              />
            </div>
          </div>
          <p v-if="!kit.runners.length" class="mt-4 text-sm text-[color:var(--color-mist)]">
            {{ t("gunpla.needRunnersFirst") }}
            <button
              type="button"
              class="font-semibold text-[color:var(--color-gunpla-ink)]"
              @click="activeTab = 'runners'"
            >
              {{ t("gunpla.tabRunners") }}
            </button>
          </p>
          <ul v-else class="mt-4 space-y-2">
            <li v-for="runner in kit.runners" :key="runner.id">
              <button
                type="button"
                class="flex w-full items-center justify-between gap-3 rounded-[6px] border-[2px] border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)] px-3 py-3 text-left"
                @click="pickRunnerForLink(runner.id)"
              >
                <span>
                  <span class="block font-bold text-[color:var(--color-ink)]">{{ runnerTitle(runner) }}</span>
                  <span class="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-[color:var(--color-ink-soft)]">
                    <RunnerColorDots :colors="runner.colors" class="min-w-0" />
                    <span class="shrink-0">
                      · {{ t("gunpla.runnerPartStats", { count: runner.partCount, linked: runner.linkedCount }) }}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          </ul>
        </template>

        <!-- Link checkboxes -->
        <template v-else-if="sectionStep === 'link' && activeSection && linkRunner">
          <button
            type="button"
            class="mb-3 text-sm font-medium text-[color:var(--color-gunpla-ink)]"
            @click="sectionStep = 'pick-runner'; linkRunnerId = null; partSearch = ''"
          >
            ← {{ t("gunpla.chooseRunner") }}
          </button>

          <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
            {{ activeSection.name }} · {{ runnerTitle(linkRunner) }}
          </h2>
          <p class="mt-1 text-sm">
            <RunnerColorDots :colors="linkRunner.colors" />
          </p>

          <ctk-input-search
            class="mt-3 block w-full"
            :value="partSearch"
            :placeholder="t('gunpla.searchParts')"
            :label="t('gunpla.searchPartsLabel')"
            @ctk-input="onPartSearch"
          />


          <ul class="mt-4 space-y-2">
            <li
              v-for="part in linkParts"
              :key="part.id"
              class="flex items-center gap-3 rounded border border-[color:var(--color-line)] bg-[color:var(--color-bg-soft)] px-3 py-2"
            >
              <Checkbox
                binary
                :aria-label="t('common.linkPart', { part: part.label })"
                :model-value="part.sectionIds.includes(activeSection.id)"
                @update:model-value="(value: boolean) => setPartLinked(part, value)"
              />
              <div class="min-w-0 flex-1">
                <template v-if="editingPartId === part.id">
                  <label :for="`section-part-number-${part.id}`" class="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
                    {{ t("gunpla.partNumber") }}
                    <span class="flex gap-2">
                      <InputText
                        :id="`section-part-number-${part.id}`"
                        v-model="editingPartNumber"
                        class="min-w-0 flex-1"
                        :placeholder="t('gunpla.partNumberPlaceholder')"
                        @keydown.enter="onEnter($event, () => savePartNumber(part))"
                      />
                      <Button
                        type="button"
                        size="small"
                        :label="t('common.save')"
                        :loading="busy"
                        @click="savePartNumber(part)"
                      />
                    </span>
                  </label>
                </template>
                <button
                  v-else
                  type="button"
                  class="block w-full text-left text-sm font-medium text-[color:var(--color-ink)]"
                  @click="startEditPart(part)"
                >
                  {{ part.label }}
                </button>
                <p
                  v-if="otherSectionNames(part, activeSection.id).length"
                  class="m-0 text-xs text-[color:var(--color-mist)]"
                >
                  {{ otherSectionNames(part, activeSection.id).join(", ") }}
                </p>
              </div>
            </li>
            <li v-if="!linkParts.length" class="text-sm text-[color:var(--color-mist)]">
              {{ t("gunpla.noMatchingParts") }}
            </li>
          </ul>

          <!-- Pinned to the viewport bottom so a long runner never needs a scroll to move on. -->
          <div class="gunpla-done-bar">
            <Button
              type="button"
              class="w-full"
              severity="secondary"
              :label="t('gunpla.donePickAnother')"
              @click="sectionStep = 'pick-runner'; linkRunnerId = null; partSearch = ''"
            />
          </div>
        </template>
      </section>

      <!-- Summary -->
      <section v-else class="mt-5">
        <h2 class="m-0 font-[family-name:var(--font-display)] text-xl text-[color:var(--color-ink)]">
          {{ t("gunpla.summaryTitle") }}
        </h2>
        <p class="mt-1 text-sm text-[color:var(--color-mist)]">{{ t("gunpla.summaryHint") }}</p>

        <div class="mt-4 space-y-4">
          <template v-for="row in summaryRows" :key="rowKey(row)">
          <div v-if="row.kind === 'open-heading'" class="gunpla-group-heading">
            <h3>{{ t("gunpla.groupOpen", { count: row.count }) }}</h3>
            <p v-if="!row.count" class="mt-1 text-sm font-normal normal-case text-[color:var(--color-mist)]">
              {{ t("gunpla.summaryAllDone") }}
            </p>
          </div>
          <div v-else-if="row.kind === 'done-heading'" class="gunpla-group-heading">
            <h3>
              <button
                type="button"
                :aria-expanded="showDoneSummary"
                @click="showDoneSummary = !showDoneSummary"
              >
                <span>{{ t("gunpla.groupDone", { count: row.count }) }}</span>
                <span class="gunpla-group-toggle">
                  <i :class="showDoneSummary ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" aria-hidden="true" />
                  {{ showDoneSummary ? t("gunpla.groupHide") : t("gunpla.groupShow") }}
                </span>
              </button>
            </h3>
          </div>
          <template v-else>
          <!-- One-item loop names the row's block for the card below. -->
          <article
            v-for="block in [row.item]"
            :key="block.section.id"
            class="rounded-[6px] border-[2px] p-4"
            :class="
              block.section.isComplete
                ? 'border-[#3ecf8e] bg-[color:var(--color-bg)]'
                : 'border-[color:var(--color-panel-ink)] bg-[color:var(--color-bg-soft)]'
            "
          >
            <div class="flex items-start justify-between gap-3">
              <h3 class="m-0 text-base font-bold text-[color:var(--color-ink)]">
                <i
                  v-if="block.section.isComplete"
                  class="pi pi-check-circle mr-1 text-[#3ecf8e]"
                  aria-hidden="true"
                />
                {{ block.section.name }}
              </h3>
              <ctk-badge v-if="block.section.isComplete" variant="success">
                {{ t("gunpla.summaryDone") }}
              </ctk-badge>
            </div>
            <ctk-progress
              v-if="block.section.partCount"
              class="mt-2 block"
              :value.prop="(block.section.cutCount / block.section.partCount) * 100"
              :max.prop="100"
              :label="
                t('gunpla.summaryCutCount', {
                  cut: block.section.cutCount,
                  total: block.section.partCount,
                })
              "
            />
            <p
              v-if="!block.runners.length"
              class="mt-2 text-sm text-[color:var(--color-mist)]"
            >
              {{ t("gunpla.summaryEmptySection") }}
            </p>
            <ul v-else class="mt-3 space-y-2">
              <li
                v-for="runner in block.runners"
                :key="`${block.section.id}-${runner.runnerId}`"
                class="flex items-start gap-3 text-sm"
              >
                <Checkbox
                  binary
                  class="mt-0.5"
                  :model-value="runner.allCut"
                  :indeterminate="runner.someCut"
                  :aria-label="t('gunpla.summaryRunnerCut', { code: runnerTitle(runner) })"
                  @update:model-value="
                    (value: boolean) =>
                      setSectionRunnerCut(
                        block.section.id,
                        runner.runnerId,
                        runner.partIds,
                        value,
                      )
                  "
                />
                <div class="min-w-0 flex-1">
                  <p class="m-0 flex flex-wrap items-center gap-2 font-semibold text-[color:var(--color-ink)]">
                    {{ runnerTitle(runner) }}
                    <span
                      class="text-xs font-semibold"
                      :class="runner.allCut ? 'text-[#1f9d63]' : 'text-[color:var(--color-mist)]'"
                    >
                      <i v-if="runner.allCut" class="pi pi-check mr-0.5 text-[10px]" aria-hidden="true" />
                      {{
                        runner.allCut
                          ? t("gunpla.summaryDone")
                          : t("gunpla.summaryCutCount", {
                              cut: runner.cutCount,
                              total: runner.partIds.length,
                            })
                      }}
                    </span>
                  </p>
                  <p class="m-0 mt-0.5 text-sm">
                    <RunnerColorDots :colors="runner.colors" />
                  </p>
                  <ul class="m-0 mt-2 flex list-none flex-wrap gap-x-3 gap-y-1 p-0">
                    <li v-for="part in runner.parts" :key="part.id">
                      <label
                        :for="`summary-part-cut-${part.id}`"
                        class="flex items-center gap-1.5 text-sm"
                        :class="part.isCut ? 'text-[color:var(--color-mist)] line-through' : 'text-[color:var(--color-ink)]'"
                      >
                        <Checkbox
                          :inputId="`summary-part-cut-${part.id}`"
                          binary
                          :model-value="part.isCut"
                          :aria-label="t('gunpla.summaryPartCut', { number: partNumberWithPlate(part, runner.plateCount) })"
                          @update:model-value="(value: boolean) => setCut(part, value)"
                        />
                        {{ partNumberWithPlate(part, runner.plateCount) }}
                      </label>
                    </li>
                  </ul>
                </div>
              </li>
            </ul>
          </article>
          </template>
          </template>
          <p v-if="!summaryBySection.length" class="text-sm text-[color:var(--color-mist)]">
            {{ t("gunpla.overviewNoSections") }}
          </p>
        </div>
      </section>
    </template>

    <GunplaDeleteKitDialog
      :visible="deleteKitOpen"
      v-model:confirm-text="deleteKitConfirm"
      :kit-name="kit?.name ?? ''"
      :loading="busy"
      @update:visible="(value: boolean) => (value ? openDeleteKit() : closeDeleteKit())"
      @confirm="confirmDeleteKit"
    />

    <Dialog
      :visible="Boolean(deleteSectionTarget)"
      modal
      :header="t('gunpla.deleteSectionHeader')"
      @update:visible="(value: boolean) => { if (!value) deleteSectionTarget = null }"
    >
      <p class="m-0 text-sm">
        {{ t("gunpla.deleteSectionBody", { name: deleteSectionTarget?.name }) }}
      </p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteSectionTarget = null" />
        <Button :label="t('common.delete')" severity="danger" :loading="busy" @click="confirmDeleteSection" />
      </template>
    </Dialog>

    <Dialog
      :visible="deleteRunnerId != null"
      modal
      :header="t('gunpla.deleteRunnerHeader')"
      @update:visible="(value: boolean) => { if (!value) deleteRunnerId = null }"
    >
      <p class="m-0 text-sm">{{ t("gunpla.deleteRunnerBody") }}</p>
      <template #footer>
        <Button :label="t('common.cancel')" severity="secondary" outlined @click="deleteRunnerId = null" />
        <Button :label="t('common.delete')" severity="danger" :loading="busy" @click="confirmDeleteRunner" />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(duplicateSectionTarget)"
      modal
      :header="t('gunpla.duplicateSectionHeader')"
      @update:visible="(value: boolean) => { if (!value) closeDuplicateSection() }"
    >
      <p class="m-0 text-sm text-[color:var(--color-mist)]">
        {{ t("gunpla.duplicateSectionBody", { name: duplicateSectionTarget?.name }) }}
      </p>
      <label for="duplicate-section-name" class="mt-3 block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
        {{ t("gunpla.sectionName") }}
        <InputText
          id="duplicate-section-name"
          v-model="duplicateSectionName"
          class="mt-1 w-full"
          maxlength="80"
          :placeholder="t('gunpla.sectionNamePlaceholder')"
          @keydown.enter="onEnter($event, confirmDuplicateSection)"
        />
      </label>
      <template #footer>
        <Button
          :label="t('common.cancel')"
          severity="secondary"
          outlined
          :disabled="busy"
          @click="closeDuplicateSection"
        />
        <Button
          :label="t('gunpla.duplicateSection')"
          :loading="busy"
          @click="confirmDuplicateSection"
        />
      </template>
    </Dialog>

    <Dialog
      :visible="Boolean(renameSectionTarget)"
      modal
      :header="t('gunpla.renameSection')"
      @update:visible="(value: boolean) => { if (!value) closeRenameSection() }"
    >
      <label for="rename-section-name" class="block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]">
        {{ t("gunpla.sectionName") }}
        <InputText
          id="rename-section-name"
          v-model="renameSectionName"
          class="mt-1 w-full"
          maxlength="80"
          autofocus
          @keydown.enter="onEnter($event, confirmRenameSection)"
        />
      </label>
      <template #footer>
        <Button
          :label="t('common.cancel')"
          severity="secondary"
          outlined
          :disabled="busy"
          @click="closeRenameSection"
        />
        <Button
          :label="t('common.save')"
          :loading="busy"
          :disabled="!renameSectionName.trim()"
          @click="confirmRenameSection"
        />
      </template>
    </Dialog>
  </AppShell>
</template>
