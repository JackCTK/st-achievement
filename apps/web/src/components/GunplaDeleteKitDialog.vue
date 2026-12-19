<script setup lang="ts">
import { computed, useId, watch } from "vue";
import { useI18n } from "vue-i18n";
import { matchesDeleteConfirm } from "../lib/delete-confirm";

const props = defineProps<{
  visible: boolean;
  kitName: string;
  loading?: boolean;
}>();

const emit = defineEmits<{
  "update:visible": [value: boolean];
  confirm: [];
}>();

/**
 * Typed text is owned by the caller so its delete handler can run the same
 * name check as the disabled state on the Delete button.
 */
const confirmText = defineModel<string>("confirmText", { required: true });

const { t } = useI18n();
const inputId = useId();
const label = computed(() => t("gunpla.deleteKitConfirmLabel", { name: props.kitName }));
const canConfirm = computed(() => matchesDeleteConfirm(confirmText.value, props.kitName));

// Every open and every close starts from an empty field.
watch(
  () => props.visible,
  () => {
    confirmText.value = "";
  },
);

function close() {
  confirmText.value = "";
  emit("update:visible", false);
}

function confirm() {
  if (!canConfirm.value || props.loading) return;
  emit("confirm");
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :closable="!loading"
    :dismissableMask="!loading"
    :closeOnEscape="!loading"
    :header="t('gunpla.deleteKitHeader')"
    @update:visible="(value: boolean) => { if (!value) close(); }"
  >
    <p class="m-0 text-sm">{{ t("gunpla.deleteKitBody") }}</p>
    <label
      :for="inputId"
      class="mt-4 block text-xs font-semibold uppercase tracking-wide text-[color:var(--color-mist)]"
    >
      {{ label }}
    </label>
    <InputText
      :id="inputId"
      v-model="confirmText"
      class="mt-1 w-full"
      autocomplete="off"
      :disabled="loading"
      :placeholder="kitName"
      :aria-label="label"
    />
    <template #footer>
      <Button
        :label="t('common.cancel')"
        severity="secondary"
        outlined
        :disabled="loading"
        @click="close"
      />
      <Button
        :label="t('common.delete')"
        severity="danger"
        :loading="loading"
        :disabled="!canConfirm || loading"
        @click="confirm"
      />
    </template>
  </Dialog>
</template>
