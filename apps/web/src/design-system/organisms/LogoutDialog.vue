<script setup lang="ts">
import { useI18n } from "vue-i18n";

const visible = defineModel<boolean>("visible", { required: true });

const emit = defineEmits<{
  confirm: [];
}>();

const { t } = useI18n();

function confirm() {
  visible.value = false;
  emit("confirm");
}
</script>

<template>
  <Dialog v-model:visible="visible" modal :header="t('common.logOutTitle')">
    <p class="m-0 text-sm leading-relaxed text-[color:var(--color-mist)]">
      {{ t("common.logOutBody") }}
    </p>
    <template #footer>
      <Button
        :label="t('common.cancel')"
        severity="secondary"
        outlined
        @click="visible = false"
      />
      <Button :label="t('common.logOut')" severity="danger" @click="confirm" />
    </template>
  </Dialog>
</template>
