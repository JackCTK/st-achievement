import { showToast, type CtkToastVariant } from "@ctk-apps/ui";

export type ToastMessage = {
  id: number;
  severity: "error" | "success" | "info" | "warn";
  summary: string;
  detail: string;
  life: number;
};

function toVariant(severity: ToastMessage["severity"]): CtkToastVariant {
  if (severity === "error") return "danger";
  if (severity === "warn") return "warning";
  if (severity === "success") return "success";
  return "info";
}

export function addToast(input: Omit<ToastMessage, "id">) {
  const message = [input.summary, input.detail].filter(Boolean).join(" — ");
  showToast(message || " ", {
    variant: toVariant(input.severity),
    duration: input.life,
  });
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
