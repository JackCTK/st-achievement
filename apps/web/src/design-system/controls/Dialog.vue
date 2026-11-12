<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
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

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape" && props.closeOnEscape && props.visible) close();
}

watch(
  () => props.visible,
  (open) => {
    if (open) document.addEventListener("keydown", onKey);
    else document.removeEventListener("keydown", onKey);
  },
  { immediate: true },
);

onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>

<template>
  <!--
    Keep local dialog for rich header/footer slots.
    ctk-modal only supports a string heading today.
  -->
  <Teleport to="body">
    <div
      v-if="visible"
      class="ctk-dialog-mask"
      @click.self="dismissableMask && close()"
    >
      <div class="ctk-dialog" role="dialog" aria-modal="true" :class="$attrs.class">
        <div v-if="header || $slots.header || closable" class="ctk-dialog-header">
          <div class="min-w-0 flex-1">
            <slot name="header">{{ header }}</slot>
          </div>
          <button
            v-if="closable"
            type="button"
            class="ctk-btn is-text is-icon-only is-sm"
            aria-label="Close"
            @click="close"
          >
            <i class="pi pi-times" />
          </button>
        </div>
        <div class="ctk-dialog-body">
          <slot />
        </div>
        <div v-if="$slots.footer" class="ctk-dialog-footer">
          <slot name="footer" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
