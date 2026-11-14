import type { App } from "vue";
import "@ctk-apps/ui";
import "@ctk-apps/ui/tokens.css";
import Avatar from "./controls/Avatar.vue";
import Button from "./controls/Button.vue";
import Checkbox from "./controls/Checkbox.vue";
import Dialog from "./controls/Dialog.vue";
import InputNumber from "./controls/InputNumber.vue";
import InputText from "./controls/InputText.vue";
import Menu from "./controls/Menu.vue";
import Message from "./controls/Message.vue";
import Password from "./controls/Password.vue";
import ProgressBar from "./controls/ProgressBar.vue";
import Select from "./controls/Select.vue";
import SelectButton from "./controls/SelectButton.vue";
import Spinner from "./controls/Spinner.vue";
import Textarea from "./controls/Textarea.vue";
import Toast from "./controls/Toast.vue";
import LoadingBlock from "./molecules/LoadingBlock.vue";
import "primeicons/primeicons.css";

/** Register CTK Vue bridges (PrimeVue-compatible names) + load @ctk-apps/ui. */
export function setupDesignSystem(app: App) {
  app.component("Avatar", Avatar);
  app.component("Button", Button);
  app.component("Checkbox", Checkbox);
  app.component("Dialog", Dialog);
  app.component("InputNumber", InputNumber);
  app.component("InputText", InputText);
  app.component("LoadingBlock", LoadingBlock);
  app.component("Menu", Menu);
  app.component("Message", Message);
  app.component("Password", Password);
  app.component("ProgressBar", ProgressBar);
  app.component("Select", Select);
  app.component("SelectButton", SelectButton);
  app.component("Spinner", Spinner);
  app.component("Textarea", Textarea);
  app.component("Toast", Toast);
}
