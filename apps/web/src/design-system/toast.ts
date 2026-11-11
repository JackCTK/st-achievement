import { reactive } from "vue";

export type ToastMessage = {
  id: number;
  severity: "error" | "success" | "info" | "warn";
  summary: string;
  detail: string;
  life: number;
};

let seq = 0;
export const toastState = reactive<{ messages: ToastMessage[] }>({
  messages: [],
});

export function addToast(input: Omit<ToastMessage, "id">) {
  const id = ++seq;
  toastState.messages.push({ ...input, id });
  window.setTimeout(() => {
    toastState.messages = toastState.messages.filter((m) => m.id !== id);
  }, input.life);
}

export function useToast() {
  return {
    add(msg: {
      severity?: ToastMessage["severity"];
      summary?: string;
      detail?: string;
      life?: number;
    }) {
      addToast({
        severity: msg.severity ?? "info",
        summary: msg.summary ?? "",
        detail: msg.detail ?? "",
        life: msg.life ?? 3000,
      });
    },
  };
}
