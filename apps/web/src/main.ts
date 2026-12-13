import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./router";
import { i18n } from "./i18n";
import { startCopyOverrides } from "./i18n/copy-overrides";
import { setupDesignSystem } from "./design-system/setup";
import { startThemeRuntime } from "./composables/useTheme";
import "./style.css";

startThemeRuntime();

const app = createApp(App);
app.use(createPinia());
app.use(i18n);
app.use(router);
setupDesignSystem(app);
startCopyOverrides();
app.mount("#app");
