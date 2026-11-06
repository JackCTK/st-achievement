import { useToast } from "primevue/usetoast";

export function useAppToast() {
  const toast = useToast();

  function showError(detail: string, summary = "Error") {
    toast.add({
      severity: "error",
      summary,
      detail,
      life: 4500,
    });
  }

  function showSuccess(detail: string, summary = "Done") {
    toast.add({
      severity: "success",
      summary,
      detail,
      life: 2500,
    });
  }

  return { showError, showSuccess };
}
