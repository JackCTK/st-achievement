import type { App } from "vue";
import PrimeVue from "primevue/config";
import { definePreset } from "@primeuix/themes";
import Aura from "@primeuix/themes/aura";
import Button from "primevue/button";
import InputText from "primevue/inputtext";
import Password from "primevue/password";
import Dialog from "primevue/dialog";
import Select from "primevue/select";
import SelectButton from "primevue/selectbutton";
import Checkbox from "primevue/checkbox";
import ProgressBar from "primevue/progressbar";
import Message from "primevue/message";
import Menu from "primevue/menu";
import Avatar from "primevue/avatar";
import InputNumber from "primevue/inputnumber";
import Textarea from "primevue/textarea";
import Toast from "primevue/toast";
import ToastService from "primevue/toastservice";
import "primeicons/primeicons.css";

const AppPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: "{blue.50}",
      100: "{blue.100}",
      200: "{blue.200}",
      300: "{blue.300}",
      400: "{blue.400}",
      500: "#4A72E8",
      600: "#3B5CE0",
      700: "#2A3D99",
      800: "{blue.800}",
      900: "{blue.900}",
      950: "{blue.950}",
    },
  },
});

export function setupPrimeVue(app: App) {
  app.use(PrimeVue, {
    ripple: true,
    theme: {
      preset: AppPreset,
      options: {
        darkModeSelector: ".p-dark",
        cssLayer: false,
      },
    },
  });
  app.use(ToastService);

  app.component("Button", Button);
  app.component("InputText", InputText);
  app.component("Password", Password);
  app.component("Dialog", Dialog);
  app.component("Select", Select);
  app.component("SelectButton", SelectButton);
  app.component("Checkbox", Checkbox);
  app.component("ProgressBar", ProgressBar);
  app.component("Message", Message);
  app.component("Menu", Menu);
  app.component("Avatar", Avatar);
  app.component("InputNumber", InputNumber);
  app.component("Textarea", Textarea);
  app.component("Toast", Toast);
}
