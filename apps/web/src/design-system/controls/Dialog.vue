<script setup lang="ts">
withDefaults(
  defineProps<{
    visible?: boolean;
    modal?: boolean;
    header?: string;
    closable?: boolean;
    dismissableMask?: boolean;
    closeOnEscape?: boolean;
  }>(),
  {
    visible: false,
    modal: true,
    closable: true,
    dismissableMask: true,
    closeOnEscape: true,
  },
);

const emit = defineEmits<{
  "update:visible": [value: boolean];
}>();

function close() {
  emit("update:visible", false);
}
</script>

<template>
  <ctk-modal :heading="header || ''" :open.prop="Boolean(visible)" @ctk-close="close">
    <slot name="header" />
    <slot />
    <div v-if="$slots.footer" slot="footer" class="flex flex-wrap justify-end gap-2">
      <slot name="footer" />
    </div>
  </ctk-modal>
</template>
