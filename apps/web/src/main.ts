import { createApp } from "vue";
import { createPinia } from "pinia";
import App from "./App.vue";
import { router } from "./router";
import { i18n } from "./i18n";
import { setupPrimeVue } from "./primevue";
import "./style.css";

const app = createApp(App);
app.use(createPinia());
app.use(i18n);
app.use(router);
setupPrimeVue(app);
app.mount("#app");
